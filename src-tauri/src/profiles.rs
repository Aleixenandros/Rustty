use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;

use crate::atomic_file::Recovery;
use crate::error::AppError;
use crate::locks::MutexExt;
use crate::store_file;

/// Tipo de autenticación SSH soportado
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum AuthType {
    /// Autenticación por contraseña
    Password,
    /// Autenticación por clave pública/privada
    PublicKey,
    /// Autenticación delegada al agente SSH del sistema
    Agent,
    /// Autenticación interactiva por teclado (RFC 4256): el servidor pregunta
    /// y el usuario contesta en el momento. Es el método de la MFA/2FA —
    /// códigos de un solo uso, Duo, PAM encadenado.
    KeyboardInteractive,
}

/// Origen de la contraseña del perfil. Reemplaza la inferencia implícita
/// histórica (que miraba solo `keepass_entry_uuid`).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum PasswordSource {
    /// Contraseña propia del perfil (keyring `password:<id>` o introducida en
    /// el formulario). Comportamiento histórico por defecto.
    #[default]
    Own,
    /// La contraseña se resuelve desde una credencial maestra del catálogo.
    Master,
    /// La contraseña se resuelve desde una entrada KeePass (vía
    /// `keepass_entry_uuid` / `keepass_property`).
    Keepass,
}

fn default_conn_type() -> String {
    "ssh".to_string()
}

fn default_auth_password() -> AuthType {
    AuthType::Password
}

fn default_true() -> bool {
    true
}

fn default_workspace_id() -> String {
    "default".to_string()
}

/// Tipo de túnel SSH persistido en un perfil.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum SshTunnelType {
    /// Equivalente a `ssh -L local_port:remote_host:remote_port`.
    Local,
    /// Equivalente a `ssh -R remote_port:local_host:local_port`.
    Remote,
    /// Equivalente a `ssh -D local_port` (SOCKS5 local).
    Dynamic,
}

/// Configuración de redirección de puertos asociada a un perfil.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SshTunnelProfile {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    pub tunnel_type: SshTunnelType,
    #[serde(default)]
    pub bind_host: Option<String>,
    pub local_port: u16,
    #[serde(default)]
    pub remote_host: Option<String>,
    #[serde(default)]
    pub remote_port: Option<u16>,
    #[serde(default)]
    pub auto_start: bool,
}

/// Identidad adicional (usuario + contraseña) de un perfil. La identidad
/// principal sigue siendo `ConnectionProfile.username` + su contraseña; estas
/// son alternativas que el usuario puede elegir con «Conectar con otro usuario».
/// La contraseña nunca se guarda aquí: vive en el keyring bajo la clave
/// `password:<profile_id>:<credential_id>` (origen `own`), o se resuelve desde
/// una credencial maestra cuando `password_source == Master`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfileCredential {
    /// UUID estable. Deriva las claves de keyring
    /// `password:<profile_id>:<id>` y `passphrase:<profile_id>:<id>`.
    pub id: String,
    /// Nombre de usuario de esta identidad.
    pub username: String,
    /// Etiqueta opcional para el menú; si falta se muestra el `username`.
    #[serde(default)]
    pub label: Option<String>,
    /// Método de autenticación de esta identidad. Default `password`.
    #[serde(default = "default_auth_password")]
    pub auth_type: AuthType,
    /// Ruta a la clave privada cuando `auth_type == PublicKey`.
    #[serde(default)]
    pub key_path: Option<String>,
    /// Origen de la contraseña de esta identidad. Default `own`.
    #[serde(default)]
    pub password_source: PasswordSource,
    /// Id de la credencial maestra cuando `password_source == Master`.
    #[serde(default)]
    pub master_credential_id: Option<String>,
}

/// Variable de entorno de un perfil SSH (`env_vars`): se pide al servidor con
/// `set_env` antes del shell o del comando. El nombre se valida al usarla
/// (`remote_launch::is_valid_env_name`) y el valor admite `${...}`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ProfileEnvVar {
    pub name: String,
    #[serde(default)]
    pub value: String,
}

