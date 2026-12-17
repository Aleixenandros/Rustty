//! Acciones sobre ficheros remotos que SFTP no sabe hacer: calcular un
//! SHA-256, comprimir, extraer y cambiar el propietario. Van por un `exec`
//! sobre la conexión SSH ya autenticada del terminal, como el `kill` del
//! monitor de recursos.
//!
//! **Las rutas son entrada hostil.** Salen del listado de un servidor, así que
//! un nombre puede traer comillas, `$(…)`, saltos de línea o un guion inicial.
//! Reglas del módulo:
//!
//! 1. El renderer manda la operación y las rutas; la orden se compone aquí.
//! 2. El guion **no viaja en la línea del `exec`**, que la interpreta el shell
//!    de login del usuario (puede ser fish o csh, con otras reglas de comillas):
//!    el `exec` es siempre el literal `sh -s` y el guion le llega por su
//!    entrada estándar. Así solo hay un nivel de comillas, el de POSIX.
//! 3. Cada dato va entre comillas simples ([`quote`]) y detrás de `--`, o como
//!    redirección, donde no puede pasar por una opción.
//! 4. Nada se sobrescribe: si el destino ya existe, la operación no empieza y
//!    devuelve [`EXISTS_MARKER`].

use serde::{Deserialize, Serialize};

/// El fichero o la carpeta de destino ya existe en el servidor. Espejado en
/// `src/modules/sftp/file-ops.js` (hay un test de paridad).
pub const EXISTS_MARKER: &str = "file-op-exists:";
/// Al servidor le falta el programa que hace falta (`tar`, `unzip`…).
/// Espejado en `src/modules/sftp/file-ops.js`.
pub const NO_TOOL_MARKER: &str = "file-op-no-tool:";

/// Códigos de salida propios del guion, fuera de los que usan `tar`, `unzip` y
/// `chown`.
const EXIT_EXISTS: u32 = 173;
const EXIT_NO_TOOL: u32 = 169;

/// Prefijo de las líneas de resultado: la salida del guion puede venir
/// mezclada con lo que imprima el arranque del shell del usuario.
const HASH_PREFIX: &str = "rustty-sha256";

/// Tope de elementos por operación: de sobra para una selección a mano y por
/// debajo del límite de argumentos de cualquier sistema.
const MAX_ITEMS: usize = 2000;

/// Operación pedida desde el panel de archivos.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum RemoteFileOp {
    /// SHA-256 de cada fichero de `paths`.
    Sha256 { paths: Vec<String> },
    /// `names` (entradas de `dir`) en un `.tar.gz` nuevo llamado `archive`,
    /// en la misma carpeta.
    Compress {
        dir: String,
        names: Vec<String>,
        archive: String,
    },
    /// `archive` (ruta completa) en una carpeta **nueva**, `dest`.
    Extract { archive: String, dest: String },
    /// Propietario (`usuario`, `usuario:grupo` o `:grupo`) de cada ruta.
    Chown {
        paths: Vec<String>,
        owner: String,
        recursive: bool,
    },
}

/// Resultado de una operación que acabó bien.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct RemoteFileOpResult {
    /// SHA-256 en hexadecimal, en el orden de `paths`; `None` si ese fichero no
    /// se pudo leer. Vacío en las demás operaciones.
    pub hashes: Vec<Option<String>>,
    /// Lo que el servidor escribió por su salida de error (avisos, o por qué
    /// no se pudo leer un fichero).
    pub warnings: String,
}

/// Comillas simples de POSIX: dentro todo es literal salvo la propia comilla.
fn quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

fn check_path(path: &str) -> Result<(), String> {
    if !path.starts_with('/') || path.contains('\0') {
        return Err(format!("Ruta remota no válida: {path}"));
    }
    Ok(())
}

/// Un nombre de entrada: un solo componente, sin `/`.
fn check_name(name: &str) -> Result<(), String> {
    if name.is_empty() || name == "." || name == ".." || name.contains(['/', '\0']) {
        return Err(format!("Nombre no válido: {name}"));
    }
    Ok(())
}

fn check_count(n: usize) -> Result<(), String> {
    match n {
        0 => Err("No hay nada seleccionado".to_string()),
        n if n > MAX_ITEMS => Err(format!("Demasiados elementos a la vez (máximo {MAX_ITEMS})")),
        _ => Ok(()),
    }
}

