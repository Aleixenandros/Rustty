use std::net::UdpSocket;
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};

use tauri::ipc::{Channel, Response};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_window_state::WindowExt;
use zeroize::Zeroizing;

use crate::credentials::{self, CredentialKind, CredentialMeta, CredentialStore};
use crate::external_client::{TelnetManager, VncManager};
use crate::host_keys::fingerprint_sha256;
use crate::ipc_error::{IpcError, IpcErrorKind};
use crate::jump_forward::ForwardRegistry;
use crate::jump_pool::{JumpPool, Routing};
use crate::jump_route::JumpRequest;
use crate::keepass_manager;
use crate::keyring_scope;
use crate::file_grants::{self, FileGrants, GrantMode};
use crate::local_command::{self, LocalCommandOutput, LocalCommandRegistry};
use crate::local_command_policy::{self, Dialect, LocalCommandTrust};
use crate::local_fs_guard::{self, LocalFsGuard};
use crate::local_shell_manager::{LocalShellManager, LocalShellOptions};
use crate::notes::{NoteDoc, NoteSummary, NotesManager};
use crate::profiles::{AuthType, ConnectionProfile, PasswordSource, ProfileManager};
use crate::tmux::bridge as tmux_cmds;
use crate::rdp_manager::RdpManager;
use crate::scripts::{HostPreview, RunOptions, Script, ScriptManager};
use crate::sftp_manager::{
    DiskSpace, FileEntry, LinkTarget, SftpManager, TransferConflictPolicy,
};
use crate::ssh_manager::{legacy_catalog_info, SshManager, SshTunnelConfig, SshTunnelInfo};
use crate::sync::{
    pack_state, resolve_sync_folder, significant_clock_skew, unpack_state, OAuthAccountState,
    OAuthFinishResult, OAuthProvider, OAuthStartResult, SnapshotEntry, SyncBackendKind, SyncConfig,
    SyncManager, SyncRunOutcome, SyncState, CONFLICT_MARKER,
};
use crate::{app_log, AppLogDir, AppLogLevel, DataDir, LaunchMinimized};

// ─── Comandos de aplicación ─────────────────────────────────────────────────

/// Cierra la aplicación de forma explícita desde los controles CSD.
#[tauri::command]
pub fn close_app(
    app: AppHandle,
    ssh_state: State<SshManager>,
    sftp_state: State<SftpManager>,
    shell_state: State<LocalShellManager>,
    rdp_state: State<RdpManager>,
    vnc_state: State<VncManager>,
    telnet_state: State<TelnetManager>,
) {
    ssh_state.disconnect_all();
    sftp_state.disconnect_all();
    shell_state.close_all();
    rdp_state.disconnect_all();
    // VNC/Telnet también, para no dejar visores/clientes externos huérfanos
    // (coherente con el manejador de `CloseRequested` en `lib.rs`).
    vnc_state.disconnect_all();
    telnet_state.disconnect_all();
    log::info!("cierre pedido desde la interfaz");
    app.exit(0);
}

/// Barre las sesiones que dejó un frontend anterior. Lo invoca la interfaz
/// **al arrancar**, cuando todavía no ha abierto nada: cualquier consola local,
/// conexión SSH o sesión SFTP viva en ese momento pertenece a un webview que ya
/// no existe (se recargó, o su proceso cayó y el sistema lo relanzó). Nadie
/// puede leerlas ni cerrarlas, y una conexión SSH huérfana puede tener túneles
/// escuchando sin que ninguna pantalla los enseñe. En un arranque normal no
/// hay nada que barrer y esto no hace nada.
///
/// Los clientes **externos** (RDP, VNC, Telnet) no se tocan: son ventanas
/// propias que el usuario sigue viendo y puede cerrar él mismo.
#[tauri::command]
pub fn sweep_orphan_sessions(
    ssh_state: State<SshManager>,
    sftp_state: State<SftpManager>,
    shell_state: State<LocalShellManager>,
) -> usize {
    let ssh = ssh_state.session_count();
    let sftp = sftp_state.session_count();
    if ssh > 0 {
        ssh_state.disconnect_all();
    }
    if sftp > 0 {
        sftp_state.disconnect_all();
    }
    let shells = shell_state.close_all();
    let total = ssh + sftp + shells;
    if total > 0 {
        log::warn!(
            "barrido al arrancar la interfaz: {ssh} SSH, {sftp} SFTP y {shells} consolas de un frontend anterior"
        );
    }
    total
}

// ─── Comandos de gestión de perfiles ─────────────────────────────────────────

/// Devuelve todos los perfiles de conexión guardados
#[tauri::command]
pub fn get_profiles(state: State<ProfileManager>) -> Result<Vec<ConnectionProfile>, String> {
    state.load_all().map_err(|e| e.to_string())
}

/// Una entrada del catálogo de algoritmos legacy para la UI.
#[derive(serde::Serialize)]
pub struct LegacyAlgoInfo {
    /// Nombre wire del algoritmo (p. ej. `hmac-sha1`, `aes256-cbc`).
    pub id: String,
    /// Categoría estable para agrupar en la interfaz: `cipher`, `kex`, `mac`, `hostkey`.
    pub category: String,
}

/// Devuelve el catálogo de algoritmos legacy seleccionables. La UI lo usa para
/// mostrar exactamente lo que se ofrecerá al activar los algoritmos antiguos.
#[tauri::command]
pub fn legacy_algorithm_catalog() -> Vec<LegacyAlgoInfo> {
    legacy_catalog_info()
        .into_iter()
        .map(|(id, category)| LegacyAlgoInfo { id, category })
        .collect()
}

/// Crea o actualiza un perfil (upsert).
/// El ID debe venir generado desde el frontend con crypto.randomUUID().
#[tauri::command]
pub fn save_profile(
    state: State<ProfileManager>,
    profile: ConnectionProfile,
) -> Result<(), String> {
    state.save(profile).map_err(|e| e.to_string())
}

/// Elimina un perfil por su ID y limpia sus secretos del keyring del SO.
///
/// Único punto de borrado para todos los flujos del frontend (individual y en
/// lote): antes se quedaban entradas `password:<id>` / `passphrase:<id>`
/// huérfanas para siempre (los ids son UUID irrepetibles). Solo se borran las
/// claves derivadas del propio `id` del perfil; las credenciales maestras
/// (`master:*`) y secretos sueltos (`secret:*`), que se comparten entre
/// perfiles, no se tocan.
#[tauri::command]
pub fn delete_profile(state: State<ProfileManager>, id: String) -> Result<(), String> {
    delete_profiles(state, vec![id])
}

/// Crea o actualiza **varios** perfiles en una sola transacción.
///
/// Lo usan el import de otros clientes y la sincronización, que antes iban perfil
/// a perfil: N reescrituras del catálogo entero y, si algo fallaba a mitad, una
/// importación aplicada por la mitad.
#[tauri::command]
pub fn save_profiles(
    state: State<ProfileManager>,
    profiles: Vec<ConnectionProfile>,
) -> Result<(), String> {
    state.save_many(profiles).map_err(|e| e.to_string())
}

/// Elimina **varios** perfiles en una sola transacción y limpia sus secretos del
/// keyring.
///
/// Es el único camino de borrado (`delete_profile` delega aquí). La UI borraba en
/// lote con un `Promise.all` de N comandos: como cada uno reescribía el catálogo
/// entero, dos borrados concurrentes se pisaban y **resucitaban** perfiles ya
/// borrados. Una transacción, una escritura.
///
/// Solo se borran las claves derivadas del `id` de cada perfil; las credenciales
/// maestras (`master:*`) y los secretos sueltos (`secret:*`), compartidos entre
/// perfiles, no se tocan.
#[tauri::command]
pub fn delete_profiles(state: State<ProfileManager>, ids: Vec<String>) -> Result<(), String> {
    // Los perfiles borrados llegan desde *dentro* de la transacción: sus claves de
    // keyring se derivan de datos que sabemos que estaban ahí al borrarlos, no de
    // una lectura previa que otro hilo podría haber invalidado.
    let removed = state.delete_many(&ids).map_err(|e| e.to_string())?;

    let mut keyring_keys = Vec::new();
    for profile in &removed {
        let id = &profile.id;
        keyring_keys.push(format!("password:{id}"));
        keyring_keys.push(format!("passphrase:{id}"));
        for cred in &profile.extra_credentials {
            keyring_keys.push(format!("password:{id}:{}", cred.id));
            keyring_keys.push(format!("passphrase:{id}:{}", cred.id));
        }
    }

    // Borrado best-effort: una entrada inexistente no es un error real.
    for key in keyring_keys {
        if let Ok(entry) = keyring::Entry::new(keyring_scope::SERVICE, &key) {
            match entry.delete_credential() {
                Ok(()) | Err(keyring::Error::NoEntry) => {}
                Err(e) => log::warn!("keyring: no se pudo borrar {key}: {e}"),
            }
        }
    }

    Ok(())
}

#[tauri::command]
pub fn wake_on_lan(
    mac_address: String,
    broadcast: Option<String>,
    port: Option<u16>,
) -> Result<(), String> {
    let mac = parse_mac_address(&mac_address)?;
    let mut packet = [0xffu8; 102];
    for i in 0..16 {
        packet[6 + i * 6..12 + i * 6].copy_from_slice(&mac);
    }

    let addr = format!(
        "{}:{}",
        broadcast.unwrap_or_else(|| "255.255.255.255".to_string()),
        port.unwrap_or(9),
    );
    let socket = UdpSocket::bind("0.0.0.0:0").map_err(|e| e.to_string())?;
    socket.set_broadcast(true).map_err(|e| e.to_string())?;
    socket.send_to(&packet, &addr).map_err(|e| e.to_string())?;
    Ok(())
}

fn parse_mac_address(input: &str) -> Result<[u8; 6], String> {
    let hex: String = input.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    if hex.len() != 12 {
        return Err("MAC inválida".to_string());
    }
    let mut out = [0u8; 6];
    for i in 0..6 {
        out[i] = u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16)
            .map_err(|_| "MAC inválida".to_string())?;
    }
    Ok(out)
}

// ─── Comprobación masiva de salud (DNS/TCP) ───────────────────────────────────

/// Objetivo de la comprobación de salud. El `id` es opaco: el frontend lo usa
/// para casar cada resultado con su perfil.
#[derive(Debug, serde::Deserialize)]
pub struct HealthTarget {
    pub id: String,
    pub host: String,
    pub port: u16,
}

#[derive(Debug, serde::Serialize)]
pub struct HealthResult {
    pub id: String,
    pub dns_ok: bool,
    pub tcp_ok: bool,
    pub latency_ms: Option<u64>,
    pub error: Option<String>,
}

const HEALTH_MAX_TARGETS: usize = 500;
const HEALTH_MAX_PARALLEL: usize = 8;
const HEALTH_TCP_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(4);
/// Plazo de la resolución DNS de cada objetivo. `getaddrinfo` no tiene plazo
/// propio: con un DNS o una VPN caídos tarda 30–120 s, y el lote entero espera
/// al más lento.
const HEALTH_DNS_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(3);
/// Resoluciones colgadas que se toleran a la vez. `getaddrinfo` no se puede
/// cancelar: la que vence su plazo sigue en su hilo hasta que el sistema
/// conteste. Con este tope, un barrido de 500 hosts con el DNS caído no deja
/// 500 hilos esperando; pasado el tope, el objetivo falla sin resolver.
const HEALTH_DNS_MAX_PENDING: usize = 32;
static HEALTH_DNS_PENDING: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

/// Resuelve con plazo: `resolve` corre en un hilo propio y, si no contesta a
/// tiempo, se le deja terminar solo y se devuelve un error claro. El hilo
/// cuenta en [`HEALTH_DNS_PENDING`] mientras vive.
fn resolve_with_deadline<F>(
    resolve: F,
    timeout: std::time::Duration,
) -> Result<Vec<std::net::SocketAddr>, String>
where
    F: FnOnce() -> std::io::Result<Vec<std::net::SocketAddr>> + Send + 'static,
{
    use std::sync::atomic::Ordering;
    struct Pending;
    impl Drop for Pending {
        fn drop(&mut self) {
            HEALTH_DNS_PENDING.fetch_sub(1, Ordering::SeqCst);
        }
    }
    if HEALTH_DNS_PENDING.fetch_add(1, Ordering::SeqCst) >= HEALTH_DNS_MAX_PENDING {
        HEALTH_DNS_PENDING.fetch_sub(1, Ordering::SeqCst);
        return Err("DNS: demasiadas resoluciones sin respuesta; el servidor DNS no contesta".into());
    }
    let pending = Pending;
    let (tx, rx) = std::sync::mpsc::sync_channel(1);
    let spawned = std::thread::Builder::new()
        .name("health-dns".into())
        .spawn(move || {
            let _pending = pending;
            let _ = tx.send(resolve());
        });
    if let Err(e) = spawned {
        return Err(format!("DNS: {e}"));
    }
    match rx.recv_timeout(timeout) {
        Ok(Ok(addrs)) => Ok(addrs),
        Ok(Err(e)) => Err(format!("DNS: {e}")),
        Err(std::sync::mpsc::RecvTimeoutError::Timeout) => Err(format!(
            "DNS: sin respuesta en {} s",
            timeout.as_secs_f32()
        )),
        Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
            Err("DNS: la resolución terminó sin respuesta".into())
        }
    }
}

/// Comprobación masiva de salud de hosts: resolución DNS + conexión TCP, en
/// lotes de `HEALTH_MAX_PARALLEL` hilos. **Nunca autentica**: un barrido no
/// debe poder provocar bloqueos de cuenta. Con más de `HEALTH_MAX_TARGETS`
/// objetivos se rechaza entero (no se poda en silencio).
///
/// Comando **async** que delega en `spawn_blocking`: en Tauri 2 un comando
/// síncrono corre en el hilo principal, y cada lote espera al host más lento
/// (DNS + hasta `HEALTH_TCP_TIMEOUT`), así que el barrido de un
/// workspace con hosts caídos congelaba la ventana entera. La resolución DNS
/// tiene su propio plazo (`HEALTH_DNS_TIMEOUT`). Tampoco vale
/// `#[tauri::command(async)]`: ocuparía durante todo el barrido un hilo de
/// tokio de los que comparten las sesiones SSH.
#[tauri::command]
pub async fn hosts_health_check(targets: Vec<HealthTarget>) -> Result<Vec<HealthResult>, String> {
    tauri::async_runtime::spawn_blocking(move || hosts_health_check_blocking(&targets))
        .await
        .map_err(|e| format!("hosts_health_check: {e}"))?
}

fn hosts_health_check_blocking(targets: &[HealthTarget]) -> Result<Vec<HealthResult>, String> {
    if targets.len() > HEALTH_MAX_TARGETS {
        return Err(format!(
            "demasiados objetivos ({} > {HEALTH_MAX_TARGETS})",
            targets.len()
        ));
    }
    let mut out = Vec::with_capacity(targets.len());
    for chunk in targets.chunks(HEALTH_MAX_PARALLEL) {
        let chunk_results: Vec<HealthResult> = std::thread::scope(|scope| {
            let handles: Vec<_> = chunk
                .iter()
                .map(|t| scope.spawn(move || health_check_one(t)))
                .collect();
            chunk
                .iter()
                .zip(handles)
                .map(|(t, h)| {
                    h.join().unwrap_or_else(|_| HealthResult {
                        id: t.id.clone(),
                        dns_ok: false,
                        tcp_ok: false,
                        latency_ms: None,
                        error: Some("panic".into()),
                    })
                })
                .collect()
        });
        out.extend(chunk_results);
    }
    Ok(out)
}

fn health_check_one(t: &HealthTarget) -> HealthResult {
    use std::net::{TcpStream, ToSocketAddrs};
    let fail = |dns_ok: bool, error: String| HealthResult {
        id: t.id.clone(),
        dns_ok,
        tcp_ok: false,
        latency_ms: None,
        error: Some(error),
    };
    let (host, port) = (t.host.clone(), t.port);
    let resolved = resolve_with_deadline(
        move || (host.as_str(), port).to_socket_addrs().map(Iterator::collect),
        HEALTH_DNS_TIMEOUT,
    );
    let addrs = match resolved {
        Ok(a) => a,
        Err(e) => return fail(false, e),
    };
    let Some(addr) = addrs.first() else {
        return fail(false, "DNS: 0 addrs".into());
    };
    let started = std::time::Instant::now();
    match TcpStream::connect_timeout(addr, HEALTH_TCP_TIMEOUT) {
        Ok(_) => HealthResult {
            id: t.id.clone(),
            dns_ok: true,
            tcp_ok: true,
            latency_ms: Some(started.elapsed().as_millis().min(u64::MAX as u128) as u64),
            error: None,
        },
        Err(e) => fail(true, e.to_string()),
    }
}

// ─── Comandos SSH ─────────────────────────────────────────────────────────────

/// Overrides puntuales de «Duplicar sesión con cambios»: se aplican sobre la
/// copia del perfil cargada para esta conexión, sin tocar el perfil guardado.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct ConnectOverrides {
    pub username: Option<String>,
    pub port: Option<u16>,
    /// Bastión **de texto**: `Some("")` lo quita; `Some(s)` lo sustituye;
    /// `None` conserva el del perfil. El bastión de perfil
    /// (`proxy_jump_profile_id`) no se toca aquí: lo decide la ruta (`jumps`),
    /// y con él puesto el de texto no se usa. «Sin saltos» = `jumps: []` más
    /// `proxy_jump: ""`.
    pub proxy_jump: Option<String>,
    /// Cambia el método de autenticación. Si se indica, la contraseña o
    /// passphrase necesarias llegan en los parámetros `password`/`passphrase`
    /// y se ignoran las fuentes del perfil (keyring/KeePass/maestra).
    pub auth_type: Option<AuthType>,
    /// Ruta de la clave privada cuando `auth_type == Some(PublicKey)`.
    pub key_path: Option<String>,
}

/// Aplica los overrides de conexión sobre la copia local del perfil.
pub(crate) fn apply_connect_overrides(profile: &mut ConnectionProfile, ov: &ConnectOverrides) {
    if let Some(u) = ov.username.as_deref() {
        if !u.trim().is_empty() {
            if u.trim() != profile.username {
                // La semilla TOTP del perfil es la de SU usuario: con otro, el
                // código sería de otra cuenta y solo sumaría un intento fallido.
                profile.totp_keepass = false;
            }
            profile.username = u.trim().to_string();
        }
    }
    if let Some(p) = ov.port {
        if p > 0 {
            profile.port = p;
        }
    }
    if let Some(j) = ov.proxy_jump.as_deref() {
        let j = j.trim();
        profile.proxy_jump = if j.is_empty() {
            None
        } else {
            Some(j.to_string())
        };
        // Un bastión puntual (o «sin bastión») sustituye también al bastión de
        // perfil: si no, el de perfil mandaría y el texto se ignoraría.
        profile.proxy_jump_profile_id = None;
    }
    if let Some(at) = ov.auth_type.clone() {
        profile.auth_type = at;
        profile.key_path = ov.key_path.clone();
        // El segundo factor sigue siendo el de la cuenta: si la semilla TOTP
        // salía de la misma entrada que la contraseña, se conserva esa entrada
        // antes de soltarla como fuente de la contraseña.
        let own_totp_entry = profile
            .totp_keepass_entry_uuid
            .as_deref()
            .is_some_and(|uuid| !uuid.trim().is_empty());
        if profile.totp_keepass && !own_totp_entry {
            profile.totp_keepass_entry_uuid = profile.keepass_entry_uuid.clone();
        }
        // Con autenticación puntual no aplican las fuentes del perfil: la
        // contraseña (si hace falta) llega en el parámetro `password`.
        profile.keepass_entry_uuid = None;
        profile.master_credential_id = None;
        profile.password_source = PasswordSource::Own;
    }
}

/// Inicia una sesión SSH a partir de un perfil guardado.
/// Devuelve el session_id que el frontend usará para identificar la sesión.
///
/// Los bytes recibidos del servidor se entregan por `on_data`
/// (`tauri::ipc::Channel`, binario). El resto del protocolo va por eventos:
///   - `ssh-connected-{id}` : conexión y auth exitosas
///   - `ssh-log-{id}`       : etapa de diagnóstico de conexión
///   - `ssh-error-{id}`     : String con el error
///   - `ssh-closed-{id}`    : sesión finalizada (limpiamente o por error)
// Frontera IPC: los argumentos de este comando los dicta el `invoke` del
// frontend, no una decisión de diseño interna. Agruparlos en un struct
// obligaría a cambiar la forma del payload en `main.js` —y un fallo ahí no lo
// caza el compilador, sino el usuario al conectar—. Cuando se trocee
// `commands.rs` por dominios (tarea del backlog) entrarán los structs de args.
//
// `async` (corre fuera del hilo principal): resolver la ruta de saltos lee del
// keyring los secretos de cada salto, y el servicio de secretos puede tardar
// (o pedir que se desbloquee) mientras la ventana tiene que seguir viva.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn ssh_connect(
    ssh_state: State<'_, SshManager>,
    profile_state: State<'_, ProfileManager>,
    cred_state: State<'_, CredentialStore>,
    data_dir: State<'_, DataDir>,
    app_handle: AppHandle,
    // Canal binario para el caudal de datos del terminal (`ssh-data` ya no se
    // emite como evento JSON). El frontend crea el `Channel` antes del invoke.
    on_data: Channel<Response>,
    profile_id: String,
    password: Option<String>,
    passphrase: Option<String>,
    session_id: Option<String>,
    ask_answers: Option<std::collections::HashMap<String, String>>,
    // Identidad adicional a usar (`ProfileCredential.id`). `None` = principal.
    credential_id: Option<String>,
    // Cuando es Some(false) desactiva session_log aunque el perfil lo tenga activo.
    // Usado por sesiones privadas/efímeras desde el frontend.
    session_log_override: Option<bool>,
    // Overrides puntuales (usuario/puerto/bastion/auth) de «Duplicar sesión
    // con cambios». No se persisten en el perfil.
    overrides: Option<ConnectOverrides>,
    // Tamaño real del terminal (`terminal.cols/rows`) en el momento de
    // conectar, para pedir el PTY con ese tamaño desde el principio en vez de
    // un 80x24 fijo. `None`/ausente (llamadores antiguos) cae al valor de
    // siempre; `ssh_manager` también defiende contra 0.
    cols: Option<u32>,
    rows: Option<u32>,
    // Ruta de saltos que calcula la interfaz (salto activo, «Conectar a través
    // de», ruta propia del perfil). `None` = solo la ruta propia del perfil.
    jumps: Option<Vec<JumpRequest>>,
    jump_pool: State<'_, JumpPool>,
) -> Result<String, IpcError> {
    let profiles = profile_state.load_all()?;
    let mut profile = profiles
        .iter()
        .find(|p| p.id == profile_id)
        .cloned()
        .ok_or_else(|| format!("Perfil {} no encontrado", profile_id))?;
    if let Some(cid) = credential_id.as_deref() {
        apply_credential(&mut profile, cid)?;
    }
    if let Some(ov) = overrides.as_ref() {
        apply_connect_overrides(&mut profile, ov);
    }
    credentials::substitute_connection_fields(&mut profile, &cred_state);

    // Aplicar override de session_log si se solicita (sesión privada → false).
    if let Some(log_val) = session_log_override {
        profile.session_log = log_val;
    }

    // Las respuestas a los `${ask:}` valen también para el comando al conectar
    // y las variables de entorno del perfil (`template_asks` las pregunta).
    let launch_answers = ask_answers.clone().unwrap_or_default();
    let resolved_password = resolve_profile_password(&profile, &cred_state, password, ask_answers)?;
    let launch = crate::remote_launch::resolve_with_store(&profile, &cred_state, launch_answers);
    let routing = app_routing(
        &profiles,
        &profile,
        resolved_password.as_deref(),
        passphrase.as_deref(),
        jumps.as_deref(),
        &cred_state,
        &jump_pool,
    )?;

    let session_id = session_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    ssh_state
        .connect(
            crate::ssh_manager::SessionSpec {
                session_id: session_id.clone(),
                profile,
                password: resolved_password,
                passphrase,
                app_handle,
                on_data,
                cols: cols.unwrap_or(80),
                rows: rows.unwrap_or(24),
                launch,
                routing,
            },
            data_dir.0.clone(),
        )?;

    Ok(session_id)
}