/// Perfil de conexión guardado por el usuario.
/// Soporta SSH, RDP y transferencia FTP/FTPS. No almacena contraseñas en texto
/// plano; usa keyring.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionProfile {
    /// UUID único del perfil
    pub id: String,
    /// Nombre descriptivo visible en la UI
    pub name: String,
    /// Hostname o IP del servidor remoto
    pub host: String,
    /// Puerto (SSH: 22, RDP: 3389, FTP/FTPS explícito: 21 por defecto)
    pub port: u16,
    /// Nombre de usuario
    pub username: String,
    /// Tipo de conexión: "ssh" | "rdp" | "ftp" | "ftps"
    #[serde(default = "default_conn_type")]
    pub connection_type: String,
    /// Dominio Windows (solo RDP)
    pub domain: Option<String>,
    /// Método de autenticación (SSH)
    pub auth_type: AuthType,
    /// Ruta al archivo de clave privada (solo para AuthType::PublicKey)
    pub key_path: Option<String>,
    /// Grupo o etiqueta para organizar conexiones
    pub group: Option<String>,
    /// Notas libres del usuario sobre el perfil (comandos frecuentes,
    /// responsables, rutas, recordatorios). No debe contener secretos.
    #[serde(default)]
    pub notes: Option<String>,
    /// Identificador del perfil-contenedor (workspace) al que pertenece.
    /// Por defecto "default" para no romper perfiles previos a la feature.
    #[serde(default = "default_workspace_id")]
    pub workspace_id: String,
    /// UUID de la entrada KeePass cuya contraseña se usará en vez del keyring.
    /// Solo aplica cuando `auth_type == Password` y la DB está desbloqueada.
    #[serde(default)]
    pub keepass_entry_uuid: Option<String>,
    /// Propiedad de la entrada KeePass a resolver (`password` por defecto).
    /// Permite usar `username`/`title`/`url`/`notes` como valor del campo.
    #[serde(default)]
    pub keepass_property: Option<String>,
    /// Origen de la contraseña. Default `own` para compatibilidad. Ver la
    /// migración en `load_all` para perfiles KeePass antiguos.
    #[serde(default)]
    pub password_source: PasswordSource,
    /// Id de la credencial maestra a usar cuando `password_source == Master`.
    /// Referencia `CredentialMeta.id` del catálogo `credentials.json`.
    #[serde(default)]
    pub master_credential_id: Option<String>,
    /// Segundo factor desde KeePass (opt-in): cuando el servidor pide el código
    /// de verificación por `keyboard-interactive`, el diálogo ofrece contestar
    /// con el TOTP de la entrada KeePass. El código lo calcula y lo envía el
    /// backend (`auth_totp`): nunca pasa por la interfaz. Guardar contraseña y
    /// semilla en la misma base reduce los dos factores a uno; por eso va
    /// apagado por defecto y el formulario lo avisa.
    #[serde(default)]
    pub totp_keepass: bool,
    /// Con `totp_keepass`, contesta sin preguntar (también en las
    /// reconexiones y al abrir el panel SFTP). Un código rechazado no se
    /// reintenta: la siguiente vez se vuelve al diálogo.
    #[serde(default)]
    pub totp_keepass_auto: bool,
    /// Entrada KeePass con la semilla TOTP (campo `otp`), si no es la misma
    /// de la contraseña. `None`/vacío = `keepass_entry_uuid`.
    #[serde(default)]
    pub totp_keepass_entry_uuid: Option<String>,
    /// Regex que reconoce la pregunta del código de verificación. `None`/vacía
    /// = patrón por defecto (`auth_totp::DEFAULT_PROMPT_PATTERN`). Una regex
    /// inválida no rompe la conexión: no se ofrece el TOTP y se pregunta.
    #[serde(default)]
    pub totp_keepass_prompt_regex: Option<String>,
    /// Identidades adicionales (usuario + contraseña) seleccionables al conectar
    /// con «Conectar con otro usuario». La principal es `username`. Vacío por
    /// defecto para no romper perfiles previos a la feature.
    #[serde(default)]
    pub extra_credentials: Vec<ProfileCredential>,
    /// Si true, inyecta el hook OSC 7 tras conectar para que el panel SFTP
    /// pueda seguir el cwd del terminal. Solo aplica a conexiones SSH.
    #[serde(default = "default_true")]
    pub follow_cwd: bool,
    /// Intervalo en segundos para enviar keepalives al servidor SSH.
    /// `None` o `0` deshabilita el keepalive. Útil contra caídas por NAT.
    #[serde(default)]
    pub keep_alive_secs: Option<u32>,
    /// Sesión persistente del lado servidor (tmux/screen), opt-in: al conectar
    /// se reengancha —o crea— una sesión con nombre en vez del shell pelado.
    /// Una caída de red o cerrar la app deja el trabajo vivo en el servidor.
    #[serde(default)]
    pub persist_session: bool,
    /// Multiplexor de la sesión persistente: `tmux` (default) o `screen`.
    #[serde(default)]
    pub persist_session_tool: Option<String>,
    /// Nombre de la sesión persistente. `None`/vacío = derivado del nombre del
    /// perfil. Se sanea a `[A-Za-z0-9_-]` antes de usarse (ver `mux`).
    #[serde(default)]
    pub persist_session_name: Option<String>,
    /// Comando al conectar (opt-in): el canal interactivo lo ejecuta sobre el
    /// PTY (`exec`) en vez de abrir el shell — `sudo -i`, `cd /srv/app && exec
    /// bash -l`, `docker exec -it app sh`—. Admite `${var:}`, `${env:}`,
    /// `${secret:}` y `${ask:}`. Precedencia: modo control de tmux > sesión
    /// persistente > comando al conectar > shell (`remote_launch::choose_launch`).
    /// `None`/vacío = shell.
    #[serde(default)]
    pub remote_command: Option<String>,
    /// El comando al conectar acaba en un shell interactivo: solo entonces se
    /// inyecta el hook OSC 7 de `follow_cwd` (lo decide el frontend). Sin él,
    /// teclear el hook dentro de un `docker exec … sh` o de un programa sería
    /// escribirle basura.
    #[serde(default)]
    pub remote_command_shell: bool,
    /// Variables de entorno que se piden al servidor antes del shell o del
    /// comando, también en las pestañas nuevas de la conexión. El servidor
    /// solo acepta las de su `AcceptEnv`; un rechazo no es fatal.
    #[serde(default)]
    pub env_vars: Vec<ProfileEnvVar>,
    /// Tipo de terminal (TERM) que se pide con el PTY, de una lista cerrada
    /// (`remote_launch::TERM_TYPES`). `None` = `xterm-256color` en la app y el
    /// `TERM` del terminal local en la CLI.
    #[serde(default)]
    pub term_type: Option<String>,
    /// Modo control de tmux (opt-in): la sesión tmux del servidor se muestra
    /// como pestañas y splits nativos (una pestaña por ventana, un split por
    /// pane). Excluyente con `persist_session` (si ambos, gana este). El
    /// nombre de la sesión se comparte con `persist_session_name`.
    #[serde(default)]
    pub tmux_control: bool,
    /// Umbral en segundos, propio de este perfil, del aviso de fin de comando
    /// largo (OSC 133). `None` = usar el umbral global de Preferencias.
    #[serde(default)]
    pub cmd_notify_secs: Option<u32>,
    /// Regex de prompt propia de este perfil, para el fallback de bloques de
    /// comando cuando el shell no emite OSC 133. `None`/vacía = patrón por
    /// defecto. Solo la consume el frontend (panel de bloques).
    #[serde(default)]
    pub prompt_regex: Option<String>,
    /// Id del entorno del perfil (`prod`, `stage`, `dev` o uno del usuario),
    /// para la insignia de pestañas, sidebar, inicio y barra de estado. `None`
    /// = sin insignia. Nombre, color y si se trata como producción los pone el
    /// frontend (`modules/environments.js`); aquí no se valida.
    #[serde(default)]
    pub environment: Option<String>,
    /// Si true, las sesiones de este perfil se abren en solo lectura: la
    /// interfaz no envía teclado, pegado ni broadcast hasta desbloquearlas.
    /// Solo lo consume el frontend (`modules/terminal/read-only.js`).
    #[serde(default)]
    pub open_read_only: bool,
    /// Si true, extiende las listas de algoritmos preferidos con variantes
    /// legacy (aes-cbc, 3des-cbc, dh-sha1, hmac-sha1, ssh-rsa) para poder
    /// conectar con servidores antiguos. Reduce la seguridad. Actúa como
    /// interruptor maestro: si está desactivado, `legacy_algorithms` se ignora.
    #[serde(default)]
    pub allow_legacy_algorithms: bool,
    /// Selección granular de algoritmos legacy a ofrecer cuando
    /// `allow_legacy_algorithms` está activo. Cada entrada es el nombre wire de
    /// un algoritmo del catálogo (p. ej. `hmac-sha1`, `aes256-cbc`, `ssh-rsa`).
    /// `None` = todos los del catálogo (compat con perfiles antiguos y cubre
    /// algoritmos que se añadan en el futuro); `Some(lista)` = exactamente esos.
    #[serde(default)]
    pub legacy_algorithms: Option<Vec<String>>,
    /// Si true, permite reenviar el agente SSH local hacia la sesión remota.
    #[serde(default)]
    pub agent_forwarding: bool,
    /// Si true, solicita X11 forwarding al servidor. Requiere un X server
    /// local escuchando en `localhost:6000` (DISPLAY=:0).
    #[serde(default)]
    pub x11_forwarding: bool,
    /// Si > 0, intenta reconectar automáticamente al caer la conexión SSH.
    /// El backend reintenta hasta `auto_reconnect` veces con backoff
    /// exponencial (2s, 4s, 8s, …). 0 / None = desactivado.
    #[serde(default)]
    pub auto_reconnect: Option<u32>,
    /// Bastion / jump host (ProxyJump). Formato `[user@]host[:port]`.
    /// Si está presente, primero se conecta al bastion vía SSH, se abre un
    /// canal `direct-tcpip` al host destino y la sesión SSH del target se
    /// realiza sobre ese stream tunelizado. Para autenticar el bastion se
    /// reutilizan las credenciales del perfil (mismo `auth_type`,
    /// `key_path`, `password`, `passphrase`) — la mayoría de despliegues
    /// usan la misma clave en bastion y destino.
    #[serde(default)]
    pub proxy_jump: Option<String>,
    /// Bastión como **perfil guardado** (`id` de otro perfil SSH/SFTP): el
    /// salto usa el host, el puerto, el usuario, la autenticación, los secretos
    /// y los algoritmos heredados de ese perfil, no los de este. Si está junto a
    /// `proxy_jump`, manda este. El perfil del salto puede tener a su vez el
    /// suyo: cadenas de hasta `jump_route::MAX_JUMP_HOPS` saltos, sin bucles.
    /// `None`/vacío = sin bastión de perfil.
    #[serde(default)]
    pub proxy_jump_profile_id: Option<String>,
    /// Si true, este perfil nunca sale por el **salto activo** global («todo
    /// por aquí»): conecta por su propia ruta. Lo aplican la interfaz y la CLI.
    #[serde(default)]
    pub ignore_active_jump: bool,
    /// Wake On LAN opcional: MAC destino y parámetros UDP.
    #[serde(default)]
    pub mac_address: Option<String>,
    #[serde(default)]
    pub wol_broadcast: Option<String>,
    #[serde(default)]
    pub wol_port: Option<u16>,
    /// Si true, vuelca toda la salida del shell SSH a un fichero de log
    /// dentro de `session_log_dir` (o, si no se indica, en
    /// `<data_dir>/session_logs/`). Útil para auditoría y depuración.
    #[serde(default)]
    pub session_log: bool,
    /// Carpeta personalizada para los logs de sesión. Si está vacía se usa
    /// `<data_dir>/session_logs/<perfil>/<timestamp>.log`.
    #[serde(default)]
    pub session_log_dir: Option<String>,
    /// Si true, este perfil omite la confirmación de pegado peligroso
    /// (multilínea / muy largo / caracteres de control) aunque la preferencia
    /// global `confirmRiskyPaste` esté activa. Excepción explícita por perfil.
    #[serde(default)]
    pub disable_paste_confirm: bool,
    /// Túneles SSH guardados para este perfil. Si `auto_start` está activo,
    /// el frontend los levanta al establecer la sesión interactiva.
    #[serde(default)]
    pub ssh_tunnels: Vec<SshTunnelProfile>,
    /// Cómo abre la ventana el cliente RDP de este perfil. `None` = usar la
    /// preferencia global; ver `rdp_manager::RdpDisplay` para los valores.
    #[serde(default)]
    pub rdp_display: Option<String>,
    /// Timestamp ISO 8601 de creación
    pub created_at: String,
    /// Timestamp ISO 8601 de la última modificación. Usado por la
    /// sincronización en la nube para resolver conflictos last-write-wins.
    #[serde(default)]
    pub updated_at: Option<String>,
}