fn join(dir: &str, name: &str) -> String {
    format!("{}/{name}", dir.trim_end_matches('/'))
}

/// Cómo se saca un fichero comprimido, por su extensión.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ArchiveKind {
    /// `tar` con estas opciones, leyendo de su entrada estándar.
    Tar(&'static str),
    /// `tar` tras descomprimir con `zstd` (sin opción corta portable).
    TarZstd,
    Zip,
}

fn archive_kind(path: &str) -> Option<ArchiveKind> {
    let name = path.rsplit('/').next().unwrap_or(path).to_lowercase();
    let is = |exts: &[&str]| exts.iter().any(|ext| name.ends_with(ext));
    if is(&[".tar.gz", ".tgz"]) {
        Some(ArchiveKind::Tar("-xzf"))
    } else if is(&[".tar.bz2", ".tbz2", ".tbz"]) {
        Some(ArchiveKind::Tar("-xjf"))
    } else if is(&[".tar.xz", ".txz"]) {
        Some(ArchiveKind::Tar("-xJf"))
    } else if is(&[".tar.zst", ".tzst"]) {
        Some(ArchiveKind::TarZstd)
    } else if is(&[".tar"]) {
        Some(ArchiveKind::Tar("-xf"))
    } else if is(&[".zip"]) {
        Some(ArchiveKind::Zip)
    } else {
        None
    }
}

/// `need tar`: sale con [`EXIT_NO_TOOL`] si falta el programa.
fn need_tool() -> String {
    format!("need() {{ command -v \"$1\" >/dev/null 2>&1 || {{ echo \"$1\" >&2; exit {EXIT_NO_TOOL}; }}; }}\n")
}

/// Línea del `exec`: siempre un literal, sin datos del usuario ni del servidor.
pub(crate) fn exec_line(elevated: bool) -> &'static str {
    if elevated {
        "sudo -n sh -s"
    } else {
        "sh -s"
    }
}

/// Guion POSIX de la operación, para la entrada estándar de [`exec_line`].
///
/// Va entero dentro de una función que se llama en la última línea: si la
/// conexión se corta a medio enviar, el shell no ejecuta un guion truncado. Y
/// ningún programa lee la entrada estándar del guion.
pub(crate) fn build_script(op: &RemoteFileOp) -> Result<String, String> {
    let body = match op {
        RemoteFileOp::Sha256 { paths } => sha256_script(paths)?,
        RemoteFileOp::Compress {
            dir,
            names,
            archive,
        } => compress_script(dir, names, archive)?,
        RemoteFileOp::Extract { archive, dest } => extract_script(archive, dest)?,
        RemoteFileOp::Chown {
            paths,
            owner,
            recursive,
        } => chown_script(paths, owner, *recursive)?,
    };
    Ok(format!("LC_ALL=C; export LC_ALL\n{}main() {{\n{body}}}\nmain </dev/null; exit $?\n", need_tool()))
}

fn sha256_script(paths: &[String]) -> Result<String, String> {
    check_count(paths.len())?;
    // El fichero entra por redirección: su nombre no llega como argumento a
    // ningún programa, y la salida no depende de cómo lo escape cada uno.
    let mut out = format!(
        "if command -v sha256sum >/dev/null 2>&1; then h() {{ sha256sum; }}\n\
         elif command -v shasum >/dev/null 2>&1; then h() {{ shasum -a 256; }}\n\
         elif command -v sha256 >/dev/null 2>&1; then h() {{ sha256 -q; }}\n\
         elif command -v openssl >/dev/null 2>&1; then h() {{ openssl dgst -sha256 -r; }}\n\
         else echo sha256sum >&2; exit {EXIT_NO_TOOL}; fi\n\
         one() {{ o=$(h < \"$2\") && printf '{HASH_PREFIX} %s %s\\n' \"$1\" \"${{o%% *}}\"; }}\n"
    );
    for (index, path) in paths.iter().enumerate() {
        check_path(path)?;
        out.push_str(&format!("one {index} {}\n", quote(path)));
    }
    // Un fichero ilegible no estropea los demás: se ve en su hueco.
    out.push_str("return 0\n");
    Ok(out)
}