/// Asistente de «acceso sin contraseña» (equivalente de `ssh-copy-id`):
/// garantiza la clave local, la instala en el remoto autenticando con las
/// credenciales actuales del perfil, VERIFICA reconectando con la clave y,
/// opcionalmente, añade un bloque `Host` a `~/.ssh/config`. Corre en su hilo
/// con runtime propio (mismo patrón que `ssh_test_connection`). El cambio del
/// perfil a autenticación por clave lo hace el frontend, y solo si `verified`.
#[tauri::command]
pub async fn ssh_setup_key_access(
    profile_state: State<'_, ProfileManager>,
    cred_state: State<'_, CredentialStore>,
    profile_id: String,
    password: Option<String>,
    passphrase: Option<String>,
    ask_answers: Option<std::collections::HashMap<String, String>>,
    write_ssh_config: bool,
) -> Result<crate::key_setup::KeySetupReport, String> {
    let profiles = profile_state.load_all().map_err(|e| e.to_string())?;
    let mut profile = profiles
        .into_iter()
        .find(|p| p.id == profile_id)
        .ok_or_else(|| format!("Perfil {} no encontrado", profile_id))?;
    credentials::substitute_connection_fields(&mut profile, &cred_state);
    // El asistente conecta directo: con un bastión (de texto o de perfil) iría
    // a la dirección privada del destino sin pasar por él.
    if crate::ssh_transport::jump_spec(&profile).is_some()
        || crate::jump_route::profile_jump_id(&profile).is_some()
    {
        return Err(
            "Los perfiles con ProxyJump todavía no soportan el asistente de acceso con clave"
                .to_string(),
        );
    }
    let resolved_password = resolve_profile_password(&profile, &cred_state, password, ask_answers)?;

    let (tx, rx) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let result = match tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
        {
            Ok(rt) => rt.block_on(crate::key_setup::setup_key_access(
                &profile,
                resolved_password.as_deref(),
                passphrase.as_deref(),
                write_ssh_config,
            )),
            Err(e) => Err(format!("No se pudo crear runtime tokio: {e}")),
        };
        let _ = tx.send(result);
    });
    rx.await
        .map_err(|e| format!("El asistente de clave no respondió: {e}"))?
}

/// Comando **async**: la prueba corre en su hilo con runtime propio y aquí solo
/// se espera el resultado por un oneshot. La versión síncrona original hacía
/// `rx.recv()` bloqueante en el hilo principal de Tauri y congelaba toda la
/// ventana hasta ~30 s contra un host filtrado.
// Frontera IPC: argumentos dictados por el `invoke` del frontend (ver
// `ssh_connect`).
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn ssh_test_connection(
    cred_state: State<'_, CredentialStore>,
    profile_state: State<'_, ProfileManager>,
    jump_pool: State<'_, JumpPool>,
    app_handle: AppHandle,
    mut profile: ConnectionProfile,
    password: Option<String>,
    passphrase: Option<String>,
    test_id: String,
    ask_answers: Option<std::collections::HashMap<String, String>>,
    // Ruta de saltos (ver `ssh_connect`). La prueba sale por ella y reutiliza
    // la conexión con los saltos si ya está en el pool.
    jumps: Option<Vec<JumpRequest>>,
) -> Result<(), String> {
    credentials::substitute_connection_fields(&mut profile, &cred_state);
    let resolved_password = resolve_profile_password(&profile, &cred_state, password, ask_answers)?;
    let profiles = profile_state.load_all().map_err(|e| e.to_string())?;
    let routing = app_routing(
        &profiles,
        &profile,
        resolved_password.as_deref(),
        passphrase.as_deref(),
        jumps.as_deref(),
        &cred_state,
        &jump_pool,
    )
    .map_err(|e| e.message)?;
    let (tx, rx) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let result = match tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
        {
            Ok(rt) => rt.block_on(crate::ssh_manager::test_connection(
                test_id,
                profile,
                resolved_password,
                passphrase,
                routing,
                app_handle,
            )),
            Err(e) => Err(format!("No se pudo crear runtime tokio: {e}")),
        };
        let _ = tx.send(result);
    });
    rx.await
        .map_err(|e| format!("La prueba de conexión no respondió: {e}"))?
}

// ─── Salto activo y pool de saltos ───────────────────────────────────────────

/// «Probar el salto»: conecta la cadena de `jumps` (reutilizando la del pool si
/// está viva) y abre un túnel de prueba desde el último salto para saber si su
/// servidor deja abrir túneles (`AllowTcpForwarding`). Un fallo de conexión no
/// es un error del comando: vuelve en el informe (`ok: false`), con el texto
/// para el usuario. Sí lo es una ruta imposible (perfil borrado, bucle…).
#[tauri::command]
pub async fn jump_probe(
    profile_state: State<'_, ProfileManager>,
    cred_state: State<'_, CredentialStore>,
    jump_pool: State<'_, JumpPool>,
    jumps: Vec<JumpRequest>,
) -> Result<crate::jump_route::JumpProbeReport, IpcError> {
    let profiles = profile_state.load_all()?;
    let route = crate::jump_route::app_jump_route(&profiles, &jumps, &cred_state)?;
    if route.is_empty() {
        return Err(IpcError::new(
            IpcErrorKind::NotFound,
            "No hay ningún salto que probar.",
        ));
    }
    let pool = jump_pool.inner().clone();
    // Hilo propio con su runtime, como la prueba de conexión: la autenticación
    // (y sus preguntas) no tiene por qué ser `Send`.
    let (tx, rx) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let report = match tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
        {
            Ok(rt) => Ok(rt.block_on(crate::ssh_transport::probe_route(
                &route,
                Some(&pool),
                &crate::ssh_transport::default_host_key_check,
            ))),
            Err(e) => Err(format!("No se pudo crear runtime tokio: {e}")),
        };
        let _ = tx.send(report);
    });
    rx.await
        .map_err(|e| IpcError::classify(format!("La prueba del salto no respondió: {e}")))?
        .map_err(IpcError::classify)
}

/// ¿Hay en el pool una conexión viva para exactamente esta secuencia de
/// perfiles-salto (con sus saltos de texto)? La interfaz se ahorra pedir
/// contraseñas que no van a hacer falta. Una ruta imposible es `false`.
#[tauri::command]
pub fn jump_pool_ready(
    profile_state: State<'_, ProfileManager>,
    cred_state: State<'_, CredentialStore>,
    jump_pool: State<'_, JumpPool>,
    profile_ids: Vec<String>,
) -> bool {
    let Ok(profiles) = profile_state.load_all() else {
        return false;
    };
    match crate::jump_route::pool_key_for(&profiles, &profile_ids, &cred_state) {
        Ok(key) => jump_pool.ready(&key),
        Err(_) => false,
    }
}

/// Ajustes del salto (compartir conexión, segundos sin uso, salto activo). La
/// interfaz los manda al arrancar y cada vez que cambian; se quedan en memoria
/// para el pool y se vuelcan a `jump-settings.json` para que la CLI vea el salto
/// activo.
#[tauri::command]
pub fn jump_settings_set(
    jump_pool: State<'_, JumpPool>,
    data_dir: State<'_, DataDir>,
    settings: crate::jump_pool::JumpSettings,
) -> Result<(), String> {
    jump_pool.set_settings(settings.clone());
    crate::jump_pool::save_settings(&data_dir.0, &settings)
        .map(|_| ())
        .map_err(|e| format!("No se pudieron guardar los ajustes del salto: {e}"))
}

/// Resuelve la contraseña efectiva de un perfil según su `password_source`,
/// con precedencia conforme al contrato del motor de credenciales:
///
/// - `Keepass` (o, por compatibilidad, `keepass_entry_uuid` no vacío aunque el
///   `password_source` no se haya migrado todavía): resuelve la propiedad
///   configurada de la entrada KeePass (requiere DB desbloqueada).
/// - `Master`: lee el valor de la credencial maestra (`master:<id>`) del
///   keyring a través del catálogo. Error claro si no existe o no tiene valor.
/// - `Own` (por defecto): pasa la contraseña recibida del frontend por el motor
///   de sustitución, de modo que marcadores como `${var:}`, `${secret:}`,
///   `${master:}` o `${ask:}` (Fase 5) se resuelvan antes de autenticar.
///
/// `ask_answers` contiene las respuestas a los `${ask:}` que el frontend pidió
/// al usuario (clave = etiqueta); es `None`/vacío para perfiles sin `${ask:}`.
pub(crate) fn resolve_profile_password(
    profile: &ConnectionProfile,
    store: &CredentialStore,
    password: Option<String>,
    ask_answers: Option<std::collections::HashMap<String, String>>,
) -> Result<Option<String>, String> {
    use crate::profiles::PasswordSource;

    // Compatibilidad: un perfil con `keepass_entry_uuid` no vacío se trata como
    // KeePass aunque su `password_source` aún no se haya migrado a `Keepass`.
    let has_keepass = profile
        .keepass_entry_uuid
        .as_deref()
        .is_some_and(|s| !s.is_empty());

    match profile.password_source {
        PasswordSource::Keepass => resolve_password_from_keepass(profile),
        PasswordSource::Master => {
            let id = profile
                .master_credential_id
                .as_deref()
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "El perfil no referencia ninguna credencial maestra".to_string())?;
            let catalog = store.load_all().map_err(|e| e.to_string())?;
            let Some(cred) = catalog
                .iter()
                .find(|c| c.id == id && c.kind == CredentialKind::Master)
            else {
                return Err("Credencial maestra no encontrada".to_string());
            };
            match credentials::resolve_master(&catalog, &cred.name) {
                Some(value) => Ok(Some(value)),
                None => Err("Credencial maestra no encontrada".to_string()),
            }
        }
        PasswordSource::Own if has_keepass => resolve_password_from_keepass(profile),
        // La contraseña propia pasa por el motor de sustitución: así soporta
        // `${var:}`/`${secret:}`/`${master:}`/`${ask:}`. Si no hay marcadores el
        // texto se devuelve tal cual (el motor es de una sola pasada).
        PasswordSource::Own => match password {
            Some(pw) if pw.contains("${") => {
                let catalog = store.load_all().map_err(|e| e.to_string())?;
                let ctx = crate::subst::SubstContext::from_profile(profile);
                let resolver = credentials::CredentialResolver::with_ask_answers(
                    ctx,
                    catalog,
                    ask_answers.unwrap_or_default(),
                );
                Ok(Some(crate::subst::substitute(&pw, &resolver)))
            }
            other => Ok(other),
        },
    }
}

/// Ruta de saltos de una conexión de la app y el pool donde compartirlos.
/// `target` llega ya preparado (identidad, overrides y `${var:}` aplicados);
/// sus secretos valen para su bastión de texto. `jumps: None` = la ruta propia
/// del perfil (`proxy_jump_profile_id`), sin salto activo.
pub(crate) fn app_routing(
    profiles: &[ConnectionProfile],
    target: &ConnectionProfile,
    password: Option<&str>,
    passphrase: Option<&str>,
    jumps: Option<&[JumpRequest]>,
    store: &CredentialStore,
    pool: &JumpPool,
) -> Result<Routing, IpcError> {
    let route = crate::jump_route::app_route(
        profiles,
        target,
        crate::jump_route::HopSecrets {
            password: password.map(str::to_string),
            passphrase: passphrase.map(str::to_string),
            unavailable: None,
        },
        jumps,
        store,
    )?;
    let pool = (!route.is_empty()).then(|| pool.clone());
    Ok(Routing { route, pool })
}

/// Resuelve la contraseña desde la entrada KeePass referenciada por el perfil.
/// Requiere `keepass_entry_uuid` no vacío y la DB desbloqueada.
fn resolve_password_from_keepass(profile: &ConnectionProfile) -> Result<Option<String>, String> {
    let entry_uuid = profile
        .keepass_entry_uuid
        .as_deref()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "El perfil no referencia ninguna entrada KeePass".to_string())?;
    if !keepass_manager::status().unlocked {
        return Err("KeePass está bloqueada; desbloquéala en Preferencias".to_string());
    }
    let property = profile
        .keepass_property
        .as_deref()
        .and_then(keepass_manager::EntryProperty::from_str)
        .unwrap_or(keepass_manager::EntryProperty::Password);
    match keepass_manager::get_property(entry_uuid, property).map_err(|e| e.to_string())? {
        Some(pw) => Ok(Some(pw)),
        None => Err(format!("Entrada KeePass {} no encontrada", entry_uuid)),
    }
}

/// Aplica una identidad adicional (`ProfileCredential`) sobre una copia del
/// perfil: sobrescribe usuario y parámetros de autenticación para que el resto
/// del flujo (sustitución, resolución de contraseña, conexión) use esa
/// identidad en vez de la principal. Si el id no existe, devuelve error.
pub(crate) fn apply_credential(profile: &mut ConnectionProfile, credential_id: &str) -> Result<(), String> {
    let cred = profile
        .extra_credentials
        .iter()
        .find(|c| c.id == credential_id)
        .cloned()
        .ok_or_else(|| format!("Identidad {credential_id} no encontrada en el perfil"))?;
    profile.username = cred.username;
    profile.auth_type = cred.auth_type;
    profile.key_path = cred.key_path;
    profile.password_source = cred.password_source;
    profile.master_credential_id = cred.master_credential_id;
    // La identidad extra no usa la entrada KeePass de la principal…
    profile.keepass_entry_uuid = None;
    // …ni su semilla TOTP, que es de la cuenta principal.
    profile.totp_keepass = false;
    Ok(())
}

/// Cierra una sesión SSH activa
#[tauri::command]
pub fn ssh_disconnect(ssh_state: State<SshManager>, session_id: String) -> Result<(), String> {
    ssh_state.disconnect(&session_id).map_err(|e| e.to_string())
}

/// Abre una shell adicional sobre la conexión SSH ya autenticada de
/// `parent_session_id` («Nueva pestaña en esta conexión»): sin handshake, sin
/// segunda autenticación ni MFA. La nueva shell vive como sesión lógica con su
/// propio `session_id`: entrada, resize, cierre y eventos (`ssh-connected` /
/// `ssh-closed`) funcionan igual que en una sesión normal.
#[tauri::command]
pub async fn ssh_open_shell(
    ssh_state: State<'_, SshManager>,
    on_data: Channel<Response>,
    parent_session_id: String,
    session_id: Option<String>,
    cols: Option<u32>,
    rows: Option<u32>,
) -> Result<String, String> {
    let session_id = session_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    ssh_state
        .open_shell(
            &parent_session_id,
            session_id.clone(),
            on_data,
            cols.unwrap_or(80),
            rows.unwrap_or(24),
        )
        .await?;
    Ok(session_id)
}

// ─── Modo control de tmux (F2.2) ─────────────────────────────────────────────
// Todos operan sobre el sessionId de la CONEXIÓN que habla el modo control.
// INVARIANTE: la entrada de teclado va SIEMPRE como `send-keys -H` (jamás
// bytes crudos al canal); los comandos los compone el backend (`tmux::bridge`)
// con ids numéricos y quoting saneado — el frontend nunca concatena tmux.

/// Vincula el caudal binario de una pane tmux (sesión lógica) a su conexión.
#[tauri::command]
pub async fn tmux_bind_pane(
    ssh_state: State<'_, SshManager>,
    on_data: Channel<Response>,
    session_id: String,
    pane_session_id: String,
) -> Result<(), String> {
    ssh_state
        .tmux_bind_pane(&session_id, pane_session_id, on_data)
        .await
}

/// Teclado hacia una pane (coalescido por frame en el frontend).
#[tauri::command]
pub async fn tmux_send_keys(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    pane: u64,
    data: Vec<u8>,
) -> Result<(), String> {
    ssh_state
        .tmux_command(&session_id, tmux_cmds::cmd_send_keys(pane, &data), false)
        .await
        .map(|_| ())
}

/// Divide una pane (h = lado a lado).
#[tauri::command]
pub async fn tmux_split_pane(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    pane: u64,
    horizontal: bool,
) -> Result<(), String> {
    ssh_state
        .tmux_command(&session_id, tmux_cmds::cmd_split_pane(pane, horizontal), true)
        .await
        .map(|_| ())
}

/// Cierra una pane (mata su proceso en el servidor).
#[tauri::command]
pub async fn tmux_kill_pane(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    pane: u64,
) -> Result<(), String> {
    ssh_state
        .tmux_command(&session_id, tmux_cmds::cmd_kill_pane(pane), true)
        .await
        .map(|_| ())
}

/// Nueva ventana tmux (pestaña nueva).
#[tauri::command]
pub async fn tmux_new_window(
    ssh_state: State<'_, SshManager>,
    session_id: String,
) -> Result<(), String> {
    ssh_state
        .tmux_command(&session_id, tmux_cmds::cmd_new_window(), true)
        .await
        .map(|_| ())
}

/// Cierra una ventana tmux entera (mata sus procesos en el servidor).
#[tauri::command]
pub async fn tmux_kill_window(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    window: u64,
) -> Result<(), String> {
    ssh_state
        .tmux_command(&session_id, tmux_cmds::cmd_kill_window(window), true)
        .await
        .map(|_| ())
}

/// Renombra una ventana tmux (el quoting lo sanea el backend).
#[tauri::command]
pub async fn tmux_rename_window(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    window: u64,
    name: String,
) -> Result<(), String> {
    ssh_state
        .tmux_command(&session_id, tmux_cmds::cmd_rename_window(window, &name), true)
        .await
        .map(|_| ())
}

/// Redimensiona una pane a un tamaño absoluto en celdas.
#[tauri::command]
pub async fn tmux_resize_pane(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    pane: u64,
    cols: u32,
    rows: u32,
) -> Result<(), String> {
    ssh_state
        .tmux_command(&session_id, tmux_cmds::cmd_resize_pane(pane, cols, rows), true)
        .await
        .map(|_| ())
}

/// Declara el tamaño del cliente (F4.3): tmux no hará ventanas mayores.
#[tauri::command]
pub async fn tmux_set_client_size(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    cols: u32,
    rows: u32,
) -> Result<(), String> {
    ssh_state
        .tmux_command(&session_id, tmux_cmds::cmd_set_client_size(cols, rows), true)
        .await
        .map(|_| ())
}

/// Scrollback de una pane para el reenganche (F5.1).
#[tauri::command]
pub async fn tmux_capture_pane(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    pane: u64,
    lines: u32,
) -> Result<String, String> {
    ssh_state
        .tmux_command(&session_id, tmux_cmds::cmd_capture_pane(pane, lines.min(50_000)), true)
        .await
        .map(|out| out.unwrap_or_default())
}

/// Escape hatch: un comando tmux tecleado por el usuario (F2.2). Se valida
/// solo que sea UNA línea; el resto lo juzga tmux y su %error vuelve como Err.
#[tauri::command]
pub async fn tmux_command(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    command: String,
) -> Result<String, String> {
    ssh_state
        .tmux_command(&session_id, command, true)
        .await
        .map(|out| out.unwrap_or_default())
}

/// Resuelve la contraseña almacenada del perfil (KeePass o keyring).
/// No interroga al usuario; devuelve `Ok(None)` si no hay ninguna guardada.
/// Usado por el atajo "pegar contraseña" (Ctrl+Alt+P).
#[tauri::command]
pub fn get_profile_password(
    profile_state: State<'_, ProfileManager>,
    cred_state: State<'_, CredentialStore>,
    profile_id: String,
    // Identidad adicional cuya contraseña se quiere pegar. `None` = principal.
    credential_id: Option<String>,
) -> Result<Option<String>, String> {
    let profiles = profile_state.load_all().map_err(|e| e.to_string())?;
    let mut profile = profiles
        .into_iter()
        .find(|p| p.id == profile_id)
        .ok_or_else(|| format!("Perfil {} no encontrado", profile_id))?;

    if let Some(cid) = credential_id.as_deref() {
        apply_credential(&mut profile, cid)?;
    }

    // 1) KeePass o credencial maestra → reutilizamos la resolución unificada.
    if uses_external_secret(&profile) {
        return resolve_profile_password(&profile, &cred_state, None, None);
    }

    // 2) keyring (si el usuario guardó la contraseña al crear el perfil)
    stored_own_password(&profile_id, credential_id.as_deref())
}

/// El perfil (con la identidad ya aplicada) toma la contraseña de KeePass o de
/// una credencial maestra, no del keyring propio del perfil.
fn uses_external_secret(profile: &ConnectionProfile) -> bool {
    let has_keepass = profile
        .keepass_entry_uuid
        .as_deref()
        .is_some_and(|s| !s.is_empty());
    matches!(
        profile.password_source,
        PasswordSource::Keepass | PasswordSource::Master
    ) || has_keepass
}