/// Nombre del store en el envelope versionado (`store_file`).
const KIND: &str = "profiles";

/// Gestor de perfiles de conexión.
/// Persiste los perfiles en un archivo JSON en el directorio de datos de la app.
pub struct ProfileManager {
    profiles_path: PathBuf,
    /// Resultado de la última carga: si el store estaba dañado, el frontend lo
    /// consulta al arrancar (`profiles_recovery`) para avisar al usuario.
    recovery: Mutex<Recovery>,
    /// Lock de transacción del store. Toda mutación es un ciclo
    /// leer→modificar→reescribir el fichero **entero**, y los comandos Tauri
    /// corren en un pool de hilos: sin este lock, dos borrados concurrentes leen
    /// la misma lista y el último en escribir **resucita** lo que borró el otro
    /// (el borrado múltiple de la UI lanzaba justo eso, un `Promise.all` de N
    /// `delete_profile`). No lo toma `load_all`: los lectores no necesitan
    /// exclusión, porque la escritura es atómica y ven o el antes o el después.
    tx: Mutex<()>,
}

impl ProfileManager {
    pub fn new(data_dir: PathBuf) -> Self {
        ProfileManager {
            profiles_path: data_dir.join("profiles.json"),
            recovery: Mutex::new(Recovery::Missing),
            tx: Mutex::new(()),
        }
    }