fn compress_script(dir: &str, names: &[String], archive: &str) -> Result<String, String> {
    check_path(dir)?;
    check_name(archive)?;
    check_count(names.len())?;
    let mut items = String::new();
    for name in names {
        check_name(name)?;
        // `./` delante: un nombre que empiece por guion nunca es una opción,
        // ni siquiera para los `tar` que no respetan `--`.
        items.push(' ');
        items.push_str(&quote(&format!("./{name}")));
    }
    // El fichero se crea con `set -C` (no pisa uno existente) y se borra si
    // `tar` falla: lo que se borra lo ha creado siempre este guion. Con
    // `umask 077` porque puede llevar dentro ficheros privados. Y sale por la
    // salida estándar porque `tar -f equipo:fichero` lo toma por una cinta en
    // otra máquina.
    Ok(format!(
        "need tar; need gzip\n\
         a={archive}\n\
         if [ -e \"$a\" ] || [ -L \"$a\" ]; then exit {EXIT_EXISTS}; fi\n\
         umask 077\n\
         ( set -C; : > \"$a\" ) || exit 1\n\
         tar -czf - -C {dir} --{items} > \"$a\" || {{ s=$?; rm -f -- \"$a\"; exit $s; }}\n",
        archive = quote(&join(dir, archive)),
        dir = quote(dir),
    ))
}

fn extract_script(archive: &str, dest: &str) -> Result<String, String> {
    check_path(archive)?;
    check_path(dest)?;
    let kind = archive_kind(archive).ok_or_else(|| "Formato de fichero no admitido".to_string())?;
    let (tools, extract) = match kind {
        ArchiveKind::Tar(flags) => ("need tar", format!("tar {flags} - -C \"$d\" < \"$a\"")),
        ArchiveKind::TarZstd => (
            "need tar; need zstd",
            // Sin `pipefail` en POSIX: un `.zst` roto deja a `tar` con una
            // entrada cortada, y es `tar` quien falla.
            "zstd -dc < \"$a\" | tar -xf - -C \"$d\"".to_string(),
        ),
        ArchiveKind::Zip => ("need unzip", "unzip -qn \"$a\" -d \"$d\" >&2".to_string()),
    };
    // `mkdir` sin `-p`: la carpeta tiene que ser nueva. Si la extracción falla
    // se deja lo que haya salido; solo se quita si quedó vacía.
    Ok(format!(
        "{tools}\n\
         a={archive}\n\
         d={dest}\n\
         if [ -e \"$d\" ] || [ -L \"$d\" ]; then exit {EXIT_EXISTS}; fi\n\
         [ -r \"$a\" ] || {{ : < \"$a\"; exit 1; }}\n\
         mkdir -- \"$d\" || exit 1\n\
         {extract} || {{ s=$?; rmdir -- \"$d\" 2>/dev/null; exit $s; }}\n",
        archive = quote(archive),
        dest = quote(dest),
    ))
}

fn chown_script(paths: &[String], owner: &str, recursive: bool) -> Result<String, String> {
    check_count(paths.len())?;
    let owner = owner.trim();
    if owner.is_empty() || owner == ":" || owner.contains(char::is_whitespace) || owner.contains(char::is_control) {
        return Err(format!("Propietario no válido: {owner}"));
    }
    let mut items = String::new();
    for path in paths {
        check_path(path)?;
        if path.trim_end_matches('/').is_empty() {
            return Err("No se cambia el propietario de la raíz del sistema".to_string());
        }
        items.push(' ');
        items.push_str(&quote(path));
    }
    // `-h`: un enlace dentro de la carpeta cambia él, no el fichero al que
    // apunta (que puede estar en cualquier parte del servidor).
    let flags = if recursive { "-hR" } else { "-h" };
    Ok(format!("chown {flags} -- {}{items}\n", quote(owner)))
}

/// Lo que dejó el `exec` al terminar.
#[derive(Debug, Default)]
pub(crate) struct ExecOutcome {
    pub status: Option<u32>,
    pub stdout: Vec<u8>,
    pub stderr: Vec<u8>,
}