/// Contraseña propia guardada en el keyring. La principal usa
/// `password:<id>`; cada identidad extra usa `password:<id>:<cred_id>`.
fn stored_own_password(
    profile_id: &str,
    credential_id: Option<&str>,
) -> Result<Option<String>, String> {
    let keyring_key = match credential_id {
        Some(cid) => format!("password:{profile_id}:{cid}"),
        None => format!("password:{profile_id}"),
    };
    let entry = keyring::Entry::new(keyring_scope::SERVICE, &keyring_key).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(p) => Ok(Some(p)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// Contraseña de una conexión resuelta **entera en el backend** a partir del
/// perfil: KeePass, credencial maestra o keyring propio, y después el motor de
/// sustitución (`${master:}`, `${secret:}`…). El frontend no la ve nunca.
///
/// `prompted` es la que el usuario acaba de teclear en el diálogo cuando no
/// había ninguna guardada; manda sobre el keyring. `Ok(None)` = no hay ninguna
/// y hay que pedirla. Se devuelve en `Zeroizing` para borrarla al soltarla.
#[cfg_attr(not(feature = "embedded-rdp"), allow(dead_code))]
pub(crate) fn resolve_connection_secret(
    profile: &ConnectionProfile,
    profile_id: &str,
    credential_id: Option<&str>,
    store: &CredentialStore,
    prompted: Option<String>,
) -> Result<Option<Zeroizing<String>>, String> {
    let resolved = if uses_external_secret(profile) {
        resolve_profile_password(profile, store, None, None)?
    } else {
        let own = match prompted.filter(|p| !p.is_empty()) {
            Some(p) => Some(p),
            None => stored_own_password(profile_id, credential_id)?,
        };
        match own {
            Some(pw) => resolve_profile_password(profile, store, Some(pw), None)?,
            None => None,
        }
    };
    Ok(resolved.filter(|p| !p.is_empty()).map(Zeroizing::new))
}

/// Envía bytes de entrada del usuario al servidor SSH.
/// `data` es un array de bytes (Vec<u8>) serializado como array JSON de números.
#[tauri::command]
pub fn ssh_send_input(
    ssh_state: State<SshManager>,
    session_id: String,
    data: Vec<u8>,
) -> Result<(), String> {
    ssh_state
        .send_input(&session_id, data)
        .map_err(|e| e.to_string())
}

/// Notifica al servidor SSH del nuevo tamaño del terminal (columnas × filas)
#[tauri::command]
pub fn ssh_resize(
    ssh_state: State<SshManager>,
    session_id: String,
    cols: u32,
    rows: u32,
) -> Result<(), String> {
    ssh_state
        .resize(&session_id, cols, rows)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ssh_start_tunnel(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    config: SshTunnelConfig,
) -> Result<SshTunnelInfo, String> {
    ssh_state.start_tunnel(&session_id, config).await
}

#[tauri::command]
pub async fn ssh_stop_tunnel(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    tunnel_id: String,
) -> Result<(), String> {
    ssh_state.stop_tunnel(&session_id, tunnel_id).await
}

/// Activa/desactiva en vivo el keepalive de una sesión SSH. `secs` es el
/// intervalo en segundos; `None` o `0` lo desactiva. Efecto inmediato sobre la
/// sesión en curso (se conserva a través de reconexiones automáticas).
#[tauri::command]
pub fn ssh_set_keepalive(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    secs: Option<u32>,
) -> Result<(), String> {
    ssh_state
        .set_keep_alive(&session_id, secs)
        .map_err(|e| e.to_string())
}

/// Activa/desactiva el monitor de recursos de una sesión SSH. `secs` es el
/// intervalo de muestreo en segundos; `None` o `0` lo desactiva. Efecto inmediato
/// (se conserva a través de reconexiones automáticas). Con él activo, la sesión
/// emite `ssh-metrics-{sessionId}` cada `secs` segundos.
#[tauri::command]
pub fn ssh_set_metrics(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    secs: Option<u32>,
) -> Result<(), String> {
    ssh_state
        .set_metrics(&session_id, secs)
        .map_err(|e| e.to_string())
}

/// Envía SIGTERM (o SIGKILL con `force = true`) a un proceso del servidor de una
/// sesión SSH, desde la tabla de procesos del monitor de recursos. El veredicto
/// es el del servidor: el estado de salida del `kill` remoto (falla si el
/// proceso no existe o el usuario no tiene permiso sobre él).
#[tauri::command]
pub async fn ssh_kill_process(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    pid: u32,
    force: bool,
) -> Result<(), String> {
    ssh_state.kill_process(&session_id, pid, force).await
}

/// Acción sobre ficheros remotos que SFTP no sabe hacer (SHA-256, comprimir,
/// extraer, cambiar propietario), por un `exec` sobre la sesión SSH del panel
/// de archivos. La orden se compone en `remote_file_ops`: el renderer solo manda
/// la operación y las rutas. `elevated` = el panel está en modo sudo.
#[tauri::command]
pub async fn ssh_file_op(
    ssh_state: State<'_, SshManager>,
    session_id: String,
    op: crate::remote_file_ops::RemoteFileOp,
    elevated: bool,
) -> Result<crate::remote_file_ops::RemoteFileOpResult, String> {
    ssh_state.file_op(&session_id, op, elevated).await
}

// ─── Comandos RDP ────────────────────────────────────────────────────────────

/// Lanza el cliente RDP nativo y devuelve el session_id.
/// El backend emitirá `rdp-closed-{id}` cuando el proceso externo termine.
// Frontera IPC: los argumentos de este comando los dicta el `invoke` del
// frontend, no una decisión de diseño interna. Agruparlos en un struct
// obligaría a cambiar la forma del payload en `main.js` —y un fallo ahí no lo
// caza el compilador, sino el usuario al conectar—. Cuando se trocee
// `commands.rs` por dominios (tarea del backlog) entrarán los structs de args.
//
// `async` desde la ruta de saltos: con un salto, conectar con él (y quizá
// preguntar su host key o su contraseña) lleva tiempo y no puede hacerse en el
// hilo principal, que es el que atiende las respuestas a esas preguntas.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn rdp_connect(
    rdp_state: State<'_, RdpManager>,
    profile_state: State<'_, ProfileManager>,
    cred_state: State<'_, CredentialStore>,
    jump_pool: State<'_, JumpPool>,
    forwards: State<'_, ForwardRegistry>,
    app_handle: AppHandle,
    profile_id: String,
    password: Option<String>,
    ask_answers: Option<std::collections::HashMap<String, String>>,
    credential_id: Option<String>,
    // Modo de pantalla ya resuelto por el frontend (ajuste del perfil sobre la
    // preferencia global). Ausente = el modo por defecto.
    display: Option<String>,
    // El frontend preasigna el `session_id` para registrar el listener de cierre
    // (`rdp-closed-{id}`) antes de lanzar el proceso y no perder un cierre
    // inmediato.
    session_id: String,
    // Ruta de saltos (ver `ssh_connect`): con saltos, el cliente RDP se lanza
    // contra un reenvío local que llega al servidor por ellos.
    jumps: Option<Vec<JumpRequest>>,
    // Cambios puntuales (ver `ssh_connect`); en la práctica `proxy_jump: ""`
    // de «Sin saltos», que quita también el bastión de texto del perfil.
    overrides: Option<ConnectOverrides>,
) -> Result<String, String> {
    let profiles = profile_state.load_all().map_err(|e| e.to_string())?;
    let mut profile = profiles
        .iter()
        .find(|p| p.id == profile_id)
        .cloned()
        .ok_or_else(|| format!("Perfil {} no encontrado", profile_id))?;
    if let Some(cid) = credential_id.as_deref() {
        apply_credential(&mut profile, cid)?;
    }
    if let Some(ov) = overrides.as_ref() {
        apply_connect_overrides(&mut profile, ov);
    }
    credentials::substitute_connection_fields(&mut profile, &cred_state);

    let password = resolve_profile_password(&profile, &cred_state, password, ask_answers)?;
    let forward = external_forward(
        "RDP",
        &profiles,
        &profile,
        password.as_deref(),
        jumps.as_deref(),
        &cred_state,
        &jump_pool,
        &forwards,
    )
    .await?;

    rdp_state.launch(
        crate::rdp_manager::RdpTarget {
            session_id: session_id.clone(),
            profile_id,
            host: &profile.host,
            port: profile.port,
            username: &profile.username,
            domain: profile.domain.as_deref(),
            password: password.as_deref(),
            // El ajuste del perfil manda; si no trae ninguno vale lo que haya
            // resuelto el frontend con la preferencia global.
            display: crate::rdp_manager::RdpDisplay::parse(
                profile
                    .rdp_display
                    .as_deref()
                    .filter(|v| !v.trim().is_empty())
                    .or(display.as_deref()),
            ),
            forward,
        },
        app_handle,
    )?;

    Ok(session_id)
}

/// Reenvío local de un cliente externo (RDP, VNC, Telnet) por su ruta de
/// saltos, o `None` si va directo. Conecta la cadena antes de volver, así que
/// sus errores (host key, contraseña, túneles prohibidos) llegan aquí.
// Los argumentos son los de los tres comandos que lo llaman; agruparlos sería
// otro struct de ida y vuelta para una función privada.
#[allow(clippy::too_many_arguments)]
pub(crate) async fn external_forward(
    kind: &str,
    profiles: &[ConnectionProfile],
    profile: &ConnectionProfile,
    password: Option<&str>,
    jumps: Option<&[JumpRequest]>,
    store: &CredentialStore,
    pool: &JumpPool,
    forwards: &ForwardRegistry,
) -> Result<Option<crate::jump_forward::LocalForward>, String> {
    if let Some(message) = text_bastion_without_password(kind, profile, password) {
        return Err(message);
    }
    let routing = app_routing(profiles, profile, password, None, jumps, store, pool)
        .map_err(|e| e.message)?;
    if routing.route.is_empty() {
        return Ok(None);
    }
    crate::jump_forward::open_forward_detached(
        forwards.clone(),
        routing,
        profile.host.clone(),
        profile.port,
    )
    .await
    .map(Some)
}

/// Un bastión de texto (`proxy_jump`) entra con las credenciales del perfil que
/// lo declara. En una conexión VNC o Telnet (o un RDP sin contraseña guardada)
/// no hay contraseña que darle: mejor decirlo antes de conectar que dejar que
/// el salto falle con un «Se requiere contraseña» que no explica nada.
fn text_bastion_without_password(
    kind: &str,
    profile: &ConnectionProfile,
    password: Option<&str>,
) -> Option<String> {
    let spec = crate::ssh_transport::jump_spec(profile)?;
    let applies = crate::jump_route::profile_jump_id(profile).is_none()
        && profile.auth_type == AuthType::Password
        && password.is_none_or(str::is_empty);
    applies.then(|| {
        format!(
            "El bastión {spec} de esta conexión {kind} entra con sus credenciales, y no tiene \
             contraseña que darle: guarda el bastión como conexión SSH y elígelo como salto."
        )
    })
}

/// Termina el proceso RDP asociado a la sesión
#[tauri::command]
pub fn rdp_disconnect(rdp_state: State<'_, RdpManager>, session_id: String) -> Result<(), String> {
    rdp_state.disconnect(&session_id)
}

/// Olvida el certificado que el cliente RDP recordaba para `host:puerto`, de
/// modo que la siguiente conexión lo vuelva a aprender (TOFU).
///
/// Lo llama el frontend **solo** después de que el usuario haya visto las dos
/// huellas en el diálogo de certificado cambiado y haya aceptado el cambio: es
/// el equivalente de reemplazar la entrada de `known_hosts` cuando una host key
/// SSH cambia. Devuelve `false` si no había nada guardado (el cliente ya no
/// recordaba ese host, o lo guarda en un sitio que no conocemos).
#[tauri::command]
pub fn rdp_forget_cert(host: String, port: u16) -> Result<bool, String> {
    crate::rdp_certs::forget(&host, port)
}

// ─── Comandos VNC ────────────────────────────────────────────────────────────

/// Lanza el visor VNC externo del sistema y devuelve el session_id.
/// El backend emitirá `vnc-closed-{id}` cuando el proceso externo termine.
// `async` por la ruta de saltos, como `rdp_connect`.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn vnc_connect(
    vnc_state: State<'_, VncManager>,
    profile_state: State<'_, ProfileManager>,
    cred_state: State<'_, CredentialStore>,
    jump_pool: State<'_, JumpPool>,
    forwards: State<'_, ForwardRegistry>,
    app_handle: AppHandle,
    profile_id: String,
    credential_id: Option<String>,
    // Preasignado por el frontend (ver `rdp_connect`).
    session_id: String,
    // Ruta de saltos y cambios puntuales (ver `rdp_connect`).
    jumps: Option<Vec<JumpRequest>>,
    overrides: Option<ConnectOverrides>,
) -> Result<String, String> {
    let profiles = profile_state.load_all().map_err(|e| e.to_string())?;
    let mut profile = profiles
        .iter()
        .find(|p| p.id == profile_id)
        .cloned()
        .ok_or_else(|| format!("Perfil {} no encontrado", profile_id))?;
    if let Some(cid) = credential_id.as_deref() {
        apply_credential(&mut profile, cid)?;
    }
    if let Some(ov) = overrides.as_ref() {
        apply_connect_overrides(&mut profile, ov);
    }
    credentials::substitute_connection_fields(&mut profile, &cred_state);
    let forward = external_forward(
        "VNC",
        &profiles,
        &profile,
        None,
        jumps.as_deref(),
        &cred_state,
        &jump_pool,
        &forwards,
    )
    .await?;

    vnc_state.launch(
        session_id.clone(),
        profile_id,
        &profile.host,
        profile.port,
        app_handle,
        forward,
    )?;
    Ok(session_id)
}

/// Termina el proceso VNC asociado a la sesión
#[tauri::command]
pub fn vnc_disconnect(vnc_state: State<'_, VncManager>, session_id: String) -> Result<(), String> {
    vnc_state.disconnect(&session_id)
}

// ─── Comandos Telnet ─────────────────────────────────────────────────────────

/// Lanza el cliente Telnet externo (en un emulador de terminal) y devuelve el
/// session_id. El backend emitirá `telnet-closed-{id}` al terminar el proceso.
// `async` por la ruta de saltos, como `rdp_connect`.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn telnet_connect(
    telnet_state: State<'_, TelnetManager>,
    profile_state: State<'_, ProfileManager>,
    cred_state: State<'_, CredentialStore>,
    jump_pool: State<'_, JumpPool>,
    forwards: State<'_, ForwardRegistry>,
    app_handle: AppHandle,
    profile_id: String,
    credential_id: Option<String>,
    // Preasignado por el frontend (ver `rdp_connect`).
    session_id: String,
    // Ruta de saltos y cambios puntuales (ver `rdp_connect`).
    jumps: Option<Vec<JumpRequest>>,
    overrides: Option<ConnectOverrides>,
) -> Result<String, String> {
    let profiles = profile_state.load_all().map_err(|e| e.to_string())?;
    let mut profile = profiles
        .iter()
        .find(|p| p.id == profile_id)
        .cloned()
        .ok_or_else(|| format!("Perfil {} no encontrado", profile_id))?;
    if let Some(cid) = credential_id.as_deref() {
        apply_credential(&mut profile, cid)?;
    }
    if let Some(ov) = overrides.as_ref() {
        apply_connect_overrides(&mut profile, ov);
    }
    credentials::substitute_connection_fields(&mut profile, &cred_state);
    let forward = external_forward(
        "Telnet",
        &profiles,
        &profile,
        None,
        jumps.as_deref(),
        &cred_state,
        &jump_pool,
        &forwards,
    )
    .await?;

    telnet_state.launch(
        session_id.clone(),
        profile_id,
        &profile.host,
        profile.port,
        app_handle,
        forward,
    )?;
    Ok(session_id)
}

/// Termina el proceso Telnet asociado a la sesión
#[tauri::command]
pub fn telnet_disconnect(
    telnet_state: State<'_, TelnetManager>,
    session_id: String,
) -> Result<(), String> {
    telnet_state.disconnect(&session_id)
}

// ─── Comandos de shell local ──────────────────────────────────────────────────

/// Abre una sesión de shell local con PTY.
/// Devuelve el session_id. Los bytes del shell llegan por `on_data` (Channel
/// binario) y el fin del proceso por el evento `shell-closed-{id}`. Con
/// `opts.shell_integration` el shell arranca con las marcas OSC 133 / OSC 7
/// (bash y zsh), con sus ficheros de inicio en el directorio de datos.
#[tauri::command]
pub fn local_shell_open(
    shell_state: State<'_, LocalShellManager>,
    data_dir: State<'_, DataDir>,
    app_handle: AppHandle,
    on_data: Channel<Response>,
    session_id: String,
    opts: LocalShellOptions,
) -> Result<(), String> {
    let integration_dir = opts.shell_integration.then(|| data_dir.0.clone());
    shell_state.open(session_id, app_handle, on_data, opts, integration_dir)
}

/// Envía bytes al stdin del shell local
#[tauri::command]
pub fn local_shell_send_input(
    shell_state: State<'_, LocalShellManager>,
    session_id: String,
    data: Vec<u8>,
) -> Result<(), String> {
    shell_state.send_input(&session_id, data)
}

/// Notifica al PTY del nuevo tamaño del terminal
#[tauri::command]
pub fn local_shell_resize(
    shell_state: State<'_, LocalShellManager>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    shell_state.resize(&session_id, cols, rows)
}

/// Cierra la sesión de shell local y termina el proceso
#[tauri::command]
pub fn local_shell_close(
    shell_state: State<'_, LocalShellManager>,
    session_id: String,
) -> Result<(), String> {
    shell_state.close(&session_id)
}

/// Comprueba si el shell local de la sesión tiene procesos hijos activos
/// (p. ej. `vim`, `top`, una compilación en curso).
/// Devuelve `true` si hay al menos un hijo vivo; `false` si la consola está
/// idle o si no se puede determinar (Windows o `pgrep` no disponible).
#[tauri::command]
pub fn local_shell_has_job(shell_state: State<'_, LocalShellManager>, session_id: String) -> bool {
    shell_state.has_running_job(&session_id)
}

/// Lo que la barra inferior de la consola local enseña de este equipo.
#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalMachineInfo {
    pub user: Option<String>,
    pub host: Option<String>,
    /// ¿Sabe muestrear este equipo el monitor de recursos? Solo Linux, como el
    /// monitor remoto: lee `/proc`.
    pub metrics: bool,
}

/// Usuario, nombre del equipo y si hay monitor de recursos local. Sin
/// argumentos y sin ejecutar nada (`getpwuid_r`/`gethostname`).
#[tauri::command]
pub fn local_machine_info() -> LocalMachineInfo {
    LocalMachineInfo {
        user: crate::local_user::local_username(),
        host: crate::local_user::local_hostname(),
        metrics: cfg!(target_os = "linux"),
    }
}

/// Una muestra del monitor de recursos de este equipo para la consola local
/// `session_id`, con la misma forma que el evento `ssh-metrics-*` (`Metrics`).
/// La pide el frontend con su temporizador, una a la vez; `fresh` descarta la
/// muestra previa (al encender el monitor). Solo para una consola viva, y el
/// comando que corre es fijo: del renderer no llega nada más que el id. Async
/// con `spawn_blocking`: lanza un proceso y no puede ocupar el hilo principal.
#[tauri::command]
pub async fn local_metrics_sample(
    app_handle: AppHandle,
    session_id: String,
    fresh: bool,
) -> Result<crate::metrics::Metrics, String> {
    #[cfg(target_os = "linux")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            app_handle
                .state::<LocalShellManager>()
                .sample_metrics(&session_id, fresh)
        })
        .await
        .map_err(|e| format!("local_metrics_sample: {e}"))?
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (app_handle, session_id, fresh);
        Err("El monitor de recursos local solo está disponible en Linux".into())
    }
}

// ─── Comandos SFTP ────────────────────────────────────────────────────────────

/// Abre una sesión SFTP paralela a la SSH para transferencia de ficheros.
/// Devuelve el session_id (independiente del de la sesión SSH interactiva).
// Frontera IPC: los argumentos de este comando los dicta el `invoke` del
// frontend, no una decisión de diseño interna. Agruparlos en un struct
// obligaría a cambiar la forma del payload en `main.js` —y un fallo ahí no lo
// caza el compilador, sino el usuario al conectar—. Cuando se trocee
// `commands.rs` por dominios (tarea del backlog) entrarán los structs de args.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn sftp_connect(
    sftp_state: State<'_, SftpManager>,
    profile_state: State<'_, ProfileManager>,
    cred_state: State<'_, CredentialStore>,
    app_handle: AppHandle,
    profile_id: String,
    password: Option<String>,
    passphrase: Option<String>,
    elevated: Option<bool>,
    session_id: Option<String>,
    ask_answers: Option<std::collections::HashMap<String, String>>,
    max_concurrent: Option<usize>,
    credential_id: Option<String>,
    // Ruta de saltos que calcula la interfaz (salto activo, «Conectar a través
    // de», ruta propia del perfil). `None` = solo la ruta propia del perfil.
    jumps: Option<Vec<JumpRequest>>,
    // Cambios puntuales de la sesión de la que cuelga el panel; en la práctica
    // `proxy_jump: ""` cuando la sesión se abrió «Sin saltos».
    overrides: Option<ConnectOverrides>,
    jump_pool: State<'_, JumpPool>,
) -> Result<String, IpcError> {
    let profiles = profile_state.load_all()?;
    let mut profile = profiles
        .iter()
        .find(|p| p.id == profile_id)
        .cloned()
        .ok_or_else(|| format!("Perfil {} no encontrado", profile_id))?;
    if let Some(cid) = credential_id.as_deref() {
        apply_credential(&mut profile, cid)?;
    }
    if let Some(ov) = overrides.as_ref() {
        apply_connect_overrides(&mut profile, ov);
    }
    credentials::substitute_connection_fields(&mut profile, &cred_state);

    let password = resolve_profile_password(&profile, &cred_state, password, ask_answers)?;
    let routing = if crate::jump_route::can_be_jump(&profile) {
        app_routing(
            &profiles,
            &profile,
            password.as_deref(),
            passphrase.as_deref(),
            jumps.as_deref(),
            &cred_state,
            &jump_pool,
        )?
    } else if jumps.as_deref().is_some_and(|j| !j.is_empty()) {
        // FTP/FTPS no pueden ir por un salto: los datos de FTP pasivo usan
        // otros puertos. La interfaz decide (directo con aviso, o bloquear);
        // si aun así llega una ruta, se dice en vez de salir directo a callar.
        return Err(IpcError::new(
            IpcErrorKind::Protocol,
            format!(
                "Las conexiones {} no pueden ir por un salto SSH: conecta sin saltos.",
                profile.connection_type.to_uppercase()
            ),
        ));
    } else {
        Routing::direct()
    };

    let session_id = session_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    // Concurrencia de transferencia por sesión. Default 4 (conservador para
    // servidores con límite de handles como Hetzner Storage Box).
    let max_parallelism = max_concurrent.unwrap_or(4).clamp(1, 64);

    sftp_state
        .connect(
            session_id.clone(),
            profile,
            password,
            passphrase,
            elevated.unwrap_or(false),
            max_parallelism,
            app_handle,
            routing,
        )
        .await?;
    Ok(session_id)
}