    /// Qué hizo falta para leer el store en la última carga (ver [`Recovery`]).
    pub fn last_recovery(&self) -> Recovery {
        self.recovery.lock_recover().clone()
    }

    /// Carga todos los perfiles del disco, **recuperando** el store si está
    /// dañado (ver [`crate::atomic_file::read_or_recover`]): un `profiles.json`
    /// que no parsea se pone en cuarentena y se restaura la última copia válida,
    /// en vez de abortar la carga o presentar un catálogo vacío.
    ///
    /// El estado de la recuperación se consulta con [`Self::last_recovery`]: el
    /// frontend lo lee al arrancar para avisar al usuario. Un `Lost` **no** se
    /// puede callar: el siguiente guardado escribiría encima de la nada.
    pub fn load_all(&self) -> Result<Vec<ConnectionProfile>, AppError> {
        let (mut profiles, recovery) =
            store_file::read::<ConnectionProfile>(&self.profiles_path, KIND, true)?;
        *self.recovery.lock_recover() = recovery;

        // Migración idempotente (en memoria; se persiste al primer save): un
        // perfil KeePass antiguo trae `keepass_entry_uuid` pero `password_source`
        // por defecto `Own`. Lo reinterpretamos como `Keepass`. No tocamos los
        // perfiles que ya declaren un `password_source` explícito.
        for profile in &mut profiles {
            if profile.password_source == PasswordSource::Own
                && profile
                    .keepass_entry_uuid
                    .as_deref()
                    .is_some_and(|s| !s.is_empty())
            {
                profile.password_source = PasswordSource::Keepass;
            }
        }
        Ok(profiles)
    }