/// Últimas líneas de un texto largo: el motivo del fallo suele ir al final.
fn tail_text(bytes: &[u8]) -> String {
    const MAX: usize = 600;
    let text = String::from_utf8_lossy(bytes);
    let text = text.trim();
    let chars = text.chars().count();
    if chars <= MAX {
        return text.to_string();
    }
    let tail: String = text.chars().skip(chars - MAX).collect();
    format!("…{tail}")
}

/// Interpreta la salida según la operación que se pidió.
pub(crate) fn parse_outcome(
    op: &RemoteFileOp,
    outcome: &ExecOutcome,
) -> Result<RemoteFileOpResult, String> {
    let stderr = tail_text(&outcome.stderr);
    match outcome.status {
        Some(0) => {}
        Some(EXIT_EXISTS) => return Err(EXISTS_MARKER.to_string()),
        Some(EXIT_NO_TOOL) => {
            let tool = stderr.lines().last().unwrap_or_default().trim();
            return Err(format!("{NO_TOOL_MARKER}{tool}"));
        }
        status if stderr.is_empty() => {
            return Err(match status {
                Some(code) => format!("El servidor terminó la operación con estado {code}"),
                None => "El servidor cerró la operación sin decir cómo acabó".to_string(),
            });
        }
        _ => return Err(stderr),
    }
    let mut result = RemoteFileOpResult {
        hashes: Vec::new(),
        warnings: stderr,
    };
    if let RemoteFileOp::Sha256 { paths } = op {
        result.hashes = vec![None; paths.len()];
        for line in String::from_utf8_lossy(&outcome.stdout).lines() {
            let mut parts = line.split_whitespace();
            if parts.next() != Some(HASH_PREFIX) {
                continue;
            }
            let index = parts.next().and_then(|n| n.parse::<usize>().ok());
            let hash = parts.next().unwrap_or_default().to_lowercase();
            let valid = hash.len() == 64 && hash.chars().all(|c| c.is_ascii_hexdigit());
            if let (Some(slot), true) = (index.and_then(|i| result.hashes.get_mut(i)), valid) {
                *slot = Some(hash);
            }
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn los_marcadores_estan_espejados_en_el_frontend() {
        let js = include_str!("../../src/modules/sftp/file-ops.js");
        for marker in [EXISTS_MARKER, NO_TOOL_MARKER] {
            assert!(js.contains(&format!("\"{marker}\"")), "falta {marker}");
        }
    }

    #[test]
    fn el_exec_es_un_literal() {
        assert_eq!(exec_line(false), "sh -s");
        assert_eq!(exec_line(true), "sudo -n sh -s");
    }

    #[test]
    fn rechaza_rutas_y_nombres_que_no_lo_son() {
        let sha = |p: &str| build_script(&RemoteFileOp::Sha256 { paths: vec![p.into()] });
        assert!(sha("relativa").is_err());
        assert!(sha("/con\0nulo").is_err());
        assert!(build_script(&RemoteFileOp::Sha256 { paths: vec![] }).is_err());
        let zip = |name: &str, archive: &str| {
            build_script(&RemoteFileOp::Compress {
                dir: "/tmp".into(),
                names: vec![name.into()],
                archive: archive.into(),
            })
        };
        for bad in ["", ".", "..", "a/b"] {
            assert!(zip(bad, "x.tar.gz").is_err(), "nombre {bad:?}");
            assert!(zip("x", bad).is_err(), "fichero {bad:?}");
        }
        let chown = |path: &str, owner: &str| {
            build_script(&RemoteFileOp::Chown {
                paths: vec![path.into()],
                owner: owner.into(),
                recursive: true,
            })
        };
        assert!(chown("/", "root").is_err());
        assert!(chown("//", "root").is_err());
        for bad in ["", "  ", ":", "a b", "a\nb"] {
            assert!(chown("/tmp/x", bad).is_err(), "propietario {bad:?}");
        }
        assert!(chown("/tmp/x", "www-data:www-data").is_ok());
        assert!(build_script(&RemoteFileOp::Extract {
            archive: "/tmp/a.rar".into(),
            dest: "/tmp/a".into()
        })
        .is_err());
    }

    #[test]
    fn reconoce_los_formatos_por_su_extension() {
        assert_eq!(archive_kind("/a/b.TAR.GZ"), Some(ArchiveKind::Tar("-xzf")));
        assert_eq!(archive_kind("/a/b.tgz"), Some(ArchiveKind::Tar("-xzf")));
        assert_eq!(archive_kind("/a/b.tar"), Some(ArchiveKind::Tar("-xf")));
        assert_eq!(archive_kind("/a/b.tar.zst"), Some(ArchiveKind::TarZstd));
        assert_eq!(archive_kind("/a/b.zip"), Some(ArchiveKind::Zip));
        assert_eq!(archive_kind("/a.zip/b.gz"), None);
    }

    #[test]
    fn el_resultado_ignora_lo_que_imprima_el_arranque_del_shell() {
        let op = RemoteFileOp::Sha256 {
            paths: vec!["/a".into(), "/b".into()],
        };
        let hash = "a".repeat(64);
        let outcome = ExecOutcome {
            status: Some(0),
            stdout: format!("Bienvenido\n{HASH_PREFIX} 1 {hash}\n{HASH_PREFIX} 9 {hash}\n{HASH_PREFIX} 0 corto\n")
                .into_bytes(),
            stderr: b"sh: /a: Permission denied\n".to_vec(),
        };
        let result = parse_outcome(&op, &outcome).expect("acaba bien");
        assert_eq!(result.hashes, vec![None, Some(hash)]);
        assert!(result.warnings.contains("Permission denied"));
    }

    #[test]
    fn los_fallos_llevan_su_marcador_o_lo_que_dijo_el_servidor() {
        let op = RemoteFileOp::Extract {
            archive: "/a.zip".into(),
            dest: "/a".into(),
        };
        let fail = |status, stderr: &str| {
            parse_outcome(
                &op,
                &ExecOutcome {
                    status,
                    stdout: Vec::new(),
                    stderr: stderr.as_bytes().to_vec(),
                },
            )
            .expect_err("falla")
        };
        assert_eq!(fail(Some(EXIT_EXISTS), ""), EXISTS_MARKER);
        assert_eq!(fail(Some(EXIT_NO_TOOL), "unzip\n"), format!("{NO_TOOL_MARKER}unzip"));
        assert_eq!(fail(Some(1), "sudo: a password is required\n"), "sudo: a password is required");
        assert!(fail(Some(2), "").contains("estado 2"));
        assert!(!fail(None, "").is_empty());
    }

    /// Los guiones de verdad, contra el `sh` del equipo y con nombres hostiles.
    #[cfg(unix)]
    mod con_sh {
        use super::*;
        use std::fs;
        use std::io::Write;
        use std::path::{Path, PathBuf};
        use std::process::{Command, Stdio};

        struct TempDir(PathBuf);
        impl TempDir {
            fn new() -> Self {
                let dir = std::env::temp_dir().join(format!("rustty-fileops-{}", uuid::Uuid::new_v4()));
                fs::create_dir_all(&dir).expect("carpeta temporal");
                TempDir(dir)
            }
            fn path(&self, name: &str) -> String {
                self.0.join(name).to_str().expect("utf-8").to_string()
            }
        }
        impl Drop for TempDir {
            fn drop(&mut self) {
                let _ = fs::remove_dir_all(&self.0);
            }
        }

        fn run(op: &RemoteFileOp) -> Result<RemoteFileOpResult, String> {
            let script = build_script(op)?;
            let mut child = Command::new("sh")
                .arg("-s")
                .current_dir("/")
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .expect("sh");
            child
                .stdin
                .take()
                .expect("stdin")
                .write_all(script.as_bytes())
                .expect("enviar el guion");
            let out = child.wait_with_output().expect("salida");
            parse_outcome(
                op,
                &ExecOutcome {
                    status: out.status.code().and_then(|c| u32::try_from(c).ok()),
                    stdout: out.stdout,
                    stderr: out.stderr,
                },
            )
        }

        const HOSTILE: &[&str] = &[
            "normal.txt",
            "con espacio.txt",
            "it's \"raro\".txt",
            "$(touch PWNED) `touch PWNED`;touch PWNED",
            "-rf",
            "--checkpoint=1",
            "linea\nnueva",
            "barra\\invertida",
            "equipo:fichero",
            "*",
        ];

        fn fill(dir: &Path) {
            for name in HOSTILE {
                fs::write(dir.join(name), format!("contenido de {name}")).expect("crear");
            }
        }

        #[test]
        fn el_hash_es_el_del_fichero_con_cualquier_nombre() {
            let tmp = TempDir::new();
            fill(&tmp.0);
            let mut paths: Vec<String> = HOSTILE.iter().map(|n| tmp.path(n)).collect();
            paths.push(tmp.path("no-existe"));
            let result = run(&RemoteFileOp::Sha256 { paths }).expect("acaba");
            use sha2::{Digest, Sha256};
            for (index, name) in HOSTILE.iter().enumerate() {
                let want: String = Sha256::digest(format!("contenido de {name}").as_bytes())
                    .iter()
                    .map(|b| format!("{b:02x}"))
                    .collect();
                assert_eq!(result.hashes[index].as_deref(), Some(want.as_str()), "{name:?}");
            }
            assert_eq!(result.hashes[HOSTILE.len()], None);
            assert!(!result.warnings.is_empty());
            assert_eq!(fs::read_dir(&tmp.0).expect("listar").count(), HOSTILE.len());
        }

        #[test]
        fn comprimir_y_extraer_devuelve_lo_mismo_sin_pisar_nada() {
            let tmp = TempDir::new();
            let src = tmp.0.join("origen 'raro'");
            fs::create_dir(&src).expect("origen");
            fill(&src);
            let dir = src.to_str().expect("utf-8").to_string();
            let archive = "copia de:$(id).tar.gz".to_string();
            let compress = RemoteFileOp::Compress {
                dir: dir.clone(),
                names: HOSTILE.iter().map(|n| n.to_string()).collect(),
                archive: archive.clone(),
            };
            run(&compress).expect("comprime");
            // Segunda vez: existe, y el primero queda intacto.
            let before = fs::read(src.join(&archive)).expect("leer");
            assert_eq!(run(&compress), Err(EXISTS_MARKER.to_string()));
            assert_eq!(fs::read(src.join(&archive)).expect("leer"), before);

            let extract = RemoteFileOp::Extract {
                archive: format!("{dir}/{archive}"),
                dest: tmp.path("-destino"),
            };
            run(&extract).expect("extrae");
            for name in HOSTILE {
                assert_eq!(
                    fs::read_to_string(tmp.0.join("-destino").join(name)).expect("extraído"),
                    format!("contenido de {name}")
                );
            }
            assert_eq!(run(&extract), Err(EXISTS_MARKER.to_string()));
        }

        #[test]
        fn si_falla_no_deja_el_fichero_ni_la_carpeta_a_medias() {
            let tmp = TempDir::new();
            let err = run(&RemoteFileOp::Compress {
                dir: tmp.path(""),
                names: vec!["no-existe".into()],
                archive: "x.tar.gz".into(),
            })
            .expect_err("no hay qué comprimir");
            assert!(!err.is_empty());
            fs::write(tmp.0.join("roto.tar.gz"), "esto no es un tar").expect("crear");
            run(&RemoteFileOp::Extract {
                archive: tmp.path("roto.tar.gz"),
                dest: tmp.path("salida"),
            })
            .expect_err("está roto");
            run(&RemoteFileOp::Extract {
                archive: tmp.path("no-existe.tar.gz"),
                dest: tmp.path("salida"),
            })
            .expect_err("no existe");
            let left: Vec<_> = fs::read_dir(&tmp.0).expect("listar").flatten().map(|e| e.file_name()).collect();
            assert_eq!(left, ["roto.tar.gz"]);
        }

        #[test]
        fn chown_al_propio_usuario_funciona_y_explica_el_fallo() {
            let tmp = TempDir::new();
            fill(&tmp.0);
            let id = |flag: &str| {
                let out = Command::new("id").arg(flag).output().expect("id");
                String::from_utf8_lossy(&out.stdout).trim().to_string()
            };
            let chown = |owner: String| {
                run(&RemoteFileOp::Chown {
                    paths: HOSTILE.iter().map(|n| tmp.path(n)).collect(),
                    owner,
                    recursive: true,
                })
            };
            chown(format!("{}:{}", id("-u"), id("-g"))).expect("a uno mismo");
            let err = chown("usuario-que-no-existe$(id)".into()).expect_err("no existe");
            assert!(err.contains("chown"), "{err}");
        }
    }
}