#[tauri::command]
pub async fn sftp_disconnect(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
) -> Result<(), String> {
    sftp_state.disconnect(&session_id)
}

#[tauri::command]
pub async fn sftp_list_dir(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
    path: String,
) -> Result<Vec<FileEntry>, String> {
    sftp_state.list_dir(&session_id, path).await
}

#[tauri::command]
pub async fn sftp_home_dir(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
) -> Result<String, String> {
    sftp_state.home_dir(&session_id).await
}

/// Espacio libre y total del sistema de ficheros de una carpeta remota.
/// `None` si el servidor no lo dice (FTP/FTPS, o SFTP sin
/// `statvfs@openssh.com`): el panel, sencillamente, no pinta el indicador.
#[tauri::command]
pub async fn sftp_disk_space(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
    path: String,
) -> Result<Option<DiskSpace>, String> {
    sftp_state.disk_space(&session_id, path).await
}

/// Destino de un enlace simbólico remoto. `None` si el protocolo no sabe
/// leerlo (FTP/FTPS). El destino es texto del servidor: el panel lo escapa.
#[tauri::command]
pub async fn sftp_read_link(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
    path: String,
) -> Result<Option<LinkTarget>, String> {
    sftp_state.read_link(&session_id, path).await
}

#[tauri::command]
pub async fn sftp_mkdir(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
    path: String,
) -> Result<(), String> {
    sftp_state.mkdir(&session_id, path).await
}

#[tauri::command]
pub async fn sftp_create_file(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
    path: String,
) -> Result<(), String> {
    sftp_state.create_file(&session_id, path).await
}

#[tauri::command]
pub async fn sftp_remove(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
    path: String,
    is_dir: bool,
) -> Result<(), String> {
    sftp_state.remove(&session_id, path, is_dir).await
}

#[tauri::command]
pub async fn sftp_rename(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
    from: String,
    to: String,
) -> Result<(), String> {
    sftp_state.rename(&session_id, from, to).await
}

#[tauri::command]
pub async fn sftp_chmod(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
    path: String,
    mode: u32,
) -> Result<(), String> {
    validate_octal_mode(mode)?;
    sftp_state.chmod(&session_id, path, mode).await
}

/// Petición de una transferencia del panel de ficheros. Un struct y no
/// argumentos sueltos: las cuatro transferencias comparten forma y, con el
/// guardián de rutas y el idioma del diálogo, pasarían del límite razonable.
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferRequest {
    session_id: String,
    local_path: String,
    remote_path: String,
    transfer_id: String,
    /// Solo en las de carpeta: `overwrite` (por defecto), `skip` o `rename`.
    conflict_policy: Option<String>,
    /// Solo en las de fichero suelto: permiso explícito para pisar un destino
    /// que ya exista. Sin él (el defecto), el backend no reemplaza nada y
    /// devuelve `sftp_manager::TRANSFER_EXISTS_MARKER` para que el panel
    /// pregunte.
    overwrite: Option<bool>,
    verify_size: Option<bool>,
    /// Idioma de la interfaz, para el diálogo de subida sensible.
    lang: Option<String>,
}

impl TransferRequest {
    fn conflict_policy(&self) -> TransferConflictPolicy {
        TransferConflictPolicy::from_str(self.conflict_policy.as_deref().unwrap_or("overwrite"))
    }

    /// Nunca se sobrescribe sin decirlo expresamente.
    fn overwrite(&self) -> bool {
        self.overwrite.unwrap_or(false)
    }
}

/// [`confirm_upload`] fuera del hilo del runtime: recorrer una carpeta grande
/// en busca de claves y esperar al diálogo son esperas bloqueantes.
async fn confirm_upload_off_thread(
    app: &AppHandle,
    guard: &LocalFsGuard,
    request: &TransferRequest,
    is_dir: bool,
) -> Result<(), String> {
    let (app, guard, request) = (app.clone(), guard.clone(), request.clone());
    tauri::async_runtime::spawn_blocking(move || confirm_upload(&app, &guard, &request, is_dir))
        .await
        .map_err(|e| e.to_string())?
}

/// Antes de subir algo sensible (una clave privada, `~/.ssh`, la carpeta de
/// datos), pregunta con un diálogo **nativo**; ver [`crate::local_fs_guard`].
fn confirm_upload(app: &AppHandle, guard: &LocalFsGuard, request: &TransferRequest, is_dir: bool) -> Result<(), String> {
    let local = Path::new(&request.local_path);
    let concern = if is_dir {
        guard.upload_dir_concern(local)?
    } else {
        guard.upload_concern(local)?
    };
    let Some(concern) = concern else {
        return Ok(());
    };
    let lang = request.lang.as_deref().unwrap_or("es");
    let name = local
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| request.local_path.clone());
    if ask_sensitive_upload(app, lang, &concern, &name, &request.remote_path, is_dir) {
        Ok(())
    } else {
        Err(local_fs_guard::rejected_error(&name))
    }
}

/// Diálogo **nativo** de subida sensible (textos del backend, en `lang`).
/// `true` = el usuario la confirma. Bloquea: no llamarlo desde el hilo
/// principal ni desde el runtime.
pub(crate) fn ask_sensitive_upload(
    app: &AppHandle,
    lang: &str,
    concern: &local_fs_guard::UploadConcern,
    name: &str,
    dest: &str,
    is_dir: bool,
) -> bool {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    let texts = local_fs_guard::upload_texts(lang);
    let message = local_fs_guard::upload_message(
        lang,
        concern,
        &local_command_policy::display_name(name),
        &local_command_policy::displayable(dest),
        is_dir,
    );
    let dialog = app
        .dialog()
        .message(message)
        .title(texts.title)
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            texts.accept.to_string(),
            texts.cancel.to_string(),
        ));
    #[cfg(any(windows, target_os = "macos"))]
    let dialog = match app.get_webview_window("main") {
        Some(window) => dialog.parent(&window),
        None => dialog,
    };
    dialog.blocking_show()
}

/// Descarga un fichero remoto a `local_path`.
/// Emite `sftp-progress-{transfer_id}` con { transferred, total, done }.
#[tauri::command]
pub async fn sftp_download(
    sftp_state: State<'_, SftpManager>,
    guard: State<'_, LocalFsGuard>,
    request: TransferRequest,
) -> Result<(), String> {
    guard.check_write(Path::new(&request.local_path))?;
    let verify = request.verify_size.unwrap_or(false);
    let overwrite = request.overwrite();
    sftp_state
        .download(
            &request.session_id,
            request.remote_path,
            PathBuf::from(request.local_path),
            request.transfer_id,
            verify,
            overwrite,
        )
        .await
}

/// Sube un fichero local a `remote_path`.
#[tauri::command]
pub async fn sftp_upload(
    app: AppHandle,
    sftp_state: State<'_, SftpManager>,
    guard: State<'_, LocalFsGuard>,
    request: TransferRequest,
) -> Result<(), String> {
    confirm_upload_off_thread(&app, &guard, &request, false).await?;
    let verify = request.verify_size.unwrap_or(false);
    let overwrite = request.overwrite();
    sftp_state
        .upload(
            &request.session_id,
            PathBuf::from(request.local_path),
            request.remote_path,
            request.transfer_id,
            verify,
            overwrite,
        )
        .await
}

/// Descarga un directorio remoto recursivamente a `local_path`.
#[tauri::command]
pub async fn sftp_download_dir(
    sftp_state: State<'_, SftpManager>,
    guard: State<'_, LocalFsGuard>,
    request: TransferRequest,
) -> Result<(), String> {
    // `check_remove`: la raíz tampoco puede **contener** la carpeta de datos,
    // o el árbol remoto podría acabar escribiendo dentro.
    guard.check_remove(Path::new(&request.local_path))?;
    let policy = request.conflict_policy();
    let verify = request.verify_size.unwrap_or(false);
    sftp_state
        .download_dir(
            &request.session_id,
            request.remote_path,
            PathBuf::from(request.local_path),
            request.transfer_id,
            policy,
            verify,
        )
        .await
}

/// Sube un directorio local recursivamente a `remote_path`.
#[tauri::command]
pub async fn sftp_upload_dir(
    app: AppHandle,
    sftp_state: State<'_, SftpManager>,
    guard: State<'_, LocalFsGuard>,
    request: TransferRequest,
) -> Result<(), String> {
    confirm_upload_off_thread(&app, &guard, &request, true).await?;
    let policy = request.conflict_policy();
    let verify = request.verify_size.unwrap_or(false);
    sftp_state
        .upload_dir(
            &request.session_id,
            PathBuf::from(request.local_path),
            request.remote_path,
            request.transfer_id,
            policy,
            verify,
        )
        .await
}

#[tauri::command]
pub async fn sftp_cancel_transfer(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
    transfer_id: String,
) -> Result<(), String> {
    sftp_state.cancel_transfer(&session_id, transfer_id)
}

#[tauri::command]
pub async fn sftp_pause_transfer(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
    transfer_id: String,
) -> Result<(), String> {
    sftp_state.pause_transfer(&session_id, transfer_id)
}

#[tauri::command]
pub async fn sftp_resume_transfer(
    sftp_state: State<'_, SftpManager>,
    session_id: String,
    transfer_id: String,
) -> Result<(), String> {
    sftp_state.resume_transfer(&session_id, transfer_id)
}

/// Pausa o reanuda **todas** las transferencias a la vez, de todas las
/// sesiones. Es el gesto de «suelta el ancho de banda un momento»: pausar una a
/// una no sirve cuando hay una carpeta entera en marcha.
///
/// Reanudar todo no despausa las transferencias que el usuario había pausado
/// individualmente: solo levanta la pausa global.
#[tauri::command]
pub fn sftp_set_pause_all(paused: bool) {
    crate::sftp_manager::set_pause_all(paused);
}

/// `true` si la pausa global está activa (para que la interfaz se pinte bien al
/// arrancar o al reabrir el panel).
#[tauri::command]
#[must_use]
pub fn sftp_pause_all_active() -> bool {
    crate::sftp_manager::pause_all_active()
}

/// Fija los techos de velocidad de las transferencias en **KiB/s** (`0` = sin
/// límite, que es el valor de fábrica). La llama el frontend al cargar y al
/// guardar preferencias.
#[tauri::command]
pub fn set_transfer_rate_limits(upload_kib: u64, download_kib: u64) {
    crate::transfer_rate::set_limits(
        upload_kib.saturating_mul(1024),
        download_kib.saturating_mul(1024),
    );
}

/// Techo de transferencias **simultáneas** de toda la aplicación (`0` = sin
/// techo). No confundir con `sftpMaxConcurrent`, que son peticiones en vuelo
/// dentro de una misma transferencia.
#[tauri::command]
pub fn set_transfer_max_concurrent(max: u32) {
    crate::transfer_slots::set_max_concurrent(max);
}

/// Activa o desactiva la reanudación de descargas interrumpidas. Con ella, el
/// trozo ya bajado se conserva al fallar para poder continuar después.
#[tauri::command]
pub fn set_transfer_resume(enabled: bool) {
    crate::transfer_resume::set_enabled(enabled);
}

// ─── Comandos de FS local (panel SFTP partido) ────────────────────────────────

#[derive(serde::Serialize)]
pub struct LocalFileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_symlink: bool,
    pub size: u64,
    pub modified: Option<u64>,
    pub permissions: Option<u32>,
}

/// Lista un directorio local con el mismo formato (forma) que `sftp_list_dir`.
///
/// `read_dir` + `stat` por entrada puede tardar cientos de milisegundos en
/// directorios grandes (`node_modules`, `/usr/lib`, …). En Tauri 2 los
/// comandos síncronos corren en el hilo principal, así que delegamos en
/// `spawn_blocking` para no bloquear la UI mientras se hace la I/O.
#[tauri::command]
pub async fn local_list_dir(path: String) -> Result<Vec<LocalFileEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || local_list_dir_sync(&path))
        .await
        .map_err(|e| format!("local_list_dir: {e}"))?
}

fn local_list_dir_sync(path: &str) -> Result<Vec<LocalFileEntry>, String> {
    let read = std::fs::read_dir(path).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for entry in read.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let p = entry.path();
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs());
        out.push(LocalFileEntry {
            name,
            path: p.to_string_lossy().into_owned(),
            is_dir: meta.is_dir(),
            is_symlink: meta.file_type().is_symlink(),
            size: if meta.is_file() { meta.len() } else { 0 },
            modified,
            permissions: local_mode(&meta),
        });
    }
    out.sort_by(|a, b| match (a.is_dir, b.is_dir) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });
    Ok(out)
}

/// Devuelve el directorio home del usuario.
#[tauri::command]
pub fn local_home_dir() -> Result<String, String> {
    dirs::home_dir()
        .ok_or_else(|| "No se pudo resolver el home del usuario".to_string())
        .map(|p| p.to_string_lossy().into_owned())
}

/// Nombre del usuario local del SO (`whoami`, sin ejecutar nada), para que la
/// conexión rápida proponga ese usuario como hace `ssh host`. Solo lectura y
/// sin argumentos; `None` si el sistema no lo dice (la interfaz cae a `root`).
#[tauri::command]
pub fn local_username() -> Option<String> {
    crate::local_user::local_username()
}

/// Mide la latencia (en milisegundos) hasta `host:port` abriendo una
/// conexión TCP nueva. Útil para la barra de estado de la sesión SSH activa.
/// Timeout: 3 segundos.
#[tauri::command]
pub async fn tcp_ping(host: String, port: u16) -> Result<u64, String> {
    let start = std::time::Instant::now();
    let addr = format!("{host}:{port}");
    tokio::time::timeout(
        std::time::Duration::from_secs(3),
        tokio::net::TcpStream::connect(addr),
    )
    .await
    .map_err(|_| "timeout".to_string())?
    .map_err(|e| e.to_string())?;
    Ok(start.elapsed().as_millis() as u64)
}

// Las operaciones locales del panel pasan por `LocalFsGuard`: ninguna puede
// tocar la carpeta de datos de la app (ver `local_fs_guard.rs`).

#[tauri::command]
pub fn local_mkdir(guard: State<LocalFsGuard>, path: String) -> Result<(), String> {
    guard.check_write(Path::new(&path))?;
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())
}