    /// Guarda o actualiza un perfil (upsert por id).
    pub fn save(&self, profile: ConnectionProfile) -> Result<(), AppError> {
        self.save_many(vec![profile])
    }

    /// Guarda o actualiza **varios** perfiles en una sola transacción: una lectura,
    /// una escritura, un único cambio observable. Es lo que necesitan el import de
    /// otros clientes y la sincronización, que antes hacían N `save` sueltos —N
    /// reescrituras del fichero entero, y una interrupción a mitad dejaba el
    /// catálogo con media importación aplicada.
    pub fn save_many(&self, incoming: Vec<ConnectionProfile>) -> Result<(), AppError> {
        if incoming.is_empty() {
            return Ok(());
        }
        let _tx = self.tx.lock_recover();
        let mut profiles = self.load_all()?;
        for profile in incoming {
            match profiles.iter().position(|p| p.id == profile.id) {
                Some(idx) => profiles[idx] = profile,
                None => profiles.push(profile),
            }
        }
        self.write_all(&profiles)
    }

    /// Elimina perfiles en una sola transacción y devuelve los que existían de
    /// verdad. Es el **único** camino de borrado (el comando de perfil único
    /// delega aquí con una lista de uno).
    ///
    /// Devolverlos no es un extra: el llamador necesita sus datos para limpiar las
    /// claves de keyring derivadas, y leerlos *fuera* de la transacción sería
    /// volver a abrir la carrera que este método cierra.
    pub fn delete_many(&self, ids: &[String]) -> Result<Vec<ConnectionProfile>, AppError> {
        if ids.is_empty() {
            return Ok(vec![]);
        }
        let _tx = self.tx.lock_recover();
        let profiles = self.load_all()?;
        let (removed, kept): (Vec<_>, Vec<_>) =
            profiles.into_iter().partition(|p| ids.contains(&p.id));
        if removed.is_empty() {
            return Ok(vec![]);
        }
        self.write_all(&kept)?;
        Ok(removed)
    }