/// Crea un archivo vacío. Falla si ya existe para no sobrescribir contenido.
#[tauri::command]
pub fn local_create_file(guard: State<LocalFsGuard>, path: String) -> Result<(), String> {
    guard.check_write(Path::new(&path))?;
    std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Borra un fichero o directorio local. Si es directorio, borra recursivamente.
#[tauri::command]
pub fn local_remove(guard: State<LocalFsGuard>, path: String) -> Result<(), String> {
    guard.check_remove(Path::new(&path))?;
    let meta = std::fs::symlink_metadata(&path).map_err(|e| e.to_string())?;
    if meta.is_dir() && !meta.file_type().is_symlink() {
        std::fs::remove_dir_all(&path).map_err(|e| e.to_string())
    } else {
        std::fs::remove_file(&path).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn local_rename(guard: State<LocalFsGuard>, from: String, to: String) -> Result<(), String> {
    guard.check_remove(Path::new(&from))?;
    guard.check_write(Path::new(&to))?;
    std::fs::rename(&from, &to).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn local_chmod(guard: State<LocalFsGuard>, path: String, mode: u32) -> Result<(), String> {
    guard.check_write(Path::new(&path))?;
    validate_octal_mode(mode)?;
    set_local_mode(&path, mode)
}

fn validate_octal_mode(mode: u32) -> Result<(), String> {
    if mode <= 0o7777 {
        Ok(())
    } else {
        Err("Permisos octales no válidos".to_string())
    }
}

#[cfg(unix)]
fn local_mode(meta: &std::fs::Metadata) -> Option<u32> {
    Some(meta.permissions().mode())
}

#[cfg(not(unix))]
fn local_mode(_meta: &std::fs::Metadata) -> Option<u32> {
    None
}

#[cfg(unix)]
fn set_local_mode(path: &str, mode: u32) -> Result<(), String> {
    let perms = std::fs::Permissions::from_mode(mode);
    std::fs::set_permissions(path, perms).map_err(|e| e.to_string())
}

#[cfg(not(unix))]
fn set_local_mode(_path: &str, _mode: u32) -> Result<(), String> {
    Err("Cambiar permisos locales solo está soportado en Unix".to_string())
}

#[tauri::command]
pub fn local_path_join(base: String, name: String) -> Result<String, String> {
    // `name` puede salir de un listado remoto (la descarga suelta del panel lo
    // pasa tal cual): es entrada hostil. Tiene que ser un solo componente; si
    // no, `join` sale de `base` con `..` o la reemplaza con una ruta absoluta.
    crate::sftp_manager::safe_entry_name(&name)
        .map_err(|_| local_fs_guard::invalid_error(&name))?;
    Ok(PathBuf::from(base)
        .join(name)
        .to_string_lossy()
        .into_owned())
}

// ─── Comandos de keyring ──────────────────────────────────────────────────────

/// Guarda una contraseña/passphrase en el gestor de credenciales del SO.
/// `service` y `key` los manda el renderer, así que pasan por la allowlist de
/// [`crate::keyring_scope`]: servicio fijo y namespace conocido.
#[tauri::command]
pub fn keyring_set(service: String, key: String, secret: String) -> Result<(), String> {
    let entry = keyring_scope::entry(&service, &key)?;
    entry
        .set_password(&secret)
        .map_err(|e| keyring_scope::error_text(&e))
}

/// Recupera una contraseña del keyring. Devuelve None si no existe entrada.
#[tauri::command]
pub fn keyring_get(service: String, key: String) -> Result<Option<String>, String> {
    let entry = keyring_scope::entry(&service, &key)?;
    match entry.get_password() {
        Ok(p) => {
            #[cfg(target_os = "linux")]
            {
                // The Linux combo backend reads legacy keyutils entries as a cache
                // and writes to Secret Service for persistence across reboots.
                let _ = entry.set_password(&p);
            }
            Ok(Some(p))
        }
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(keyring_scope::error_text(&e)),
    }
}

/// Elimina una entrada del keyring
#[tauri::command]
pub fn keyring_delete(service: String, key: String) -> Result<(), String> {
    let entry = keyring_scope::entry(&service, &key)?;
    entry
        .delete_credential()
        .map_err(|e| keyring_scope::error_text(&e))
}

// ─── Comandos de KeePass ─────────────────────────────────────────────────────

/// Abre una base KeePass (.kdbx). La DB queda cacheada en memoria hasta `keepass_lock`
/// o hasta que se cierre la app. El `password` puede ser vacío si se usa solo keyfile.
/// Comando **async**: el KDF (Argon2/AES-KDF) tarda cientos de ms y correría en
/// el hilo principal de Tauri si el comando fuera síncrono.
#[tauri::command]
pub async fn keepass_unlock(
    path: String,
    password: Option<String>,
    keyfile_path: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        // La passphrase maestra se borra de memoria (Zeroizing) al terminar el
        // desbloqueo, en vez de quedar en el heap tras el drop.
        let password = password.map(Zeroizing::new);
        keepass_manager::unlock(
            &path,
            password.as_ref().map(|p| p.as_str()),
            keyfile_path.as_deref(),
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("El desbloqueo de KeePass no respondió: {e}"))?
}

/// Cierra la base KeePass (borra la copia descifrada en memoria).
#[tauri::command]
pub fn keepass_lock() -> Result<(), String> {
    keepass_manager::lock();
    Ok(())
}

/// Devuelve el estado actual de la base KeePass.
#[tauri::command]
pub fn keepass_status() -> keepass_manager::KeepassStatus {
    keepass_manager::status()
}

/// Lista todas las entradas de la base KeePass desbloqueada (sin contraseñas).
#[tauri::command]
pub fn keepass_list_entries() -> Result<Vec<keepass_manager::EntrySummary>, String> {
    keepass_manager::list_entries().map_err(|e| e.to_string())
}

// ─── Directorio de datos ──────────────────────────────────────────────────────

/// Devuelve la ruta al directorio de datos de la app donde se guardan los perfiles.
/// Devuelve el directorio de datos **efectivo** de la app (el que realmente
/// se usa para `profiles.json` y demás). Coincide con `app_data_dir()` salvo
/// en la build portable de Windows, donde apunta a `.conf/com.rustty.app/`
/// junto al `.exe`.
///
/// Útil para que el usuario sepa dónde hacer backups.
///   Linux:   ~/.local/share/com.rustty.app/
///   macOS:   ~/Library/Application Support/com.rustty.app/
///   Windows: %APPDATA%\com.rustty.app\  (o `<dir-del-exe>\.conf\com.rustty.app\` en portable)
#[tauri::command]
pub fn get_data_dir(state: State<crate::DataDir>) -> Result<String, String> {
    Ok(state.0.to_string_lossy().into_owned())
}

/// Escritura atómica de exports (JSON de backup, temporales de subida): vuelca a
/// un temporal hermano y renombra sobre el destino, sin restringir permisos.
/// Delega en [`crate::atomic_file::write`]; ver allí el detalle de garantías.
fn write_atomic(path: &std::path::Path, data: &[u8]) -> std::io::Result<()> {
    crate::atomic_file::write(path, data, false)
}

// ─── Diálogos de fichero y permisos de ruta ──────────────────────────────────

/// Qué diálogo abrir en [`fs_pick`].
#[derive(Debug, Clone, Copy, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PickMode {
    /// Elegir un fichero para leerlo: emite un permiso de lectura.
    Open,
    /// Elegir dónde guardar: emite un permiso de escritura.
    Save,
    /// Elegir un fichero cuya ruta se guarda en la configuración (base KeePass,
    /// fichero de clave): solo la ruta, sin permiso.
    OpenPath,
    /// Elegir varios ficheros (subidas SFTP): solo rutas, sin permiso.
    OpenMany,
    /// Elegir una carpeta (sync local, carpeta del log): solo la ruta.
    Directory,
}

/// Filtro de extensiones del diálogo.
#[derive(Debug, serde::Deserialize)]
pub struct PickFilter {
    name: String,
    extensions: Vec<String>,
}

/// Opciones de [`fs_pick`]; mismas que el `open`/`save` del plugin de diálogos.
#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PickOptions {
    mode: PickMode,
    title: Option<String>,
    default_path: Option<String>,
    #[serde(default)]
    filters: Vec<PickFilter>,
}

/// Lo elegido: las rutas (para enseñarlas o para los comandos que las usan tal
/// cual) y, en `open`/`save`, el permiso de un solo uso para leer o escribir.
#[derive(Debug, serde::Serialize)]
pub struct PickResult {
    paths: Vec<String>,
    grant: Option<String>,
}

/// Réplica del `set_default_path` de escritorio del plugin: una carpeta abre el
/// diálogo en ella; una ruta de fichero, en su carpeta con ese nombre propuesto.
fn apply_default_path<R: tauri::Runtime>(
    builder: tauri_plugin_dialog::FileDialogBuilder<R>,
    default_path: PathBuf,
) -> tauri_plugin_dialog::FileDialogBuilder<R> {
    let default_path: PathBuf = default_path.components().collect();
    if default_path.is_dir() {
        return builder.set_directory(default_path);
    }
    match (default_path.parent(), default_path.file_name()) {
        (Some(parent), Some(name)) => {
            let builder = if parent.components().count() > 0 {
                builder.set_directory(parent)
            } else {
                builder
            };
            builder.set_file_name(name.to_string_lossy())
        }
        _ => builder.set_directory(default_path),
    }
}

/// Abre el diálogo nativo de fichero **desde el backend**. Es la única puerta
/// por la que el renderer consigue un permiso para `read_text_file`,
/// `write_text_file`, `read_file_base64`, `parse_asbru` o los backups cifrados:
/// la ruta la elige el usuario, no el código de la página. Ver
/// [`crate::file_grants`].
#[tauri::command]
pub async fn fs_pick(
    window: tauri::Window,
    grants: State<'_, FileGrants>,
    options: PickOptions,
) -> Result<Option<PickResult>, String> {
    use tauri_plugin_dialog::{DialogExt, FilePath};

    fn to_path(file: FilePath) -> Option<PathBuf> {
        file.into_path().ok()
    }

    let mut builder = window.dialog().file();
    #[cfg(any(windows, target_os = "macos"))]
    {
        builder = builder.set_parent(&window);
    }
    if let Some(title) = options.title.filter(|t| !t.is_empty()) {
        builder = builder.set_title(title);
    }
    if let Some(default_path) = options.default_path.filter(|p| !p.is_empty()) {
        builder = apply_default_path(builder, PathBuf::from(default_path));
    }
    for filter in &options.filters {
        let extensions: Vec<&str> = filter.extensions.iter().map(String::as_str).collect();
        builder = builder.add_filter(&filter.name, &extensions);
    }
    // Igual que el comando del plugin: las variantes bloqueantes, desde el hilo
    // del comando asíncrono (nunca el principal, que es el que pinta el diálogo).
    let picked: Option<Vec<PathBuf>> = match options.mode {
        PickMode::Open | PickMode::OpenPath => {
            builder.blocking_pick_file().and_then(to_path).map(|p| vec![p])
        }
        PickMode::Save => builder.blocking_save_file().and_then(to_path).map(|p| vec![p]),
        PickMode::OpenMany => builder
            .blocking_pick_files()
            .map(|files| files.into_iter().filter_map(to_path).collect()),
        PickMode::Directory => builder.blocking_pick_folder().and_then(to_path).map(|p| vec![p]),
    };
    let Some(paths) = picked.filter(|p| !p.is_empty()) else {
        return Ok(None);
    };
    let grant = match options.mode {
        PickMode::Open => Some(grants.issue(&paths[0], GrantMode::Read)?),
        PickMode::Save => Some(grants.issue(&paths[0], GrantMode::Write)?),
        PickMode::OpenPath | PickMode::OpenMany | PickMode::Directory => None,
    };
    Ok(Some(PickResult {
        paths: paths
            .iter()
            .map(|p| p.to_string_lossy().into_owned())
            .collect(),
        grant,
    }))
}

/// Escribe texto (ej. JSON de export) en la ruta que el usuario eligió en
/// [`fs_pick`] (`grant`, de escritura), de forma atómica (temporal + rename)
/// para no dejar exports a medias ni escribir a través de un symlink preparado
/// en el destino.
#[tauri::command]
pub fn write_text_file(
    grants: State<FileGrants>,
    grant: String,
    contents: String,
) -> Result<(), String> {
    let path = grants.take(&grant, GrantMode::Write)?;
    write_atomic(&path, contents.as_bytes()).map_err(|e| e.to_string())
}

/// Tope por defecto de las lecturas de texto locales cuando el llamador no fija
/// uno propio (8 MiB): suficiente para cualquier import legítimo y lejos de un
/// tamaño que congele la WebView al parsear.
const DEFAULT_READ_LIMIT: u64 = 8 * 1024 * 1024;
/// Tope duro: ningún llamador puede pedir más que esto.
const MAX_READ_LIMIT: u64 = 64 * 1024 * 1024;

/// Formatea un tamaño en bytes de forma legible para el mensaje de error.
fn human_size(bytes: u64) -> String {
    const KIB: u64 = 1024;
    const MIB: u64 = 1024 * KIB;
    if bytes >= MIB {
        format!("{:.1} MiB", bytes as f64 / MIB as f64)
    } else if bytes >= KIB {
        format!("{:.1} KiB", bytes as f64 / KIB as f64)
    } else {
        format!("{bytes} B")
    }
}

/// Valida que el contenido leído sea texto utilizable: rechaza binarios (un
/// byte NUL no aparece en texto legítimo y sí en ejecutables, imágenes o bases
/// de datos) y exige UTF-8 válido. Función pura para poder testearla.
fn text_payload(bytes: Vec<u8>) -> Result<String, String> {
    if bytes.contains(&0) {
        return Err(
            "el fichero parece binario (contiene bytes nulos); se esperaba texto".to_string(),
        );
    }
    String::from_utf8(bytes).map_err(|_| "el fichero no es texto UTF-8 válido".to_string())
}

/// Lee un fichero de texto local con **cuota**: comprueba que sea un fichero
/// regular, que no supere `limit` bytes (medido en el propio flujo, no solo por
/// los metadatos: el tamaño podría cambiar entre el `stat` y la lectura) y que
/// el contenido sea texto. Punto único por el que pasan todos los imports.
pub(crate) fn read_text_capped(path: &Path, limit: u64) -> Result<String, String> {
    use std::io::Read;
    let limit = limit.clamp(1, MAX_READ_LIMIT);
    let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let meta = file.metadata().map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("la ruta no es un fichero regular".to_string());
    }
    if meta.len() > limit {
        return Err(format!(
            "el fichero ocupa {} y supera el límite de {} de esta operación",
            human_size(meta.len()),
            human_size(limit)
        ));
    }
    // `take(limit + 1)`: si el fichero creció tras el `stat`, la lectura se
    // detiene un byte más allá del tope y el error salta igual.
    let mut buf = Vec::with_capacity(meta.len().min(limit) as usize);
    file.take(limit + 1)
        .read_to_end(&mut buf)
        .map_err(|e| e.to_string())?;
    if buf.len() as u64 > limit {
        return Err(format!(
            "el fichero supera el límite de {} de esta operación",
            human_size(limit)
        ));
    }
    text_payload(buf)
}

/// Lee un fichero de texto (ej. JSON para import) que el usuario eligió en
/// [`fs_pick`] (`grant`, de lectura), con un tope de tamaño por operación.
/// `max_bytes` lo fija el llamador según lo que espere leer (un tema, un
/// runbook, un `~/.ssh/config`…); sin él se aplica [`DEFAULT_READ_LIMIT`].
#[tauri::command]
pub fn read_text_file(
    grants: State<FileGrants>,
    grant: String,
    max_bytes: Option<u64>,
) -> Result<String, String> {
    let path = grants.take(&grant, GrantMode::Read)?;
    read_text_capped(&path, max_bytes.unwrap_or(DEFAULT_READ_LIMIT))
}

/// Lee un fichero de un `Include` de `~/.ssh/config` durante su importación: la
/// única lectura sin diálogo que queda. Solo dentro de `~/.ssh/` (o el `ssh` del
/// sistema) y nunca un fichero con una clave privada; ver
/// [`crate::file_grants::check_ssh_config_path`].
#[tauri::command]
pub fn read_ssh_config_include(path: String, max_bytes: Option<u64>) -> Result<String, String> {
    let home = dirs::home_dir().ok_or_else(|| "No se pudo resolver el home del usuario".to_string())?;
    let canonical = file_grants::check_ssh_config_path(Path::new(&path), &home)?;
    let text = read_text_capped(&canonical, max_bytes.unwrap_or(DEFAULT_READ_LIMIT))?;
    if file_grants::looks_like_private_key(&text) {
        return Err(format!(
            "{} el fichero contiene una clave privada",
            file_grants::GRANT_ERROR_MARKER
        ));
    }
    Ok(text)
}

/// Lee un fichero binario acotado (elegido en [`fs_pick`]) y lo devuelve en
/// base64 (p. ej. la imagen de fondo del terminal). El tope evita cargar
/// cualquier cosa gigante en la WebView; el llamador lo ajusta a lo que espera
/// leer.
#[tauri::command]
pub fn read_file_base64(
    grants: State<FileGrants>,
    grant: String,
    max_bytes: Option<u64>,
) -> Result<String, String> {
    use base64::Engine as _;
    use std::io::Read;
    let path = grants.take(&grant, GrantMode::Read)?;
    let limit = max_bytes.unwrap_or(DEFAULT_READ_LIMIT).clamp(1, MAX_READ_LIMIT);
    let file = std::fs::File::open(&path).map_err(|e| e.to_string())?;
    let too_big = || {
        format!(
            "el fichero supera el límite de {} de esta operación",
            human_size(limit)
        )
    };
    if file.metadata().map_err(|e| e.to_string())?.len() > limit {
        return Err(too_big());
    }
    // Como en `read_text_capped`: el tope se mide también en el flujo.
    let mut bytes = Vec::new();
    file.take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > limit {
        return Err(too_big());
    }
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

/// Petición de [`run_local_command`]: la **plantilla** del catálogo (no el texto
/// ya resuelto) y los valores de sus marcadores.
#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalCommandRequest {
    /// Texto del comando tal como está guardado, con sus `${…}`.
    template: String,
    /// Nombre del comando, para el diálogo de autorización.
    #[serde(default)]
    name: String,
    /// `host`, `port`, `user`, `profileName` y `workspace` de la sesión activa.
    #[serde(default)]
    context: std::collections::HashMap<String, String>,
    /// Respuestas a los `${ask:…}`, por etiqueta.
    #[serde(default)]
    asks: std::collections::HashMap<String, String>,
    /// Idioma de la interfaz (`es`, `en`…), para el diálogo de autorización.
    #[serde(default)]
    lang: String,
    run_id: Option<String>,
    timeout_secs: Option<u64>,
    max_output_kb: Option<usize>,
}

/// Pide al usuario, con un diálogo **nativo**, que autorice en este equipo una
/// plantilla que aún no lo está. Devuelve si aceptó.
fn confirm_local_command(app: &AppHandle, name: &str, template: &str, lang: &str) -> bool {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    let texts = local_command_policy::prompt_texts(lang);
    let (head, rest) = texts.message.split_once("{name}").unwrap_or((texts.message, ""));
    let (middle, tail) = rest.split_once("{command}").unwrap_or((rest, ""));
    let message = format!(
        "{head}{}{middle}{}{tail}",
        local_command_policy::display_name(name),
        local_command_policy::displayable(template)
    );
    let dialog = app
        .dialog()
        .message(message)
        .title(texts.title)
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            texts.accept.to_string(),
            texts.cancel.to_string(),
        ));
    #[cfg(any(windows, target_os = "macos"))]
    let dialog = match app.get_webview_window("main") {
        Some(window) => dialog.parent(&window),
        None => dialog,
    };
    dialog.blocking_show()
}

/// Comando IPC que ejecuta un comando local del catálogo del usuario y devuelve
/// código + stdout/stderr, **acotado** en tiempo y en salida y cancelable desde
/// la UI con el mismo `run_id` (ver [`crate::local_command`]).
///
/// Recibe la plantilla, no la orden: la plantilla tiene que estar autorizada en
/// este equipo (si no, se pregunta con un diálogo nativo) y los valores de sus
/// marcadores viajan como variables de entorno, sin pasar por el analizador del
/// shell. Ver [`crate::local_command_policy`].
#[tauri::command]
pub async fn run_local_command(
    app: AppHandle,
    state: State<'_, LocalCommandRegistry>,
    trust: State<'_, LocalCommandTrust>,
    creds: State<'_, CredentialStore>,
    request: LocalCommandRequest,
) -> Result<LocalCommandOutput, String> {
    use crate::subst::{InternalVar, Marker};
    let template = request.template.trim().to_string();
    let catalog = creds.load_all().unwrap_or_default();
    let context = &request.context;
    let asks = &request.asks;
    let resolve = |marker: &Marker| -> Option<String> {
        match marker {
            Marker::Internal(var) => match var {
                InternalVar::Date => Some(chrono::Local::now().format("%Y-%m-%d").to_string()),
                InternalVar::Time => Some(chrono::Local::now().format("%H:%M:%S").to_string()),
                InternalVar::Host => context.get("host").cloned(),
                InternalVar::Port => context.get("port").cloned(),
                InternalVar::User => context.get("user").cloned(),
                InternalVar::ProfileName => context.get("profileName").cloned(),
                InternalVar::Workspace => context.get("workspace").cloned(),
            },
            Marker::Var(name) => credentials::resolve_var(&catalog, name),
            Marker::Ask { label, .. } => asks.get(label).cloned(),
            // env/secret/master/cmd no se resuelven en los comandos locales:
            // quedan literales, como hasta ahora.
            _ => None,
        }
    };
    let rendered = local_command_policy::render(&template, Dialect::native(), &resolve)
        .map_err(|e| e.to_ipc())?;

    if !trust.is_trusted(&template) {
        if !confirm_local_command(&app, &request.name, &template, &request.lang) {
            return Err(format!("{}rejected|", local_command_policy::ERROR_MARKER));
        }
        if let Err(err) = trust.trust(&template) {
            // Autorizado para esta vez; la próxima volverá a preguntar.
            log::warn!("no se pudo recordar la autorización del comando local: {err}");
        }
    }

    let run_id = request
        .run_id
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let timeout = local_command::effective_timeout_secs(request.timeout_secs);
    let max_output = local_command::effective_output_bytes(request.max_output_kb);
    let registry = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        registry.run_blocking(&run_id, &rendered.command, &rendered.env, timeout, max_output)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

/// Cancela un comando local en curso: marca su `run_id` y termina el árbol de
/// procesos. Silencioso si el comando ya había terminado.
#[tauri::command]
pub fn local_command_cancel(state: State<'_, LocalCommandRegistry>, run_id: String) {
    state.cancel(&run_id);
}

/// Lista las familias de fuentes instaladas en el sistema.
/// Se usa en Preferencias → Terminal para elegir la familia del xterm.js.
/// Devuelve primero las monoespaciadas y después el resto, ambas en orden
/// alfabético, para mantener visibles las opciones recomendadas para terminal.
#[tauri::command]
pub fn list_monospace_fonts() -> Result<Vec<String>, String> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();

    let mut monospace: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
    let mut proportional: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
    for face in db.faces() {
        if let Some((family, _)) = face.families.first() {
            if face.monospaced {
                monospace.insert(family.clone());
            } else {
                proportional.insert(family.clone());
            }
        }
    }

    let mut families: Vec<String> = monospace.iter().cloned().collect();
    families.extend(
        proportional
            .into_iter()
            .filter(|family| !monospace.contains(family)),
    );
    Ok(families)
}

// ═══════════════════════════════════════════════════════════════════
//  Gestor de known_hosts
// ═══════════════════════════════════════════════════════════════════

/// Una entrada del fichero `~/.ssh/known_hosts` lista para mostrar en la UI.
#[derive(serde::Serialize)]
pub struct KnownHostEntry {
    /// Número de línea (1-indexed) dentro del fichero.
    pub line: usize,
    /// Host (o `(hashed)` si la entrada está ofuscada con `|1|...`).
    pub host: String,
    /// Puerto; 22 si la entrada no lleva el formato `[host]:puerto`.
    pub port: u16,
    /// Algoritmo de la clave (p. ej. `ssh-ed25519`).
    pub algorithm: String,
    /// Huella SHA256 en formato `SHA256:...`.
    pub fingerprint: String,
}

/// Devuelve la ruta de `~/.ssh/known_hosts` (la que usa russh por defecto).
fn known_hosts_path() -> Result<PathBuf, String> {
    dirs::home_dir()
        .map(|home| home.join(".ssh").join("known_hosts"))
        .ok_or_else(|| "No se pudo localizar el directorio home".to_string())
}

/// Separa el campo de hosts de una entrada known_hosts en `(host, puerto)`.
/// Soporta el formato `[host]:puerto` y toma solo el primer host si hay varios
/// separados por comas. Las entradas hashed (`|1|...`) se marcan como `(hashed)`.
fn parse_known_host_field(field: &str) -> (String, u16) {
    if field.starts_with("|1|") || field.starts_with("|") {
        return ("(hashed)".to_string(), 22);
    }
    let first = field.split(',').next().unwrap_or(field);
    if let Some(rest) = first.strip_prefix('[') {
        if let Some((host, port)) = rest.split_once("]:") {
            let port = port.parse::<u16>().unwrap_or(22);
            return (host.to_string(), port);
        }
    }
    (first.to_string(), 22)
}

/// Lista las entradas de `~/.ssh/known_hosts` con host, puerto, algoritmo y
/// huella SHA256. Salta líneas vacías y comentarios. Si el fichero no existe,
/// devuelve una lista vacía (no es un error).
#[tauri::command]
pub fn list_known_hosts() -> Result<Vec<KnownHostEntry>, String> {
    use russh::keys::ssh_key::PublicKey;

    let path = known_hosts_path()?;
    let contents = match std::fs::read_to_string(&path) {
        Ok(contents) => contents,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(err) => return Err(err.to_string()),
    };

    let mut entries = Vec::new();
    for (idx, raw) in contents.lines().enumerate() {
        let trimmed = raw.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        // Formato: hosts algoritmo clave_base64 [comentario]
        let mut parts = trimmed.split_whitespace();
        let Some(hosts_field) = parts.next() else {
            continue;
        };
        // Las marcas `@cert-authority` / `@revoked` van delante del campo host.
        let (hosts_field, algorithm, key_b64) = if hosts_field.starts_with('@') {
            let Some(real_hosts) = parts.next() else {
                continue;
            };
            let (Some(alg), Some(key)) = (parts.next(), parts.next()) else {
                continue;
            };
            (real_hosts, alg, key)
        } else {
            let (Some(alg), Some(key)) = (parts.next(), parts.next()) else {
                continue;
            };
            (hosts_field, alg, key)
        };

        let (host, port) = parse_known_host_field(hosts_field);
        // Reconstruimos la línea openssh (`algoritmo clave`) para parsear la
        // clave pública y calcular la huella con el helper común.
        let openssh = format!("{algorithm} {key_b64}");
        let fingerprint = match PublicKey::from_openssh(&openssh) {
            Ok(key) => fingerprint_sha256(&key),
            Err(_) => "(clave no reconocida)".to_string(),
        };

        entries.push(KnownHostEntry {
            line: idx + 1,
            host,
            port,
            algorithm: algorithm.to_string(),
            fingerprint,
        });
    }

    Ok(entries)
}

/// Elimina una línea concreta (1-indexed, coherente con `list_known_hosts`) de
/// `~/.ssh/known_hosts` y reescribe el fichero de forma atómica con permisos
/// 0600. La escritura atómica es crítica aquí: un corte a mitad de un
/// `fs::write` directo truncaría `known_hosts` y se perderían todos los pins
/// TOFU, reabriendo una ventana de MITM en las siguientes conexiones.
#[tauri::command]
pub fn remove_known_host_line(line: usize) -> Result<(), String> {
    if line == 0 {
        return Err("Número de línea no válido".to_string());
    }
    let path = known_hosts_path()?;
    // Bajo el candado de known_hosts y conservando cada fin de línea (`\r\n`
    // incluido); `private` fija 0600 en Unix desde la creación del temporal.
    crate::host_keys::remove_known_hosts_line(&path, line).map_err(|e| e.to_string())
}

// ═══════════════════════════════════════════════════════════════════
//  Sincronización en la nube
// ═══════════════════════════════════════════════════════════════════

/// Devuelve la configuración de sincronización persistida.
#[tauri::command]
pub fn sync_get_config(state: State<SyncManager>) -> Result<SyncConfig, String> {
    Ok(state.load_config())
}

/// Guarda la configuración de sincronización (sin secretos: la passphrase y
/// la contraseña WebDAV viven en el keyring del SO).
#[tauri::command]
pub fn sync_save_config(state: State<SyncManager>, config: SyncConfig) -> Result<(), String> {
    state.save_config(&config).map_err(|e| e.to_string())
}

/// Devuelve el `device_id` único de este equipo (UUID v4 persistido).
#[tauri::command]
pub fn sync_get_device_id(data_dir: State<crate::DataDir>) -> Result<String, String> {
    Ok(crate::sync::get_or_create_device_id(&data_dir.0))
}

/// Verifica que el backend configurado sea accesible (lee el estado remoto;
/// si no existe aún, devuelve "vacío" pero éxito).
#[tauri::command]
pub async fn sync_test_backend(
    state: State<'_, SyncManager>,
    webdav_password: Option<String>,
) -> Result<String, String> {
    let config = state.load_config();
    if matches!(config.backend, SyncBackendKind::None) {
        return Err("No hay backend seleccionado".into());
    }
    let backend = state
        .backend(&config, webdav_password.as_deref().unwrap_or(""))
        .map_err(|e| e.to_string())?;
    match backend.read().await.map_err(|e| e.to_string())? {
        Some(_) => Ok("ok-existing".into()),
        None => Ok("ok-empty".into()),
    }
}

#[tauri::command]
pub fn sync_get_backend_folder(state: State<SyncManager>) -> Result<Option<String>, String> {
    let config = state.load_config();
    let folder = resolve_sync_folder(&config).map_err(|e| e.to_string())?;
    Ok(folder.map(|path| path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub async fn sync_oauth_begin(
    state: State<'_, SyncManager>,
    provider: String,
) -> Result<OAuthStartResult, String> {
    let provider = OAuthProvider::parse(&provider).map_err(|e| e.to_string())?;
    state.oauth_begin(provider).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn sync_oauth_complete(
    state: State<'_, SyncManager>,
    flow_id: String,
) -> Result<OAuthFinishResult, String> {
    state
        .oauth_complete(&flow_id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn sync_oauth_status(
    state: State<SyncManager>,
    provider: String,
) -> Result<OAuthAccountState, String> {
    let provider = OAuthProvider::parse(&provider).map_err(|e| e.to_string())?;
    state.oauth_status(provider).map_err(|e| e.to_string())
}

/// Desconecta la cuenta de este equipo. Devuelve si había algo que desconectar.
#[tauri::command]
pub fn sync_oauth_disconnect(state: State<SyncManager>, provider: String) -> Result<bool, String> {
    let provider = OAuthProvider::parse(&provider).map_err(|e| e.to_string())?;
    state.oauth_disconnect(provider).map_err(|e| e.to_string())
}

/// Ejecuta una sincronización: pull → merge → push, devolviendo el estado
/// resultante para que el frontend lo aplique. El frontend pasa su `current`
/// (lo que tiene en memoria) y recibe el merge final con los metadatos del
/// ciclo (timestamps acotados, tombstones podados, duplicados fusionados).
#[tauri::command]
pub async fn sync_run(
    state: State<'_, SyncManager>,
    current: SyncState,
    passphrase: String,
    webdav_password: Option<String>,
) -> Result<SyncRunOutcome, IpcError> {
    let config = state.load_config();
    if !config.enabled || matches!(config.backend, SyncBackendKind::None) {
        return Err(IpcError::new(
            IpcErrorKind::NotFound,
            "Sincronización no habilitada",
        ));
    }
    let backend = state.backend(&config, webdav_password.as_deref().unwrap_or(""))?;

    // La escritura condicional de WebDAV puede rechazar el push (412) si otro
    // equipo empujó entre nuestro read y nuestro write: se re-lee, re-mezcla
    // y reintenta una vez en lugar de pisar su push en silencio.
    let mut retried_conflict = false;
    let (merged, uploaded, clamped, pruned_tombstones, deduped) = loop {
        // 1. Pull. `read_all` trae también los blobs duplicados que una
        // carrera de primera sync entre dos equipos pudo dejar en Drive:
        // se fusionan aquí (LWW) y el write posterior retira los sobrantes.
        let blobs = backend.read_all().await.map_err(|e| e.to_string())?;
        let deduped = blobs.len() > 1;
        let mut remote = SyncState::default();
        for bytes in &blobs {
            remote.merge(unpack_state(&passphrase, bytes).map_err(|e| e.to_string())?);
        }
        // Relojes desviados: un item fechado en el futuro sería imbatible.
        let clamped = remote.clamp_future_timestamps(chrono::Utc::now());

        // 2. Merge: empezamos con el estado del frontend y aplicamos remoto LWW
        let mut merged = current.clone();
        merged.merge(remote.clone());
        // GC de tombstones según la retención configurada (0 = nunca). El
        // frontend poda su espejo (prefs.tombstones) al aplicar el resultado.
        let pruned =
            merged.prune_tombstones(chrono::Utc::now(), config.tombstone_retention_days);

        // 3. Push solo si el merge aporta un cambio de CONTENIDO al remoto.
        // Comparamos por contenido (ignorando `updated_at`): un mero refresco
        // de timestamps —mismo dato— no debe subir ni archivar una versión, o
        // se acumularían snapshots "restaurables" idénticos en cada arranque.
        // El cifrado age además produce bytes distintos en cada escritura, así
        // que comparar el blob cifrado crearía falsos positivos. Con
        // duplicados fusionados se empuja siempre, para converger a un blob.
        if deduped || !merged.content_eq(&remote) {
            let history_keep = config.history_keep.max(1);
            backend
                .archive_existing(history_keep)
                .await
                .map_err(|e| e.to_string())?;
            let bytes = pack_state(&passphrase, &merged).map_err(|e| e.to_string())?;
            if let Err(e) = backend.write(&bytes).await {
                let msg = e.to_string();
                if msg.contains(CONFLICT_MARKER) && !retried_conflict {
                    retried_conflict = true;
                    continue;
                }
                return Err(IpcError::from(msg));
            }
        }
        // Se informa solo del intento confirmado: un 412 vuelve a leer y
        // recalcular contra el remoto nuevo, sin sumar el intento fallido.
        let uploaded = merged.user_changes_since(&remote);
        break (merged, uploaded, clamped, pruned, deduped);
    };

    // 4. Cache local (snapshot del último merge). No persistimos secretos en
    // sync_state.json: solo deben vivir en keyring local o en el blob E2E.
    // Nota: ya NO se reescribe sync_config.json aquí (antes se reescribía
    // entero en cada ciclo solo para refrescar `last_sync_at`; ese timestamp
    // vivo lo lleva el frontend en sus prefs).
    let mut local_cache = merged.clone();
    local_cache
        .items
        .retain(|key, _| !key.starts_with("secret:"));
    state
        .save_local_state(&local_cache)
        .map_err(|e| e.to_string())?;

    // Aviso de reloj desviado comparando con el `Date` del servidor.
    let clock_skew_seconds = backend
        .observed_server_time()
        .and_then(|server| significant_clock_skew(server, chrono::Utc::now()));

    Ok(SyncRunOutcome {
        state: merged,
        uploaded,
        clamped,
        pruned_tombstones,
        deduped,
        clock_skew_seconds,
    })
}

/// Vista previa del estado remoto SIN aplicar ni escribir nada. Para el
/// dry-run de la primera sincronización: el frontend calcula el diff
/// (altas/cambios/bajas) contra lo local y pide confirmación antes del
/// primer merge real. Devuelve `None` si el remoto está vacío.
#[tauri::command]
pub async fn sync_peek_remote(
    state: State<'_, SyncManager>,
    passphrase: String,
    webdav_password: Option<String>,
) -> Result<Option<SyncState>, String> {
    let config = state.load_config();
    if matches!(config.backend, SyncBackendKind::None) {
        return Err("No hay backend seleccionado".into());
    }
    let backend = state
        .backend(&config, webdav_password.as_deref().unwrap_or(""))
        .map_err(|e| e.to_string())?;
    let blobs = backend.read_all().await.map_err(|e| e.to_string())?;
    if blobs.is_empty() {
        return Ok(None);
    }
    let mut remote = SyncState::default();
    for bytes in &blobs {
        remote.merge(unpack_state(&passphrase, bytes).map_err(|e| e.to_string())?);
    }
    Ok(Some(remote))
}

/// ¿Este equipo ya completó alguna sincronización? (caché local presente).
/// `false` = candidato a la vista previa de primera sincronización.
#[tauri::command]
pub fn sync_cache_exists(state: State<SyncManager>) -> Result<bool, String> {
    Ok(state.local_state_exists())
}

/// Elimina del servidor el blob de estado y todo el histórico, y borra la
/// caché local (`sync_state.json`). Privacidad: al desactivar la sync, los
/// datos cifrados no deben quedar en el servidor indefinidamente.
#[tauri::command]
pub async fn sync_wipe_remote(
    state: State<'_, SyncManager>,
    webdav_password: Option<String>,
) -> Result<(), String> {
    let config = state.load_config();
    if matches!(config.backend, SyncBackendKind::None) {
        return Err("No hay backend seleccionado".into());
    }
    let backend = state
        .backend(&config, webdav_password.as_deref().unwrap_or(""))
        .map_err(|e| e.to_string())?;
    backend.wipe().await.map_err(|e| e.to_string())?;
    state.clear_local_state().map_err(|e| e.to_string())
}

/// Borra solo la caché local del último merge (al desactivar la sync sin
/// tocar el servidor).
#[tauri::command]
pub fn sync_clear_local_cache(state: State<SyncManager>) -> Result<(), String> {
    state.clear_local_state().map_err(|e| e.to_string())
}

/// Rotación de passphrase: re-cifra el blob remoto con la nueva (fusionando
/// duplicados si los hubiera) y, opcionalmente, también el histórico de
/// snapshots. Devuelve cuántos snapshots se re-cifraron. Los snapshots que no
/// descifren con la passphrase antigua (rotaciones previas) se saltan y
/// quedan cifrados con la suya.
#[tauri::command]
pub async fn sync_rotate_passphrase(
    state: State<'_, SyncManager>,
    old_passphrase: String,
    new_passphrase: String,
    webdav_password: Option<String>,
    reencrypt_history: bool,
) -> Result<usize, String> {
    if new_passphrase.is_empty() {
        return Err("La nueva passphrase no puede estar vacía".into());
    }
    let config = state.load_config();
    if matches!(config.backend, SyncBackendKind::None) {
        return Err("No hay backend seleccionado".into());
    }
    let backend = state
        .backend(&config, webdav_password.as_deref().unwrap_or(""))
        .map_err(|e| e.to_string())?;

    // El histórico se lista ANTES de tocar nada: si no se puede leer, la
    // rotación falla sin haber cambiado la passphrase del estado remoto.
    let snapshots = if reencrypt_history {
        backend.list_snapshots().await.map_err(|e| e.to_string())?
    } else {
        Vec::new()
    };
    let blobs = backend.read_all().await.map_err(|e| e.to_string())?;
    if !blobs.is_empty() {
        let mut remote = SyncState::default();
        for bytes in &blobs {
            remote.merge(unpack_state(&old_passphrase, bytes).map_err(|e| e.to_string())?);
        }
        let packed = pack_state(&new_passphrase, &remote).map_err(|e| e.to_string())?;
        backend.write(&packed).await.map_err(|e| e.to_string())?;
    }

    let mut reencrypted = 0usize;
    if reencrypt_history {
        for snap in snapshots {
            let Some(bytes) = backend
                .read_snapshot(&snap.id)
                .await
                .map_err(|e| e.to_string())?
            else {
                continue;
            };
            let Ok(snapshot_state) = unpack_state(&old_passphrase, &bytes) else {
                continue;
            };
            let packed = pack_state(&new_passphrase, &snapshot_state).map_err(|e| e.to_string())?;
            backend
                .write_snapshot(&snap.id, &packed)
                .await
                .map_err(|e| e.to_string())?;
            reencrypted += 1;
        }
    }
    Ok(reencrypted)
}

/// Exporta el estado a un fichero cifrado (`.rustty-sync.bin`) con la
/// passphrase indicada. No requiere backend ni configuración previa: sirve
/// de backup portable, transferible por USB/email.
/// Comando **async**: el scrypt de `age` tarda cientos de ms; fuera del hilo
/// principal para no congelar la UI al exportar.
///
/// La ruta es la que el usuario eligió en [`fs_pick`] (`grant`, de escritura).
#[tauri::command]
pub async fn sync_export_file(
    grants: State<'_, FileGrants>,
    grant: String,
    passphrase: String,
    state: SyncState,
) -> Result<(), String> {
    let path = grants.take(&grant, GrantMode::Write)?;
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = pack_state(&passphrase, &state).map_err(|e| e.to_string())?;
        // Escritura atómica: un backup interrumpido a medias quedaría corrupto
        // y no descifraría al importarlo.
        write_atomic(&path, &bytes).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("La exportación no respondió: {e}"))?
}

/// Importa un fichero cifrado y devuelve el estado descifrado. El frontend
/// luego decide si reemplaza, fusiona o solo previsualiza.
/// Comando **async**: simétrico a `sync_export_file` (scrypt en descifrado).
/// La ruta es la que el usuario eligió en [`fs_pick`] (`grant`, de lectura).
#[tauri::command]
pub async fn sync_import_file(
    grants: State<'_, FileGrants>,
    grant: String,
    passphrase: String,
) -> Result<SyncState, String> {
    let path = grants.take(&grant, GrantMode::Read)?;
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
        unpack_state(&passphrase, &bytes).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("La importación no respondió: {e}"))?
}

/// Lista los snapshots históricos disponibles en el backend remoto.
/// Devuelve `Vec<SnapshotEntry>` (id, label, modified). Si el backend no
/// guarda histórico (None) o aún no hay copias, devuelve la lista vacía.
#[tauri::command]
pub async fn sync_list_snapshots(
    state: State<'_, SyncManager>,
    webdav_password: Option<String>,
) -> Result<Vec<SnapshotEntry>, String> {
    let config = state.load_config();
    if matches!(config.backend, SyncBackendKind::None) {
        return Ok(Vec::new());
    }
    let backend = state
        .backend(&config, webdav_password.as_deref().unwrap_or(""))
        .map_err(|e| e.to_string())?;
    backend.list_snapshots().await.map_err(|e| e.to_string())
}

/// Descarga un snapshot, lo descifra y devuelve el `SyncState`.
/// El frontend lo aplica con la misma rutina que importFromFile.
#[tauri::command]
pub async fn sync_read_snapshot(
    state: State<'_, SyncManager>,
    snapshot_id: String,
    passphrase: String,
    webdav_password: Option<String>,
) -> Result<SyncState, String> {
    let config = state.load_config();
    if matches!(config.backend, SyncBackendKind::None) {
        return Err("Sincronización no habilitada".into());
    }
    let backend = state
        .backend(&config, webdav_password.as_deref().unwrap_or(""))
        .map_err(|e| e.to_string())?;
    let bytes = backend
        .read_snapshot(&snapshot_id)
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Snapshot no encontrado".to_string())?;
    unpack_state(&passphrase, &bytes).map_err(|e| e.to_string())
}

// ─── Log de diagnóstico de la aplicación ─────────────────────────────────────

/// Estado del log técnico: dónde escribe, cuánto ocupa y con qué nivel.
#[derive(serde::Serialize)]
pub struct AppLogInfo {
    /// Carpeta efectiva en la que se está escribiendo ahora mismo.
    pub dir: String,
    /// Fichero de log completo (`<dir>/rustty.log`).
    pub file: String,
    /// `false` si todavía no se ha escrito nada (primer arranque tras cambiarlo).
    pub exists: bool,
    pub size_bytes: u64,
    /// Nivel efectivo de este proceso: `info`, `debug`, …
    pub level: String,
    /// Carpeta elegida por el usuario, si la hay. Puede diferir de `dir` cuando
    /// la configurada no se pudo escribir y se cayó a la del sistema.
    pub configured_dir: Option<String>,
    /// `true` cuando el log **no** está en la carpeta estándar del sistema.
    pub custom: bool,
}

/// Carpeta en la que este proceso está escribiendo el log.
///
/// Si no se forzó ninguna, es la del sistema operativo, que solo conoce el
/// `AppHandle` (varía por plataforma). Sin ella no hay nada que enseñar.
fn app_log_dir_path(app: &AppHandle, state: &State<AppLogDir>) -> Result<PathBuf, String> {
    if let Some(dir) = state.0.clone() {
        return Ok(dir);
    }
    tauri::Manager::path(app)
        .app_log_dir()
        .map_err(|e| e.to_string())
}

/// Devuelve el estado del log técnico para la sección de diagnóstico.
#[tauri::command]
pub fn app_log_info(
    app: AppHandle,
    state: State<AppLogDir>,
    level: State<AppLogLevel>,
    data_dir: State<DataDir>,
) -> Result<AppLogInfo, String> {
    let dir = app_log_dir_path(&app, &state)?;
    let file = dir.join(app_log::LOG_FILE_NAME);
    let meta = std::fs::metadata(&file).ok();
    let cfg = app_log::load_config(&data_dir.0);
    Ok(AppLogInfo {
        dir: dir.to_string_lossy().into_owned(),
        file: file.to_string_lossy().into_owned(),
        exists: meta.is_some(),
        size_bytes: meta.map(|m| m.len()).unwrap_or(0),
        level: app_log::level_name(level.0).to_string(),
        configured_dir: cfg.dir.clone(),
        custom: state.0.is_some(),
    })
}

/// Guarda la carpeta y el nivel del log. **Se aplica al reiniciar**: el logger
/// se instala una sola vez por proceso.
///
/// `dir` vacío o `None` vuelve a la carpeta del sistema. Una carpeta que no se
/// pueda escribir se rechaza aquí, con el error a la vista, en vez de
/// descubrirse en el siguiente arranque cuando ya no hay log que lo cuente.
#[tauri::command]
pub fn app_log_set_config(
    data_dir: State<DataDir>,
    dir: Option<String>,
    level: Option<String>,
) -> Result<(), String> {
    let dir = dir.map(|d| d.trim().to_string()).filter(|d| !d.is_empty());
    if let Some(ref d) = dir {
        app_log::probe_writable(Path::new(d))?;
    }
    let level = level
        .map(|l| l.trim().to_ascii_lowercase())
        .filter(|l| !l.is_empty());
    app_log::save_config(&data_dir.0, &app_log::LogConfig { dir, level })
}

/// Devuelve la cola del fichero de log (como mucho 256 KiB) para verlo sin
/// salir de la aplicación.
#[tauri::command]
pub fn app_log_tail(app: AppHandle, state: State<AppLogDir>) -> Result<String, String> {
    let file = app_log_dir_path(&app, &state)?.join(app_log::LOG_FILE_NAME);
    if !file.exists() {
        return Ok(String::new());
    }
    app_log::tail(&file, app_log::TAIL_MAX_BYTES)
}

/// Registra en el log un error del frontend (excepción no capturada o promesa
/// rechazada).
///
/// Un fallo de JavaScript solo existía en la consola del webview, que en una
/// build de release nadie abre: quedaba fuera del informe de fallo justo cuando
/// más falta hace. El mensaje se recorta porque una traza de pila puede ser
/// enorme y el log tiene rotación acotada.
#[tauri::command]
pub fn app_log_frontend(level: String, message: String) {
    const MAX: usize = 4_000;
    let mut texto = message;
    if texto.len() > MAX {
        texto.truncate(MAX);
        texto.push_str(" […recortado]");
    }
    match level.trim() {
        "warn" => log::warn!("[ui] {texto}"),
        "info" => log::info!("[ui] {texto}"),
        "debug" => log::debug!("[ui] {texto}"),
        _ => log::error!("[ui] {texto}"),
    }
}

// ─── Retención de logs de sesión ──────────────────────────────────────────────

/// Resumen del contenido de la carpeta de logs de sesión.
#[derive(serde::Serialize)]
pub struct SessionLogsInfo {
    pub count: usize,
    pub total_bytes: u64,
}

/// Resultado de una limpieza (poda) de la carpeta de logs de sesión.
#[derive(serde::Serialize)]
pub struct SessionLogsPruneResult {
    pub removed: usize,
    pub freed_bytes: u64,
}

/// Ruta efectiva por defecto de la carpeta de logs de sesión
/// (`<data_dir>/session_logs`). Coincide con el destino que usa
/// `resolve_log_path` cuando el perfil no fija una carpeta propia.
fn session_logs_path(data_dir: &State<crate::DataDir>) -> PathBuf {
    data_dir.0.join("session_logs")
}

/// Devuelve la ruta efectiva por defecto de los logs de sesión.
#[tauri::command]
pub fn session_logs_dir(data_dir: State<crate::DataDir>) -> Result<String, String> {
    Ok(session_logs_path(&data_dir).to_string_lossy().into_owned())
}

/// Recorre la carpeta de logs y devuelve cuántos ficheros hay y su tamaño total.
/// Si la carpeta no existe devuelve ceros. Solo cuenta ficheros regulares.
#[tauri::command]
pub fn session_logs_list(data_dir: State<crate::DataDir>) -> Result<SessionLogsInfo, String> {
    let dir = session_logs_path(&data_dir);
    let mut count = 0usize;
    let mut total_bytes = 0u64;
    let entries = match std::fs::read_dir(&dir) {
        Ok(e) => e,
        Err(ref err) if err.kind() == std::io::ErrorKind::NotFound => {
            return Ok(SessionLogsInfo { count, total_bytes });
        }
        Err(err) => return Err(err.to_string()),
    };
    for entry in entries.flatten() {
        // `metadata()` no sigue symlinks: descarta directorios y enlaces.
        if let Ok(meta) = entry.metadata() {
            if meta.is_file() {
                count += 1;
                total_bytes += meta.len();
            }
        }
    }
    Ok(SessionLogsInfo { count, total_bytes })
}

/// Borra logs de sesión antiguos. Primero elimina los más viejos que
/// `max_age_days` (por fecha de modificación) y, si tras eso el total
/// sigue por encima de `max_total_mb`, sigue borrando del más antiguo al
/// más reciente hasta bajar del límite. Si ambos son `None` no borra nada.
///
/// Conservador: solo toca ficheros regulares dentro de la carpeta (no
/// subdirectorios ni symlinks, que `metadata()` descarta por no ser file).
#[tauri::command]
pub fn session_logs_prune(
    data_dir: State<crate::DataDir>,
    max_age_days: Option<u32>,
    max_total_mb: Option<u64>,
) -> Result<SessionLogsPruneResult, String> {
    let mut removed = 0usize;
    let mut freed_bytes = 0u64;

    if max_age_days.is_none() && max_total_mb.is_none() {
        return Ok(SessionLogsPruneResult {
            removed,
            freed_bytes,
        });
    }

    let dir = session_logs_path(&data_dir);
    let entries = match std::fs::read_dir(&dir) {
        Ok(e) => e,
        Err(ref err) if err.kind() == std::io::ErrorKind::NotFound => {
            return Ok(SessionLogsPruneResult {
                removed,
                freed_bytes,
            });
        }
        Err(err) => return Err(err.to_string()),
    };

    // Recopila ficheros regulares con tamaño y mtime.
    struct LogFile {
        path: PathBuf,
        size: u64,
        modified: std::time::SystemTime,
    }
    let mut files: Vec<LogFile> = Vec::new();
    for entry in entries.flatten() {
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_file() {
            continue;
        }
        let modified = meta.modified().unwrap_or(std::time::UNIX_EPOCH);
        files.push(LogFile {
            path: entry.path(),
            size: meta.len(),
            modified,
        });
    }

    // Más antiguos primero.
    files.sort_by_key(|f| f.modified);

    // 1) Poda por edad.
    if let Some(days) = max_age_days {
        let cutoff = std::time::SystemTime::now()
            .checked_sub(std::time::Duration::from_secs(days as u64 * 86_400));
        if let Some(cutoff) = cutoff {
            files.retain(|f| {
                if f.modified < cutoff {
                    if std::fs::remove_file(&f.path).is_ok() {
                        removed += 1;
                        freed_bytes += f.size;
                    }
                    false
                } else {
                    true
                }
            });
        }
    }

    // 2) Poda por tamaño total (sobre los que quedan, del más antiguo al más nuevo).
    if let Some(max_mb) = max_total_mb {
        let max_bytes = max_mb.saturating_mul(1_048_576);
        let mut total: u64 = files.iter().map(|f| f.size).sum();
        for f in &files {
            if total <= max_bytes {
                break;
            }
            if std::fs::remove_file(&f.path).is_ok() {
                removed += 1;
                freed_bytes += f.size;
                total = total.saturating_sub(f.size);
            }
        }
    }

    Ok(SessionLogsPruneResult {
        removed,
        freed_bytes,
    })
}

// ─── Snapshots de pantalla por sesión (restaurar sesión anterior) ────────────
//
// Guardan lo último que se vio en el terminal de una conexión (serializado por
// el frontend con sus secuencias ANSI) para poder repintarlo como scrollback al
// reconectar. Es restauración *visual*, no reanudación del proceso remoto.
// Un fichero por perfil en `<data_dir>/session_snapshots/<profile_id>.snapshot`
// con permisos 0o600. Nunca se sincroniza ni se captura en sesiones privadas.

fn session_snapshots_dir(data_dir: &State<crate::DataDir>) -> PathBuf {
    data_dir.0.join("session_snapshots")
}

/// Solo caracteres seguros para nombre de fichero (evita path traversal).
fn valid_snapshot_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Escribe el snapshot de forma atómica y privada (0600 en Unix): el contenido
/// del terminal es sensible y un corte a mitad no debe dejar el fichero truncado.
fn write_snapshot_file(path: &Path, data: &[u8]) -> std::io::Result<()> {
    crate::atomic_file::write(path, data, true)
}

/// Guarda (o reemplaza) el snapshot de pantalla del perfil.
#[tauri::command]
pub fn session_snapshot_set(
    data_dir: State<crate::DataDir>,
    profile_id: String,
    content: String,
) -> Result<(), String> {
    if !valid_snapshot_id(&profile_id) {
        return Err("Identificador de perfil no válido".to_string());
    }
    let dir = session_snapshots_dir(&data_dir);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(format!("{profile_id}.snapshot"));
    write_snapshot_file(&path, content.as_bytes()).map_err(|e| e.to_string())
}

/// Devuelve el snapshot guardado del perfil, o `None` si no hay.
#[tauri::command]
pub fn session_snapshot_get(
    data_dir: State<crate::DataDir>,
    profile_id: String,
) -> Result<Option<String>, String> {
    if !valid_snapshot_id(&profile_id) {
        return Err("Identificador de perfil no válido".to_string());
    }
    let path = session_snapshots_dir(&data_dir).join(format!("{profile_id}.snapshot"));
    match std::fs::read_to_string(&path) {
        Ok(s) => Ok(Some(s)),
        Err(ref e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// Borra el snapshot del perfil (idempotente).
#[tauri::command]
pub fn session_snapshot_delete(
    data_dir: State<crate::DataDir>,
    profile_id: String,
) -> Result<(), String> {
    if !valid_snapshot_id(&profile_id) {
        return Err("Identificador de perfil no válido".to_string());
    }
    let path = session_snapshots_dir(&data_dir).join(format!("{profile_id}.snapshot"));
    match std::fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(ref e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Lista los `profile_id` que tienen snapshot guardado (para el menú contextual).
#[tauri::command]
pub fn session_snapshot_list(data_dir: State<crate::DataDir>) -> Result<Vec<String>, String> {
    let dir = session_snapshots_dir(&data_dir);
    let entries = match std::fs::read_dir(&dir) {
        Ok(e) => e,
        Err(ref e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.to_string()),
    };
    let mut ids = Vec::new();
    for entry in entries.flatten() {
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_file() {
            continue;
        }
        if let Some(name) = entry.file_name().to_str() {
            if let Some(id) = name.strip_suffix(".snapshot") {
                ids.push(id.to_string());
            }
        }
    }
    Ok(ids)
}

// ─── Preguntas al ejecutar (`${ask:}`) ───────────────────────────────────────

/// Escanea los campos de texto del perfil que pasan por el motor de sustitución
/// y devuelve los `${ask:Etiqueta|op1|op2}` únicos (en orden de aparición). El
/// frontend usa esto para, antes de conectar, preguntar al usuario cada valor y
/// pasarlo de vuelta como `ask_answers`.
///
/// Campos cubiertos: la **contraseña propia** del perfil cuando
/// `password_source == own` (la que el usuario guardó en el keyring como
/// `password:<id>`) y, en un perfil SSH, el comando al conectar y los valores
/// de sus variables de entorno. Otros orígenes de la contraseña (KeePass/
/// maestra) no llevan `${ask:}`.
#[tauri::command]
pub fn template_asks(
    profile_state: State<'_, ProfileManager>,
    profile_id: String,
) -> Result<Vec<credentials::AskSpec>, String> {
    use crate::profiles::PasswordSource;

    let profiles = profile_state.load_all().map_err(|e| e.to_string())?;
    let profile = profiles
        .into_iter()
        .find(|p| p.id == profile_id)
        .ok_or_else(|| format!("Perfil {} no encontrado", profile_id))?;

    // Solo la contraseña propia pasa por el motor con posibles `${ask:}`.
    let has_keepass = profile
        .keepass_entry_uuid
        .as_deref()
        .is_some_and(|s| !s.is_empty());
    // Leemos la contraseña guardada en el keyring (si la hay) para escanearla.
    let stored = if profile.password_source != PasswordSource::Own || has_keepass {
        None
    } else {
        keyring::Entry::new(keyring_scope::SERVICE, &format!("password:{}", profile.id))
            .ok()
            .and_then(|e| e.get_password().ok())
    };
    let mut asks = stored.as_deref().map(credentials::collect_asks).unwrap_or_default();
    if profile.connection_type == "ssh" {
        asks.extend(crate::remote_launch::collect_asks(&profile, true));
    }

    // Deduplicamos por etiqueta conservando el orden de aparición.
    let mut seen = std::collections::HashSet::new();
    let asks = asks
        .into_iter()
        .filter(|a| seen.insert(a.label.clone()))
        .collect();
    Ok(asks)
}

// ─── Catálogo de credenciales (master / var / secret) ────────────────────────

/// Lista los metadatos del catálogo. NUNCA incluye valores secretos: para
/// `Master`/`Secret` el `value` es siempre `None` (vive en el keyring); para
/// `Var` puede traer el valor por no ser secreto.
#[tauri::command]
pub fn master_cred_list(store: State<CredentialStore>) -> Result<Vec<CredentialMeta>, String> {
    store.load_all().map_err(|e| e.to_string())
}

/// Crea (si `id` es `None`, genera UUID) o actualiza una credencial. Valida que
/// el nombre no tenga espacios y sea único (case-sensitive) dentro del mismo
/// `kind`. Para `Master`/`Secret`, escribe `value` al keyring y NO al catálogo;
/// para `Var`, guarda `value` en el catálogo. Devuelve la credencial resultante.
#[tauri::command]
pub fn master_cred_set(
    store: State<CredentialStore>,
    id: Option<String>,
    name: String,
    kind: CredentialKind,
    description: Option<String>,
    value: Option<String>,
) -> Result<CredentialMeta, String> {
    credentials::cred_set(&store, id, name, kind, description, value).map_err(|e| e.to_string())
}

/// Aplica unos metadatos sincronizados (upsert por id) en `credentials.json`
/// SIN tocar el keyring. Lo usa la sincronización para reescribir el catálogo
/// con los metadatos remotos conservando el `id`. Para `Var` conserva el valor;
/// para `Master`/`Secret` el valor queda `None` (viaja aparte como `secret:*`).
#[tauri::command]
pub fn master_cred_import(
    store: State<CredentialStore>,
    meta: CredentialMeta,
) -> Result<(), String> {
    credentials::cred_import(&store, meta).map_err(|e| e.to_string())
}

/// Elimina la credencial del catálogo y su valor del keyring. Si `force` es
/// `false` y algún perfil la referencia, falla indicando cuántos la usan.
#[tauri::command]
pub fn master_cred_delete(
    store: State<CredentialStore>,
    data_dir: State<DataDir>,
    id: String,
    force: bool,
) -> Result<(), String> {
    credentials::cred_delete(&store, &data_dir.0, id, force).map_err(|e| e.to_string())
}

// ─── Motor de scripts (recetas interactivas por host) ────────────────────────

/// Devuelve todos los scripts guardados.
#[tauri::command]
pub fn scripts_get_all(state: State<ScriptManager>) -> Result<Vec<Script>, String> {
    state.get_all()
}

/// Crea o actualiza un script (upsert por id). Refresca `updatedAt` y guarda de
/// forma atómica. `scripts.json` nunca contiene secretos.
#[tauri::command]
pub fn scripts_save(state: State<ScriptManager>, script: Script) -> Result<(), String> {
    state.upsert(script)
}

/// Upsert de un script sincronizado o restaurado de un backup: a diferencia
/// de `scripts_save`, preserva `updatedAt`/`createdAt` (lo exige el LWW).
#[tauri::command]
pub fn scripts_import(state: State<ScriptManager>, script: Script) -> Result<(), String> {
    state.import(script)
}

/// Elimina un script por id.
#[tauri::command]
pub fn scripts_delete(state: State<ScriptManager>, id: String) -> Result<(), String> {
    state.delete(&id)
}

/// Previsualiza, por host, los comandos (`send`) que se ejecutarían con la
/// sustitución de params/`${}` aplicada, REDACTANDO los marcadores de secreto
/// (`${secret:}`/`${master:}` → `••••`). No envía nada.
#[tauri::command]
pub fn scripts_preview(
    state: State<'_, ScriptManager>,
    profiles_state: State<'_, ProfileManager>,
    cred_state: State<'_, CredentialStore>,
    script_id: String,
    profile_ids: Vec<String>,
    params: std::collections::HashMap<String, String>,
) -> Result<Vec<HostPreview>, String> {
    let script = state
        .get(&script_id)?
        .ok_or_else(|| format!("Script {script_id} no encontrado"))?;
    let profiles = profiles_state.load_all().map_err(|e| e.to_string())?;
    let catalog = cred_state.load_all().map_err(|e| e.to_string())?;

    let mut previews = Vec::new();
    for pid in &profile_ids {
        let Some(mut profile) = profiles.iter().find(|p| &p.id == pid).cloned() else {
            continue;
        };
        credentials::substitute_connection_fields(&mut profile, &cred_state);
        let commands = crate::scripts::runner::preview_commands(
            &profile,
            &script.steps,
            catalog.clone(),
            params.clone(),
        );
        previews.push(HostPreview {
            profile_id: pid.clone(),
            host: profile.host.clone(),
            name: profile.name.clone(),
            commands,
        });
    }
    Ok(previews)
}

/// Lanza el fan-out de un script sobre los `profile_ids` (ya resueltos por el
/// frontend). Spawnea las tareas y devuelve enseguida: el progreso llega por los
/// eventos `script-*-{run_id}`.
///
/// `async`, como `ssh_connect`: los secretos de los destinos y de sus saltos
/// salen del keyring, y eso no debe frenar el hilo principal.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn scripts_run(
    app: AppHandle,
    state: State<'_, ScriptManager>,
    profiles_state: State<'_, ProfileManager>,
    cred_state: State<'_, CredentialStore>,
    script_id: String,
    run_id: String,
    profile_ids: Vec<String>,
    options: RunOptions,
    // Ruta de saltos de cada host (id de perfil destino → ids de los perfiles-
    // salto, en orden), como la calcula la interfaz. Un host sin entrada (o sin
    // el mapa) sale por su ruta propia. Los secretos de los saltos salen del
    // keyring/KeePass/maestra, como los de los destinos.
    routes: Option<std::collections::HashMap<String, Vec<String>>>,
    jump_pool: State<'_, JumpPool>,
) -> Result<(), String> {
    let script = state
        .get(&script_id)?
        .ok_or_else(|| format!("Script {script_id} no encontrado"))?;
    let profiles = profiles_state.load_all().map_err(|e| e.to_string())?;
    let catalog = cred_state.load_all().map_err(|e| e.to_string())?;

    // Credenciales alternativas del run (si las hay): se resuelven una sola
    // vez y se aplican a todos los hosts del fan-out.
    let run_creds = options
        .credentials
        .as_ref()
        .map(|c| resolve_run_credentials(c, &cred_state))
        .transpose()?;

    let mut hosts = Vec::new();
    for pid in &profile_ids {
        let mut profile = profiles
            .iter()
            .find(|p| &p.id == pid)
            .cloned()
            .ok_or_else(|| format!("Perfil {pid} no encontrado"))?;
        credentials::substitute_connection_fields(&mut profile, &cred_state);
        let (password, passphrase) = match &run_creds {
            Some((user, pw)) => {
                if let Some(u) = user {
                    profile.username = u.clone();
                }
                // Credenciales explícitas ⇒ autenticación por contraseña.
                profile.auth_type = crate::profiles::AuthType::Password;
                (Some(pw.clone()), None)
            }
            None => resolve_connection_credentials(&profile, &cred_state, &options.params)?,
        };
        let jumps: Option<Vec<JumpRequest>> = routes.as_ref().and_then(|r| r.get(pid)).map(|ids| {
            ids.iter()
                .map(|id| JumpRequest {
                    profile_id: id.clone(),
                    password: None,
                    passphrase: None,
                    ask_answers: Some(options.params.clone()),
                })
                .collect()
        });
        let routing = app_routing(
            &profiles,
            &profile,
            password.as_deref(),
            passphrase.as_deref(),
            jumps.as_deref(),
            &cred_state,
            &jump_pool,
        )
        .map_err(|e| format!("{}: {}", profile.name, e.message))?;
        hosts.push(crate::scripts::runner::ResolvedHost {
            profile,
            password,
            passphrase,
            routing,
        });
    }
    if hosts.is_empty() {
        return Err("No hay hosts objetivo para el script".into());
    }

    let handle = state.register_run(&run_id, &profile_ids);
    let registry = state.runs();
    crate::scripts::runner::spawn_run(
        app,
        run_id,
        hosts,
        script.steps,
        options,
        catalog,
        handle,
        registry,
    );
    Ok(())
}

/// Aborta un run completo (`profile_id == None`) o un host concreto.
#[tauri::command]
pub fn scripts_abort(
    state: State<'_, ScriptManager>,
    run_id: String,
    profile_id: Option<String>,
) -> Result<(), String> {
    state.abort(&run_id, profile_id.as_deref());
    Ok(())
}

/// Devuelve el historial de ejecuciones (las más recientes primero).
#[tauri::command]
pub fn scripts_history_get(
    state: State<'_, ScriptManager>,
) -> Result<Vec<crate::scripts::RunRecord>, String> {
    state.history_get()
}

/// Guarda una ejecución en el historial. El registro llega ya redactado desde
/// el frontend (la salida emitida pasó por `redact_secrets`); el backend lo
/// persiste en privado (0600) y recorta al tope.
#[tauri::command]
pub fn scripts_history_save(
    state: State<'_, ScriptManager>,
    record: crate::scripts::RunRecord,
) -> Result<(), String> {
    state.history_save(record)
}

/// Vacía el historial de ejecuciones.
#[tauri::command]
pub fn scripts_history_clear(state: State<'_, ScriptManager>) -> Result<(), String> {
    state.history_clear()
}

/// Resuelve las credenciales de CONEXIÓN de un perfil para el motor de scripts:
/// contraseña (keyring/KeePass/maestra, con sustitución de `${}`) y passphrase de
/// clave privada (keyring). No expone nada; se pasa directamente al runner.
pub(crate) fn resolve_connection_credentials(
    profile: &ConnectionProfile,
    store: &CredentialStore,
    params: &std::collections::HashMap<String, String>,
) -> Result<(Option<String>, Option<String>), String> {
    let password = resolve_stored_password(profile, store, params)?;
    Ok((password, stored_passphrase(profile)))
}

/// La contraseña guardada del perfil: la propia del keyring (origen `Own` sin
/// KeePass) pasada por el motor de sustitución, o la de KeePass o la credencial
/// maestra (`resolve_profile_password`).
pub(crate) fn resolve_stored_password(
    profile: &ConnectionProfile,
    store: &CredentialStore,
    params: &std::collections::HashMap<String, String>,
) -> Result<Option<String>, String> {
    let has_keepass = profile
        .keepass_entry_uuid
        .as_deref()
        .is_some_and(|s| !s.is_empty());
    // Contraseña propia guardada en el keyring (solo origen Own sin KeePass);
    // los orígenes Master/KeePass los resuelve `resolve_profile_password`.
    let stored_pw = if matches!(profile.password_source, PasswordSource::Own) && !has_keepass {
        keyring::Entry::new(keyring_scope::SERVICE, &format!("password:{}", profile.id))
            .ok()
            .and_then(|e| e.get_password().ok())
    } else {
        None
    };
    resolve_profile_password(profile, store, stored_pw, Some(params.clone()))
}

/// La passphrase guardada de la clave del perfil (solo si autentica por clave).
pub(crate) fn stored_passphrase(profile: &ConnectionProfile) -> Option<String> {
    if profile.auth_type != AuthType::PublicKey {
        return None;
    }
    keyring::Entry::new(keyring_scope::SERVICE, &format!("passphrase:{}", profile.id))
        .ok()
        .and_then(|e| e.get_password().ok())
}

/// Resuelve las credenciales alternativas de un run de scripts a
/// `(usuario, contraseña)`. Un usuario `None` conserva el de cada perfil.
fn resolve_run_credentials(
    over: &crate::scripts::RunCredentials,
    store: &CredentialStore,
) -> Result<(Option<String>, String), String> {
    use crate::scripts::RunCredentials;
    let clean = |u: &Option<String>| u.clone().filter(|s| !s.trim().is_empty());
    match over {
        RunCredentials::Master { id, username } => {
            let catalog = store.load_all().map_err(|e| e.to_string())?;
            let Some(cred) = catalog
                .iter()
                .find(|c| c.id == *id && c.kind == CredentialKind::Master)
            else {
                return Err("Credencial maestra no encontrada".to_string());
            };
            let value = credentials::resolve_master(&catalog, &cred.name)
                .ok_or_else(|| "Credencial maestra sin valor en el keyring".to_string())?;
            Ok((clean(username), value))
        }
        RunCredentials::Keepass { uuid, username } => {
            if !keepass_manager::status().unlocked {
                return Err("KeePass está bloqueada; desbloquéala en Preferencias".to_string());
            }
            let password =
                keepass_manager::get_property(uuid, keepass_manager::EntryProperty::Password)
                    .map_err(|e| e.to_string())?
                    .filter(|p| !p.is_empty())
                    .ok_or_else(|| format!("Entrada KeePass {uuid} sin contraseña"))?;
            // Sin usuario explícito se usa el de la propia entrada KeePass.
            let user = match clean(username) {
                Some(u) => Some(u),
                None => {
                    keepass_manager::get_property(uuid, keepass_manager::EntryProperty::Username)
                        .map_err(|e| e.to_string())?
                        .filter(|u| !u.is_empty())
                }
            };
            Ok((user, password))
        }
        RunCredentials::Manual { username, password } => {
            if password.is_empty() {
                return Err("La contraseña del run no puede estar vacía".to_string());
            }
            Ok((clean(username), password.clone()))
        }
    }
}

// ─── Autostart ────────────────────────────────────────────────────────────────

/// Activa o desactiva el arranque automático con el sistema.
///
/// Si `enable` es `true` y `minimized` es `true`, la entrada del SO incluye
/// el argumento `--minimized` para que la app arranque en el tray sin mostrar
/// la ventana. Si `enable` es `false`, elimina la entrada del SO.
///
/// Usa `auto_launch::AutoLaunchBuilder` directamente para poder construir la
/// entrada con o sin `--minimized` en tiempo de ejecución. Es el **único**
/// mecanismo de autostart: tanto el alta/baja (`autostart_apply`) como la
/// consulta de estado (`autostart_is_enabled`) comparten este builder, así que
/// el toggle del frontend nunca se desincroniza de la entrada real del SO.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn autostart_handle(minimized: bool) -> Result<auto_launch::AutoLaunch, String> {
    use auto_launch::AutoLaunchBuilder;

    let exe = std::env::current_exe().map_err(|e| e.to_string())?;

    #[cfg(target_os = "linux")]
    let app_path = {
        // En AppImage preferimos registrar el AppImage en lugar del binario interno.
        std::env::var("APPIMAGE").unwrap_or_else(|_| exe.display().to_string())
    };
    #[cfg(not(target_os = "linux"))]
    let app_path = exe.display().to_string();

    let mut builder = AutoLaunchBuilder::new();
    builder.set_app_name("Rustty");
    builder.set_app_path(&app_path);

    #[cfg(target_os = "macos")]
    {
        // macOS: usar Launch Agent (plist en ~/Library/LaunchAgents/)
        builder.set_macos_launch_mode(auto_launch::MacOSLaunchMode::LaunchAgent);
        // Si el exe está dentro de un .app, registrar el bundle
        let path_str = exe
            .canonicalize()
            .map(|p| p.display().to_string())
            .unwrap_or_else(|_| exe.display().to_string());
        let parts: Vec<&str> = path_str.split(".app/").collect();
        if parts.len() == 2 {
            builder.set_app_path(&format!("{}.app", parts[0]));
        }
    }

    if minimized {
        builder.set_args(&["--minimized"]);
    }

    builder.build().map_err(|e| e.to_string())
}

#[tauri::command]
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn autostart_apply(enable: bool, minimized: bool) -> Result<(), String> {
    let al = autostart_handle(enable && minimized)?;
    if enable {
        al.enable().map_err(|e| e.to_string())
    } else {
        al.disable().map_err(|e| e.to_string())
    }
}

/// Devuelve `true` si la entrada de autostart del SO está activa. Los args
/// (`--minimized`) no afectan a la detección, que se hace por `app_name`.
#[tauri::command]
#[cfg(not(any(target_os = "android", target_os = "ios")))]
pub fn autostart_is_enabled() -> Result<bool, String> {
    autostart_handle(false)?
        .is_enabled()
        .map_err(|e| e.to_string())
}

/// Versión no-op para plataformas móviles (Android/iOS): el autostart no aplica.
#[tauri::command]
#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn autostart_apply(_enable: bool, _minimized: bool) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
#[cfg(any(target_os = "android", target_os = "ios"))]
pub fn autostart_is_enabled() -> Result<bool, String> {
    Ok(false)
}

/// Devuelve `true` si la app fue lanzada con el argumento `--minimized`
/// (es decir, por el autostart del SO con la opción "arrancar minimizado").
/// El frontend lo consulta al arrancar para ocultar la ventana al tray.
#[tauri::command]
pub fn is_launched_minimized(state: State<LaunchMinimized>) -> bool {
    state.0
}

/// Vuelca el índice de workspaces (`{id, name}`) a `workspaces.json` para que
/// la CLI, que no tiene las preferencias del frontend, pueda listar y filtrar
/// por nombre de workspace. La interfaz lo llama al guardar preferencias.
#[tauri::command]
pub fn save_workspace_index(
    data_dir: State<'_, DataDir>,
    items: Vec<crate::workspace_index::WorkspaceEntry>,
) -> Result<(), String> {
    crate::workspace_index::save(&data_dir.0, &items)
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Deja el idioma de la interfaz en el directorio de datos (`cli-language.json`)
/// para que la CLI hable el mismo: `lang` es el elegido en Preferencias
/// (`None` = «Sistema») y `detected`, el que la interfaz detectó para
/// «Sistema». La CLI solo habla español e inglés (ver `cli_lang`). La interfaz
/// lo llama al arrancar y al guardar preferencias, solo cuando cambia.
#[tauri::command]
pub fn save_cli_language(
    data_dir: State<'_, DataDir>,
    lang: Option<String>,
    detected: Option<String>,
) -> Result<(), String> {
    crate::cli_lang::save(&data_dir.0, &crate::cli_lang::SavedLanguage { lang, detected })
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Índice de workspaces tal como está en disco. La interfaz lo consulta al
/// arrancar para dar nombre a los workspaces que solo existen en los perfiles
/// (p. ej. uno creado por `rustty --import`).
#[tauri::command]
pub fn load_workspace_index(
    data_dir: State<'_, DataDir>,
) -> Vec<crate::workspace_index::WorkspaceEntry> {
    crate::workspace_index::load(&data_dir.0)
}

/// Muestra la ventana principal en cuanto el documento tiene algo que pintar.
///
/// Lo pide `public/boot.js` al terminar el parseo del HTML —con el CSS ya
/// aplicado y **antes** de que el bundle se evalúe, que es el tramo largo del
/// arranque— para que la pantalla de carga se vea desde el primer momento;
/// `main.js` vuelve a pedirlo desde `init()` por si este camino no existiera.
/// Devuelve si la ventana se ha mostrado: lanzada con `--minimized` se queda
/// oculta y la bandeja sigue operativa.
#[tauri::command]
pub fn reveal_main_window(app: AppHandle, launched: State<LaunchMinimized>) -> bool {
    if launched.0 {
        return false;
    }
    let Some(window) = app.get_webview_window("main") else {
        return false;
    };
    // Tamaño, posición y maximizado antes de mostrarla. El plugin ya lo hizo al
    // crear la ventana; repetirlo es barato y deja la garantía en un solo sitio.
    let _ = window.restore_state(crate::WINDOW_STATE_FLAGS);
    window.show().is_ok()
}

/// Indica si la app se está ejecutando como AppImage en Linux (variable de
/// entorno `APPIMAGE` presente y no vacía). El frontend lo usa para habilitar
/// el updater de Tauri en Linux solo cuando es AppImage (el único formato que
/// el updater sabe actualizar in-place); el resto de formatos se actualizan por
/// el gestor de paquetes.
#[tauri::command]
pub fn is_appimage() -> bool {
    std::env::var("APPIMAGE")
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false)
}

/// Indica si la app corre dentro del sandbox de Flatpak. El frontend lo usa
/// para no ofrecer comprobación de actualizaciones: en Flatpak la versión la
/// gestiona el remote (Flathub) y avisar de releases de GitHub llevaría al
/// usuario a descargar un paquete que no es el que tiene instalado.
#[tauri::command]
pub fn is_flatpak() -> bool {
    crate::sandbox::in_flatpak()
}

// ─── Notas Markdown por conexión («runbooks») ───────────────────────────────

/// Lee la nota Markdown de un perfil. `None` si no existe.
#[tauri::command]
pub fn note_get(notes: State<NotesManager>, profile_id: String) -> Result<Option<NoteDoc>, String> {
    notes.read(&profile_id).map_err(|e| e.to_string())
}

/// Crea o actualiza la nota de un perfil. Fija `updated_at = now` y conserva
/// `created_at`. Devuelve el documento resultante.
#[tauri::command]
pub fn note_set(
    notes: State<NotesManager>,
    profile_id: String,
    body: String,
    title: String,
    connection: String,
    tags: Vec<String>,
) -> Result<NoteDoc, String> {
    notes
        .set(&profile_id, body, title, connection, tags)
        .map_err(|e| e.to_string())
}

/// Borra la nota de un perfil (idempotente).
#[tauri::command]
pub fn note_delete(notes: State<NotesManager>, profile_id: String) -> Result<(), String> {
    notes.delete(&profile_id).map_err(|e| e.to_string())
}

/// Resúmenes de todas las notas (índice del frontend: badge, búsqueda).
#[tauri::command]
pub fn note_list(notes: State<NotesManager>) -> Result<Vec<NoteSummary>, String> {
    notes.list().map_err(|e| e.to_string())
}

/// Volcado completo de notas (lo usa la sincronización para construir el estado).
#[tauri::command]
pub fn note_export_all(notes: State<NotesManager>) -> Result<Vec<NoteDoc>, String> {
    notes.export_all().map_err(|e| e.to_string())
}

/// Upsert de una nota sincronizada (preserva `updated_at`/`created_at`).
#[tauri::command]
pub fn note_import(notes: State<NotesManager>, doc: NoteDoc) -> Result<(), String> {
    notes.import(doc).map_err(|e| e.to_string())
}

/// Ruta de la carpeta `notes/` (para abrirla en el explorador del SO).
#[tauri::command]
pub fn notes_dir(notes: State<NotesManager>) -> Result<String, String> {
    Ok(notes.dir().to_string_lossy().to_string())
}

/// Estado de recuperación del store de perfiles tras la última carga. El
/// frontend lo consulta al arrancar: si `profiles.json` estaba dañado hay que
/// **decírselo al usuario**, no presentarle un catálogo vacío como si nada (el
/// siguiente guardado escribiría encima de la nada).
#[tauri::command]
pub fn profiles_recovery(profile_state: State<ProfileManager>) -> crate::atomic_file::Recovery {
    profile_state.last_recovery()
}

/// Fija la política de primera conexión SSH: `true` (default) exige confirmar la
/// huella de una host key nueva antes de aprenderla; `false` es el TOFU
/// automático clásico. La llama el frontend al cargar y al guardar preferencias.
#[tauri::command]
pub fn set_host_key_policy(strict: bool) {
    crate::host_keys::set_strict_first_connect(strict);
    persist_host_key_policy();
}

/// Fija la política ante una host key **cambiada**: `true` (default) pregunta
/// al usuario —aceptar reemplaza la entrada de known_hosts y la conexión
/// continúa—; `false` es el rechazo clásico con instrucciones manuales. La
/// llama el frontend al cargar y al guardar preferencias.
#[tauri::command]
pub fn set_host_key_change_policy(prompt: bool) {
    crate::host_keys::set_prompt_on_key_change(prompt);
    persist_host_key_policy();
}

/// Deja la política de host keys en el directorio de datos para la CLI, que
/// no ve las preferencias de la interfaz (viven en su `localStorage`). Un
/// fallo al escribirla no es grave: la CLI cae al default estricto.
fn persist_host_key_policy() {
    if let Err(e) = crate::host_keys::save_policy(&crate::resolve_data_dir()) {
        log::warn!("no se pudo guardar la política de host keys para la CLI: {e}");
    }
}

/// Respuesta del usuario a una confirmación de host key (`ssh-hostkey-prompt`).
/// Devuelve `false` si el `prompt_id` ya había caducado o se respondió antes.
#[tauri::command]
pub fn ssh_hostkey_response(prompt_id: String, accept: bool) -> bool {
    crate::host_keys::resolve_prompt(&prompt_id, accept)
}

/// Respuesta del usuario a una ronda de preguntas de la autenticación
/// interactiva (`ssh-auth-prompt`), el camino de la MFA/2FA. `responses` lleva
/// una respuesta por pregunta y en el mismo orden; `None` = el usuario canceló
/// y la conexión se aborta. Devuelve `false` si el `prompt_id` ya había
/// caducado o se respondió antes.
///
/// Las respuestas no se guardan en ninguna parte: se entregan al intercambio
/// SSH en curso y mueren con él.
#[tauri::command]
pub fn ssh_auth_prompt_response(prompt_id: String, responses: Option<Vec<String>>) -> bool {
    crate::auth_prompt::resolve_prompt(&prompt_id, responses)
}

/// «Usar código de KeePass» en el diálogo de MFA: contesta la pregunta
/// `prompt_id` con el TOTP de la entrada KeePass de su perfil, por el mismo
/// canal que [`ssh_auth_prompt_response`].
///
/// La interfaz solo manda el identificador de la pregunta. Qué entrada usar lo
/// sabe el backend (lo guardó al preguntar), que calcula el código y lo entrega
/// al intercambio SSH; aquí vuelve un [`crate::auth_prompt::TotpReply`] —
/// entregado, programado para el periodo siguiente o el motivo por el que no
/// se pudo—, **nunca** el código ni la semilla.
#[tauri::command]
pub fn ssh_auth_prompt_totp(prompt_id: String) -> crate::auth_prompt::TotpReply {
    crate::auth_prompt::answer_with_totp(&prompt_id)
}

/// ¿Sirve `pattern` como regex de la pregunta del código de verificación de un
/// perfil? La valida el motor que luego la aplica (el de Rust, no el de
/// JavaScript, que acepta construcciones que aquí no existen). Vacía = se usa
/// la de por defecto, que es válida.
#[tauri::command]
pub fn totp_prompt_pattern_check(pattern: String) -> bool {
    pattern.trim().is_empty() || crate::auth_totp::pattern_is_valid(&pattern)
}

/// Fija la política de primera conexión FTPS: `true` (default) exige confirmar la
/// huella de un certificado nuevo antes de guardarla; `false` es TOFU automático.
#[tauri::command]
pub fn set_ftps_cert_policy(strict: bool) {
    crate::ftps_certs::set_strict_first_connect(strict);
}

/// Respuesta del usuario a una confirmación de certificado FTPS (`ftps-cert-prompt`).
/// Devuelve `false` si el `prompt_id` ya había caducado o se respondió antes.
#[tauri::command]
pub fn ftps_cert_response(prompt_id: String, accept: bool) -> bool {
    crate::ftps_certs::resolve_prompt(&prompt_id, accept)
}

#[cfg(test)]
mod tests {
    use super::*;

    // La ejecución de comandos locales (stdout, código de salida, timeout,
    // cancelación y truncado) se prueba en `local_command.rs`, que es quien la
    // implementa. Aquí quedan las cuotas de las lecturas locales.

    /// La descarga suelta del panel arma la ruta local con el nombre que dio el
    /// servidor: uno que no sea un solo componente no puede salir de la carpeta.
    #[test]
    fn local_path_join_rechaza_nombres_que_salen_de_la_carpeta() {
        let base = std::env::temp_dir().to_string_lossy().into_owned();
        for bad in [
            "../.bashrc",
            "/etc/passwd",
            ".ssh/authorized_keys",
            "..\\x.bat",
            "a\\b",
            "..",
            ".",
            "",
        ] {
            let err = local_path_join(base.clone(), bad.into()).expect_err(bad);
            assert_eq!(err, format!("local-fs:invalid|{bad}"), "{bad}");
        }
        let ok = local_path_join(base.clone(), "informe.pdf".into()).unwrap();
        assert_eq!(PathBuf::from(ok), PathBuf::from(&base).join("informe.pdf"));
    }

    /// La semilla TOTP de un perfil es la de SU cuenta: entrar como otro
    /// usuario no puede mandar ese código (sería un intento fallido seguro en
    /// la cuenta ajena), y cambiar solo el método de autenticación no debe
    /// perder el segundo factor de la misma cuenta.
    #[test]
    fn el_totp_de_keepass_solo_vale_para_la_cuenta_del_perfil() {
        use crate::auth_totp::Policy;
        let base = || -> ConnectionProfile {
            serde_json::from_value(serde_json::json!({
                "id": "srv", "name": "Servidor", "host": "10.0.0.7", "port": 22,
                "username": "ana", "domain": null, "auth_type": "password",
                "key_path": null, "group": null, "created_at": "2026-11-14T00:00:00Z",
                "password_source": "keepass", "keepass_entry_uuid": "entrada-1",
                "totp_keepass": true, "totp_keepass_auto": true,
                "extra_credentials": [{ "id": "cred-root", "username": "root" }]
            }))
            .expect("perfil")
        };
        let overrides = |username: Option<&str>, auth_type: Option<AuthType>| ConnectOverrides {
            username: username.map(str::to_string),
            port: None,
            proxy_jump: None,
            auth_type,
            key_path: None,
        };
        assert_eq!(
            Policy::from_profile(&base()).map(|p| p.entry_uuid),
            Some("entrada-1".to_string())
        );

        // Otra identidad del perfil: sin TOTP.
        let mut as_root = base();
        apply_credential(&mut as_root, "cred-root").expect("identidad");
        assert_eq!(Policy::from_profile(&as_root), None);

        // «Duplicar sesión con cambios» con otro usuario: sin TOTP.
        let mut other_user = base();
        apply_connect_overrides(&mut other_user, &overrides(Some("bea"), None));
        assert_eq!(Policy::from_profile(&other_user), None);

        // El mismo usuario escrito otra vez no cambia nada.
        let mut same_user = base();
        apply_connect_overrides(&mut same_user, &overrides(Some(" ana "), None));
        assert!(Policy::from_profile(&same_user).is_some());

        // Otro método para la misma cuenta: la contraseña ya no sale de
        // KeePass, pero la semilla sigue siendo la de esa entrada.
        let mut by_key = base();
        apply_connect_overrides(&mut by_key, &overrides(None, Some(AuthType::PublicKey)));
        assert_eq!(by_key.keepass_entry_uuid, None);
        let policy = Policy::from_profile(&by_key).expect("sigue habiendo segundo factor");
        assert_eq!(policy.entry_uuid, "entrada-1");
        assert!(policy.auto);
    }

    fn vnc_profile(proxy_jump: Option<&str>) -> ConnectionProfile {
        let mut profile: ConnectionProfile = serde_json::from_value(serde_json::json!({
            "id": "vnc", "name": "Escritorio", "host": "10.0.0.7", "port": 5900,
            "username": "", "connection_type": "vnc", "domain": null,
            "auth_type": "password", "key_path": null, "group": null,
            "created_at": "2026-10-26T00:00:00Z"
        }))
        .expect("perfil");
        profile.proxy_jump = proxy_jump.map(str::to_string);
        profile
    }

    #[test]
    fn un_bastion_de_texto_sin_contrasena_se_avisa_antes_de_conectar() {
        // VNC no lleva contraseña: su bastión de texto no podría entrar.
        let texted = vnc_profile(Some("ops@gw"));
        let msg = text_bastion_without_password("VNC", &texted, None).expect("aviso");
        assert!(msg.contains("ops@gw") && msg.contains("VNC"), "{msg}");
        assert!(!msg.contains("  "), "sin espacios de más: {msg}");
        // Con contraseña (un RDP que la guarda), sin bastión de texto, o con
        // bastión de perfil (que manda), no hay nada que avisar.
        assert!(text_bastion_without_password("RDP", &texted, Some("pw")).is_none());
        assert!(text_bastion_without_password("VNC", &vnc_profile(None), None).is_none());
        let mut profiled = texted.clone();
        profiled.proxy_jump_profile_id = Some("salto".into());
        assert!(text_bastion_without_password("VNC", &profiled, None).is_none());
        // «Sin saltos» (`proxy_jump: ""`) quita el bastión de texto antes de
        // mirarlo, y también el de perfil.
        let mut direct = profiled;
        apply_connect_overrides(
            &mut direct,
            &ConnectOverrides {
                username: None,
                port: None,
                proxy_jump: Some(String::new()),
                auth_type: None,
                key_path: None,
            },
        );
        assert_eq!(direct.proxy_jump, None);
        assert_eq!(direct.proxy_jump_profile_id, None);
        assert!(text_bastion_without_password("VNC", &direct, None).is_none());
    }

    fn health_target(id: &str, port: u16) -> HealthTarget {
        HealthTarget {
            id: id.to_string(),
            host: "127.0.0.1".to_string(),
            port,
        }
    }

    /// Un DNS que no contesta no congela el lote: vence el plazo y el
    /// objetivo sale con un error claro, sin esperar a `getaddrinfo`.
    #[test]
    fn health_check_un_dns_lento_vence_el_plazo_con_error_claro() {
        let empezado = std::time::Instant::now();
        let err = resolve_with_deadline(
            || {
                std::thread::sleep(std::time::Duration::from_secs(3));
                Ok(vec![])
            },
            std::time::Duration::from_millis(100),
        )
        .unwrap_err();
        assert!(
            empezado.elapsed() < std::time::Duration::from_secs(2),
            "esperó al resolvedor: {:?}",
            empezado.elapsed()
        );
        assert!(err.starts_with("DNS:") && err.contains("sin respuesta"), "{err}");

        // Lo que contesta a tiempo pasa tal cual, sea dirección o error.
        let addr: std::net::SocketAddr = "127.0.0.1:22".parse().unwrap();
        assert_eq!(
            resolve_with_deadline(move || Ok(vec![addr]), HEALTH_DNS_TIMEOUT),
            Ok(vec![addr])
        );
        let err = resolve_with_deadline(
            || Err(std::io::Error::other("nombre desconocido")),
            HEALTH_DNS_TIMEOUT,
        )
        .unwrap_err();
        assert_eq!(err, "DNS: nombre desconocido");
    }

    #[test]
    fn health_check_rechaza_entera_una_lista_demasiado_larga() {
        let targets: Vec<_> = (0..=HEALTH_MAX_TARGETS)
            .map(|i| health_target(&i.to_string(), 1))
            .collect();
        let err = tauri::async_runtime::block_on(hosts_health_check(targets)).unwrap_err();
        assert!(err.contains("demasiados objetivos"), "{err}");
    }

    /// El comando es async (no congela el hilo principal) y devuelve lo mismo
    /// que antes: un resultado por objetivo, en el orden pedido, también a
    /// través de varios lotes.
    #[test]
    fn health_check_async_comprueba_tcp_y_conserva_el_orden() {
        let abierto = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let puerto_abierto = abierto.local_addr().unwrap().port();
        let puerto_cerrado = {
            let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            l.local_addr().unwrap().port()
        };
        // 17 objetivos: tres lotes de `HEALTH_MAX_PARALLEL`.
        let targets: Vec<_> = (0..17)
            .map(|i| {
                let port = if i % 2 == 0 { puerto_abierto } else { puerto_cerrado };
                health_target(&format!("t{i}"), port)
            })
            .collect();
        let out = tauri::async_runtime::block_on(hosts_health_check(targets)).unwrap();
        let ids: Vec<_> = out.iter().map(|r| r.id.as_str()).collect();
        let esperados: Vec<_> = (0..17).map(|i| format!("t{i}")).collect();
        assert_eq!(ids, esperados);
        for (i, r) in out.iter().enumerate() {
            assert!(r.dns_ok, "{}", r.id);
            if i % 2 == 0 {
                assert!(r.tcp_ok && r.latency_ms.is_some() && r.error.is_none(), "{}", r.id);
            } else {
                assert!(!r.tcp_ok && r.latency_ms.is_none() && r.error.is_some(), "{}", r.id);
            }
        }
    }

    #[test]
    fn read_text_capped_lee_texto_por_debajo_del_tope() {
        let dir = unique_test_dir("read-ok");
        let path = dir.join("perfil.json");
        std::fs::write(&path, "{\"hola\":\"señor\"}").unwrap();
        let leido = read_text_capped(&path, 1024).expect("lee el fichero");
        assert_eq!(leido, "{\"hola\":\"señor\"}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn read_text_capped_rechaza_ficheros_grandes() {
        let dir = unique_test_dir("read-grande");
        let path = dir.join("enorme.json");
        std::fs::write(&path, vec![b'x'; 4096]).unwrap();
        let err = read_text_capped(&path, 1024).expect_err("debería superar la cuota");
        assert!(err.contains("límite"), "mensaje poco claro: {err}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn read_text_capped_rechaza_binarios_y_utf8_invalido() {
        let dir = unique_test_dir("read-bin");
        // Un byte NUL delata un binario (ejecutable, imagen, base de datos…).
        let bin = dir.join("imagen.png");
        std::fs::write(&bin, [0x89, b'P', b'N', b'G', 0x00, 0x1a]).unwrap();
        let err = read_text_capped(&bin, 1024).expect_err("debería rechazar el binario");
        assert!(err.contains("binario"), "mensaje poco claro: {err}");

        // Sin NUL pero con UTF-8 roto: tampoco es texto utilizable.
        let roto = dir.join("roto.txt");
        std::fs::write(&roto, [0xff, 0xfe, b'a']).unwrap();
        assert!(read_text_capped(&roto, 1024).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn read_text_capped_rechaza_directorios() {
        let dir = unique_test_dir("read-dir");
        let err = read_text_capped(&dir, 1024).expect_err("un directorio no es un fichero");
        assert!(!err.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn human_size_es_legible() {
        assert_eq!(human_size(512), "512 B");
        assert_eq!(human_size(2048), "2.0 KiB");
        assert_eq!(human_size(3 * 1024 * 1024), "3.0 MiB");
    }

    fn unique_test_dir(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("rustty-test-{tag}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).expect("crea dir temporal de test");
        dir
    }

    #[test]
    fn write_atomic_escribe_y_reemplaza_contenido() {
        let dir = unique_test_dir("atomic");
        let path = dir.join("datos.txt");
        write_atomic(&path, b"primero").expect("primera escritura");
        assert_eq!(std::fs::read(&path).unwrap(), b"primero");
        write_atomic(&path, b"segundo mas largo").expect("sobrescritura");
        assert_eq!(std::fs::read(&path).unwrap(), b"segundo mas largo");
        // No deja temporales `.tmp` colgando en la carpeta.
        let sobras = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().contains(".rustty-"))
            .count();
        assert_eq!(sobras, 0, "no deben quedar temporales");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn write_atomic_reemplaza_symlink_sin_seguirlo() {
        let dir = unique_test_dir("symlink");
        let target = dir.join("target");
        std::fs::write(&target, b"DESTINO-ORIGINAL").expect("crea destino");
        let link = dir.join("link");
        std::os::unix::fs::symlink(&target, &link).expect("crea symlink");
        write_atomic(&link, b"NUEVO").expect("escribe sobre el symlink");
        // El destino real queda intacto (no se escribió a través del enlace).
        assert_eq!(std::fs::read(&target).unwrap(), b"DESTINO-ORIGINAL");
        // El path del enlace ahora es un fichero regular con el contenido nuevo.
        assert_eq!(std::fs::read(&link).unwrap(), b"NUEVO");
        assert!(!std::fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn remove_file_sobre_symlink_no_borra_el_destino() {
        let dir = unique_test_dir("rm-symlink");
        let target = dir.join("target");
        std::fs::write(&target, b"X").expect("crea destino");
        let link = dir.join("link");
        std::os::unix::fs::symlink(&target, &link).expect("crea symlink");
        std::fs::remove_file(&link).expect("borra el enlace");
        assert!(!link.exists(), "el enlace se borró");
        assert!(target.exists(), "el destino sigue existiendo");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