    fn write_all(&self, profiles: &[ConnectionProfile]) -> Result<(), AppError> {
        // Escritura atómica + 0600 y envelope versionado: el almacén de conexiones
        // nunca queda a medias ante un crash, ni legible por otros usuarios, ni sin
        // declarar en qué formato está.
        store_file::write(&self.profiles_path, KIND, profiles, true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // JSON mínimo de un perfil SSH SIN el campo `workspace_id` (como los
    // perfiles previos a la feature de workspaces). El resto de campos con
    // `#[serde(default)]` deben rellenarse solos.
    const JSON_SIN_WORKSPACE: &str = r#"{
        "id": "abc-123",
        "name": "Servidor de prueba",
        "host": "example.com",
        "port": 22,
        "username": "root",
        "domain": null,
        "auth_type": "password",
        "key_path": null,
        "group": null,
        "created_at": "2026-05-08T12:00:00Z"
    }"#;

    #[test]
    fn deserializar_sin_workspace_id_usa_el_valor_por_defecto() {
        let perfil: ConnectionProfile =
            serde_json::from_str(JSON_SIN_WORKSPACE).expect("JSON válido");
        assert_eq!(perfil.workspace_id, "default");
        // Otros defaults comprobados de paso.
        assert_eq!(perfil.connection_type, "ssh");
        assert!(perfil.follow_cwd);
        assert_eq!(perfil.auth_type, AuthType::Password);
    }

    #[test]
    fn round_trip_conserva_los_campos() {
        let perfil: ConnectionProfile =
            serde_json::from_str(JSON_SIN_WORKSPACE).expect("JSON válido");

        let serializado = serde_json::to_string(&perfil).expect("serializa");
        let de_vuelta: ConnectionProfile = serde_json::from_str(&serializado).expect("deserializa");

        assert_eq!(de_vuelta.id, perfil.id);
        assert_eq!(de_vuelta.name, perfil.name);
        assert_eq!(de_vuelta.host, perfil.host);
        assert_eq!(de_vuelta.port, perfil.port);
        assert_eq!(de_vuelta.username, perfil.username);
        assert_eq!(de_vuelta.workspace_id, perfil.workspace_id);
        assert_eq!(de_vuelta.auth_type, perfil.auth_type);
        assert_eq!(de_vuelta.created_at, perfil.created_at);
    }

    #[test]
    fn un_perfil_viejo_se_lee_sin_comando_entorno_ni_tipo_de_terminal() {
        // Perfiles (y bundles de sync) anteriores a estos campos: se leen igual,
        // con shell, sin variables y con el TERM de siempre.
        let perfil: ConnectionProfile =
            serde_json::from_str(JSON_SIN_WORKSPACE).expect("JSON válido");
        assert!(perfil.remote_command.is_none());
        assert!(!perfil.remote_command_shell);
        assert!(perfil.env_vars.is_empty());
        assert!(perfil.term_type.is_none());
    }

    #[test]
    fn comando_entorno_y_tipo_de_terminal_viajan_con_el_perfil() {
        let json = JSON_SIN_WORKSPACE.replace(
            "\"created_at\"",
            "\"remote_command\": \"sudo -i\",\n\
             \"remote_command_shell\": true,\n\
             \"env_vars\": [{\"name\": \"LANG\", \"value\": \"es_ES.UTF-8\"}, {\"name\": \"OPERADOR\"}],\n\
             \"term_type\": \"vt100\",\n\
             \"created_at\"",
        );
        let perfil: ConnectionProfile = serde_json::from_str(&json).expect("JSON válido");
        let de_vuelta: ConnectionProfile =
            serde_json::from_str(&serde_json::to_string(&perfil).unwrap()).unwrap();
        assert_eq!(de_vuelta.remote_command.as_deref(), Some("sudo -i"));
        assert!(de_vuelta.remote_command_shell);
        assert_eq!(
            de_vuelta.env_vars,
            vec![
                ProfileEnvVar { name: "LANG".into(), value: "es_ES.UTF-8".into() },
                // Sin `value`: variable vacía, no un perfil ilegible.
                ProfileEnvVar { name: "OPERADOR".into(), value: String::new() },
            ]
        );
        assert_eq!(de_vuelta.term_type.as_deref(), Some("vt100"));
    }

    #[test]
    fn password_source_por_defecto_es_own() {
        let perfil: ConnectionProfile =
            serde_json::from_str(JSON_SIN_WORKSPACE).expect("JSON válido");
        assert_eq!(perfil.password_source, PasswordSource::Own);
        assert!(perfil.master_credential_id.is_none());
    }

    #[test]
    fn abrir_en_solo_lectura_es_opt_in_y_se_conserva() {
        // Un perfil anterior al campo se abre como siempre, sin bloquear…
        let mut perfil: ConnectionProfile =
            serde_json::from_str(JSON_SIN_WORKSPACE).expect("JSON válido");
        assert!(!perfil.open_read_only);
        // …y el que lo activa lo conserva al guardarse y releerse.
        perfil.open_read_only = true;
        let serializado = serde_json::to_string(&perfil).expect("serializa");
        let de_vuelta: ConnectionProfile = serde_json::from_str(&serializado).expect("deserializa");
        assert!(de_vuelta.open_read_only);
    }

    #[test]
    fn el_bastion_de_perfil_y_la_excepcion_del_salto_activo_viajan_con_el_perfil() {
        // Un perfil (o un bundle de sync) anterior a los campos: sin bastión de
        // perfil y sujeto al salto activo, como cualquier otro.
        let mut perfil: ConnectionProfile =
            serde_json::from_str(JSON_SIN_WORKSPACE).expect("JSON válido");
        assert_eq!(perfil.proxy_jump_profile_id, None);
        assert!(!perfil.ignore_active_jump);
        // Los dos se guardan y se releen: la sync los lleva con el perfil.
        perfil.proxy_jump_profile_id = Some("bastion-1".into());
        perfil.ignore_active_jump = true;
        let serializado = serde_json::to_value(&perfil).expect("serializa");
        assert_eq!(serializado["proxy_jump_profile_id"], "bastion-1");
        assert_eq!(serializado["ignore_active_jump"], true);
        let de_vuelta: ConnectionProfile = serde_json::from_value(serializado).expect("deserializa");
        assert_eq!(de_vuelta.proxy_jump_profile_id.as_deref(), Some("bastion-1"));
        assert!(de_vuelta.ignore_active_jump);
    }

    #[test]
    fn el_totp_de_keepass_es_opt_in_y_viaja_con_el_perfil() {
        // Un perfil (o un bundle de sync, o un export) anterior a los campos:
        // todo apagado, sin entrada ni regex propias.
        let mut perfil: ConnectionProfile =
            serde_json::from_str(JSON_SIN_WORKSPACE).expect("JSON válido");
        assert!(!perfil.totp_keepass);
        assert!(!perfil.totp_keepass_auto);
        assert_eq!(perfil.totp_keepass_entry_uuid, None);
        assert_eq!(perfil.totp_keepass_prompt_regex, None);
        // Activado, se guarda y se relee con sus cuatro campos.
        perfil.totp_keepass = true;
        perfil.totp_keepass_auto = true;
        perfil.totp_keepass_entry_uuid = Some("entrada-otp".into());
        perfil.totp_keepass_prompt_regex = Some("(?i)token".into());
        let serializado = serde_json::to_value(&perfil).expect("serializa");
        assert_eq!(serializado["totp_keepass"], true);
        assert_eq!(serializado["totp_keepass_auto"], true);
        assert_eq!(serializado["totp_keepass_entry_uuid"], "entrada-otp");
        assert_eq!(serializado["totp_keepass_prompt_regex"], "(?i)token");
        let de_vuelta: ConnectionProfile = serde_json::from_value(serializado).expect("deserializa");
        assert!(de_vuelta.totp_keepass && de_vuelta.totp_keepass_auto);
        assert_eq!(de_vuelta.totp_keepass_entry_uuid.as_deref(), Some("entrada-otp"));
        assert_eq!(de_vuelta.totp_keepass_prompt_regex.as_deref(), Some("(?i)token"));
    }

    #[test]
    fn migracion_keepass_antiguo_a_keepass() {
        // Perfil KeePass antiguo: tiene keepass_entry_uuid pero sin
        // password_source → load_all debe reinterpretarlo como Keepass.
        let dir = std::env::temp_dir().join(format!("rustty-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("profiles.json");
        let json = r#"[{
            "id": "kp-1",
            "name": "KeePass viejo",
            "host": "h",
            "port": 22,
            "username": "u",
            "domain": null,
            "auth_type": "password",
            "key_path": null,
            "group": null,
            "keepass_entry_uuid": "ABCDEF",
            "created_at": "2026-05-08T12:00:00Z"
        }]"#;
        std::fs::write(&path, json).unwrap();
        let mgr = ProfileManager::new(dir.clone());
        let perfiles = mgr.load_all().expect("carga");
        assert_eq!(perfiles[0].password_source, PasswordSource::Keepass);

        // Idempotente: un perfil que ya declara own y sin keepass se queda own.
        let json2 = json.replace("\"keepass_entry_uuid\": \"ABCDEF\",", "");
        std::fs::write(&path, json2).unwrap();
        let perfiles = mgr.load_all().expect("carga");
        assert_eq!(perfiles[0].password_source, PasswordSource::Own);
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn perfil(id: &str) -> ConnectionProfile {
        let json = JSON_SIN_WORKSPACE.replace("abc-123", id);
        serde_json::from_str(&json).expect("JSON válido")
    }

    fn manager() -> (ProfileManager, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("rustty-pm-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        (ProfileManager::new(dir.clone()), dir)
    }

    #[test]
    fn el_borrado_en_lote_no_resucita_perfiles() {
        // El bug que cierra el lock: la UI borraba N perfiles con N comandos
        // concurrentes; cada uno leía la lista completa y la reescribía, así que
        // el último en escribir devolvía a la vida lo que los otros habían
        // borrado. En una sola transacción eso no puede pasar.
        let (mgr, dir) = manager();
        for id in ["a", "b", "c", "d"] {
            mgr.save(perfil(id)).expect("guarda");
        }
        assert_eq!(mgr.load_all().unwrap().len(), 4);

        let borrados = mgr
            .delete_many(&["a".to_string(), "c".to_string()])
            .expect("borra en lote");
        assert_eq!(borrados.len(), 2, "devuelve los que existían de verdad");

        let quedan: Vec<String> = mgr.load_all().unwrap().into_iter().map(|p| p.id).collect();
        assert_eq!(quedan, vec!["b".to_string(), "d".to_string()]);

        // Borrar ids inexistentes no falla ni toca el store (idempotente).
        assert!(mgr.delete_many(&["zz".to_string()]).unwrap().is_empty());
        assert_eq!(mgr.load_all().unwrap().len(), 2);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn el_guardado_en_lote_es_una_sola_transaccion() {
        let (mgr, dir) = manager();
        mgr.save(perfil("a")).expect("guarda");

        // Un lote con un perfil existente (update) y dos nuevos (insert).
        let mut actualizado = perfil("a");
        actualizado.name = "Renombrado".into();
        mgr.save_many(vec![actualizado, perfil("b"), perfil("c")])
            .expect("guarda el lote");

        let perfiles = mgr.load_all().unwrap();
        assert_eq!(perfiles.len(), 3, "no duplica el que ya existía");
        assert_eq!(perfiles[0].name, "Renombrado");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn las_escrituras_concurrentes_no_se_pisan() {
        // Diez hilos guardando a la vez sobre el mismo store: sin el lock de
        // transacción, unos cuantos se perderían (todos leen la misma lista y el
        // último gana). Con él, los diez sobreviven.
        let (mgr, dir) = manager();
        let mgr = std::sync::Arc::new(mgr);
        let hilos: Vec<_> = (0..10)
            .map(|i| {
                let mgr = std::sync::Arc::clone(&mgr);
                std::thread::spawn(move || mgr.save(perfil(&format!("p{i}"))).expect("guarda"))
            })
            .collect();
        for h in hilos {
            h.join().expect("hilo sin pánico");
        }
        assert_eq!(mgr.load_all().unwrap().len(), 10);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn el_store_se_escribe_con_envelope_versionado() {
        let (mgr, dir) = manager();
        mgr.save(perfil("a")).expect("guarda");
        let texto = std::fs::read_to_string(dir.join("profiles.json")).unwrap();
        assert_eq!(
            crate::store_file::shape_of(&texto),
            Some(crate::store_file::Shape::Versioned(
                crate::store_file::CURRENT_VERSION
            ))
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn workspace_id_explicito_se_respeta() {
        // Si el JSON sí trae workspace_id, no debe sobrescribirse con el default.
        let json = JSON_SIN_WORKSPACE.replace(
            "\"created_at\": \"2026-05-08T12:00:00Z\"",
            "\"workspace_id\": \"trabajo\",\n        \"created_at\": \"2026-05-08T12:00:00Z\"",
        );
        let perfil: ConnectionProfile = serde_json::from_str(&json).expect("JSON válido");
        assert_eq!(perfil.workspace_id, "trabajo");
    }
}
