//! Gestor SSH interactivo basado en `russh`.
//!
//! Misma arquitectura que `sftp_manager`: un hilo dedicado por sesión con
//! un runtime tokio single-threaded. El hilo principal de Tauri se comunica
//! con él mediante un `tokio::sync::mpsc::UnboundedSender` (cuyo `send` es
//! síncrono), lo que nos permite exponer la misma API que antes sin obligar
//! al resto del backend a ser asíncrono.
//!
//! Soporta las tres formas de autenticación del perfil: contraseña, clave
//! pública (con passphrase opcional) y agente SSH del sistema.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

use zeroize::Zeroizing;

use crate::locks::MutexExt;
use std::thread;
use std::time::{Duration, Instant};

use std::borrow::Cow;

use russh::client::{self, AuthResult, KeyboardInteractiveAuthResponse};
use russh::keys::ssh_key::Algorithm;
use russh::keys::{load_secret_key, PrivateKeyWithHashAlg};
use russh::{cipher, kex, mac, ChannelMsg, ChannelOpenFailure, ChannelWriteHalf, MethodKind, Preferred};
use russh_sftp::client::SftpSession;
use serde::{Deserialize, Serialize};
use tauri::ipc::{Channel, Response};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, oneshot, watch};
use tokio::task::JoinHandle;

use crate::auth_prompt;
use crate::auth_totp;
use crate::cli_lang::tr;
use crate::channel_pump::{finish_channel, pump_tunnel};
use crate::error::AppError;
use crate::host_keys;
use crate::ipc::{event_name, EventKind};
use crate::metrics;
use crate::mux;
use crate::profiles::{AuthType, ConnectionProfile, SshTunnelType};
use crate::session_ops::{
    self, ForwardStep, KeepaliveOutcome, OpDone, OpLimits, SessionOps, SharedHandle, ShellRequest,
};
use crate::tmux::bridge::{BridgeOut, ControlBridge};
use crate::tunnel_throttle::{TrafficSink, TunnelConnection, TunnelTraffic};

/// Timeout TCP por defecto al abrir la conexión inicial. Sin techo russh
/// puede colgarse minutos si el destino no responde (puerto filtrado, host
/// inalcanzable). 30 s es agresivo pero permite reintentos rápidos.
pub(crate) const TCP_CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
/// Intervalo SSH keepalive cuando el perfil no especifica `keep_alive_secs`.
/// 30 s es suficientemente frecuente para mantener vivas conexiones detrás de
/// NAT con timeout típico de 60-120 s.
pub(crate) const DEFAULT_SSH_KEEPALIVE_SECS: u64 = 30;
/// Tras N keepalives sin respuesta russh tira la conexión. Con keepalive_max=4
/// y un intervalo de 30 s sobrevivimos a ~2 min de microcortes antes de
/// declarar la sesión muerta.
pub(crate) const DEFAULT_SSH_KEEPALIVE_MAX: usize = 4;
/// Intentos del connect inicial. Con backoff 1s/2s/4s la latencia añadida en
/// el peor caso es ~7 s.
pub(crate) const TCP_CONNECT_MAX_ATTEMPTS: u32 = 3;
/// Fallos seguidos de `accept()` tras los que un listener de túnel se rinde
/// (con la espera creciente, unos 40 s de fallos sin una conexión buena).
const TUNNEL_ACCEPT_MAX_FAILURES: u32 = 50;

/// Umbral de coalescing del caudal SSH. `russh` entrega `ChannelMsg::Data` de
/// tamaño variable (a menudo < 32 KiB); acumulamos bytes contiguos hasta este
/// tamaño antes de enviarlos por el `Channel` para cruzar holgadamente el
/// umbral del canal binario nativo de Tauri (1 KiB) y reducir el nº de mensajes
/// IPC en salidas masivas (`cat` de un log grande, `journalctl -f`, `yes`).
const SSH_DATA_FLUSH_THRESHOLD: usize = 32 * 1024;
/// Ventana de inactividad tras la cual se vacía el buffer aunque no se haya
/// alcanzado el umbral. Mantiene la latencia del eco interactivo imperceptible
/// (un frame son ~16 ms) sin penalizar el coalescing de ráfagas: durante una
/// ráfaga continua el temporizador se reinicia y domina el corte por tamaño.
const SSH_DATA_FLUSH_QUIET: Duration = Duration::from_millis(4);

/// Tiempo máximo para que un cliente SOCKS complete el handshake. El handshake
/// corre en su propia tarea, pero sin techo un cliente que conecta y calla
/// (preconexión de navegador, escáner de puertos) acumularía tareas y sockets
/// abiertos indefinidamente.
const SOCKS5_HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(10);
/// Tiempo máximo de espera del open de canal direct-tcpip. Se espera en una
/// tarea aparte (ver `crate::session_ops`), pero acotado: un servidor que no
/// responde al open no debe dejar la tarea, el socket y el handle retenidos.
const TUNNEL_OPEN_TIMEOUT: Duration = Duration::from_secs(15);

/// Abre un `TcpStream` al destino con SO_KEEPALIVE activo y timeout. La
/// detección de microcortes a nivel SO (TCP_KEEPIDLE/INTVL) complementa al
/// keepalive de SSH cuando el peer no responde a paquetes de aplicación.
pub(crate) async fn tcp_connect_robust(addr: &str) -> Result<TcpStream, String> {
    let stream = tokio::time::timeout(TCP_CONNECT_TIMEOUT, TcpStream::connect(addr))
        .await
        .map_err(|_| tr!("Timeout TCP conectando a {addr}", "TCP timeout connecting to {addr}"))?
        .map_err(|e| format!("TCP {addr}: {e}"))?;
    apply_socket_keepalive(&stream);
    Ok(stream)
}

/// Reemplazo drop-in de `client::connect(config, addr, handler)` que aplica
/// TCP keepalive del SO + timeout antes de delegar en `connect_stream`. Mismo
/// tipo de retorno que `client::connect` para no romper los call-sites.
pub(crate) async fn russh_connect_addr<H>(
    config: Arc<client::Config>,
    addr: &str,
    handler: H,
) -> Result<client::Handle<H>, russh::Error>
where
    H: client::Handler<Error = russh::Error> + Send + 'static,
{
    let stream = tcp_connect_robust(addr)
        .await
        .map_err(|e| russh::Error::IO(std::io::Error::other(e)))?;
    client::connect_stream(config, stream, handler).await
}

/// Activa SO_KEEPALIVE con probes a 30 s de idle y 15 s entre probes en
/// plataformas donde socket2 lo soporta. Cualquier fallo se ignora: el
/// socket sigue funcionando, solo perdemos la detección temprana de cortes.
fn apply_socket_keepalive(stream: &TcpStream) {
    apply_tcp_keepalive(socket2::SockRef::from(stream));
}

/// Lo mismo sobre cualquier socket TCP: también los `std` síncronos de FTP.
pub(crate) fn apply_tcp_keepalive(sock: socket2::SockRef<'_>) {
    use socket2::TcpKeepalive;
    let _ = sock.set_tcp_nodelay(true);
    let mut ka = TcpKeepalive::new().with_time(Duration::from_secs(30));
    // `with_interval` y `with_retries` no están disponibles en todas las
    // plataformas; aplicamos lo que el target permita.
    #[cfg(any(
        target_os = "linux",
        target_os = "macos",
        target_os = "freebsd",
        target_os = "android",
        target_os = "windows"
    ))]
    {
        ka = ka.with_interval(Duration::from_secs(15));
    }
    #[cfg(any(target_os = "linux", target_os = "freebsd", target_os = "android"))]
    {
        ka = ka.with_retries(4);
    }
    let _ = sock.set_tcp_keepalive(&ka);
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshTunnelConfig {
    pub id: Option<String>,
    pub name: Option<String>,
    pub tunnel_type: SshTunnelType,
    pub bind_host: Option<String>,
    pub local_port: u16,
    pub remote_host: Option<String>,
    pub remote_port: Option<u16>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SshTunnelInfo {
    pub id: String,
    pub name: Option<String>,
    pub tunnel_type: SshTunnelType,
    pub bind_host: String,
    pub local_port: u16,
    pub remote_host: Option<String>,
    pub remote_port: Option<u16>,
    pub status: String,
    pub bytes_up: u64,
    pub bytes_down: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SshTunnelTrafficEvent {
    id: String,
    bytes_up: u64,
    bytes_down: u64,
    /// Conexiones abiertas ahora mismo por el túnel.
    active_connections: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SshConnectionLogEvent {
    stage: &'static str,
    status: &'static str,
    message: String,
    timestamp: String,
}

fn emit_connection_log(
    app_handle: &AppHandle,
    session_id: &str,
    stage: &'static str,
    status: &'static str,
    message: impl Into<String>,
) {
    let _ = app_handle.emit(
        &event_name(EventKind::SshLog, session_id),
        SshConnectionLogEvent {
            stage,
            status,
            message: message.into(),
            timestamp: chrono::Utc::now().to_rfc3339(),
        },
    );
}

/// Pinta en el registro de conexión una etapa de la ruta de saltos. Al abrir
/// el túnel hacia el destino, lo siguiente es su handshake: se anuncia ahí la
/// verificación de su host key, como en la conexión directa.
fn log_jump_stage(
    app_handle: &AppHandle,
    session_id: &str,
    stage: &crate::ssh_transport::JumpStage<'_>,
) {
    emit_connection_log(app_handle, session_id, "jump", stage.status(), stage.message());
    if let crate::ssh_transport::JumpStage::OpeningTunnel { target, .. } = stage {
        emit_connection_log(
            app_handle,
            session_id,
            "verifying_host_key",
            "info",
            format!("Verificando host key de {target}"),
        );
    }
}

/// `AppError` de un fallo de la ruta, con la misma clasificación que tenían los
/// caminos de bastión: host key y autenticación son de autenticación (el
/// mensaje de host key conserva su marcador), un túnel rechazado es SSH y el
/// transporte es E/S.
fn connect_error_to_app(err: crate::ssh_transport::ConnectError) -> AppError {
    use crate::ssh_transport::ConnectFailure;
    match err.failure {
        ConnectFailure::HostKey | ConnectFailure::Auth => AppError::Auth(err.message),
        ConnectFailure::Tunnel => AppError::Ssh(err.message),
        ConnectFailure::Transport => AppError::Io(err.message),
    }
}

// ─── Mensajes del frontend al hilo SSH ──────────────────────────────────────

pub enum SessionCommand {
    /// Bytes de entrada del usuario (teclas). `shell: None` = el canal
    /// principal de la conexión; `Some(id)` = una shell hija multiplexada
    /// (F0.3: una conexión ya no es un único canal).
    Input {
        data: Vec<u8>,
        shell: Option<String>,
    },
    /// Solicitud de redimensionado del terminal (mismo enrutado que `Input`).
    Resize {
        cols: u32,
        rows: u32,
        shell: Option<String>,
    },
    /// Cierre limpio de la conexión entera (incluidas sus shells hijas).
    Disconnect,
    /// Abre una shell adicional (nuevo `channel_open_session` + PTY + shell)
    /// sobre el handle ya autenticado: sin handshake, sin re-autenticación,
    /// sin segundo MFA. La salida viaja por su propio `on_data` y sus eventos
    /// de ciclo de vida usan `shell_id` como sessionId lógico.
    OpenShell {
        shell_id: String,
        on_data: Channel<Response>,
        cols: u32,
        rows: u32,
        reply: oneshot::Sender<Result<(), String>>,
    },
    /// Cierra solo una shell hija (la conexión y el resto siguen vivas).
    CloseShell { shell_id: String },
    /// Limpieza interna: la tarea de una shell hija terminó (canal cerrado por
    /// el servidor o `CloseShell`). Nunca llega del frontend.
    ShellClosed { shell_id: String },
    /// Vincula el Channel binario de salida de una pane tmux (sesión lógica) a
    /// la conexión en modo control. La salida llegada antes del bind se
    /// entrega de golpe al vincular.
    TmuxBindPane {
        logical_id: String,
        on_data: Channel<Response>,
        reply: oneshot::Sender<Result<(), String>>,
    },
    /// Comando tmux ya compuesto para el canal de control. Con `reply`, la
    /// respuesta correlada (`%begin`/`%end`) vuelve por el oneshot; sin él es
    /// fire-and-forget (p. ej. `send-keys`). INVARIANTE: por el canal de
    /// control jamás viajan bytes crudos de teclado, solo comandos.
    TmuxCommand {
        command: String,
        reply: Option<oneshot::Sender<Result<String, String>>>,
    },
    /// Arranca un túnel sobre la conexión SSH ya autenticada. `owner` es la
    /// shell hija desde la que se abrió (`None` = la raíz): el túnel muere con
    /// ella, igual que la interfaz lo retira de su pestaña.
    StartTunnel {
        config: SshTunnelConfig,
        owner: Option<String>,
        reply: oneshot::Sender<Result<SshTunnelInfo, String>>,
    },
    /// Cierra un túnel activo.
    StopTunnel {
        tunnel_id: String,
        reply: oneshot::Sender<Result<(), String>>,
    },
    /// Activa/desactiva en vivo el keepalive de la sesión. `Some(n>0)` envía un
    /// `keepalive@openssh.com` cada `n` segundos; `None` o `Some(0)` lo apaga.
    SetKeepAlive(Option<u32>),
    /// Activa/desactiva el monitor de recursos. `Some(n>0)` muestrea el servidor
    /// (CPU/mem/disco/red/procesos) cada `n` segundos por un `exec`; `None`/`0` lo
    /// apaga.
    SetMetrics(Option<u32>),
    /// Envía una señal de terminación a un proceso del servidor (acción de la
    /// tabla de procesos del monitor de recursos). Abre un `exec` corto sobre el
    /// handle ya autenticado, como una muestra de métricas; `force` escala de
    /// SIGTERM a SIGKILL. El veredicto del servidor (estado de salida del `kill`
    /// remoto) vuelve por `reply`.
    KillProcess {
        pid: u32,
        force: bool,
        reply: oneshot::Sender<Result<(), String>>,
    },
    /// Guion de `remote_file_ops` (ya compuesto) por un `exec` aparte sobre el
    /// handle autenticado. `exec` es la línea literal que lo lanza.
    FileOp {
        exec: &'static str,
        script: String,
        reply: oneshot::Sender<Result<crate::remote_file_ops::ExecOutcome, String>>,
    },
    /// Conexión TCP aceptada por un listener local o SOCKS.
    TunnelAccepted {
        tunnel_id: String,
        stream: TcpStream,
        peer_host: String,
        peer_port: u32,
    },
    /// Conexión SOCKS con el handshake ya resuelto en su propia tarea (fuera
    /// del bucle de sesión). Uso interno; nunca llega del frontend.
    TunnelHandshaken {
        tunnel_id: String,
        stream: TcpStream,
        target_host: String,
        target_port: u16,
        peer_host: String,
        peer_port: u32,
    },
}

// ─── Handle de sesión ────────────────────────────────────────────────────────

struct SessionHandle {
    cmd_tx: mpsc::UnboundedSender<SessionCommand>,
    /// `Some(id)` = esta entrada es una shell hija: comparte el `cmd_tx` del
    /// worker de su conexión y los comandos viajan con este id de shell.
    shell: Option<String>,
    /// Lo pone a `true` un `connect` posterior con el MISMO id: el worker de
    /// esta entrada ha sido reemplazado, se cierra y no vuelve a anunciarse
    /// (ni `ssh-connected` ni `ssh-closed`) para no pisar al nuevo.
    superseded: Arc<AtomicBool>,
}

impl SessionHandle {
    fn root(cmd_tx: mpsc::UnboundedSender<SessionCommand>, superseded: Arc<AtomicBool>) -> Self {
        Self {
            cmd_tx,
            shell: None,
            superseded,
        }
    }

    fn child(cmd_tx: mpsc::UnboundedSender<SessionCommand>, shell_id: String) -> Self {
        Self {
            cmd_tx,
            shell: Some(shell_id),
            superseded: Arc::new(AtomicBool::new(false)),
        }
    }

    /// Esta entrada deja de ser la de su id: cierra lo que representaba. Una
    /// raíz se desconecta en silencio (su worker queda marcado como
    /// reemplazado); una hija cierra solo su shell, nunca su conexión.
    fn supersede(self) {
        match self.shell {
            Some(shell_id) => {
                let _ = self.cmd_tx.send(SessionCommand::CloseShell { shell_id });
            }
            None => {
                self.superseded.store(true, Ordering::SeqCst);
                let _ = self.cmd_tx.send(SessionCommand::Disconnect);
            }
        }
    }
}

/// Mensajes del worker de la conexión hacia la tarea de una shell hija.
enum ShellMsg {
    Input(Vec<u8>),
    Resize { cols: u32, rows: u32 },
    Close,
}

/// Plazo que se concede a la cola de escritura de un canal para vaciarse al
/// cerrar la shell antes de abortarla: lo tecleado justo antes de cerrar sale;
/// un servidor que no lee (ventana a cero) no retiene el cierre.
const SHELL_WRITER_DRAIN_TIMEOUT: Duration = Duration::from_millis(250);

/// Escritor desacoplado de un canal de shell: UNA tarea escribe, en orden, lo
/// que se le encola, separada del bucle que lee el canal.
///
/// Antes la entrada del usuario se escribía con `channel.data(..).await` dentro
/// del mismo `select!` que leía el canal. Con la ventana del servidor llena (un
/// pegado grande sobre un proceso que no lee su stdin) esa espera no termina
/// y, como el bucle deja de leer, el buffer de 100 mensajes por canal de russh
/// se llena y la tarea de sesión de russh se bloquea al entregar el siguiente:
/// la conexión ENTERA (todas sus pestañas y túneles) quedaba colgada. Con el
/// canal partido (`Channel::split`) el lector siempre drena y la espera del
/// escritor solo frena la cola de esa shell.
///
/// Garantías: una sola cola por canal (los bytes salen en el orden en que se
/// encolaron), encolar nunca bloquea al lector, y `finish` deja la tarea
/// terminada —vacía la cola con un plazo y, si el servidor sigue sin leer, la
/// aborta— para que no sobreviva a la shell.
///
/// Los cambios de tamaño van por una tarea propia ([`Self::resize`]) y no por
/// la cola de datos: tampoco esperan ventana, así que no tienen por qué
/// quedarse detrás de un pegado que el servidor no absorbe (OpenSSH también
/// los adelanta). Y el lector no los espera: todo envío a la sesión pasa por
/// una cola común que russh puede dejar de vaciar (ver `crate::channel_pump`),
/// y un `window_change().await` en el bucle que lee volvía a congelar la
/// conexión entera al redimensionar.
struct ChannelWriter {
    tx: Option<mpsc::UnboundedSender<Vec<u8>>>,
    task: JoinHandle<()>,
    /// Último tamaño pedido; la tarea de tamaño manda siempre el más reciente
    /// (los intermedios de un arrastre se funden).
    size_tx: watch::Sender<Option<(u32, u32)>>,
    resize_task: JoinHandle<()>,
}

impl ChannelWriter {
    fn spawn(write: Arc<ChannelWriteHalf<client::Msg>>) -> Self {
        let (tx, mut rx) = mpsc::unbounded_channel::<Vec<u8>>();
        let (size_tx, mut size_rx) = watch::channel(None::<(u32, u32)>);
        let resize_write = write.clone();
        let task = tokio::spawn(async move {
            while let Some(bytes) = rx.recv().await {
                // `data_bytes` toma los bytes en propiedad (sin copia). Un
                // error es canal cerrado: nada de lo que quede tiene destino.
                if write.data_bytes(bytes).await.is_err() {
                    break;
                }
            }
        });
        let resize_task = tokio::spawn(async move {
            while size_rx.changed().await.is_ok() {
                let size = *size_rx.borrow_and_update();
                if let Some((cols, rows)) = size {
                    if resize_write.window_change(cols, rows, 0, 0).await.is_err() {
                        break;
                    }
                }
            }
        });
        Self {
            tx: Some(tx),
            task,
            size_tx,
            resize_task,
        }
    }

    /// Pide un cambio de tamaño del PTY. Nunca espera: si hay uno sin mandar,
    /// lo sustituye.
    fn resize(&self, cols: u32, rows: u32) {
        self.size_tx.send_replace(Some((cols, rows)));
    }

    /// Encola bytes para el canal. `Err` si la tarea escritora ya terminó
    /// (canal cerrado): el llamador lo trata como un `data` fallido.
    fn send(&self, bytes: Vec<u8>) -> Result<(), ()> {
        match self.tx.as_ref() {
            Some(tx) if !self.task.is_finished() => tx.send(bytes).map_err(|_| ()),
            _ => Err(()),
        }
    }

    /// Cierra la cola: deja de aceptar bytes, espera (con plazo) a que se
    /// vacíe lo pendiente y aborta la tarea si el servidor sigue sin leer. Un
    /// tamaño pendiente ya no le importa a nadie: su tarea se aborta.
    async fn finish(mut self) {
        self.resize_task.abort();
        drop(self.tx.take());
        if tokio::time::timeout(SHELL_WRITER_DRAIN_TIMEOUT, &mut self.task)
            .await
            .is_err()
        {
            self.task.abort();
        }
    }
}

// ─── Estado global gestionado por Tauri ─────────────────────────────────────

/// Todo lo que define una sesión SSH desde que se pide hasta que muere.
///
/// Estos seis valores viajaban sueltos por `connect` → `run_session_with_reconnect`
/// → `run_session` (que por eso rebasaban el límite de argumentos de clippy) y se
/// re-clonaban uno a uno en cada reintento de reconexión. Agrupados, el bucle de
/// reconexión clona **una** cosa y no puede olvidarse de ninguno.
#[derive(Clone)]
pub struct SessionSpec {
    pub session_id: String,
    pub profile: ConnectionProfile,
    pub password: Option<String>,
    pub passphrase: Option<String>,
    pub app_handle: AppHandle,
    /// Canal binario del caudal del terminal (lo crea el frontend antes del invoke).
    pub on_data: Channel<Response>,
    /// Tamaño real del terminal en el momento de conectar (`terminal.cols/rows`
    /// de xterm.js, ya medido por `fitAddon.fit()` antes del invoke). Se pide
    /// como tamaño **inicial** del PTY: sin esto, `request_pty` usaba un 80x24
    /// fijo y cualquier salida remota impresa antes de que llegara el primer
    /// resize (MOTD, banners, comandos lanzados en el arranque de la shell)
    /// se formateaba para un terminal mucho más estrecho del real.
    pub cols: u32,
    pub rows: u32,
    /// TERM, variables de entorno y comando al conectar, ya resueltos (los
    /// `${...}` y los `${ask:}` se resuelven una vez, al conectar).
    pub launch: crate::remote_launch::SessionLaunch,
    /// Ruta de saltos (resuelta una vez, al conectar) y pool donde compartirlos.
    /// La reconexión automática vuelve a salir por ella: si la conexión con un
    /// salto murió, el pool la reconstruye.
    pub routing: crate::jump_pool::Routing,
}

pub struct SshManager {
    sessions: Mutex<HashMap<String, SessionHandle>>,
}

impl SshManager {
    pub fn new() -> Self {
        SshManager {
            sessions: Mutex::new(HashMap::new()),
        }
    }

    /// Inicia una conexión SSH en un hilo dedicado con runtime tokio.
    /// Los bytes del servidor (stdout + stderr) se entregan por `on_data`
    /// (`tauri::ipc::Channel`, binario, con coalescing). El resto del protocolo
    /// se notifica al frontend con eventos Tauri:
    ///   - `ssh-connected-{id}` : conexión establecida
    ///   - `ssh-log-{id}`       : etapa de diagnóstico de conexión
    ///   - `ssh-error-{id}`     : error de conexión/autenticación
    ///   - `ssh-reconnecting-{id}` : intentando reconectar (payload: número de intento)
    ///   - `ssh-closed-{id}`    : sesión terminada
    pub fn connect(&self, spec: SessionSpec, default_log_dir: PathBuf) -> Result<(), AppError> {
        let (cmd_tx, cmd_rx) = mpsc::unbounded_channel::<SessionCommand>();
        let worker_cmd_tx = cmd_tx.clone();
        let superseded = Arc::new(AtomicBool::new(false));
        let worker_superseded = superseded.clone();

        let session_id = spec.session_id.clone();
        let sid = spec.session_id.clone();
        let ah = spec.app_handle.clone();

        thread::spawn(move || {
            let rt = match tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
            {
                Ok(rt) => rt,
                Err(e) => {
                    let _ = ah.emit(
                        &event_name(EventKind::SshError, &sid),
                        format!("No se pudo crear runtime tokio: {e}"),
                    );
                    let _ = ah.emit(&event_name(EventKind::SshClosed, &sid), "");
                    return;
                }
            };
            rt.block_on(run_session_with_reconnect(
                spec,
                cmd_rx,
                worker_cmd_tx,
                default_log_dir,
                worker_superseded.clone(),
            ));
            // Un worker reemplazado por otro con el mismo id no anuncia su
            // cierre: el frontend lo tomaría por el cierre del nuevo.
            if !worker_superseded.load(Ordering::SeqCst) {
                let _ = ah.emit(&event_name(EventKind::SshClosed, &sid), "");
            }
        });

        self.register(session_id, SessionHandle::root(cmd_tx, superseded));

        Ok(())
    }

    /// Registra la entrada de `session_id` y, si ya había una con ese id,
    /// cierra lo que representaba (defensa en profundidad contra conexiones
    /// huérfanas): el worker anterior conservaba un clon de su propio `cmd_tx`,
    /// así que perder la entrada del mapa no lo terminaba y seguía conectado,
    /// reconectando y emitiendo eventos con el id del nuevo.
    fn register(&self, session_id: String, handle: SessionHandle) {
        let previous = self.sessions.lock_recover().insert(session_id, handle);
        if let Some(previous) = previous {
            previous.supersede();
        }
    }

    /// Abre una shell adicional sobre la conexión de `parent_session_id`,
    /// reutilizando su handle ya autenticado (sin handshake ni MFA). La nueva
    /// shell se registra como sesión lógica propia con id `shell_id`: a partir
    /// de aquí `send_input`/`resize`/`disconnect` funcionan con ese id igual
    /// que con una sesión normal. Si el padre ya es una shell hija, la nueva
    /// nace como hermana sobre la misma conexión.
    pub async fn open_shell(
        &self,
        parent_session_id: &str,
        shell_id: String,
        on_data: Channel<Response>,
        cols: u32,
        rows: u32,
    ) -> Result<(), String> {
        let cmd_tx = {
            let sessions = self.sessions.lock_recover();
            sessions
                .get(parent_session_id)
                .ok_or_else(|| format!("Sesión SSH {parent_session_id} no encontrada"))?
                .cmd_tx
                .clone()
        };
        let (reply, rx) = oneshot::channel();
        cmd_tx
            .send(SessionCommand::OpenShell {
                shell_id: shell_id.clone(),
                on_data,
                cols,
                rows,
                reply,
            })
            .map_err(|_| format!("Sesión SSH {parent_session_id} no disponible"))?;
        rx.await
            .map_err(|_| "La sesión SSH no respondió".to_string())??;
        self.register(shell_id.clone(), SessionHandle::child(cmd_tx, shell_id));
        Ok(())
    }

    /// Vincula el Channel binario de una pane tmux (sesión lógica) a su
    /// conexión en modo control. La salida acumulada antes del bind se
    /// entrega de golpe al vincular.
    pub async fn tmux_bind_pane(
        &self,
        connection_id: &str,
        logical_id: String,
        on_data: Channel<Response>,
    ) -> Result<(), String> {
        let cmd_tx = {
            let sessions = self.sessions.lock_recover();
            sessions
                .get(connection_id)
                .ok_or_else(|| format!("Sesión SSH {connection_id} no encontrada"))?
                .cmd_tx
                .clone()
        };
        let (reply, rx) = oneshot::channel();
        cmd_tx
            .send(SessionCommand::TmuxBindPane {
                logical_id,
                on_data,
                reply,
            })
            .map_err(|_| format!("Sesión SSH {connection_id} no disponible"))?;
        rx.await.map_err(|_| "La sesión SSH no respondió".to_string())?
    }

    /// Envía un comando por el canal de control de tmux. Con `want_reply`, la
    /// respuesta correlada vuelve (o el `%error` como Err); sin él es
    /// fire-and-forget, la vía del teclado (`send-keys`).
    pub async fn tmux_command(
        &self,
        connection_id: &str,
        command: String,
        want_reply: bool,
    ) -> Result<Option<String>, String> {
        let cmd_tx = {
            let sessions = self.sessions.lock_recover();
            sessions
                .get(connection_id)
                .ok_or_else(|| format!("Sesión SSH {connection_id} no encontrada"))?
                .cmd_tx
                .clone()
        };
        if want_reply {
            let (tx, rx) = oneshot::channel();
            cmd_tx
                .send(SessionCommand::TmuxCommand {
                    command,
                    reply: Some(tx),
                })
                .map_err(|_| format!("Sesión SSH {connection_id} no disponible"))?;
            rx.await
                .map_err(|_| "La sesión de control no respondió".to_string())?
                .map(Some)
        } else {
            cmd_tx
                .send(SessionCommand::TmuxCommand {
                    command,
                    reply: None,
                })
                .map_err(|_| format!("Sesión SSH {connection_id} no disponible"))?;
            Ok(None)
        }
    }

    /// Envía bytes de entrada (teclas del usuario) a la sesión activa
    pub fn send_input(&self, session_id: &str, data: Vec<u8>) -> Result<(), AppError> {
        let sessions = self.sessions.lock_recover();
        let handle = sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        handle
            .cmd_tx
            .send(SessionCommand::Input {
                data,
                shell: handle.shell.clone(),
            })
            .map_err(|_| AppError::SessionNotFound(session_id.to_string()))
    }

    /// Solicita al servidor SSH un cambio de tamaño del PTY
    pub fn resize(&self, session_id: &str, cols: u32, rows: u32) -> Result<(), AppError> {
        let sessions = self.sessions.lock_recover();
        let handle = sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        handle
            .cmd_tx
            .send(SessionCommand::Resize {
                cols,
                rows,
                shell: handle.shell.clone(),
            })
            .map_err(|_| AppError::SessionNotFound(session_id.to_string()))
    }

    /// Activa/desactiva en vivo el keepalive de una sesión (segundos; `None`/`0`
    /// = desactivado). Tiene efecto inmediato sobre la sesión en curso y se
    /// conserva a través de reconexiones automáticas.
    pub fn set_keep_alive(&self, session_id: &str, secs: Option<u32>) -> Result<(), AppError> {
        let sessions = self.sessions.lock_recover();
        let handle = sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        handle
            .cmd_tx
            .send(SessionCommand::SetKeepAlive(secs))
            .map_err(|_| AppError::SessionNotFound(session_id.to_string()))
    }

    /// Activa/desactiva el monitor de recursos de una sesión (segundos de
    /// intervalo; `None`/`0` = desactivado). Efecto inmediato y conservado a
    /// través de reconexiones automáticas, como el keepalive.
    pub fn set_metrics(&self, session_id: &str, secs: Option<u32>) -> Result<(), AppError> {
        let sessions = self.sessions.lock_recover();
        let handle = sessions
            .get(session_id)
            .ok_or_else(|| AppError::SessionNotFound(session_id.to_string()))?;
        handle
            .cmd_tx
            .send(SessionCommand::SetMetrics(secs))
            .map_err(|_| AppError::SessionNotFound(session_id.to_string()))
    }

    pub async fn start_tunnel(
        &self,
        session_id: &str,
        config: SshTunnelConfig,
    ) -> Result<SshTunnelInfo, String> {
        let (cmd_tx, owner) = {
            let sessions = self.sessions.lock_recover();
            let handle = sessions
                .get(session_id)
                .ok_or_else(|| format!("Sesión SSH {session_id} no encontrada"))?;
            (handle.cmd_tx.clone(), handle.shell.clone())
        };
        let (reply, rx) = oneshot::channel();
        cmd_tx
            .send(SessionCommand::StartTunnel { config, owner, reply })
            .map_err(|_| format!("Sesión SSH {session_id} no disponible"))?;
        rx.await
            .map_err(|_| "La sesión SSH no respondió".to_string())?
    }

    pub async fn stop_tunnel(&self, session_id: &str, tunnel_id: String) -> Result<(), String> {
        let cmd_tx = {
            let sessions = self.sessions.lock_recover();
            sessions
                .get(session_id)
                .ok_or_else(|| format!("Sesión SSH {session_id} no encontrada"))?
                .cmd_tx
                .clone()
        };
        let (reply, rx) = oneshot::channel();
        cmd_tx
            .send(SessionCommand::StopTunnel { tunnel_id, reply })
            .map_err(|_| format!("Sesión SSH {session_id} no disponible"))?;
        rx.await
            .map_err(|_| "La sesión SSH no respondió".to_string())?
    }

    /// Envía SIGTERM (o SIGKILL con `force`) a un proceso del servidor remoto
    /// por un `exec` sobre la sesión ya autenticada. Espera el estado de salida
    /// del `kill` remoto: `Err` si el proceso no existe o no hay permiso.
    pub async fn kill_process(
        &self,
        session_id: &str,
        pid: u32,
        force: bool,
    ) -> Result<(), String> {
        let cmd_tx = {
            let sessions = self.sessions.lock_recover();
            sessions
                .get(session_id)
                .ok_or_else(|| format!("Sesión SSH {session_id} no encontrada"))?
                .cmd_tx
                .clone()
        };
        let (reply, rx) = oneshot::channel();
        cmd_tx
            .send(SessionCommand::KillProcess { pid, force, reply })
            .map_err(|_| format!("Sesión SSH {session_id} no disponible"))?;
        rx.await
            .map_err(|_| "La sesión SSH no respondió".to_string())?
    }

    /// Ejecuta una acción sobre ficheros remotos (`remote_file_ops`) por la
    /// conexión de `session_id` y espera su resultado.
    pub async fn file_op(
        &self,
        session_id: &str,
        op: crate::remote_file_ops::RemoteFileOp,
        elevated: bool,
    ) -> Result<crate::remote_file_ops::RemoteFileOpResult, String> {
        let script = crate::remote_file_ops::build_script(&op)?;
        let cmd_tx = {
            let sessions = self.sessions.lock_recover();
            sessions
                .get(session_id)
                .ok_or_else(|| format!("Sesión SSH {session_id} no encontrada"))?
                .cmd_tx
                .clone()
        };
        let (reply, rx) = oneshot::channel();
        cmd_tx
            .send(SessionCommand::FileOp {
                exec: crate::remote_file_ops::exec_line(elevated),
                script,
                reply,
            })
            .map_err(|_| format!("Sesión SSH {session_id} no disponible"))?;
        let outcome = rx
            .await
            .map_err(|_| "La sesión SSH se cerró antes de terminar".to_string())??;
        crate::remote_file_ops::parse_outcome(&op, &outcome)
    }

    /// Cierra y elimina una sesión del mapa de estado. Una shell hija cierra
    /// solo su canal (la conexión y sus hermanas siguen vivas); la sesión
    /// principal cierra la conexión entera, hijas incluidas.
    pub fn disconnect(&self, session_id: &str) -> Result<(), AppError> {
        let mut sessions = self.sessions.lock_recover();
        if let Some(handle) = sessions.remove(session_id) {
            let cmd = match handle.shell {
                Some(shell_id) => SessionCommand::CloseShell { shell_id },
                None => SessionCommand::Disconnect,
            };
            let _ = handle.cmd_tx.send(cmd);
        }
        Ok(())
    }

    /// Sesiones vivas ahora mismo (para el barrido de huérfanas al arrancar).
    pub fn session_count(&self) -> usize {
        self.sessions.lock_recover().len()
    }

    pub fn disconnect_all(&self) {
        let handles: Vec<_> = self
            .sessions
            .lock_recover()
            .drain()
            .map(|(_, h)| h)
            .collect();
        for handle in handles {
            // Una hija NO debe mandar `Disconnect` (tumbaría su conexión
            // compartida por la vía equivocada): cierra solo su shell; la
            // conexión cae con el `Disconnect` de su sesión principal.
            let cmd = match handle.shell {
                Some(shell_id) => SessionCommand::CloseShell { shell_id },
                None => SessionCommand::Disconnect,
            };
            let _ = handle.cmd_tx.send(cmd);
        }
    }
}

pub async fn test_connection(
    test_id: String,
    profile: ConnectionProfile,
    password: Option<String>,
    passphrase: Option<String>,
    routing: crate::jump_pool::Routing,
    app_handle: AppHandle,
) -> Result<(), String> {
    // Redacción defensiva del mensaje de error de prueba antes de devolverlo al
    // frontend (toast): ningún error actual interpola la credencial, pero
    // enmascaramos por si una capa inferior llegara a hacerlo.
    // `Zeroizing`: estas copias del secreto (para redacción) se borran de memoria
    // al liberarse, en vez de quedar en el heap tras el drop.
    let secret_values: Vec<Zeroizing<String>> = [password.clone(), passphrase.clone()]
        .into_iter()
        .flatten()
        .filter(|s| !s.is_empty())
        .map(Zeroizing::new)
        .chain(routing.route.secret_values())
        .collect();
    run_connection_test(test_id, profile, password, passphrase, routing, app_handle)
        .await
        .map_err(|e| crate::subst::redact_secrets(&e.to_string(), &secret_values))
}

// ─── Worker asíncrono ───────────────────────────────────────────────────────

/// Indica cómo terminó una iteración de `run_session`. Se usa para decidir si
/// conviene reintentar (en caso de cierre del servidor) o no (cierre del
/// usuario o error fatal).
enum SessionExit {
    /// El usuario pidió desconectar (Disconnect command o cmd_rx cerrado).
    UserDisconnect,
    /// El servidor cerró el canal o caída de red. Candidato a reconectar.
    /// `stable`: la sesión llegó a `ssh-connected`, perdió el **transporte**
    /// (no fue un cierre limpio del canal: `exit`, TMOUT, `nologin`…) y llevaba
    /// al menos [`RECONNECT_STABLE_AFTER`] establecida. Esa caída abre una racha
    /// nueva de reintentos; ver [`next_reconnect_attempt`].
    ServerClosed { stable: bool },
    /// Error fatal (auth, conexión imposible…). No reintenta automáticamente.
    Fatal(AppError),
}

struct ActiveTunnel {
    info: SshTunnelInfo,
    local_task: Option<JoinHandle<()>>,
    /// Tráfico acumulado del túnel: lo suman todas sus conexiones.
    traffic: Arc<TunnelTraffic>,
    /// Shell hija que lo abrió (`None` = la raíz). Al cerrarse esa shell el
    /// túnel se para con ella (ver `detach_shell_tunnels`).
    owner: Option<String>,
}

impl ActiveTunnel {
    fn from_info(
        info: SshTunnelInfo,
        local_task: Option<JoinHandle<()>>,
        traffic: Arc<TunnelTraffic>,
        owner: Option<String>,
    ) -> Self {
        Self {
            info,
            local_task,
            traffic,
            owner,
        }
    }
}

/// Retira del mapa los túneles abiertos desde la shell hija `shell_id` y para
/// sus listeners locales. Devuelve lo retirado para que el llamador cancele
/// además los forwards remotos (eso necesita el handle de la conexión).
///
/// Desde v1.66.0 una conexión multiplexa N shells y los túneles viven en el
/// worker de la raíz; al cerrar una hija, la interfaz borraba sus túneles de la
/// lista pero aquí seguían escuchando sin nada en pantalla que lo dijera.
fn detach_shell_tunnels(
    tunnels: &mut HashMap<String, ActiveTunnel>,
    shell_id: &str,
) -> Vec<ActiveTunnel> {
    let ids: Vec<String> = tunnels
        .iter()
        .filter(|(_, tunnel)| tunnel.owner.as_deref() == Some(shell_id))
        .map(|(id, _)| id.clone())
        .collect();
    ids.iter()
        .filter_map(|id| tunnels.remove(id))
        .inspect(|tunnel| {
            if let Some(task) = tunnel.local_task.as_ref() {
                task.abort();
            }
        })
        .collect()
}

async fn run_session_with_reconnect(
    spec: SessionSpec,
    mut cmd_rx: mpsc::UnboundedReceiver<SessionCommand>,
    cmd_tx: mpsc::UnboundedSender<SessionCommand>,
    default_log_dir: PathBuf,
    superseded: Arc<AtomicBool>,
) {
    let SessionSpec {
        session_id,
        profile,
        password,
        passphrase,
        app_handle,
        launch,
        routing,
        ..
    } = spec.clone();
    let max_attempts = profile.auto_reconnect.unwrap_or(0);
    let mut attempt: u32 = 0;
    let log_path = if profile.session_log {
        Some(resolve_log_path(&profile, &default_log_dir))
    } else {
        None
    };
    // Valores secretos efectivamente usados en esta sesión (contraseña/passphrase
    // resueltas, que pueden venir de `${master:}`/`${secret:}`). Se usan para
    // redactar defensivamente cualquier mensaje de error antes de emitirlo a un
    // canal no confiable, por si una capa inferior llegara a interpolarlos.
    // `Zeroizing`: estas copias del secreto (para redacción) se borran de memoria
    // al liberarse, en vez de quedar en el heap tras el drop. También los
    // `${secret:}`/`${master:}` del comando y de las variables del perfil: un
    // error que citara el comando no debe sacar su valor.
    let secret_values: Vec<Zeroizing<String>> = [password.clone(), passphrase.clone()]
        .into_iter()
        .flatten()
        .filter(|s| !s.is_empty())
        .map(Zeroizing::new)
        .chain(launch.secrets.iter().cloned())
        .chain(routing.route.secret_values())
        .collect();

    // Estado de keepalive compartido con el worker: el toggle en vivo lo escribe
    // aquí para que sobreviva a las reconexiones automáticas (que reconstruyen
    // el worker). 0 = desactivado. Valor inicial: el del perfil (por defecto off).
    let keepalive_secs = Arc::new(AtomicU32::new(
        profile.keep_alive_secs.filter(|s| *s > 0).unwrap_or(0),
    ));
    // Intervalo del monitor de recursos, compartido con el worker para sobrevivir
    // a las reconexiones. Arranca apagado (0): el frontend lo enciende con opt-in.
    let metrics_secs = Arc::new(AtomicU32::new(0));

    loop {
        let exit = run_session(
            spec.clone(),
            &mut cmd_rx,
            cmd_tx.clone(),
            log_path.clone(),
            keepalive_secs.clone(),
            metrics_secs.clone(),
            &superseded,
        )
        .await;

        // Reemplazado por un worker nuevo con el mismo id: ni error, ni
        // reconexión, ni un evento más con ese id.
        if superseded.load(Ordering::SeqCst) {
            return;
        }

        match exit {
            SessionExit::UserDisconnect => return,
            SessionExit::Fatal(err) => {
                // Redacción defensiva: ningún error actual interpola la
                // credencial, pero enmascaramos por si una capa inferior lo
                // hiciera, para no filtrar el valor a log/eventos.
                let msg = crate::subst::redact_secrets(&err.to_string(), &secret_values);
                emit_connection_log(&app_handle, &session_id, "error", "error", msg.clone());
                let _ = app_handle.emit(&event_name(EventKind::SshError, &session_id), msg);
                return;
            }
            SessionExit::ServerClosed { stable } => {
                let Some(next) = next_reconnect_attempt(attempt, max_attempts, stable) else {
                    emit_connection_log(
                        &app_handle,
                        &session_id,
                        "closed",
                        "warning",
                        "La sesión SSH se ha cerrado",
                    );
                    return;
                };
                attempt = next;
                let delay = backoff_delay(attempt);
                emit_connection_log(
                    &app_handle,
                    &session_id,
                    "reconnecting",
                    "warning",
                    format!(
                        "Reconectando en {}s ({}/{})",
                        delay.as_secs(),
                        attempt,
                        max_attempts
                    ),
                );
                let _ = app_handle.emit(
                    &event_name(EventKind::SshReconnecting, &session_id),
                    serde_json::json!({
                        "attempt": attempt,
                        "max": max_attempts,
                        "delay_ms": delay.as_millis() as u64,
                    }),
                );
                // Si el usuario pide desconectar durante el backoff, abortamos
                tokio::select! {
                    _ = tokio::time::sleep(delay) => {}
                    cmd = cmd_rx.recv() => {
                        match cmd {
                            Some(SessionCommand::Disconnect) | None => return,
                            // Cualquier otro comando durante el sleep se ignora
                            // (no hay sesión activa donde reenviarlo).
                            _ => {}
                        }
                    }
                }
            }
        }
    }
}

fn backoff_delay(attempt: u32) -> Duration {
    // 2s, 4s, 8s, 16s, 32s, capado a 60s
    let secs = 2u64.saturating_pow(attempt.min(5)).min(60);
    Duration::from_secs(secs)
}

/// Una sesión que aguantó esto establecida cuenta como recuperada: si luego
/// pierde el transporte, es una caída **nueva** (contador y backoff desde cero),
/// que es lo que promete «reintentos al caer la conexión». Por debajo es la
/// misma racha, para que una red que parpadea siga acotada.
const RECONNECT_STABLE_AFTER: Duration = Duration::from_secs(60);

/// Siguiente intento de reconexión, o `None` si ya no toca (desactivada o
/// racha agotada). `attempt` son los intentos ya gastados en la racha actual;
/// `stable` (ver [`SessionExit::ServerClosed`]) la reinicia. Un cierre limpio
/// del canal nunca es estable: si lo fuera, un `exit` o una cuenta `nologin`
/// reconectarían para siempre.
fn next_reconnect_attempt(attempt: u32, max: u32, stable: bool) -> Option<u32> {
    let used = if stable { 0 } else { attempt };
    (max > 0 && used < max).then_some(used + 1)
}

fn resolve_log_path(profile: &ConnectionProfile, default_dir: &Path) -> PathBuf {
    let base: PathBuf = profile
        .session_log_dir
        .as_deref()
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| default_dir.join("session_logs"));
    let safe_name = sanitize_filename(&profile.name);
    let stamp = chrono::Utc::now().format("%Y%m%dT%H%M%SZ").to_string();
    base.join(format!("{}-{}.log", safe_name, stamp))
}

fn sanitize_filename(input: &str) -> String {
    input
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

async fn run_connection_test(
    test_id: String,
    profile: ConnectionProfile,
    password: Option<String>,
    passphrase: Option<String>,
    routing: crate::jump_pool::Routing,
    app_handle: AppHandle,
) -> Result<(), AppError> {
    let preferred = if profile.allow_legacy_algorithms {
        legacy_preferred(profile.legacy_algorithms.as_deref())
    } else {
        Preferred::default()
    };
    let config = Arc::new(client::Config {
        inactivity_timeout: Some(Duration::from_secs(30)),
        keepalive_interval: Some(Duration::from_secs(DEFAULT_SSH_KEEPALIVE_SECS)),
        keepalive_max: DEFAULT_SSH_KEEPALIVE_MAX,
        preferred,
        ..Default::default()
    });
    let addr = format!("{}:{}", profile.host, profile.port);

    emit_connection_log(
        &app_handle,
        &test_id,
        "resolving",
        "info",
        format!("Resolviendo {}:{}", profile.host, profile.port),
    );
    emit_connection_log(
        &app_handle,
        &test_id,
        "connecting",
        "info",
        if routing.route.is_empty() {
            format!("Conectando a {addr}")
        } else {
            format!("Conectando a {addr} a través de {}", routing.route.describe())
        },
    );
    if routing.route.is_empty() {
        emit_connection_log(
            &app_handle,
            &test_id,
            "verifying_host_key",
            "info",
            format!("Verificando host key de {addr}"),
        );
    }
    let host_key_check = |hop: crate::ssh_transport::Hop, host: &str, port: u16| match hop {
        crate::ssh_transport::Hop::Target => host_keys::client(
            host.to_string(),
            port,
            profile.agent_forwarding,
            profile.x11_forwarding,
        ),
        crate::ssh_transport::Hop::Jump { .. } => {
            crate::ssh_transport::default_host_key_check(hop, host, port)
        }
    };
    let on_stage = |stage: crate::ssh_transport::JumpStage<'_>| {
        log_jump_stage(&app_handle, &test_id, &stage);
    };
    let crate::ssh_transport::RoutedHandle {
        mut handle,
        lease: _jump_lease,
    } = crate::ssh_transport::connect_routed(
        &routing.route,
        routing.pool.as_ref(),
        &profile.host,
        profile.port,
        config,
        &host_key_check,
        &on_stage,
    )
    .await
    .map_err(connect_error_to_app)?;

    emit_connection_log(
        &app_handle,
        &test_id,
        "connecting",
        "ok",
        format!("TCP/SSH establecido con {addr}"),
    );
    emit_connection_log(
        &app_handle,
        &test_id,
        "authenticating",
        "info",
        format!("Autenticando como {}", profile.username),
    );
    match auth_totp::with_policy(
        auth_totp::Policy::from_profile(&profile),
        authenticate_handle(
            &mut handle,
            &profile.auth_type,
            &profile.username,
            &profile.host,
            password.as_ref(),
            passphrase.as_ref(),
            profile.key_path.as_deref(),
        ),
    )
    .await?
    {
        AuthResult::Success => {}
        AuthResult::Failure {
            remaining_methods, ..
        } => {
            return Err(AppError::Auth(format!(
                "Autenticación fallida. Métodos restantes: {:?}",
                remaining_methods
            )));
        }
    }

    emit_connection_log(
        &app_handle,
        &test_id,
        "authenticating",
        "ok",
        "Autenticación completada",
    );
    emit_connection_log(
        &app_handle,
        &test_id,
        "opening_shell",
        "info",
        "Comprobando apertura de canal SSH/SFTP",
    );
    let channel = handle
        .channel_open_session()
        .await
        .map_err(|e| AppError::Ssh(format!("No se pudo abrir canal: {e}")))?;
    match channel.request_subsystem(true, "sftp").await {
        Ok(()) => match SftpSession::new(channel.into_stream()).await {
            Ok(sftp) => {
                let _ = sftp.close().await;
                emit_connection_log(
                    &app_handle,
                    &test_id,
                    "opening_shell",
                    "ok",
                    "Subsistema SFTP disponible",
                );
            }
            Err(e) => {
                emit_connection_log(
                    &app_handle,
                    &test_id,
                    "opening_shell",
                    "warning",
                    format!("SSH válido, pero SFTP no inició: {e}"),
                );
            }
        },
        Err(e) => {
            emit_connection_log(
                &app_handle,
                &test_id,
                "opening_shell",
                "warning",
                format!("SSH válido, pero SFTP no está disponible: {e}"),
            );
        }
    }
    let _ = handle
        .disconnect(russh::Disconnect::ByApplication, "", "en")
        .await;

    emit_connection_log(
        &app_handle,
        &test_id,
        "connected",
        "ok",
        "Prueba SSH completada",
    );
    Ok(())
}

/// Abre (creando si hace falta) el log de sesión en modo append.
///
/// El fichero guarda la salida del terminal: contraseñas tecleadas por un
/// `sudo` que no ecoa no, pero sí claves mostradas por pantalla, tokens, rutas y
/// nombres internos. Es contenido privado y se crea **0600** en Unix
/// (`OpenOptionsExt::mode`), sin depender del `umask` del usuario, que podría
/// dejarlo legible por todo el sistema (`0644` con umask 022 es lo habitual).
/// Como `mode()` solo aplica a la creación, un log ya existente con permisos más
/// laxos (creado por una versión anterior de Rustty) se endurece al abrirlo.
///
/// En Windows la confidencialidad se apoya en el ACL del directorio del perfil
/// del usuario, igual que el resto de ficheros de la app (mismo límite
/// documentado en `atomic_file`).
async fn open_session_log(path: &Path) -> Option<tokio::fs::File> {
    if let Some(parent) = path.parent() {
        let _ = tokio::fs::create_dir_all(parent).await;
    }
    let mut opts = tokio::fs::OpenOptions::new();
    opts.create(true).append(true);
    #[cfg(unix)]
    opts.mode(0o600);
    let file = opts.open(path).await.ok()?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = file.metadata().await {
            if meta.permissions().mode() & 0o077 != 0 {
                let _ =
                    tokio::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600)).await;
            }
        }
    }
    Some(file)
}

/// Crea el temporizador de keepalive de aplicación: `Some(interval)` que dispara
/// cada `secs` segundos (el primer disparo a los `secs` s, no inmediato), o
/// `None` si `secs == 0` (desactivado).
fn make_periodic_timer(secs: u32) -> Option<tokio::time::Interval> {
    if secs == 0 {
        return None;
    }
    let period = Duration::from_secs(secs as u64);
    let mut it = tokio::time::interval_at(tokio::time::Instant::now() + period, period);
    it.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    Some(it)
}

/// Parsea la salida de una muestra del monitor, deriva las métricas contra la
/// muestra previa y las emite al frontend. El canal `exec` y su lectura van en
/// una tarea de `crate::session_ops`; aquí, en el bucle, solo lo que no espera.
fn emit_metrics_sample(
    text: &str,
    prev: &mut Option<metrics::RawSample>,
    app_handle: &AppHandle,
    session_id: &str,
) {
    let cur = metrics::RawSample::parse(text);
    let derived = metrics::Metrics::derive(prev.as_ref(), &cur);
    *prev = Some(cur);
    let _ = app_handle.emit(&event_name(EventKind::SshMetrics, session_id), derived);
}

/// Plazo del sondeo de binario en el remoto (sesiones persistentes). Si el
/// servidor no contesta a tiempo se degrada a shell normal con aviso: mejor un
/// shell pelado que una conexión colgada.
const MUX_PROBE_TIMEOUT: Duration = Duration::from_secs(8);

/// Comprueba si un binario existe en el remoto ejecutando `command -v` por un
/// canal `exec` aparte (el canal interactivo no se toca). `Ok(true)` = exit
/// status 0 del remoto.
async fn probe_remote_binary(
    handle: &client::Handle<host_keys::KnownHostsClient>,
    probe: &str,
) -> Result<bool, String> {
    let mut channel = handle
        .channel_open_session()
        .await
        .map_err(|e| e.to_string())?;
    channel.exec(false, probe).await.map_err(|e| e.to_string())?;
    let mut status: Option<u32> = None;
    let read = async {
        while let Some(msg) = channel.wait().await {
            match msg {
                ChannelMsg::ExitStatus { exit_status } => {
                    status = Some(exit_status);
                    break;
                }
                ChannelMsg::Close | ChannelMsg::ExitSignal { .. } => break,
                // Eof puede llegar antes que el exit status: se sigue leyendo.
                _ => {}
            }
        }
    };
    tokio::time::timeout(MUX_PROBE_TIMEOUT, read)
        .await
        .map_err(|_| "plazo agotado".to_string())?;
    Ok(status == Some(0))
}

/// Ejecuta un comando corto en el remoto por un canal `exec` aparte y devuelve
/// su stdout (sondas tipo `tmux -V`). Mismo plazo y misma tolerancia al orden
/// de mensajes que `probe_remote_binary`. `Err` si el exit status no es 0.
async fn probe_remote_output(
    handle: &client::Handle<host_keys::KnownHostsClient>,
    cmd: &str,
) -> Result<String, String> {
    let mut channel = handle
        .channel_open_session()
        .await
        .map_err(|e| e.to_string())?;
    channel.exec(false, cmd).await.map_err(|e| e.to_string())?;
    let mut status: Option<u32> = None;
    let mut out: Vec<u8> = Vec::new();
    let read = async {
        while let Some(msg) = channel.wait().await {
            match msg {
                ChannelMsg::Data { data } => out.extend_from_slice(&data),
                ChannelMsg::ExitStatus { exit_status } => {
                    status = Some(exit_status);
                    break;
                }
                ChannelMsg::Close | ChannelMsg::ExitSignal { .. } => break,
                // Eof puede llegar antes que el exit status: se sigue leyendo.
                _ => {}
            }
        }
    };
    tokio::time::timeout(MUX_PROBE_TIMEOUT, read)
        .await
        .map_err(|_| "plazo agotado".to_string())?;
    if status == Some(0) {
        Ok(String::from_utf8_lossy(&out).into_owned())
    } else {
        Err(format!("exit status {status:?}"))
    }
}

// ─── Modo control de tmux: estado por conexión y despacho de salidas ─────────

/// Tope del buffer de salida de una pane aún sin vincular. Si el frontend
/// tarda en hacer el bind se conserva lo más RECIENTE (lo viejo se descarta),
/// el mismo criterio que la cola del terminal caliente.
const TMUX_PENDING_OUT_MAX: usize = 512 * 1024;

/// Estado del modo control de UNA conexión (F2-F3): el puente puro más los
/// vínculos con el mundo — Channels de pane, respuestas pendientes y el reloj
/// monótono que el puente no tiene.
struct ControlState {
    bridge: ControlBridge,
    epoch: Instant,
    panes: HashMap<String, Channel<Response>>,
    pending_out: HashMap<String, Vec<u8>>,
    replies: HashMap<u64, oneshot::Sender<Result<String, String>>>,
    /// Tag del `list-windows` inicial: tmux solo emite `%layout-change` ante
    /// un cambio, así que al enganchar se piden los layouts y su respuesta se
    /// reinyecta como notificaciones sintéticas (ver `dispatch_bridge_outs`).
    boot_layout_tag: Option<u64>,
}

impl ControlState {
    fn new(session_id: &str) -> Self {
        ControlState {
            bridge: ControlBridge::new(session_id),
            epoch: Instant::now(),
            panes: HashMap::new(),
            pending_out: HashMap::new(),
            replies: HashMap::new(),
            boot_layout_tag: None,
        }
    }

    fn now_ms(&self) -> u64 {
        u64::try_from(self.epoch.elapsed().as_millis()).unwrap_or(u64::MAX)
    }
}

/// Aplica las salidas del puente al mundo: bytes a los Channels de pane,
/// eventos `tmux-*` al frontend, respuestas a los oneshot. Devuelve `true` si
/// la sesión de control terminó (`%exit`, desync o timeout): a partir de ahí
/// no se escribe nada más en el canal.
fn dispatch_bridge_outs(
    outs: Vec<BridgeOut>,
    state: &mut ControlState,
    app_handle: &AppHandle,
    session_id: &str,
) -> bool {
    let mut ended = false;
    let mut queue: std::collections::VecDeque<BridgeOut> = outs.into();
    while let Some(out) = queue.pop_front() {
        match out {
            BridgeOut::PaneOutput { pane, bytes } => {
                if let Some(ch) = state.panes.get(&pane.logical_id) {
                    let _ = ch.send(Response::new(bytes));
                } else {
                    let buf = state.pending_out.entry(pane.logical_id).or_default();
                    buf.extend_from_slice(&bytes);
                    if buf.len() > TMUX_PENDING_OUT_MAX {
                        let excess = buf.len() - TMUX_PENDING_OUT_MAX;
                        buf.drain(..excess);
                    }
                }
            }
            BridgeOut::Layout(payload) => {
                let _ = app_handle.emit(&event_name(EventKind::TmuxLayout, session_id), payload);
            }
            BridgeOut::WindowUpsert(payload) => {
                let _ =
                    app_handle.emit(&event_name(EventKind::TmuxWindowAdded, session_id), payload);
            }
            BridgeOut::WindowClosed(payload) => {
                let _ =
                    app_handle.emit(&event_name(EventKind::TmuxWindowClosed, session_id), payload);
            }
            BridgeOut::PaneClosed(payload) => {
                state.panes.remove(&payload.pane.logical_id);
                state.pending_out.remove(&payload.pane.logical_id);
                let _ =
                    app_handle.emit(&event_name(EventKind::TmuxPaneClosed, session_id), payload);
            }
            BridgeOut::CommandDone { tag, success, output } => {
                if state.boot_layout_tag == Some(tag) {
                    // Respuesta del `list-windows` inicial: cada ventana se
                    // reinyecta como `%window-renamed` + `%layout-change`
                    // sintéticos — así el modelo adopta las panes y el
                    // frontend recibe nombres y layouts aunque tmux no haya
                    // anunciado nada (reenganche, o tmux 3.8 sin PTY).
                    state.boot_layout_tag = None;
                    if success {
                        let synth = crate::tmux::bridge::boot_notifications(&output);
                        queue.extend(state.bridge.feed(synth.as_bytes()));
                    }
                } else if let Some(tx) = state.replies.remove(&tag) {
                    let _ = tx.send(if success { Ok(output) } else { Err(output) });
                }
            }
            BridgeOut::Ended(payload) => {
                for (_, tx) in state.replies.drain() {
                    let _ = tx.send(Err("la sesión de control terminó".to_string()));
                }
                let _ = app_handle.emit(&event_name(EventKind::TmuxExit, session_id), payload);
                ended = true;
            }
            BridgeOut::Warning { message } => {
                emit_connection_log(app_handle, session_id, "tmux_control", "warning", message);
            }
        }
    }
    ended
}

/// Plazo para las respuestas del servidor a las variables de entorno pedidas
/// con respuesta: llegan enseguida; si no, se sigue sin saber cuáles rechazó.
const ENV_REPLY_TIMEOUT: Duration = Duration::from_secs(5);

/// Pide al servidor las variables de entorno del perfil (`env` del canal),
/// antes del shell o del comando. Con `want_reply` espera las respuestas —el
/// protocolo las entrega en orden— y devuelve los nombres que el servidor
/// rechazó (sshd solo acepta los de su `AcceptEnv`); un rechazo nunca es fatal.
/// Sin respuesta, como `SendEnv`/`SetEnv` de OpenSSH: lo rechazado se pierde en
/// silencio. Va antes del PTY para que ninguna otra respuesta se intercale.
pub(crate) async fn send_env_vars(
    channel: &mut russh::Channel<client::Msg>,
    vars: &[(String, String)],
    want_reply: bool,
) -> Vec<String> {
    let mut sent: Vec<&str> = Vec::new();
    for (name, value) in vars {
        if channel
            .set_env(want_reply, name.as_str(), value.as_str())
            .await
            .is_ok()
        {
            sent.push(name);
        }
    }
    let mut refused = Vec::new();
    if !want_reply || sent.is_empty() {
        return refused;
    }
    let mut answered = 0;
    let replies = async {
        while answered < sent.len() {
            match channel.wait().await {
                Some(ChannelMsg::Success) => answered += 1,
                Some(ChannelMsg::Failure) => {
                    refused.push(sent[answered].to_string());
                    answered += 1;
                }
                Some(ChannelMsg::Eof) | Some(ChannelMsg::Close) | None => break,
                Some(_) => {}
            }
        }
    };
    let _ = tokio::time::timeout(ENV_REPLY_TIMEOUT, replies).await;
    refused
}

/// Abre el canal de una shell hija (F0.3) sobre el handle ya autenticado:
/// canal nuevo + PTY + shell. Siempre un shell **pelado**, aunque el perfil
/// tenga sesión persistente o comando al conectar: un segundo `attach -A` a la
/// misma sesión tmux/screen duplicaría la misma pantalla, no daría otra
/// terminal, y «Nueva pestaña en esta conexión» promete un shell. Sí hereda el
/// TERM y las variables de entorno del perfil (sin esperar respuesta: lo que
/// el servidor rechace ya lo anotó la conexión principal).
///
/// Lo espera una tarea de `crate::session_ops`, nunca el bucle raíz; el canal
/// abierto vuelve al bucle, que lo arranca con [`start_extra_shell`].
pub(crate) async fn open_extra_shell_channel(
    handle: &client::Handle<host_keys::KnownHostsClient>,
    (cols, rows): (u32, u32),
    env: &[(String, String)],
    term: &str,
) -> Result<russh::Channel<client::Msg>, String> {
    let (cols, rows) = if cols == 0 || rows == 0 { (80, 24) } else { (cols, rows) };
    let mut channel = handle
        .channel_open_session()
        .await
        .map_err(|e| format!("No se pudo abrir el canal: {e}"))?;
    send_env_vars(&mut channel, env, false).await;
    channel
        .request_pty(true, term, cols, rows, 0, 0, &[])
        .await
        .map_err(|e| format!("No se pudo solicitar PTY: {e}"))?;
    channel
        .request_shell(true)
        .await
        .map_err(|e| format!("No se pudo abrir shell: {e}"))?;
    Ok(channel)
}

/// Arranca la tarea de E/S de una shell hija ya abierta y la registra en el
/// mapa de shells de la conexión.
fn start_extra_shell(
    shell_id: &str,
    channel: russh::Channel<client::Msg>,
    on_data: Channel<Response>,
    cmd_tx: mpsc::UnboundedSender<SessionCommand>,
    shells: &mut HashMap<String, mpsc::UnboundedSender<ShellMsg>>,
) {
    let (tx, rx) = mpsc::unbounded_channel();
    shells.insert(shell_id.to_string(), tx);
    tokio::spawn(run_extra_shell(
        channel,
        shell_id.to_string(),
        on_data,
        rx,
        cmd_tx,
    ));
}

/// E/S de una shell hija, en su propia tarea del mismo runtime: lee el canal
/// hacia su `on_data` (con el mismo coalescing que el canal principal) y
/// atiende su buzón de input/resize/cierre. No emite eventos de ciclo de vida:
/// al terminar avisa al worker con `ShellClosed`, que es quien emite (si la
/// tarea muriera cancelada al caer el runtime, el drain del worker cubre).
async fn run_extra_shell(
    channel: russh::Channel<client::Msg>,
    shell_id: String,
    on_data: Channel<Response>,
    mut rx: mpsc::UnboundedReceiver<ShellMsg>,
    cmd_tx: mpsc::UnboundedSender<SessionCommand>,
) {
    // Lectura y escritura separadas: la entrada se encola y la escribe una
    // tarea aparte; este bucle solo lee (ver `ChannelWriter`).
    let (mut read, write) = channel.split();
    let write = Arc::new(write);
    let writer = ChannelWriter::spawn(write.clone());
    let mut out_buf: Vec<u8> = Vec::with_capacity(SSH_DATA_FLUSH_THRESHOLD);
    loop {
        tokio::select! {
            msg = read.wait() => {
                match msg {
                    Some(ChannelMsg::Data { data }) => {
                        out_buf.extend_from_slice(&data);
                        if out_buf.len() >= SSH_DATA_FLUSH_THRESHOLD {
                            let _ = on_data.send(Response::new(std::mem::take(&mut out_buf)));
                        }
                    }
                    Some(ChannelMsg::ExtendedData { data, .. }) => {
                        out_buf.extend_from_slice(&data);
                        if out_buf.len() >= SSH_DATA_FLUSH_THRESHOLD {
                            let _ = on_data.send(Response::new(std::mem::take(&mut out_buf)));
                        }
                    }
                    Some(ChannelMsg::Eof)
                    | Some(ChannelMsg::Close)
                    | Some(ChannelMsg::ExitStatus { .. })
                    | Some(ChannelMsg::ExitSignal { .. }) => break,
                    Some(_) => {}
                    None => break,
                }
            }
            _ = tokio::time::sleep(SSH_DATA_FLUSH_QUIET), if !out_buf.is_empty() => {
                let _ = on_data.send(Response::new(std::mem::take(&mut out_buf)));
            }
            cmd = rx.recv() => {
                match cmd {
                    Some(ShellMsg::Input(data)) => {
                        let _ = writer.send(data);
                    }
                    Some(ShellMsg::Resize { cols, rows }) => writer.resize(cols, rows),
                    Some(ShellMsg::Close) | None => break,
                }
            }
        }
    }
    if !out_buf.is_empty() {
        let _ = on_data.send(Response::new(std::mem::take(&mut out_buf)));
    }
    writer.finish().await;
    finish_channel(&write, true).await;
    let _ = cmd_tx.send(SessionCommand::ShellClosed { shell_id });
}

async fn run_session(
    spec: SessionSpec,
    cmd_rx: &mut mpsc::UnboundedReceiver<SessionCommand>,
    cmd_tx: mpsc::UnboundedSender<SessionCommand>,
    log_path: Option<PathBuf>,
    keepalive_secs: Arc<AtomicU32>,
    metrics_secs: Arc<AtomicU32>,
    superseded: &AtomicBool,
) -> SessionExit {
    let SessionSpec {
        session_id,
        profile,
        password,
        passphrase,
        app_handle,
        on_data,
        cols,
        rows,
        launch,
        routing,
    } = spec;
    // Defensivo: un pane aún no medido podría mandar 0. `request_pty` con 0
    // columnas dejaría al shell remoto sin poder formatear nada.
    let (cols, rows) = if cols == 0 || rows == 0 { (80, 24) } else { (cols, rows) };
    // Si está activado el log de sesión, abrimos el fichero en modo append.
    let mut log_file = match &log_path {
        Some(p) => open_session_log(p).await,
        None => None,
    };

    // 1. TCP + handshake SSH
    // El keepalive es de nivel de aplicación (ver el bucle de E/S): se envía
    // `keepalive@openssh.com` desde el worker según `keepalive_secs`, togglable
    // en vivo. Por eso el keepalive interno de russh queda desactivado aquí;
    // así apagar el keepalive tiene efecto inmediato (el de russh es fijo al
    // conectar y no se puede parar en caliente).
    let preferred = if profile.allow_legacy_algorithms {
        legacy_preferred(profile.legacy_algorithms.as_deref())
    } else {
        Preferred::default()
    };
    let config = Arc::new(client::Config {
        inactivity_timeout: Some(Duration::from_secs(3600)),
        keepalive_interval: None,
        preferred,
        ..Default::default()
    });
    let remote_forwards = host_keys::remote_forward_map();
    let addr = format!("{}:{}", profile.host, profile.port);

    emit_connection_log(
        &app_handle,
        &session_id,
        "resolving",
        "info",
        format!("Resolviendo {}:{}", profile.host, profile.port),
    );

    // `_jump_lease`: la cadena de saltos tiene que vivir lo que viva la sesión
    // (con nombre, no `_`, que la soltaría al momento).
    let (mut handle, _jump_lease) = if !routing.route.is_empty() {
        // ── Por la ruta de saltos: cada salto con sus credenciales y su host
        // key; el destino, por un `direct-tcpip` del último.
        emit_connection_log(
            &app_handle,
            &session_id,
            "connecting",
            "info",
            format!("Conectando a {addr} a través de {}", routing.route.describe()),
        );
        let host_key_check = |hop: crate::ssh_transport::Hop, host: &str, port: u16| match hop {
            crate::ssh_transport::Hop::Target => host_keys::client_with_remote_forwards(
                host.to_string(),
                port,
                profile.agent_forwarding,
                profile.x11_forwarding,
                remote_forwards.clone(),
            ),
            crate::ssh_transport::Hop::Jump { .. } => {
                crate::ssh_transport::default_host_key_check(hop, host, port)
            }
        };
        let on_stage = |stage: crate::ssh_transport::JumpStage<'_>| {
            log_jump_stage(&app_handle, &session_id, &stage);
        };
        match crate::ssh_transport::connect_routed(
            &routing.route,
            routing.pool.as_ref(),
            &profile.host,
            profile.port,
            config,
            &host_key_check,
            &on_stage,
        )
        .await
        {
            Ok(routed) => {
                emit_connection_log(
                    &app_handle,
                    &session_id,
                    "connecting",
                    "ok",
                    format!(
                        "SSH establecido con {addr} a través de {}",
                        routing.route.describe()
                    ),
                );
                (routed.handle, routed.lease)
            }
            Err(err) => {
                use crate::ssh_transport::{ConnectFailure, Hop};
                // Un salto que no responde es reintentable, como lo era el
                // bastión: la reconexión vuelve a pasar por la ruta (y el pool
                // reconstruye lo que murió). Host key, autenticación y túnel
                // rechazado son fatales; el destino que falla tras el último
                // salto también, como antes.
                if let (Hop::Jump { .. }, ConnectFailure::Transport) = (err.hop, err.failure) {
                    emit_connection_log(
                        &app_handle,
                        &session_id,
                        "connecting",
                        "error",
                        err.message.clone(),
                    );
                    let _ = app_handle.emit(
                        &event_name(EventKind::SshError, &session_id),
                        err.message,
                    );
                    return SessionExit::ServerClosed { stable: false };
                }
                return SessionExit::Fatal(connect_error_to_app(err));
            }
        }
    } else {
        // ── Conexión directa
        let (client_handler, host_key_failure) = host_keys::client_with_remote_forwards(
            profile.host.clone(),
            profile.port,
            profile.agent_forwarding,
            profile.x11_forwarding,
            remote_forwards.clone(),
        );
        emit_connection_log(
            &app_handle,
            &session_id,
            "connecting",
            "info",
            format!("Conectando a {addr}"),
        );
        emit_connection_log(
            &app_handle,
            &session_id,
            "verifying_host_key",
            "info",
            format!("Verificando host key de {addr}"),
        );
        // Reintento del connect inicial con backoff. Solo reintentamos
        // errores de transporte (timeout TCP, "connection refused", etc.). Un
        // fallo de host key es fatal y se sale inmediatamente.
        let mut handle_opt = None;
        let mut last_err: String = String::new();
        let mut current_handler = Some(client_handler);
        let mut current_failure = Some(host_key_failure);
        for attempt in 0..TCP_CONNECT_MAX_ATTEMPTS {
            // Ambos se reponen al final de cada vuelta; si faltaran, el
            // reintento no tiene con qué autenticar y se sale con el último
            // error en vez de entrar en pánico dentro del hilo de la sesión.
            let (Some(handler), Some(failure)) = (current_handler.take(), current_failure.take())
            else {
                break;
            };
            match russh_connect_addr(config.clone(), &addr, handler).await {
                Ok(h) => {
                    handle_opt = Some(h);
                    break;
                }
                Err(err) => {
                    if let Some(reason) = host_keys::take_failure(&failure) {
                        return SessionExit::Fatal(AppError::Auth(reason));
                    }
                    last_err = err.to_string();
                    if attempt + 1 < TCP_CONNECT_MAX_ATTEMPTS {
                        let backoff = Duration::from_secs(1u64 << attempt);
                        emit_connection_log(
                            &app_handle,
                            &session_id,
                            "connecting",
                            "warning",
                            format!(
                                "Intento {} fallido ({last_err}). Reintentando en {}s…",
                                attempt + 1,
                                backoff.as_secs()
                            ),
                        );
                        tokio::time::sleep(backoff).await;
                        let next = host_keys::client_with_remote_forwards(
                            profile.host.clone(),
                            profile.port,
                            profile.agent_forwarding,
                            profile.x11_forwarding,
                            remote_forwards.clone(),
                        );
                        current_handler = Some(next.0);
                        current_failure = Some(next.1);
                    }
                }
            }
        }
        match handle_opt {
            Some(h) => {
                emit_connection_log(
                    &app_handle,
                    &session_id,
                    "connecting",
                    "ok",
                    format!("TCP/SSH establecido con {addr}"),
                );
                (h, None)
            }
            None => {
                emit_connection_log(
                    &app_handle,
                    &session_id,
                    "connecting",
                    "error",
                    format!("No se puede conectar a {addr}: {last_err}"),
                );
                let _ = app_handle.emit(
                    &event_name(EventKind::SshError, &session_id),
                    format!("No se puede conectar a {addr}: {last_err}"),
                );
                return SessionExit::ServerClosed { stable: false };
            }
        }
    };

    // 2. Autenticación contra el destino
    emit_connection_log(
        &app_handle,
        &session_id,
        "authenticating",
        "info",
        format!("Autenticando como {}", profile.username),
    );
    // Con la política de TOTP del perfil a la vista: `run_session` corre igual
    // en la primera conexión y en cada reconexión, así que el modo automático
    // (y su «un rechazo no se reintenta») vale para las dos.
    let auth = match auth_totp::with_policy(
        auth_totp::Policy::from_profile(&profile),
        authenticate_handle(
            &mut handle,
            &profile.auth_type,
            &profile.username,
            &profile.host,
            password.as_ref(),
            passphrase.as_ref(),
            profile.key_path.as_deref(),
        ),
    )
    .await
    {
        Ok(a) => a,
        Err(e) => return SessionExit::Fatal(e),
    };

    match auth {
        AuthResult::Success => {
            emit_connection_log(
                &app_handle,
                &session_id,
                "authenticating",
                "ok",
                "Autenticación completada",
            );
        }
        AuthResult::Failure {
            remaining_methods, ..
        } => {
            return SessionExit::Fatal(AppError::Auth(format!(
                "Autenticación fallida. Métodos restantes: {:?}",
                remaining_methods
            )));
        }
    }

    // 3. Canal + PTY + shell
    emit_connection_log(
        &app_handle,
        &session_id,
        "opening_shell",
        "info",
        "Abriendo canal SSH",
    );
    let mut channel = match handle.channel_open_session().await {
        Ok(c) => c,
        Err(e) => return SessionExit::Fatal(AppError::Ssh(format!("No se pudo abrir canal: {e}"))),
    };

    if profile.agent_forwarding {
        // No bloqueamos la conexión si el servidor no acepta agent forwarding.
        let _ = channel.agent_forward(false).await;
    }

    if profile.x11_forwarding {
        // Cookie MIT-MAGIC-COOKIE-1 sintética. Requiere X server local y un
        // `xauth add` previo si el server valida la cookie estrictamente.
        let cookie = generate_x11_cookie();
        let _ = channel
            .request_x11(false, false, "MIT-MAGIC-COOKIE-1", cookie, 0)
            .await;
    }

    // Variables de entorno del perfil, antes de todo lo demás (también en modo
    // control y con sesión persistente: las hereda lo que se lance). Se piden
    // con respuesta para anotar las que el servidor rechaza —solo acepta las de
    // su `AcceptEnv`—; un rechazo no es fatal. En el log van nombres, nunca
    // valores (pueden venir de `${secret:}`).
    for notice in &launch.notices {
        emit_connection_log(&app_handle, &session_id, "remote_launch", "warning", notice.clone());
    }
    if !launch.env.is_empty() {
        let refused = send_env_vars(&mut channel, &launch.env, true).await;
        emit_connection_log(
            &app_handle,
            &session_id,
            "remote_env",
            "info",
            format!("Variables de entorno: {}", launch.env_names()),
        );
        if !refused.is_empty() {
            emit_connection_log(
                &app_handle,
                &session_id,
                "remote_env",
                "warning",
                format!(
                    "El servidor no aceptó {}: solo admite las variables de su AcceptEnv",
                    refused.join(", ")
                ),
            );
        }
    }

    // Modo control de tmux (opt-in por perfil): la conexión deja de transportar
    // un terminal y pasa a hablar el protocolo de líneas de `tmux -C`. Exige
    // tmux >= 3.2 en el remoto; sin él (o versión ilegible), degradación
    // honesta a shell normal con aviso — nunca un fallo opaco (F6.1). La
    // reconexión automática vuelve a pasar por aquí: re-attach gratis (F5.3).
    let mut control: Option<ControlState> = None;
    if profile.tmux_control {
        match probe_remote_output(&handle, mux::version_probe_command()).await {
            Ok(output) => match mux::parse_tmux_version(&output) {
                Some(version) if mux::supports_control_mode(version) => {
                    control = Some(ControlState::new(&session_id));
                    emit_connection_log(
                        &app_handle,
                        &session_id,
                        "tmux_control",
                        "info",
                        format!("Modo control de {}: ventanas y panes nativos", output.trim()),
                    );
                }
                Some(version) => emit_connection_log(
                    &app_handle,
                    &session_id,
                    "tmux_control",
                    "warning",
                    format!(
                        "tmux {}.{} no llega al mínimo 3.2 del modo control: se abre un shell normal",
                        version.0, version.1
                    ),
                ),
                None => emit_connection_log(
                    &app_handle,
                    &session_id,
                    "tmux_control",
                    "warning",
                    "tmux no está en el servidor (o su versión es ilegible): se abre un shell normal"
                        .to_string(),
                ),
            },
            Err(e) => emit_connection_log(
                &app_handle,
                &session_id,
                "tmux_control",
                "warning",
                format!("No se pudo comprobar tmux ({e}): se abre un shell normal"),
            ),
        }
    }

    if control.is_some() {
        // Sin PTY: el canal transporta protocolo, no un terminal. El nombre de
        // la sesión se comparte con el attach clásico (persist_session_name).
        let name = profile
            .persist_session_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&profile.name);
        if let Err(e) = channel.exec(true, mux::control_command(name).as_str()).await {
            return SessionExit::Fatal(AppError::Ssh(format!(
                "No se pudo abrir el modo control de tmux: {e}"
            )));
        }
    } else if let Err(e) = channel
        .request_pty(true, launch.term(), cols, rows, 0, 0, &[])
        .await
    {
        return SessionExit::Fatal(AppError::Ssh(format!("No se pudo solicitar PTY: {e}")));
    } else if let Some(term) = launch.term {
        emit_connection_log(
            &app_handle,
            &session_id,
            "remote_launch",
            "info",
            format!("Tipo de terminal: {term}"),
        );
    }

    // Sesión persistente opt-in (tmux/screen): si el binario está en el remoto,
    // el canal ejecuta el attach (crea la sesión con nombre o se reengancha, lo
    // que también cubre la reconexión automática) en vez del shell pelado. La
    // detección corre en un `exec` aparte, como las muestras del monitor, para
    // no ensuciar el canal interactivo. Si falta el binario o el sondeo falla:
    // degradación honesta a shell normal, con aviso en el log de conexión.
    let mut persist_cmd: Option<String> = None;
    if control.is_none() && profile.persist_session {
        let tool = mux::normalize_tool(profile.persist_session_tool.as_deref());
        let name = profile
            .persist_session_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&profile.name);
        match probe_remote_binary(&handle, mux::probe_command(tool)).await {
            Ok(true) => {
                persist_cmd = Some(mux::attach_command(tool, name));
                emit_connection_log(
                    &app_handle,
                    &session_id,
                    "persist_session",
                    "info",
                    format!(
                        "Sesión persistente {tool} «{}»",
                        mux::sanitize_session_name(name)
                    ),
                );
            }
            Ok(false) => emit_connection_log(
                &app_handle,
                &session_id,
                "persist_session",
                "warning",
                format!("{tool} no está instalado en el servidor: se abre un shell normal"),
            ),
            Err(e) => emit_connection_log(
                &app_handle,
                &session_id,
                "persist_session",
                "warning",
                format!("No se pudo comprobar {tool} ({e}): se abre un shell normal"),
            ),
        }
    }

    // Qué arranca el canal, con la precedencia documentada en `remote_launch`:
    // modo control > sesión persistente > comando al conectar > shell.
    let launched = crate::remote_launch::choose_launch(
        control.is_some(),
        persist_cmd.as_deref(),
        launch.command.as_deref(),
    );
    if launch.command.is_some() && !matches!(launched, crate::remote_launch::Launch::Command(_)) {
        emit_connection_log(
            &app_handle,
            &session_id,
            "remote_launch",
            "info",
            if control.is_some() {
                "El comando al conectar no se ejecuta: manda el modo control de tmux"
            } else {
                "El comando al conectar no se ejecuta: manda la sesión persistente"
            },
        );
    }
    match launched {
        crate::remote_launch::Launch::TmuxControl => {}
        crate::remote_launch::Launch::Persistent(cmd) => {
            if let Err(e) = channel.exec(true, cmd).await {
                return SessionExit::Fatal(AppError::Ssh(format!(
                    "No se pudo abrir la sesión persistente: {e}"
                )));
            }
        }
        crate::remote_launch::Launch::Command(cmd) => {
            // En el log, la plantilla del perfil: el comando resuelto puede
            // llevar el valor de un `${secret:}`.
            emit_connection_log(
                &app_handle,
                &session_id,
                "remote_launch",
                "info",
                format!(
                    "Comando al conectar: {}",
                    launch.command_template.as_deref().unwrap_or_default()
                ),
            );
            if let Err(e) = channel.exec(true, cmd).await {
                return SessionExit::Fatal(AppError::Ssh(format!(
                    "No se pudo ejecutar el comando al conectar: {e}"
                )));
            }
        }
        crate::remote_launch::Launch::Shell => {
            if let Err(e) = channel.request_shell(true).await {
                return SessionExit::Fatal(AppError::Ssh(format!(
                    "No se pudo abrir shell: {e}"
                )));
            }
        }
    }

    emit_connection_log(
        &app_handle,
        &session_id,
        "opening_shell",
        "ok",
        "Shell remota abierta",
    );
    // Mientras conectaba llegó otro `connect` con el mismo id (los comandos
    // no se atienden hasta el bucle): este worker ya no es el de la sesión.
    // Se va en silencio, sin anunciarse como conectado.
    if superseded.load(Ordering::SeqCst) {
        let _ = channel.close().await;
        return SessionExit::UserDisconnect;
    }
    emit_connection_log(
        &app_handle,
        &session_id,
        "connected",
        "ok",
        format!("Conectado a {}", profile.name),
    );
    let _ = app_handle.emit(
        &event_name(EventKind::SshConnected, &session_id),
        &profile.name,
    );
    // Desde aquí cuenta la estabilidad de la sesión para la reconexión.
    let connected_at = Instant::now();

    // Lectura y escritura del canal raíz separadas (ver `ChannelWriter`): la
    // entrada del usuario y los comandos de tmux se encolan y los escribe una
    // tarea aparte; este bucle solo lee, y así un pegado que el servidor no
    // absorbe no bloquea la conexión entera.
    let (mut read, write) = channel.split();
    let write = Arc::new(write);
    let writer = ChannelWriter::spawn(write.clone());

    // Arranque del modo control: declarar el tamaño real del cliente (tmux no
    // hará ventanas mayores) y pedir los layouts iniciales — tmux solo emite
    // `%layout-change` ante un cambio, y un reenganche sin cambios no lo es.
    if let Some(state) = control.as_mut() {
        let now = state.now_ms();
        if let Ok((_tag, bytes)) = state
            .bridge
            .command(&crate::tmux::bridge::cmd_set_client_size(cols, rows), now)
        {
            let _ = writer.send(bytes);
        }
        if let Ok((tag, bytes)) = state
            .bridge
            .command(&crate::tmux::bridge::cmd_boot_windows(), now)
        {
            if writer.send(bytes).is_ok() {
                state.boot_layout_tag = Some(tag);
            }
        }
    }

    // 4. Bucle de E/S: multiplexa datos del servidor y comandos del frontend.
    // INVARIANTE: aquí no se espera ninguna llamada del `Handle` (keepalive,
    // abrir canales, forwards): con la cola de salida de russh atascada no
    // volverían y el bucle dejaría de leer, congelando la conexión entera. Las
    // lanza `ops` en tareas propias y sus resultados vuelven por `ops.next()`
    // (ver `crate::session_ops`). El `&mut` del handle ya no hace falta.
    let handle: SharedHandle = Arc::new(handle);
    let mut ops = SessionOps::new(OpLimits::DEFAULT);
    // Entorno que heredan las pestañas nuevas (una copia para todas).
    let shell_env = Arc::new(launch.env.clone());
    let mut exit_kind = SessionExit::ServerClosed { stable: false };
    let mut tunnels: HashMap<String, ActiveTunnel> = HashMap::new();
    // Túneles remotos esperando su forward (ver `PendingForward`).
    let mut pending_forwards: HashMap<String, PendingForward> = HashMap::new();
    // Shells hijas multiplexadas sobre este mismo handle (F0.3): cada una vive
    // en su propia tarea con su canal russh; aquí solo queda su buzón.
    let mut shells: HashMap<String, mpsc::UnboundedSender<ShellMsg>> = HashMap::new();
    // Buffer de coalescing del caudal de salida. Acumula bytes contiguos
    // (stdout + stderr, en orden de llegada) y los entrega por `on_data` cuando
    // supera el umbral o tras una breve ventana de inactividad. Ver
    // `SSH_DATA_FLUSH_THRESHOLD` / `SSH_DATA_FLUSH_QUIET`.
    let mut out_buf: Vec<u8> = Vec::with_capacity(SSH_DATA_FLUSH_THRESHOLD);
    // Keepalive de aplicación togglable en vivo (ver `SessionCommand::SetKeepAlive`).
    // A 0 el temporizador queda inerte y su rama del `select!` se desactiva.
    let mut ka_timer = make_periodic_timer(keepalive_secs.load(Ordering::Relaxed));
    // Un keepalive que no sale en su plazo se anota una vez por atasco.
    let mut ka_stalled = false;
    // Con modo control activo, un tick por segundo para vencer comandos
    // pendientes (`ControlClient::check_timeouts`); sin él, timer apagado.
    let mut control_timer = make_periodic_timer(u32::from(control.is_some()));
    // Monitor de recursos: temporizador (misma mecánica que el keepalive) y la
    // muestra anterior, para derivar %CPU y tasas de red por delta. Se reinicia
    // al cambiar el intervalo para no calcular una tasa con una muestra de otra
    // cadencia.
    let mut metrics_timer = make_periodic_timer(metrics_secs.load(Ordering::Relaxed));
    let mut metrics_prev: Option<metrics::RawSample> = None;
    // Con modo control, la entrada dirigida a la raíz se descarta (ver el brazo
    // de `Input`); se anota una sola vez en el log de conexión.
    let mut root_input_dropped = false;
    loop {
        tokio::select! {
            msg = read.wait() => {
                match msg {
                    Some(ChannelMsg::Data { data }) => {
                        if let Some(state) = control.as_mut() {
                            // Modo control: los bytes son protocolo, no terminal.
                            // El puente los digiere y aquí solo se despachan.
                            let outs = state.bridge.feed(&data);
                            if dispatch_bridge_outs(outs, state, &app_handle, &session_id) {
                                exit_kind = SessionExit::UserDisconnect;
                                break;
                            }
                            continue;
                        }
                        if let Some(f) = log_file.as_mut() {
                            let _ = f.write_all(&data).await;
                        }
                        out_buf.extend_from_slice(&data);
                        if out_buf.len() >= SSH_DATA_FLUSH_THRESHOLD {
                            let _ = on_data.send(Response::new(std::mem::take(&mut out_buf)));
                        }
                    }
                    Some(ChannelMsg::ExtendedData { data, .. }) => {
                        if control.is_some() {
                            // stderr del propio tmux (p. ej. un aviso al
                            // arrancar): NO es protocolo — al log de conexión,
                            // nunca al parser (lo desincronizaría).
                            emit_connection_log(
                                &app_handle,
                                &session_id,
                                "tmux_control",
                                "warning",
                                String::from_utf8_lossy(&data).trim().to_string(),
                            );
                            continue;
                        }
                        // stderr → lo mezclamos con stdout, como hacía ssh2.
                        if let Some(f) = log_file.as_mut() {
                            let _ = f.write_all(&data).await;
                        }
                        out_buf.extend_from_slice(&data);
                        if out_buf.len() >= SSH_DATA_FLUSH_THRESHOLD {
                            let _ = on_data.send(Response::new(std::mem::take(&mut out_buf)));
                        }
                    }
                    Some(ChannelMsg::Eof)
                    | Some(ChannelMsg::Close)
                    | Some(ChannelMsg::ExitStatus { .. })
                    | Some(ChannelMsg::ExitSignal { .. }) => break,
                    Some(_) => {}
                    // Sin mensaje de cierre: se perdió el transporte (suspensión,
                    // cambio de red, servidor reiniciado). Solo esta caída, tras
                    // una sesión que aguantó, reinicia el presupuesto de reintentos.
                    None => {
                        exit_kind = SessionExit::ServerClosed {
                            stable: connected_at.elapsed() >= RECONNECT_STABLE_AFTER,
                        };
                        break;
                    }
                }
            }
            // Vaciado por inactividad: si hay datos pendientes y el caudal se
            // detiene durante `SSH_DATA_FLUSH_QUIET`, los entregamos sin esperar
            // a llenar el umbral. Durante una ráfaga continua el temporizador se
            // reinicia en cada iteración y nunca llega a dispararse.
            _ = tokio::time::sleep(SSH_DATA_FLUSH_QUIET), if !out_buf.is_empty() => {
                let _ = on_data.send(Response::new(std::mem::take(&mut out_buf)));
            }
            // Keepalive de aplicación: cuando está activo enviamos un
            // `keepalive@openssh.com` (sin pedir respuesta) para mantener viva la
            // conexión frente a NAT/idle. La rama se apaga con `ka_timer == None`.
            // El `unwrap` lo cubre la guarda: `tokio::select!` evalúa la
            // precondición ANTES de construir el futuro de la rama, así que
            // aquí el Option siempre es Some.
            //
            // Lo envía una tarea (ver el invariante de arriba); si el anterior
            // aún no ha salido, este tic se salta. Un fallo no se cuenta aquí:
            // si la sesión cayó, lo ve el lector del canal raíz.
            _ = async { ka_timer.as_mut().unwrap().tick().await }, if ka_timer.is_some() => {
                ops.keepalive(&handle);
            }
            // Vencimiento de comandos del modo control: un comando sin
            // respuesta en su plazo cierra la sesión de control entera (si
            // tmux no contesta, lo que escribamos podría ejecutarlo un shell).
            _ = async { control_timer.as_mut().unwrap().tick().await }, if control_timer.is_some() => {
                if let Some(state) = control.as_mut() {
                    let now = state.now_ms();
                    let outs = state.bridge.check_timeouts(now);
                    if dispatch_bridge_outs(outs, state, &app_handle, &session_id) {
                        exit_kind = SessionExit::UserDisconnect;
                        break;
                    }
                }
            }
            // Muestra del monitor de recursos: el canal `exec`, su lectura y su
            // cierre van en una tarea (una muestra a la vez); la salida vuelve
            // por `ops.next()` y aquí se deriva contra la previa y se emite.
            // Mismo invariante que el keepalive: lo garantiza la guarda.
            _ = async { metrics_timer.as_mut().unwrap().tick().await }, if metrics_timer.is_some() => {
                ops.metrics_sample(&handle, metrics::linux_sample_command());
            }
            // Resultados de las operaciones lanzadas por `ops`.
            Some(done) = ops.next(), if !ops.is_idle() => match done {
                OpDone::Keepalive(KeepaliveOutcome::TimedOut) => {
                    if !ka_stalled {
                        ka_stalled = true;
                        emit_connection_log(
                            &app_handle,
                            &session_id,
                            "keepalive",
                            "warning",
                            "El keepalive lleva un rato sin poder salir: la conexión no \
                             está enviando nada al servidor",
                        );
                    }
                }
                OpDone::Keepalive(_) => ka_stalled = false,
                OpDone::MetricsSample { generation, text } => {
                    // De antes de apagar o cambiar el intervalo: ya no vale.
                    if generation == ops.metrics_generation() && metrics_timer.is_some() {
                        emit_metrics_sample(&text, &mut metrics_prev, &app_handle, &session_id);
                    }
                }
                OpDone::ShellOpened { shell_id, on_data, reply, result } => {
                    let result = result.map(|channel| {
                        start_extra_shell(&shell_id, channel, on_data, cmd_tx.clone(), &mut shells);
                        // `ssh-connected` ANTES de responder al invoke: el
                        // frontend registra sus listeners antes de invocar
                        // y así nunca se pierde el evento de vida.
                        let _ = app_handle.emit(
                            &event_name(EventKind::SshConnected, &shell_id),
                            &profile.name,
                        );
                    });
                    let _ = reply.send(result);
                }
                OpDone::RemoteForward { tunnel_id, result } => {
                    // Un pendiente solo sale del mapa aquí (o al cerrar la
                    // sesión, ya fuera del bucle): siempre está.
                    let Some(pending) = pending_forwards.remove(&tunnel_id) else {
                        continue;
                    };
                    let PendingForward { plan, reply, cancelled, stop_replies } = pending;
                    let requested = u32::from(plan.remote_port);
                    match session_ops::forward_step(requested, result, cancelled) {
                        ForwardStep::Register { port } => {
                            let info = register_remote_forward(
                                plan,
                                port,
                                &session_id,
                                &app_handle,
                                &remote_forwards,
                                &mut tunnels,
                            );
                            let _ = reply.send(Ok(info));
                            // Nadie lo cerró mientras se abría (si no, sería
                            // `Abandon`): no hay cierres que contestar.
                            for stop in stop_replies {
                                let _ = stop.send(Ok(()));
                            }
                        }
                        ForwardStep::Abandon { cancel_port, error } => {
                            let _ = reply.send(Err(error));
                            match cancel_port {
                                Some(port) => ops.cancel_remote_forward(
                                    &handle,
                                    plan.bind_host,
                                    port,
                                    stop_replies,
                                ),
                                None => {
                                    for stop in stop_replies {
                                        let _ = stop.send(Ok(()));
                                    }
                                }
                            }
                        }
                    }
                }
                OpDone::Idle => {}
            },
            cmd = cmd_rx.recv() => {
                match cmd {
                    Some(SessionCommand::Input { data, shell }) => match shell {
                        // Modo control activo: el canal raíz transporta el
                        // protocolo de líneas de tmux, no un terminal. Lo que
                        // llegue para la raíz (su pestaña oculta, lo tecleado
                        // mientras conectaba, un pegado) NUNCA se escribe
                        // crudo: tmux lo ejecutaría como comandos, desfasaría
                        // las respuestas y una línea vacía cerraría el modo
                        // control (invariante de AGENTS.md). El teclado de las
                        // panes viaja como `send-keys` por `TmuxCommand`. Si
                        // tmux faltaba y se degradó a shell normal, `control`
                        // es `None` y la raíz sigue aceptando teclado.
                        None if control.is_some() => {
                            if !root_input_dropped {
                                root_input_dropped = true;
                                emit_connection_log(
                                    &app_handle,
                                    &session_id,
                                    "tmux_control",
                                    "info",
                                    "Entrada para la conexión raíz descartada: en el modo \
                                     control de tmux se escribe en las ventanas",
                                );
                            }
                        }
                        None => { let _ = writer.send(data); }
                        Some(id) => {
                            // Shell hija: reenvío a su tarea. Si ya no está
                            // (canal muerto en carrera), se descarta igual que
                            // haría el propio canal cerrado.
                            if let Some(tx) = shells.get(&id) {
                                let _ = tx.send(ShellMsg::Input(data));
                            }
                        }
                    },
                    Some(SessionCommand::Resize { cols, rows, shell }) => match shell {
                        // Modo control: los tamaños los dicta tmux
                        // (`refresh-client -C` por `tmux_set_client_size`); un
                        // window-change sobre su exec sin PTY no significa nada.
                        None if control.is_some() => {}
                        None => writer.resize(cols, rows),
                        Some(id) => {
                            if let Some(tx) = shells.get(&id) {
                                let _ = tx.send(ShellMsg::Resize { cols, rows });
                            }
                        }
                    },
                    // El canal, su PTY y su shell los abre una tarea; el
                    // registro, `ssh-connected` y la respuesta, al volver
                    // (`OpDone::ShellOpened`). La hija aún no está en el mapa
                    // de sesiones hasta esa respuesta: nada puede cerrarla ni
                    // escribirle antes.
                    Some(SessionCommand::OpenShell { shell_id, on_data, cols, rows, reply }) => {
                        ops.open_shell(&handle, ShellRequest {
                            shell_id,
                            on_data,
                            cols,
                            rows,
                            env: shell_env.clone(),
                            term: launch.term(),
                            reply,
                        });
                    }
                    Some(SessionCommand::CloseShell { shell_id }) => {
                        if let Some(tx) = shells.get(&shell_id) {
                            let _ = tx.send(ShellMsg::Close);
                        }
                    }
                    Some(SessionCommand::ShellClosed { shell_id }) => {
                        // Sus túneles mueren con ella: los abiertos desde esa
                        // pestaña dejan de escuchar (la interfaz ya los retira
                        // de la lista al recibir su `ssh-closed`).
                        for tunnel in detach_shell_tunnels(&mut tunnels, &shell_id) {
                            if let Some((bind_host, port)) = teardown_tunnel(&remote_forwards, tunnel) {
                                ops.cancel_remote_forward(&handle, bind_host, port, Vec::new());
                            }
                        }
                        // Y los suyos que aún esperaban su forward no llegan a
                        // abrirse.
                        for pending in pending_forwards.values_mut() {
                            if pending.plan.owner.as_deref() == Some(shell_id.as_str()) {
                                pending.cancelled = true;
                            }
                        }
                        // Único punto de emisión del cierre de una hija (la
                        // tarea no emite): así el drain final no duplica.
                        if shells.remove(&shell_id).is_some() {
                            let _ = app_handle.emit(&event_name(EventKind::SshClosed, &shell_id), "");
                        }
                    }
                    Some(SessionCommand::TmuxBindPane { logical_id, on_data, reply }) => {
                        match control.as_mut() {
                            Some(state) => {
                                // La salida llegada antes del bind se entrega
                                // de golpe: nada se pierde por llegar tarde.
                                if let Some(buffered) = state.pending_out.remove(&logical_id) {
                                    if !buffered.is_empty() {
                                        let _ = on_data.send(Response::new(buffered));
                                    }
                                }
                                state.panes.insert(logical_id, on_data);
                                let _ = reply.send(Ok(()));
                            }
                            None => {
                                let _ = reply.send(Err(
                                    "la conexión no está en modo control de tmux".to_string(),
                                ));
                            }
                        }
                    }
                    Some(SessionCommand::TmuxCommand { command, reply }) => {
                        match control.as_mut() {
                            Some(state) if !state.bridge.is_closed() => {
                                let now = state.now_ms();
                                match state.bridge.command(&command, now) {
                                    Ok((tag, bytes)) => {
                                        if writer.send(bytes).is_err() {
                                            if let Some(tx) = reply {
                                                let _ = tx.send(Err(
                                                    "no se pudo escribir en el canal de control"
                                                        .to_string(),
                                                ));
                                            }
                                        } else if let Some(tx) = reply {
                                            state.replies.insert(tag, tx);
                                        }
                                    }
                                    Err(e) => {
                                        if let Some(tx) = reply {
                                            let _ =
                                                tx.send(Err(format!("comando rechazado: {e:?}")));
                                        }
                                    }
                                }
                            }
                            _ => {
                                if let Some(tx) = reply {
                                    let _ = tx.send(Err(
                                        "la sesión de control de tmux no está activa".to_string(),
                                    ));
                                }
                            }
                        }
                    }
                    Some(SessionCommand::SetKeepAlive(secs)) => {
                        let n = secs.filter(|s| *s > 0).unwrap_or(0);
                        keepalive_secs.store(n, Ordering::Relaxed);
                        ka_timer = make_periodic_timer(n);
                    }
                    Some(SessionCommand::SetMetrics(secs)) => {
                        let n = secs.filter(|s| *s > 0).unwrap_or(0);
                        metrics_secs.store(n, Ordering::Relaxed);
                        metrics_timer = make_periodic_timer(n);
                        // La cadencia cambió: la muestra previa ya no sirve para
                        // el delta (daría una tasa disparatada). Se reinicia, y
                        // la que estuviera en vuelo ya no cuenta.
                        metrics_prev = None;
                        ops.reset_metrics();
                    }
                    Some(SessionCommand::KillProcess { pid, force, reply }) => {
                        // PID 0 mataría el grupo de procesos del propio kill y
                        // PID 1 es init: ninguno es un objetivo legítimo desde
                        // la tabla de procesos.
                        if pid < 2 {
                            let _ = reply.send(Err(format!("PID no válido: {pid}")));
                        } else {
                            let sig = if force { "KILL" } else { "TERM" };
                            // Solo literales y un entero: sin datos del usuario
                            // que escapar hacia el shell remoto. El `exec` y su
                            // veredicto, en una tarea que contesta a `reply`.
                            ops.kill(&handle, format!("kill -{sig} {pid}"), reply);
                        }
                    }
                    Some(SessionCommand::FileOp { exec, script, reply }) => {
                        ops.file_op(&handle, exec, script, reply);
                    }
                    Some(SessionCommand::StartTunnel { config, owner, reply }) => {
                        match start_tunnel_runtime(
                            &session_id,
                            config,
                            owner,
                            &mut tunnels,
                            &pending_forwards,
                            cmd_tx.clone(),
                            app_handle.clone(),
                        ).await {
                            TunnelStart::Done(result) => {
                                let _ = reply.send(result);
                            }
                            // Remoto: el forward lo pide una tarea y el túnel
                            // no se da por abierto (ni se contesta) hasta que el
                            // servidor lo conceda (`OpDone::RemoteForward`).
                            TunnelStart::Forward(plan) => {
                                ops.remote_forward(
                                    &handle,
                                    plan.id.clone(),
                                    plan.bind_host.clone(),
                                    u32::from(plan.remote_port),
                                );
                                pending_forwards.insert(plan.id.clone(), PendingForward {
                                    plan,
                                    reply,
                                    cancelled: false,
                                    stop_replies: Vec::new(),
                                });
                            }
                        }
                    }
                    Some(SessionCommand::StopTunnel { tunnel_id, reply }) => {
                        if let Some(pending) = pending_forwards.get_mut(&tunnel_id) {
                            // Aún abriéndose: se contesta cuando llegue la
                            // respuesta del servidor y se haya deshecho.
                            pending.cancelled = true;
                            pending.stop_replies.push(reply);
                        } else if let Some((bind_host, port)) = tunnels
                            .remove(&tunnel_id)
                            .and_then(|tunnel| teardown_tunnel(&remote_forwards, tunnel))
                        {
                            // Remoto: se contesta con el forward ya cancelado.
                            ops.cancel_remote_forward(&handle, bind_host, port, vec![reply]);
                        } else {
                            let _ = reply.send(Ok(()));
                        }
                    }
                    Some(SessionCommand::TunnelAccepted { tunnel_id, stream, peer_host, peer_port }) => {
                        if let Some(tunnel) = tunnels.get(&tunnel_id) {
                            let info = tunnel.info.clone();
                            if info.tunnel_type == SshTunnelType::Dynamic {
                                // El handshake SOCKS se resuelve en su propia
                                // tarea: un cliente que conecta y no envía el
                                // greeting (preconexión de navegador, escáner)
                                // no debe congelar la E/S de la sesión. El
                                // resultado vuelve como `TunnelHandshaken`.
                                let task_tx = cmd_tx.clone();
                                tokio::spawn(async move {
                                    // Handshake inválido o timeout: se descarta
                                    // la conexión en silencio.
                                    if let Ok(Ok((stream, host, port))) = tokio::time::timeout(
                                        SOCKS5_HANDSHAKE_TIMEOUT,
                                        read_socks5_target(stream),
                                    )
                                    .await
                                    {
                                        let _ = task_tx.send(SessionCommand::TunnelHandshaken {
                                            tunnel_id,
                                            stream,
                                            target_host: host,
                                            target_port: port,
                                            peer_host,
                                            peer_port,
                                        });
                                    }
                                });
                            } else if info.tunnel_type == SshTunnelType::Local {
                                if let Some((host, port)) =
                                    info.remote_host.clone().zip(info.remote_port)
                                {
                                    ops.spawn(open_tunnel_channel(
                                        handle.clone(),
                                        session_id.clone(),
                                        tunnel_id,
                                        stream,
                                        host,
                                        port,
                                        peer_host,
                                        peer_port,
                                        app_handle.clone(),
                                        tunnel.traffic.clone(),
                                        false,
                                    ));
                                }
                            }
                        }
                    }
                    Some(SessionCommand::TunnelHandshaken {
                        tunnel_id,
                        stream,
                        target_host,
                        target_port,
                        peer_host,
                        peer_port,
                    }) => {
                        // El túnel puede haberse cerrado mientras se negociaba
                        // el handshake; en ese caso se descarta la conexión.
                        if let Some(traffic) = tunnels.get(&tunnel_id).map(|t| t.traffic.clone()) {
                            ops.spawn(open_tunnel_channel(
                                handle.clone(),
                                session_id.clone(),
                                tunnel_id,
                                stream,
                                target_host,
                                target_port,
                                peer_host,
                                peer_port,
                                app_handle.clone(),
                                traffic,
                                true,
                            ));
                        }
                    }
                    Some(SessionCommand::Disconnect) | None => {
                        exit_kind = SessionExit::UserDisconnect;
                        break;
                    }
                }
            }
        }
    }

    // 5. Cierre limpio
    // Lo que quedara en vuelo se aborta (y suelta el handle). Los túneles
    // remotos que esperaban su forward no llegan a abrirse.
    drop(ops);
    for (_, pending) in pending_forwards.drain() {
        let _ = pending
            .reply
            .send(Err("La sesión SSH se cerró antes de abrir el túnel".to_string()));
        for stop in pending.stop_replies {
            let _ = stop.send(Ok(()));
        }
    }
    // Vaciar cualquier resto del buffer de coalescing antes de cerrar, para no
    // perder el último tramo de salida si el loop terminó con datos pendientes.
    if !out_buf.is_empty() {
        let _ = on_data.send(Response::new(std::mem::take(&mut out_buf)));
    }
    if let Some(mut f) = log_file.take() {
        let _ = f.flush().await;
    }
    for (_, tunnel) in tunnels.drain() {
        if let Some(task) = tunnel.local_task {
            task.abort();
        }
    }
    // Las shells hijas mueren con la conexión. Su `ssh-closed` se emite AQUÍ y
    // no en sus tareas: cuando el runtime del hilo caiga, esas tareas pueden
    // cancelarse sin llegar a ejecutar su tramo final, y el frontend se
    // quedaría con pestañas hijas zombis creyéndose conectadas.
    for (shell_id, _tx) in shells.drain() {
        let _ = app_handle.emit(&event_name(EventKind::SshClosed, &shell_id), "");
    }
    if let Ok(mut map) = remote_forwards.lock() {
        map.clear();
    }
    writer.finish().await;
    finish_channel(&write, true).await;
    exit_kind
}

/// Cómo sigue un `StartTunnel`.
enum TunnelStart {
    /// Ya resuelto: túnel local o SOCKS escuchando, o un error.
    Done(Result<SshTunnelInfo, String>),
    /// Túnel remoto válido: falta que el servidor conceda el forward, que se
    /// pide fuera del bucle (`SessionOps::remote_forward`).
    Forward(RemoteForwardPlan),
}

/// Túnel remoto validado, a falta del forward del servidor.
#[derive(Debug, Clone, PartialEq, Eq)]
struct RemoteForwardPlan {
    id: String,
    name: Option<String>,
    bind_host: String,
    remote_port: u16,
    /// Destino local de las conexiones que lleguen por el forward.
    local_host: String,
    local_port: u16,
    owner: Option<String>,
}

/// Valida un túnel remoto ya con su id y su `bind_host` resueltos.
fn plan_remote_forward(
    id: String,
    bind_host: String,
    config: SshTunnelConfig,
    owner: Option<String>,
) -> Result<RemoteForwardPlan, String> {
    let remote_port = config
        .remote_port
        .filter(|p| *p > 0)
        .ok_or_else(|| "El túnel remoto requiere puerto remoto".to_string())?;
    let local_host = config
        .remote_host
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("127.0.0.1")
        .to_string();
    if config.local_port == 0 {
        return Err("El túnel remoto requiere puerto local de destino".into());
    }
    Ok(RemoteForwardPlan {
        id,
        name: config.name,
        bind_host,
        remote_port,
        local_host,
        local_port: config.local_port,
        owner,
    })
}

/// Túnel remoto pedido al servidor y aún sin respuesta. No cuenta como activo
/// (nadie lo ve abierto antes de que el servidor lo conceda), pero sí ocupa su
/// id y se puede cerrar: entonces queda `cancelled` y, cuando llegue la
/// respuesta, lo concedido se cancela y `stop_replies` se contesta.
struct PendingForward {
    plan: RemoteForwardPlan,
    reply: oneshot::Sender<Result<SshTunnelInfo, String>>,
    cancelled: bool,
    stop_replies: Vec<oneshot::Sender<Result<(), String>>>,
}

/// Da por abierto un túnel remoto que el servidor concedió en `port`: lo
/// apunta en el mapa de forwards (por donde `host_keys` enruta las conexiones
/// que lleguen) y en el de túneles activos.
fn register_remote_forward(
    plan: RemoteForwardPlan,
    port: u32,
    session_id: &str,
    app_handle: &AppHandle,
    remote_forwards: &host_keys::RemoteForwardMap,
    tunnels: &mut HashMap<String, ActiveTunnel>,
) -> SshTunnelInfo {
    let traffic = Arc::new(TunnelTraffic::default());
    if let Ok(mut map) = remote_forwards.lock() {
        map.insert(
            (plan.bind_host.clone(), port),
            host_keys::RemoteForwardTarget {
                host: plan.local_host.clone(),
                port: plan.local_port,
                session_id: session_id.to_string(),
                tunnel_id: plan.id.clone(),
                app_handle: app_handle.clone(),
                traffic: traffic.clone(),
            },
        );
    }
    let info = SshTunnelInfo {
        id: plan.id.clone(),
        name: plan.name,
        tunnel_type: SshTunnelType::Remote,
        bind_host: plan.bind_host,
        local_port: plan.local_port,
        remote_host: Some(plan.local_host),
        remote_port: Some(port as u16),
        status: "running".into(),
        bytes_up: 0,
        bytes_down: 0,
    };
    tunnels.insert(
        plan.id,
        ActiveTunnel::from_info(info.clone(), None, traffic, plan.owner),
    );
    info
}

/// Arranca un túnel. Los locales y SOCKS solo escuchan en un puerto local y
/// quedan listos aquí; los remotos se validan y vuelven como
/// [`TunnelStart::Forward`]: el forward lo pide una tarea, no el bucle.
async fn start_tunnel_runtime(
    session_id: &str,
    config: SshTunnelConfig,
    owner: Option<String>,
    tunnels: &mut HashMap<String, ActiveTunnel>,
    pending_forwards: &HashMap<String, PendingForward>,
    cmd_tx: mpsc::UnboundedSender<SessionCommand>,
    app_handle: AppHandle,
) -> TunnelStart {
    let id = config
        .id
        .clone()
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    if tunnels.contains_key(&id) || pending_forwards.contains_key(&id) {
        return TunnelStart::Done(Err(format!("El túnel {id} ya está activo")));
    }

    let bind_host = config
        .bind_host
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("127.0.0.1")
        .to_string();

    if config.tunnel_type == SshTunnelType::Remote {
        return match plan_remote_forward(id, bind_host, config, owner) {
            Ok(plan) => TunnelStart::Forward(plan),
            Err(err) => TunnelStart::Done(Err(err)),
        };
    }
    TunnelStart::Done(
        start_local_tunnel(session_id, id, bind_host, config, owner, tunnels, cmd_tx, app_handle)
            .await,
    )
}

/// Túnel local (`-L`) o SOCKS: escucha en el puerto local y cada conexión
/// aceptada vuelve al bucle como `TunnelAccepted`.
#[allow(clippy::too_many_arguments)] // el worker le pasa su estado tal cual
async fn start_local_tunnel(
    session_id: &str,
    id: String,
    bind_host: String,
    config: SshTunnelConfig,
    owner: Option<String>,
    tunnels: &mut HashMap<String, ActiveTunnel>,
    cmd_tx: mpsc::UnboundedSender<SessionCommand>,
    app_handle: AppHandle,
) -> Result<SshTunnelInfo, String> {
    if config.local_port == 0 {
        return Err("El puerto local debe ser mayor que 0".into());
    }
    if config.tunnel_type == SshTunnelType::Local
        && (config
            .remote_host
            .as_deref()
            .unwrap_or("")
            .trim()
            .is_empty()
            || config.remote_port.unwrap_or(0) == 0)
    {
        return Err("El túnel local requiere host y puerto remotos".into());
    }

    let listener = TcpListener::bind((bind_host.as_str(), config.local_port))
        .await
        .map_err(|e| {
            format!(
                "No se pudo escuchar en {bind_host}:{}: {e}",
                config.local_port
            )
        })?;
    let local_addr = listener
        .local_addr()
        .map_err(|e| format!("No se pudo leer el puerto local: {e}"))?;
    let tunnel_id = id.clone();
    let task_tx = cmd_tx.clone();
    let task_session_id = session_id.to_string();
    let local_task = tokio::spawn(async move {
        // Fallos de `accept()` seguidos. Casi siempre son pasajeros
        // (EMFILE con un navegador abriendo cientos de conexiones por
        // un SOCKS, ECONNABORTED): se espera y se sigue escuchando; el
        // túnel solo se da por roto tras una racha larga.
        let mut accept_failures: u32 = 0;
        loop {
            match listener.accept().await {
                Ok((stream, peer)) => {
                    accept_failures = 0;
                    let msg = SessionCommand::TunnelAccepted {
                        tunnel_id: tunnel_id.clone(),
                        stream,
                        peer_host: peer.ip().to_string(),
                        peer_port: peer.port() as u32,
                    };
                    if task_tx.send(msg).is_err() {
                        break;
                    }
                }
                Err(err) => {
                    // Al log de conexión, NO como `ssh-error`: la sesión
                    // sigue viva y la interfaz trata todo `ssh-error`
                    // como fatal (la daba por muerta y, al reconectar,
                    // dejaba huérfana esta conexión con sus puertos).
                    accept_failures += 1;
                    if accept_failures >= TUNNEL_ACCEPT_MAX_FAILURES {
                        emit_connection_log(
                            &app_handle,
                            &task_session_id,
                            "tunnel",
                            "error",
                            format!("Listener de túnel cerrado: {err}"),
                        );
                        break;
                    }
                    if accept_failures == 1 {
                        emit_connection_log(
                            &app_handle,
                            &task_session_id,
                            "tunnel",
                            "warning",
                            format!("El túnel no pudo aceptar una conexión: {err}"),
                        );
                    }
                    tokio::time::sleep(Duration::from_millis(
                        100 * u64::from(accept_failures.min(10)),
                    ))
                    .await;
                }
            }
        }
    });

    let info = SshTunnelInfo {
        id: id.clone(),
        name: config.name,
        tunnel_type: config.tunnel_type,
        bind_host,
        local_port: local_addr.port(),
        remote_host: config.remote_host,
        remote_port: config.remote_port,
        status: "running".into(),
        bytes_up: 0,
        bytes_down: 0,
    };
    tunnels.insert(
        id,
        ActiveTunnel::from_info(
            info.clone(),
            Some(local_task),
            Arc::new(TunnelTraffic::default()),
            owner,
        ),
    );
    Ok(info)
}

/// Para un túnel ya retirado del mapa: aborta su listener local y, si es
/// remoto, lo olvida en el mapa de forwards (desde ya, las conexiones que
/// lleguen por él se rechazan). Devuelve el forward `(bind_host, puerto)` que
/// queda por cancelar en el servidor: eso espera una respuesta y lo hace una
/// tarea (`SessionOps::cancel_remote_forward`), no el bucle.
fn teardown_tunnel(
    remote_forwards: &host_keys::RemoteForwardMap,
    tunnel: ActiveTunnel,
) -> Option<(String, u32)> {
    if let Some(task) = tunnel.local_task {
        task.abort();
    }
    if tunnel.info.tunnel_type != SshTunnelType::Remote {
        return None;
    }
    let remote_port = u32::from(tunnel.info.remote_port?);
    if let Ok(mut map) = remote_forwards.lock() {
        map.remove(&(tunnel.info.bind_host.clone(), remote_port));
    }
    Some((tunnel.info.bind_host, remote_port))
}

/// Abre el canal direct-tcpip de una conexión de túnel ya resuelta y arranca el
/// bombeo de bytes. Corre en una tarea de `crate::session_ops` (nunca en el
/// bucle de sesión: con la cola de salida atascada el open no volvería) y se
/// acota con `TUNNEL_OPEN_TIMEOUT`.
///
/// Con `socks`, el cliente SOCKS5 todavía espera la respuesta a su CONNECT: oye
/// «conectado» solo cuando el canal está abierto de verdad y, si no se pudo,
/// recibe el código de error que corresponde en vez de un cierre sin explicar.
#[allow(clippy::too_many_arguments)]
async fn open_tunnel_channel(
    handle: SharedHandle,
    session_id: String,
    tunnel_id: String,
    stream: TcpStream,
    target_host: String,
    target_port: u16,
    peer_host: String,
    peer_port: u32,
    app_handle: AppHandle,
    traffic: Arc<TunnelTraffic>,
    socks: bool,
) {
    // Sin el puerto efímero del cliente: así la deduplicación consecutiva del
    // log de conexión absorbe las ráfagas (un navegador por SOCKS reintenta).
    let target = format!("{target_host}:{target_port}");
    let failure = match tokio::time::timeout(
        TUNNEL_OPEN_TIMEOUT,
        handle.channel_open_direct_tcpip(target_host, target_port as u32, peer_host, peer_port),
    )
    .await
    {
        Ok(Ok(channel)) => {
            // Desde aquí la conexión cuenta como activa en el túnel, hasta que
            // se suelte `conn` (fin, error o tarea abortada).
            let conn = TunnelConnection::open(
                traffic,
                tunnel_traffic_emitter(app_handle.clone(), &session_id, &tunnel_id),
            );
            tokio::spawn(async move {
                let mut stream = stream;
                if socks
                    && stream
                        .write_all(&socks5_reply(SOCKS5_SUCCEEDED))
                        .await
                        .is_err()
                {
                    return;
                }
                pump_tunnel(channel, stream, conn).await;
            });
            return;
        }
        Ok(Err(err)) => TunnelOpenError::Ssh(err),
        Err(_) => TunnelOpenError::Timeout,
    };
    // Un open fallido (destino que el servidor no alcanza, puerto cerrado,
    // `AllowTcpForwarding no`) afecta solo a ESA conexión: la sesión sigue
    // viva. Va al log de conexión como aviso, nunca como `ssh-error`, que
    // la interfaz trata como fatal (overlay de error, teclado bloqueado y
    // una reconexión que dejaba huérfana la conexión viva).
    let message = match &failure {
        TunnelOpenError::Ssh(err) => {
            format!("No se pudo abrir el canal del túnel hacia {target}: {err}")
        }
        TunnelOpenError::Timeout => {
            format!("Tiempo agotado abriendo el canal del túnel hacia {target}")
        }
    };
    emit_connection_log(&app_handle, &session_id, "tunnel", "warning", message);
    if socks {
        socks5_reject(stream, socks5_failure_code(&failure));
    }
}

/// Por qué no se abrió el canal `direct-tcpip` de una conexión de túnel.
enum TunnelOpenError {
    /// El servidor no contestó al open en `TUNNEL_OPEN_TIMEOUT`.
    Timeout,
    /// El servidor rechazó el open (o cayó el transporte).
    Ssh(russh::Error),
}

/// Códigos de respuesta SOCKS5 (RFC 1928, campo REP).
const SOCKS5_SUCCEEDED: u8 = 0x00;
const SOCKS5_GENERAL_FAILURE: u8 = 0x01;
const SOCKS5_NOT_ALLOWED: u8 = 0x02;
const SOCKS5_HOST_UNREACHABLE: u8 = 0x04;
const SOCKS5_CONNECTION_REFUSED: u8 = 0x05;
const SOCKS5_COMMAND_NOT_SUPPORTED: u8 = 0x07;
const SOCKS5_ADDRESS_NOT_SUPPORTED: u8 = 0x08;

/// Respuesta SOCKS5 de 10 bytes: VER, REP, RSV, ATYP=IPv4 y BND.ADDR/BND.PORT
/// a cero (no se anuncia ninguna dirección de enlace).
fn socks5_reply(code: u8) -> [u8; 10] {
    [0x05, code, 0x00, 0x01, 0, 0, 0, 0, 0, 0]
}

/// Código SOCKS5 con el que se explica al cliente por qué no hay conexión. Los
/// motivos los da el servidor SSH al rechazar el `direct-tcpip`: «connect
/// failed» es el destino que no acepta (puerto cerrado), «administratively
/// prohibited» es `AllowTcpForwarding no` o una regla; sin respuesta en plazo,
/// el destino no es alcanzable; cualquier otra cosa, fallo general.
fn socks5_failure_code(err: &TunnelOpenError) -> u8 {
    match err {
        TunnelOpenError::Timeout => SOCKS5_HOST_UNREACHABLE,
        TunnelOpenError::Ssh(russh::Error::ChannelOpenFailure(reason)) => match reason {
            ChannelOpenFailure::ConnectFailed => SOCKS5_CONNECTION_REFUSED,
            ChannelOpenFailure::AdministrativelyProhibited => SOCKS5_NOT_ALLOWED,
            _ => SOCKS5_GENERAL_FAILURE,
        },
        TunnelOpenError::Ssh(_) => SOCKS5_GENERAL_FAILURE,
    }
}

/// Contesta al CONNECT con `code` y cierra la conexión del cliente SOCKS, en
/// su propia tarea: el bucle de sesión no espera a un cliente que no lea.
fn socks5_reject(mut stream: TcpStream, code: u8) {
    tokio::spawn(async move {
        let _ = stream.write_all(&socks5_reply(code)).await;
        let _ = stream.shutdown().await;
    });
}

/// Handshake SOCKS5 de una conexión al túnel dinámico: negocia «sin
/// autenticación» y lee el CONNECT. Devuelve el destino SIN contestar al
/// CONNECT: la respuesta de éxito sale solo cuando el canal `direct-tcpip` se
/// abre (`open_tunnel_channel`); antes se mandaba aquí y el cliente oía
/// «conectado» para luego ver cerrarse el socket sin explicación. Los errores
/// del propio handshake sí se contestan aquí con su código.
async fn read_socks5_target(mut stream: TcpStream) -> std::io::Result<(TcpStream, String, u16)> {
    let mut head = [0u8; 2];
    stream.read_exact(&mut head).await?;
    if head[0] != 0x05 {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "SOCKS no soportado",
        ));
    }
    let mut methods = vec![0u8; head[1] as usize];
    stream.read_exact(&mut methods).await?;
    stream.write_all(&[0x05, 0x00]).await?;

    let mut req = [0u8; 4];
    stream.read_exact(&mut req).await?;
    if req[0] != 0x05 || req[1] != 0x01 {
        let _ = stream
            .write_all(&socks5_reply(SOCKS5_COMMAND_NOT_SUPPORTED))
            .await;
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "SOCKS solo soporta CONNECT",
        ));
    }

    let host = match req[3] {
        0x01 => {
            let mut ip = [0u8; 4];
            stream.read_exact(&mut ip).await?;
            std::net::Ipv4Addr::from(ip).to_string()
        }
        0x03 => {
            let mut len = [0u8; 1];
            stream.read_exact(&mut len).await?;
            let mut name = vec![0u8; len[0] as usize];
            stream.read_exact(&mut name).await?;
            String::from_utf8_lossy(&name).into_owned()
        }
        0x04 => {
            let mut ip = [0u8; 16];
            stream.read_exact(&mut ip).await?;
            std::net::Ipv6Addr::from(ip).to_string()
        }
        _ => {
            let _ = stream
                .write_all(&socks5_reply(SOCKS5_ADDRESS_NOT_SUPPORTED))
                .await;
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "ATYP SOCKS inválido",
            ));
        }
    };
    let mut port_bytes = [0u8; 2];
    stream.read_exact(&mut port_bytes).await?;
    let port = u16::from_be_bytes(port_bytes);
    Ok((stream, host, port))
}

/// Emisor de `ssh-tunnel-traffic-{session}` para las conexiones del túnel
/// `tunnel_id`: el bombeo solo conoce esta clausura, no el `AppHandle`, y así
/// se prueba sin Tauri.
pub(crate) fn tunnel_traffic_emitter(
    app_handle: AppHandle,
    session_id: &str,
    tunnel_id: &str,
) -> TrafficSink {
    let event = event_name(EventKind::SshTunnelTraffic, session_id);
    let id = tunnel_id.to_string();
    Arc::new(move |snap| {
        let _ = app_handle.emit(
            &event,
            SshTunnelTrafficEvent {
                id: id.clone(),
                bytes_up: snap.bytes_up,
                bytes_down: snap.bytes_down,
                active_connections: snap.active_connections,
            },
        );
    })
}

/// Autenticación vía agente SSH. Probamos cada identidad hasta que una
/// funcione o se acaben.
#[cfg(unix)]
async fn authenticate_with_agent(
    handle: &mut client::Handle<host_keys::KnownHostsClient>,
    username: &str,
) -> Result<AuthResult, AppError> {
    use russh::keys::agent::client::AgentClient;

    let mut agent = AgentClient::connect_env()
        .await
        .map_err(|e| AppError::Auth(tr!("No se pudo contactar con el agente SSH: {e}", "Could not reach the SSH agent: {e}")))?
        .dynamic();
    let identities = agent.request_identities().await.map_err(|e| {
        AppError::Auth(tr!("No se pudieron listar identidades del agente: {e}", "Could not list the agent identities: {e}"))
    })?;

    if identities.is_empty() {
        return Err(AppError::Auth(tr!(
            "El agente SSH no tiene claves cargadas",
            "The SSH agent has no keys loaded"
        )));
    }

    let hash_alg = handle
        .best_supported_rsa_hash()
        .await
        .ok()
        .flatten()
        .flatten();
    let mut last_failure = None;
    for identity in identities {
        let key = identity.public_key().into_owned();
        let res = handle
            .authenticate_publickey_with(username, key, hash_alg, &mut agent)
            .await;
        match res {
            Ok(AuthResult::Success) => return Ok(AuthResult::Success),
            Ok(other) => last_failure = Some(other),
            Err(e) => return Err(AppError::Auth(tr!("Error al firmar con agente: {e}", "Error signing with the agent: {e}"))),
        }
    }
    Ok(last_failure.unwrap_or(AuthResult::Failure {
        remaining_methods: russh::MethodSet::empty(),
        partial_success: false,
    }))
}

#[cfg(not(unix))]
async fn authenticate_with_agent(
    _handle: &mut client::Handle<host_keys::KnownHostsClient>,
    _username: &str,
) -> Result<AuthResult, AppError> {
    Err(AppError::Auth(tr!(
        "Autenticación vía agente SSH no soportada en esta plataforma",
        "SSH agent authentication is not supported on this platform"
    )))
}

/// Tipo de un algoritmo legacy del catálogo, ligado a la lista de `Preferred`
/// a la que se anexa al negociar.
enum LegacyKind {
    Cipher(cipher::Name),
    Kex(kex::Name),
    Mac(mac::Name),
    HostKey(Algorithm),
}

/// Una entrada del catálogo de algoritmos legacy. `id` es el nombre wire que se
/// persiste en el perfil y se muestra en la UI; `category` agrupa en la interfaz.
struct LegacyEntry {
    id: &'static str,
    category: &'static str,
    kind: LegacyKind,
}

/// Catálogo único de algoritmos legacy soportados (russh no implementa otros
/// como umac-64 o hmac-ripemd160, así que no pueden ofrecerse). Es la **fuente
/// de verdad** tanto de `legacy_preferred` (lo que se negocia) como del comando
/// IPC que alimenta la UI (lo que se muestra), de modo que ambos no divergen.
/// El default de russh ya no incluye hmac-sha1, por eso debe ofrecerse aquí.
fn legacy_catalog() -> Vec<LegacyEntry> {
    vec![
        LegacyEntry {
            id: "aes256-cbc",
            category: "cipher",
            kind: LegacyKind::Cipher(cipher::AES_256_CBC),
        },
        LegacyEntry {
            id: "aes192-cbc",
            category: "cipher",
            kind: LegacyKind::Cipher(cipher::AES_192_CBC),
        },
        LegacyEntry {
            id: "aes128-cbc",
            category: "cipher",
            kind: LegacyKind::Cipher(cipher::AES_128_CBC),
        },
        LegacyEntry {
            id: "3des-cbc",
            category: "cipher",
            kind: LegacyKind::Cipher(cipher::TRIPLE_DES_CBC),
        },
        LegacyEntry {
            id: "diffie-hellman-group-exchange-sha1",
            category: "kex",
            kind: LegacyKind::Kex(kex::DH_GEX_SHA1),
        },
        LegacyEntry {
            id: "diffie-hellman-group14-sha1",
            category: "kex",
            kind: LegacyKind::Kex(kex::DH_G14_SHA1),
        },
        LegacyEntry {
            id: "diffie-hellman-group1-sha1",
            category: "kex",
            kind: LegacyKind::Kex(kex::DH_G1_SHA1),
        },
        LegacyEntry {
            id: "hmac-sha1",
            category: "mac",
            kind: LegacyKind::Mac(mac::HMAC_SHA1),
        },
        LegacyEntry {
            id: "hmac-sha1-etm@openssh.com",
            category: "mac",
            kind: LegacyKind::Mac(mac::HMAC_SHA1_ETM),
        },
        LegacyEntry {
            id: "ssh-rsa",
            category: "hostkey",
            kind: LegacyKind::HostKey(Algorithm::Rsa { hash: None }),
        },
    ]
}

/// Devuelve el catálogo legacy como pares `(id, categoría)` para que la UI
/// muestre exactamente lo que `legacy_preferred` puede negociar.
pub fn legacy_catalog_info() -> Vec<(String, String)> {
    legacy_catalog()
        .into_iter()
        .map(|e| (e.id.to_string(), e.category.to_string()))
        .collect()
}

/// Construye una lista de algoritmos preferidos que conserva los modernos como
/// prioritarios pero añade variantes legacy (CBC, 3DES, DH-SHA1, HMAC-SHA1,
/// ssh-rsa) al final para poder negociar con servidores antiguos. `selected`
/// filtra el catálogo: `None` ofrece todos; `Some(ids)` solo los nombres wire
/// indicados. Los ids del catálogo que NO se seleccionan se excluyen incluso si
/// el default de russh ya los traía (caso de `ssh-rsa`), de modo que la casilla
/// tenga efecto real.
pub(crate) fn legacy_preferred(selected: Option<&[String]>) -> Preferred {
    let default = Preferred::default();
    let catalog = legacy_catalog();

    let is_selected = |id: &str| match selected {
        Some(list) => list.iter().any(|s| s == id),
        None => true,
    };
    let excluded: Vec<&'static str> = catalog
        .iter()
        .filter(|e| !is_selected(e.id))
        .map(|e| e.id)
        .collect();

    let mut cipher: Vec<cipher::Name> = default
        .cipher
        .iter()
        .copied()
        .filter(|c| !excluded.contains(&c.as_ref()))
        .collect();
    let mut kex_list: Vec<kex::Name> = default
        .kex
        .iter()
        .copied()
        .filter(|k| !excluded.contains(&k.as_ref()))
        .collect();
    let mut macs: Vec<mac::Name> = default
        .mac
        .iter()
        .copied()
        .filter(|m| !excluded.contains(&m.as_ref()))
        .collect();
    let mut keys: Vec<Algorithm> = default
        .key
        .iter()
        .filter(|k| !excluded.contains(&k.as_str()))
        .cloned()
        .collect();

    for entry in catalog {
        if !is_selected(entry.id) {
            continue;
        }
        match entry.kind {
            LegacyKind::Cipher(c) => {
                if !cipher.contains(&c) {
                    cipher.push(c);
                }
            }
            LegacyKind::Kex(k) => {
                if !kex_list.contains(&k) {
                    kex_list.push(k);
                }
            }
            LegacyKind::Mac(m) => {
                if !macs.contains(&m) {
                    macs.push(m);
                }
            }
            LegacyKind::HostKey(a) => {
                if !keys.contains(&a) {
                    keys.push(a);
                }
            }
        }
    }

    Preferred {
        kex: Cow::Owned(kex_list),
        key: Cow::Owned(keys),
        cipher: Cow::Owned(cipher),
        mac: Cow::Owned(macs),
        compression: default.compression.clone(),
        // Vacío en el default de russh: no anunciamos algoritmos de
        // certificado de host, así que el servidor nunca nos manda uno (el
        // camino TOFU de `host_keys` compara huellas, no firmas de CA).
        host_key_certificates: default.host_key_certificates.clone(),
    }
}

/// Parsea un spec de jump host con formato `[user@]host[:port]`. Soporta IPv6
/// entre corchetes (`[::1]:2222`, `[fe80::1]`) y IPv6 desnuda sin puerto
/// (`fe80::1`). Si el `user` no se especifica, hereda el del perfil destino.
/// Puerto por defecto: 22.
pub(crate) fn parse_jump_spec(spec: &str, default_user: &str) -> (String, String, u16) {
    let s = spec.trim();
    let (user, rest) = match s.split_once('@') {
        Some((u, r)) => (u.to_string(), r),
        None => (default_user.to_string(), s),
    };

    // IPv6 entre corchetes: `[::1]` o `[::1]:2222`.
    if let Some(inner) = rest.strip_prefix('[') {
        if let Some((host, after)) = inner.split_once(']') {
            let port = after
                .strip_prefix(':')
                .map_or(22, |p| p.parse().unwrap_or(22));
            return (user, host.to_string(), port);
        }
        // Corchete sin cerrar: lo tratamos como host literal.
        return (user, rest.to_string(), 22);
    }

    // Sin corchetes solo separamos host:puerto cuando hay un único `:`. Si la
    // parte de host aún contiene `:`, es una IPv6 desnuda (`fe80::1`), que no
    // lleva puerto y no debe partirse.
    match rest.rsplit_once(':') {
        Some((h, p)) if !h.contains(':') => (user, h.to_string(), p.parse().unwrap_or(22)),
        _ => (user, rest.to_string(), 22u16),
    }
}

/// Autentica un `client::Handle` aplicando el `auth_type` con las credenciales
/// dadas. Reusable para el bastion (ProxyJump) y para el destino. La auth por
/// clave pública requiere `key_path`.
///
/// `host` es solo para los diálogos de la autenticación interactiva: cuando el
/// servidor pide un código de un solo uso, quien lo teclea tiene derecho a ver
/// a quién se lo está entregando.
///
/// **Segundo factor.** Si el método elegido termina en `Failure` pero el
/// servidor marca `partial_success`, no es que la credencial fuera mala: es que
/// valió y el servidor exige **otro factor** (el caso de `AuthenticationMethods
/// publickey,keyboard-interactive` en sshd). Ahí se encadena solo el flujo
/// interactivo, sin que el perfil tenga que declararlo. Un `Failure` sin
/// `partial_success` sí es un rechazo y se devuelve tal cual: preguntar un
/// código después de una contraseña equivocada solo confundiría.
pub(crate) async fn authenticate_handle(
    handle: &mut client::Handle<host_keys::KnownHostsClient>,
    auth_type: &AuthType,
    username: &str,
    host: &str,
    password: Option<&String>,
    passphrase: Option<&String>,
    key_path: Option<&str>,
) -> Result<AuthResult, AppError> {
    let result = authenticate_first_factor(
        handle, auth_type, username, host, password, passphrase, key_path,
    )
    .await?;

    if let AuthResult::Failure {
        ref remaining_methods,
        partial_success: true,
    } = result
    {
        if remaining_methods.contains(&MethodKind::KeyboardInteractive) {
            return keyboard_interactive_auth(handle, username, host, None).await;
        }
    }
    Ok(result)
}

/// Autenticación por contraseña, con el camino de PAM. Un `sshd` con
/// `PasswordAuthentication no` y `KbdInteractiveAuthentication yes` —lo
/// habitual con PAM y en muchos servidores corporativos— no ofrece el método
/// `password`: pide la contraseña como primera pregunta de un intercambio
/// `keyboard-interactive`. Quien teclea en `ssh` ni lo nota; un cliente que
/// solo intente `password` falla con «métodos restantes: keyboard-interactive»
/// aunque la contraseña sea buena. Aquí, si el servidor rechaza `password`
/// **sin ofrecerlo** entre los métodos restantes y sí ofrece
/// `keyboard-interactive`, la misma contraseña se entrega a su primera
/// pregunta (ver [`keyboard_interactive_auth`]). Si el servidor sí ofrece
/// `password` y lo ha rechazado, es que era incorrecta: reintentarla por el
/// otro camino solo sumaría un intento fallido más (y un aviso de `fail2ban`).
pub(crate) async fn password_auth_with_fallback(
    handle: &mut client::Handle<host_keys::KnownHostsClient>,
    username: &str,
    host: &str,
    password: String,
) -> Result<AuthResult, AppError> {
    let result = handle
        .authenticate_password(username.to_string(), password.clone())
        .await
        .map_err(|e| AppError::Auth(tr!("Autenticación por contraseña fallida: {e}", "Password authentication failed: {e}")))?;
    if let AuthResult::Failure {
        ref remaining_methods,
        partial_success: false,
    } = result
    {
        if !remaining_methods.contains(&MethodKind::Password)
            && remaining_methods.contains(&MethodKind::KeyboardInteractive)
        {
            return keyboard_interactive_auth(handle, username, host, Some(&password)).await;
        }
    }
    Ok(result)
}

/// ¿Esta ronda de `keyboard-interactive` es la petición de contraseña de PAM?
/// Una sola pregunta y sin eco. Cualquier otra forma —dos preguntas, o una con
/// eco, como «Username:»— no es una contraseña y debe ir al usuario: el texto
/// del prompt no sirve de criterio porque cada servidor lo traduce a su idioma.
fn round_asks_for_password(prompts: &[auth_prompt::AuthPromptField]) -> bool {
    matches!(prompts, [single] if !single.echo)
}

/// El método que el perfil declara, sin encadenar segundos factores.
async fn authenticate_first_factor(
    handle: &mut client::Handle<host_keys::KnownHostsClient>,
    auth_type: &AuthType,
    username: &str,
    host: &str,
    password: Option<&String>,
    passphrase: Option<&String>,
    key_path: Option<&str>,
) -> Result<AuthResult, AppError> {
    match auth_type {
        AuthType::Password => {
            let pass = password
                .cloned()
                .ok_or_else(|| AppError::Auth(tr!("Se requiere contraseña", "A password is required")))?;
            password_auth_with_fallback(handle, username, host, pass).await
        }
        AuthType::PublicKey => {
            let key_path = key_path
                .ok_or_else(|| AppError::Auth(tr!("Se requiere ruta de clave privada", "A private key path is required")))?;
            let key = load_secret_key(Path::new(key_path), passphrase.map(|s| s.as_str()))
                .map_err(|e| AppError::Auth(tr!("Clave inválida: {e}", "Invalid key: {e}")))?;
            let hash_alg = handle
                .best_supported_rsa_hash()
                .await
                .ok()
                .flatten()
                .flatten();
            handle
                .authenticate_publickey(
                    username.to_string(),
                    PrivateKeyWithHashAlg::new(Arc::new(key), hash_alg),
                )
                .await
                .map_err(|e| AppError::Auth(tr!("Autenticación por clave fallida: {e}", "Key authentication failed: {e}")))
        }
        AuthType::Agent => authenticate_with_agent(handle, username).await,
        AuthType::KeyboardInteractive => {
            keyboard_interactive_auth(handle, username, host, None).await
        }
    }
}

/// Tope de rondas de preguntas en un intercambio `keyboard-interactive`. El
/// servidor puede mandar todas las que quiera y el protocolo no pone límite:
/// sin este tope, un servidor hostil (o roto) mantendría la interfaz pidiendo
/// códigos en bucle sin que la conexión avance nunca.
const MAX_INTERACTIVE_ROUNDS: usize = 12;

/// Autenticación `keyboard-interactive` (RFC 4256): el servidor manda rondas de
/// preguntas, el usuario las contesta desde la interfaz y el ciclo se repite
/// hasta que el servidor concede o deniega el acceso. Es el camino de la
/// MFA/2FA — códigos de un solo uso, Duo, PAM encadenado.
///
/// Las respuestas **no se guardan**: viven lo que dura el intercambio. Un
/// código de un solo uso caduca en segundos, así que persistirlo solo añadiría
/// un secreto en disco sin ninguna utilidad.
///
/// `password`: la contraseña del perfil cuando se llega aquí por el camino de
/// PAM ([`password_auth_with_fallback`]). Se entrega **solo** a la primera
/// ronda y solo si tiene la forma de una petición de contraseña
/// ([`round_asks_for_password`]); todo lo demás —un segundo factor después,
/// una ronda con otra forma, una contraseña que el servidor vuelve a pedir— va
/// al usuario como siempre.
///
/// **TOTP de KeePass.** Si el perfil lo ha activado (ver [`auth_totp`]; la
/// política llega con `auth_totp::with_policy`, no por la firma), la ronda que
/// pregunta el código se contesta con el de KeePass —sola en modo automático,
/// o desde el botón del diálogo— y nunca cuenta como la ronda de la
/// contraseña: con `pam_google_authenticator` por delante de la contraseña, el
/// servidor pide primero el código, y la contraseña del perfil sigue valiendo
/// para la ronda siguiente. Se entrega una sola vez, como antes.
pub(crate) async fn keyboard_interactive_auth(
    handle: &mut client::Handle<host_keys::KnownHostsClient>,
    username: &str,
    host: &str,
    password: Option<&str>,
) -> Result<AuthResult, AppError> {
    let mut response = handle
        .authenticate_keyboard_interactive_start(username.to_string(), None)
        .await
        .map_err(|e| AppError::Auth(tr!("Autenticación interactiva fallida: {e}", "Interactive authentication failed: {e}")))?;

    let mut totp = auth_totp::Exchange::for_current_task();
    // La contraseña del perfil, mientras no se haya gastado su ronda.
    let mut password = password;

    for _ in 0..MAX_INTERACTIVE_ROUNDS {
        let (name, instructions, prompts) = match response {
            KeyboardInteractiveAuthResponse::Success => {
                totp.finished(true);
                return Ok(AuthResult::Success);
            }
            KeyboardInteractiveAuthResponse::Failure {
                remaining_methods,
                partial_success,
            } => {
                // `partial_success`: lo contestado valió y el servidor pide
                // otro método; para el código de KeePass es un acierto.
                totp.finished(partial_success);
                return Ok(AuthResult::Failure {
                    remaining_methods,
                    partial_success,
                });
            }
            KeyboardInteractiveAuthResponse::InfoRequest {
                name,
                instructions,
                prompts,
            } => (name, instructions, prompts),
        };

        let fields: Vec<auth_prompt::AuthPromptField> = prompts
            .iter()
            .map(|p| auth_prompt::AuthPromptField {
                prompt: p.prompt.clone(),
                echo: p.echo,
            })
            .collect();

        let plan = totp.plan(&fields);
        // La contraseña va a la primera ronda que no sea la del código, y solo
        // si tiene forma de petición de contraseña; con otra forma se pierde
        // el turno igualmente (`take`): nunca se entrega más tarde.
        let secret = match plan {
            auth_totp::Round::Manual => password.take().filter(|_| round_asks_for_password(&fields)),
            auth_totp::Round::Offer | auth_totp::Round::Auto => None,
        };
        // Toda salida de aquí que no sea un acierto cierra el intercambio con
        // `finished(false)`: tras un código automático, lo que no acaba bien
        // cuenta como rechazo y no se reintenta solo.
        let answers = match secret {
            Some(secret) => vec![secret.to_string()],
            None => match totp.auto_answer(plan, host, &fields).await {
                Some(code) => code,
                None => {
                    let asked = auth_prompt::ask(
                        host,
                        username,
                        &name,
                        &instructions,
                        &fields,
                        totp.offer(plan, host),
                    )
                    .await;
                    match asked {
                        Ok(Some(answers)) => {
                            totp.answered(plan, answers.from_keepass);
                            answers.values
                        }
                        Ok(None) => {
                            totp.finished(false);
                            return Err(AppError::Auth(tr!("Autenticación interactiva cancelada", "Interactive authentication cancelled")));
                        }
                        Err(reason) => {
                            totp.finished(false);
                            return Err(AppError::Auth(reason));
                        }
                    }
                }
            },
        };

        response = match handle.authenticate_keyboard_interactive_respond(answers).await {
            Ok(response) => response,
            Err(e) => {
                totp.finished(false);
                return Err(AppError::Auth(tr!("Autenticación interactiva fallida: {e}", "Interactive authentication failed: {e}")));
            }
        };
    }

    totp.finished(false);
    Err(AppError::Auth(tr!(
        "El servidor pidió más de {MAX_INTERACTIVE_ROUNDS} rondas de preguntas; conexión abortada",
        "The server asked more than {MAX_INTERACTIVE_ROUNDS} rounds of questions; connection aborted"
    )))
}

/// Genera una cookie hex aleatoria de 16 bytes para MIT-MAGIC-COOKIE-1.
fn generate_x11_cookie() -> String {
    use sha2::Digest;
    let nonce = uuid::Uuid::new_v4();
    let digest = sha2::Sha256::digest(nonce.as_bytes());
    digest.iter().take(16).map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// El presupuesto de reconexión es por caída: tras una sesión que aguantó
    /// establecida y perdió el transporte, vuelve a empezar (y a esperar 2 s,
    /// «(1/N)»). Sin estabilidad sigue acotado, para que un `exit`, una cuenta
    /// `nologin` o una red que parpadea no reconecten para siempre.
    #[test]
    fn reconexion_reinicia_el_presupuesto_tras_una_sesion_estable() {
        // Desactivada: nunca, ni tras una sesión estable.
        assert_eq!(next_reconnect_attempt(0, 0, true), None);
        assert_eq!(next_reconnect_attempt(0, 0, false), None);
        // Misma racha: 1, 2, 3 y se rinde.
        assert_eq!(next_reconnect_attempt(0, 3, false), Some(1));
        assert_eq!(next_reconnect_attempt(1, 3, false), Some(2));
        assert_eq!(next_reconnect_attempt(2, 3, false), Some(3));
        assert_eq!(next_reconnect_attempt(3, 3, false), None);
        // Caída nueva tras una sesión estable: aunque la racha anterior se
        // agotara, vuelve a ser el primer intento, con la espera corta.
        for _ in 0..10 {
            assert_eq!(next_reconnect_attempt(3, 3, true), Some(1));
        }
        assert_eq!(backoff_delay(1), Duration::from_secs(2));
    }

    /// Config de cliente mínima para los tests de integración: los tiempos por
    /// defecto valen, no hace falta afinar algoritmos contra un OpenSSH moderno.
    #[cfg(target_os = "linux")]
    fn test_client_config() -> Arc<client::Config> {
        Arc::new(client::Config::default())
    }

    /// Los tests de integración SSH comparten dos recursos globales: la política
    /// TOFU de `host_keys` (un `AtomicBool`) y, de hecho, el rango de puertos
    /// efímeros —dos `sshd` arrancando a la vez pueden pedir el mismo puerto y
    /// uno morir—. Se serializan con este lock en vez de exigir `--test-threads=1`
    /// a toda la batería. Es un `Mutex` de tokio (no de `std`) porque el guard
    /// cruza los `await` del test; además no envenena si un test paniquea.
    #[cfg(target_os = "linux")]
    static SSH_IT_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

    /// **Integración**: conecta y autentica por clave pública contra un `sshd`
    /// real, por el mismo camino que una sesión de Rustty
    /// (`russh_connect_addr` + `authenticate_handle`), y comprueba que la
    /// primera conexión **aprende** la host key (TOFU) en un `known_hosts`
    /// aislado, sin tocar el del usuario.
    ///
    /// Ignorado por defecto: necesita `sshd` y `ssh-keygen` en la máquina. Se
    /// corre con `cargo test --lib -- --ignored ssh_`.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_primera_conexion_aprende_la_host_key() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;

        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        // TOFU automático: sin esto, el modo estricto (default) pediría confirmar
        // la huella por un prompt que en un test no existe.
        host_keys::set_strict_first_connect(false);

        let known_hosts = server.known_hosts_path();
        assert!(!known_hosts.exists(), "el known_hosts debe empezar sin existir");

        let addr = format!("127.0.0.1:{}", server.port);
        let (handler, failure) =
            host_keys::client_with_known_hosts("127.0.0.1".to_string(), server.port, known_hosts.clone());
        let mut handle = russh_connect_addr(test_client_config(), &addr, handler)
            .await
            .unwrap_or_else(|e| {
                panic!("no conectó: {e}. host_keys: {:?}", host_keys::take_failure(&failure))
            });

        let key_path = server.user_key.to_string_lossy().into_owned();
        let result = authenticate_handle(
            &mut handle,
            &AuthType::PublicKey,
            &server.username,
            "127.0.0.1",
            None,
            None,
            Some(&key_path),
        )
        .await
        .expect("autenticación");

        assert!(
            matches!(result, AuthResult::Success),
            "se esperaba autenticación correcta, salió {result:?}"
        );
        // La host key quedó registrada en NUESTRO known_hosts, no en el del SO.
        assert!(known_hosts.exists(), "el TOFU debió crear el known_hosts");
        let recorded = std::fs::read_to_string(&known_hosts).unwrap();
        assert!(
            recorded.contains(&format!("[127.0.0.1]:{}", server.port)),
            "el known_hosts no registró el host. Contenido:\n{recorded}"
        );
    }

    /// **Integración**: si el `known_hosts` ya tiene una host key **distinta**
    /// para ese host:puerto, la conexión debe **rechazarse** con el aviso de
    /// cambio, no aprender la nueva en silencio. Es la defensa TOFU contra un
    /// intermediario, y aquí se prueba contra un servidor real.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_host_key_cambiada_se_rechaza() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;

        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);

        // Sembramos el known_hosts con una clave ed25519 cualquiera —válida en
        // formato pero ajena a este servidor—: simula la clave «vieja» recordada.
        let known_hosts = server.known_hosts_path();
        let otra = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIODZ2p6z5wQh7l6h0l6h0l6h0l6h0l6h0l6h0l6h0l6h";
        std::fs::write(&known_hosts, format!("{}\n", server.host_key_line_for(otra)))
            .expect("sembrar known_hosts");

        let addr = format!("127.0.0.1:{}", server.port);
        let (handler, failure) =
            host_keys::client_with_known_hosts("127.0.0.1".to_string(), server.port, known_hosts.clone());
        let result = russh_connect_addr(test_client_config(), &addr, handler).await;

        assert!(result.is_err(), "la conexión debió rechazarse por host key cambiada");
        let msg = host_keys::take_failure(&failure).unwrap_or_default();
        assert!(
            msg.contains("cambiado"),
            "el aviso debía hablar de host key cambiada, salió: {msg:?}"
        );
    }

    /// **Integración**: el otro camino de «host key cambiada», el que faltaba.
    /// Si lo recordado es de **otro algoritmo** que el que ofrece el servidor
    /// (p. ej. teníamos una RSA y ahora llega una ed25519), russh no lo detecta
    /// como `KeyChanged` —solo compara claves del mismo algoritmo—, así que se
    /// llega a la rama `Ok(false)`; `check_server_key` debe mirar si había
    /// entradas previas y avisar del cambio en vez de aprender la nueva. Sin esa
    /// comprobación, un servidor que rota de RSA a ed25519 (o un intermediario
    /// que presenta otro tipo de clave) pasaría por primera conexión.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_host_key_de_otro_algoritmo_se_rechaza() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;

        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);

        // El servidor usa ed25519 (lo genera el fixture); sembramos una entrada
        // RSA para el mismo host:puerto. Distinto algoritmo → rama `Ok(false)`.
        let known_hosts = server.known_hosts_path();
        let rsa_line = server
            .foreign_algo_host_line("rsa")
            .expect("generar una host key RSA de siembra");
        std::fs::write(&known_hosts, format!("{rsa_line}\n")).expect("sembrar known_hosts");

        let addr = format!("127.0.0.1:{}", server.port);
        let (handler, failure) =
            host_keys::client_with_known_hosts("127.0.0.1".to_string(), server.port, known_hosts.clone());
        let result = russh_connect_addr(test_client_config(), &addr, handler).await;

        assert!(
            result.is_err(),
            "un cambio de algoritmo de host key con entrada previa debió rechazarse"
        );
        let msg = host_keys::take_failure(&failure).unwrap_or_default();
        assert!(
            msg.contains("cambiado"),
            "el aviso debía hablar de host key cambiada, salió: {msg:?}"
        );
        // Y no debió aprender la clave nueva: el known_hosts sigue con solo la RSA.
        let recorded = std::fs::read_to_string(&known_hosts).unwrap();
        assert!(
            !recorded.contains("ssh-ed25519"),
            "no debió añadir la ed25519 del servidor. Contenido:\n{recorded}"
        );
    }

    /// **Integración**: ProxyJump real. Levanta dos `sshd` —bastión y destino—,
    /// autentica el bastión, abre un canal `direct-tcpip` hacia el destino y
    /// establece SSH sobre él, exactamente como hace `cli::connect_handle` con
    /// `profile.proxy_jump`. Cubre que el salto a través del bastión y el TOFU
    /// del destino (con su known_hosts aislado) funcionan contra servidores
    /// auténticos, no solo en la lógica de parseo.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_proxy_jump_a_traves_de_un_bastion_real() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;

        let (Some(bastion), Some(target)) = (
            ssh_fixture::start().expect("arrancar bastión"),
            ssh_fixture::start().expect("arrancar destino"),
        ) else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);

        // 1) Conectar y autenticar contra el bastión.
        let bastion_addr = format!("127.0.0.1:{}", bastion.port);
        let (b_handler, b_failure) = host_keys::client_with_known_hosts(
            "127.0.0.1".to_string(),
            bastion.port,
            bastion.known_hosts_path(),
        );
        let mut b_handle = russh_connect_addr(test_client_config(), &bastion_addr, b_handler)
            .await
            .unwrap_or_else(|e| {
                panic!("bastión no conectó: {e}. {:?}", host_keys::take_failure(&b_failure))
            });
        let b_key = bastion.user_key.to_string_lossy().into_owned();
        let b_auth = authenticate_handle(
            &mut b_handle,
            &AuthType::PublicKey,
            &bastion.username,
            "127.0.0.1",
            None,
            None,
            Some(&b_key),
        )
        .await
        .expect("auth bastión");
        assert!(matches!(b_auth, AuthResult::Success), "auth bastión: {b_auth:?}");

        // 2) Abrir direct-tcpip hacia el destino a través del bastión.
        let channel = b_handle
            .channel_open_direct_tcpip("127.0.0.1".to_string(), target.port as u32, "127.0.0.1".to_string(), 0)
            .await
            .expect("abrir direct-tcpip hacia el destino");
        let stream = channel.into_stream();

        // 3) Establecer SSH con el destino SOBRE ese canal, con su propio TOFU.
        let (t_handler, t_failure) = host_keys::client_with_known_hosts(
            "127.0.0.1".to_string(),
            target.port,
            target.known_hosts_path(),
        );
        let mut t_handle = client::connect_stream(test_client_config(), stream, t_handler)
            .await
            .unwrap_or_else(|e| {
                panic!("destino no conectó por el bastión: {e}. {:?}", host_keys::take_failure(&t_failure))
            });
        let t_key = target.user_key.to_string_lossy().into_owned();
        let t_auth = authenticate_handle(
            &mut t_handle,
            &AuthType::PublicKey,
            &target.username,
            "127.0.0.1",
            None,
            None,
            Some(&t_key),
        )
        .await
        .expect("auth destino");
        assert!(matches!(t_auth, AuthResult::Success), "auth destino: {t_auth:?}");

        // El destino aprendió su host key en SU known_hosts, distinto del bastión.
        assert!(target.known_hosts_path().exists());
        assert!(bastion.known_hosts_path().exists());
    }

    /// Servidor TCP de eco de una sola conexión, para hacer de destino de un
    /// túnel local. Devuelve el puerto en el que escucha; la tarea muere sola
    /// cuando esa conexión se cierra.
    #[cfg(target_os = "linux")]
    async fn spawn_echo_server() -> u16 {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind del eco");
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            if let Ok((mut sock, _)) = listener.accept().await {
                let mut buf = [0u8; 1024];
                loop {
                    match sock.read(&mut buf).await {
                        Ok(0) | Err(_) => break,
                        Ok(n) => {
                            if sock.write_all(&buf[..n]).await.is_err() {
                                break;
                            }
                        }
                    }
                }
            }
        });
        port
    }

    /// Conecta y autentica por clave pública contra el fixture, por el mismo
    /// camino que una sesión real, y devuelve el handle listo para abrir canales.
    #[cfg(target_os = "linux")]
    async fn connect_and_auth(
        server: &crate::ssh_fixture::FakeSshServer,
    ) -> client::Handle<host_keys::KnownHostsClient> {
        let addr = format!("127.0.0.1:{}", server.port);
        let (handler, failure) = host_keys::client_with_known_hosts(
            "127.0.0.1".to_string(),
            server.port,
            server.known_hosts_path(),
        );
        let mut handle = russh_connect_addr(test_client_config(), &addr, handler)
            .await
            .unwrap_or_else(|e| {
                panic!("no conectó: {e}. {:?}", host_keys::take_failure(&failure))
            });
        let key_path = server.user_key.to_string_lossy().into_owned();
        let auth = authenticate_handle(
            &mut handle,
            &AuthType::PublicKey,
            &server.username,
            "127.0.0.1",
            None,
            None,
            Some(&key_path),
        )
        .await
        .expect("autenticación");
        assert!(matches!(auth, AuthResult::Success), "auth: {auth:?}");
        handle
    }

    /// **Integración**: túnel **local** (L) —y con ello el corazón del dinámico
    /// (D)—. Sobre una sesión SSH viva abre un canal `direct-tcpip` hacia un
    /// servicio TCP real (un eco) y comprueba que los bytes van y **vuelven** por
    /// el forward, que es exactamente lo que hace `open_tunnel_channel` por cada
    /// conexión aceptada en el listener local. Un fallo aquí (p. ej. tras subir
    /// russh) lo caza el CI y no el usuario.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_tunel_local_reenvia_bytes_por_direct_tcpip() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;

        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);

        let echo_port = spawn_echo_server().await;
        let handle = connect_and_auth(&server).await;

        // El primitivo del túnel local: canal direct-tcpip hacia el destino.
        let channel = handle
            .channel_open_direct_tcpip("127.0.0.1".to_string(), echo_port as u32, "127.0.0.1".to_string(), 0)
            .await
            .expect("abrir direct-tcpip hacia el eco");
        let mut stream = channel.into_stream();

        let enviado = b"ping por el tunel\n";
        stream.write_all(enviado).await.expect("escribir por el tunel");
        stream.flush().await.expect("flush del tunel");
        let mut recibido = vec![0u8; enviado.len()];
        stream
            .read_exact(&mut recibido)
            .await
            .expect("leer el eco por el tunel");

        assert_eq!(&recibido, enviado, "el eco a través del túnel no coincide");
    }

    /// **Integración**: el fallo de UNA conexión de un túnel (destino cerrado
    /// en el servidor) es un error de ese canal, no de la sesión: sobre el
    /// mismo handle se sigue abriendo y ejecutando todo. Es la premisa de que
    /// `open_tunnel_channel` lo mande al log de conexión y no como `ssh-error`,
    /// que la interfaz trata como fatal.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_tunel_fallo_de_un_canal_no_mata_la_sesion() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;

        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);
        let handle = connect_and_auth(&server).await;

        // Un puerto que estaba libre y ya no escucha: el servidor no conecta.
        let closed_port = {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("puerto libre");
            listener.local_addr().expect("puerto").port()
        };
        let failed = handle
            .channel_open_direct_tcpip("127.0.0.1".to_string(), closed_port as u32, "127.0.0.1".to_string(), 0)
            .await;
        assert!(
            matches!(failed, Err(russh::Error::ChannelOpenFailure(_))),
            "un destino cerrado debe dar ChannelOpenFailure"
        );

        let mut channel = handle.channel_open_session().await.expect("la sesión sigue viva");
        channel.exec(true, "echo sigue-viva").await.expect("exec tras el fallo");
        let mut out = String::new();
        while let Some(msg) = channel.wait().await {
            match msg {
                ChannelMsg::Data { data } => out.push_str(&String::from_utf8_lossy(&data)),
                ChannelMsg::Eof | ChannelMsg::Close => break,
                _ => {}
            }
        }
        assert!(out.contains("sigue-viva"), "{out:?}");
    }

    /// **Integración**: túnel **remoto** (R). Sobre una sesión viva negocia un
    /// `tcpip_forward` contra el `sshd` real —lo que hace `start_tunnel_runtime`
    /// para el tipo Remote— y comprueba que el servidor **asigna** un puerto
    /// (petición aceptada) y que luego se **cancela** limpio con
    /// `cancel_tcpip_forward`. El bombeo de vuelta del canal `forwarded-tcpip`
    /// depende del `AppHandle` de Tauri y queda fuera de este test; aquí se cubre
    /// la negociación real del forward, que es la parte que habla con el servidor.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_tunel_remoto_negocia_y_cancela_el_forward() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;

        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);

        let handle = connect_and_auth(&server).await;

        // Puerto 0: que el servidor asigne uno libre y nos lo devuelva.
        let asignado = handle
            .tcpip_forward("127.0.0.1".to_string(), 0)
            .await
            .expect("el servidor debió aceptar el tcpip-forward");
        assert!(
            asignado > 0,
            "el servidor debió asignar un puerto libre, devolvió {asignado}"
        );

        // Y se cancela sin error (el servidor deja de escuchar ese puerto).
        handle
            .cancel_tcpip_forward("127.0.0.1".to_string(), asignado)
            .await
            .expect("cancelar el tcpip-forward");
    }

    /// **Integración**: las operaciones que el bucle raíz ya no espera, por
    /// `SessionOps` contra un `sshd` real: muestra del monitor (la salida se
    /// parsea), `kill` de un PID inexistente (el error del remoto vuelve),
    /// pestaña nueva (el canal abierto tiene shell viva), túnel remoto concedido
    /// y su cierre, que contesta con el puerto ya suelto en el servidor.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_operaciones_del_bucle_raiz_en_tareas_contra_sshd_real() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;

        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);
        let handle: SharedHandle = Arc::new(connect_and_auth(&server).await);
        let mut ops = SessionOps::new(OpLimits::DEFAULT);
        async fn siguiente(ops: &mut SessionOps) -> OpDone {
            tokio::time::timeout(Duration::from_secs(20), ops.next())
                .await
                .expect("la operación acaba en su plazo")
                .expect("hay una operación en vuelo")
        }

        // Monitor: una muestra de /proc que se parsea entera.
        assert!(ops.metrics_sample(&handle, metrics::linux_sample_command()));
        let OpDone::MetricsSample { generation, text } = siguiente(&mut ops).await else {
            panic!("se esperaba la muestra del monitor");
        };
        assert_eq!(generation, ops.metrics_generation());
        let sample = metrics::RawSample::parse(&text);
        assert!(sample.cpu.is_some(), "muestra sin CPU: {text:?}");
        assert!(!sample.procs.is_empty(), "muestra sin procesos: {text:?}");

        // Kill de un PID que no existe: el remoto lo explica.
        let (kill_tx, kill_rx) = oneshot::channel();
        ops.kill(&handle, "kill -TERM 2147483646".to_string(), kill_tx);
        assert!(matches!(siguiente(&mut ops).await, OpDone::Idle));
        let err = kill_rx.await.expect("el kill contesta").expect_err("el PID no existe");
        assert!(!err.is_empty());

        // Pestaña nueva: el canal llega con PTY y shell.
        let (shell_tx, _shell_rx) = oneshot::channel();
        ops.open_shell(
            &handle,
            ShellRequest {
                shell_id: "hija".to_string(),
                on_data: Channel::new(|_| Ok(())),
                cols: 100,
                rows: 30,
                env: Arc::new(Vec::new()),
                term: "xterm",
                reply: shell_tx,
            },
        );
        let OpDone::ShellOpened { shell_id, result, .. } = siguiente(&mut ops).await else {
            panic!("se esperaba la pestaña nueva");
        };
        assert_eq!(shell_id, "hija");
        let mut shell = result.expect("la pestaña abre");
        shell.data(&b"echo vive-$((6*7))\n"[..]).await.expect("escribir");
        let mut salida = String::new();
        let lectura = async {
            while let Some(msg) = shell.wait().await {
                if let ChannelMsg::Data { data } = msg {
                    salida.push_str(&String::from_utf8_lossy(&data));
                    if salida.contains("vive-42") {
                        break;
                    }
                }
            }
        };
        tokio::time::timeout(Duration::from_secs(15), lectura)
            .await
            .unwrap_or_else(|_| panic!("la shell no contestó: {salida:?}"));

        // Túnel remoto: concedido en el puerto que asigne el servidor...
        ops.remote_forward(&handle, "t1".to_string(), "127.0.0.1".to_string(), 0);
        let OpDone::RemoteForward { tunnel_id, result } = siguiente(&mut ops).await else {
            panic!("se esperaba la respuesta al forward");
        };
        assert_eq!(tunnel_id, "t1");
        let session_ops::ForwardResult::Granted(port) = result else {
            panic!("el servidor debió conceder el forward: {result:?}");
        };
        assert!(port > 0);
        assert!(TcpStream::connect(("127.0.0.1", port as u16)).await.is_ok());
        // ...y su cierre contesta con el puerto ya suelto.
        let (stop_tx, stop_rx) = oneshot::channel();
        ops.cancel_remote_forward(&handle, "127.0.0.1".to_string(), port, vec![stop_tx]);
        assert!(matches!(siguiente(&mut ops).await, OpDone::Idle));
        assert_eq!(stop_rx.await.expect("el cierre contesta"), Ok(()));
        assert!(TcpStream::connect(("127.0.0.1", port as u16)).await.is_err());
        assert!(ops.is_idle());
    }

    /// **Integración**: el primitivo de F0.3 («varias shells sobre una única
    /// conexión SSH», la base de «Nueva pestaña en esta conexión»): dos
    /// `channel_open_session` + PTY + shell sobre el MISMO handle autenticado
    /// —exactamente lo que hace `open_extra_shell_channel`— contra un `sshd` real, y
    /// cada shell ejecuta lo suyo y responde por su canal sin cruzarse con la
    /// otra. Los marcadores usan `$((…))`: el eco del tecleo contiene la
    /// expresión sin evaluar, así que el marcador evaluado solo puede venir de
    /// la ejecución en esa shell.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_dos_shells_sobre_una_misma_conexion() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;

        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);

        let handle = connect_and_auth(&server).await;

        async fn abrir_shell(
            handle: &client::Handle<host_keys::KnownHostsClient>,
        ) -> russh::Channel<client::Msg> {
            let channel = handle.channel_open_session().await.expect("abrir canal");
            channel
                .request_pty(true, "xterm-256color", 80, 24, 0, 0, &[])
                .await
                .expect("pedir PTY");
            channel.request_shell(true).await.expect("pedir shell");
            channel
        }

        async fn leer_hasta(channel: &mut russh::Channel<client::Msg>, needle: &str) -> String {
            let mut acc: Vec<u8> = Vec::new();
            let lectura = async {
                while let Some(msg) = channel.wait().await {
                    match msg {
                        ChannelMsg::Data { data } => acc.extend_from_slice(&data),
                        ChannelMsg::ExtendedData { data, .. } => acc.extend_from_slice(&data),
                        _ => {}
                    }
                    if String::from_utf8_lossy(&acc).contains(needle) {
                        break;
                    }
                }
            };
            tokio::time::timeout(Duration::from_secs(15), lectura)
                .await
                .unwrap_or_else(|_| panic!("plazo agotado esperando {needle:?}"));
            String::from_utf8_lossy(&acc).into_owned()
        }

        let mut shell_a = abrir_shell(&handle).await;
        let mut shell_b = abrir_shell(&handle).await;

        shell_a
            .data(&b"echo marca-A-$((6*7))\n"[..])
            .await
            .expect("escribir en la shell A");
        shell_b
            .data(&b"echo marca-B-$((6*7))\n"[..])
            .await
            .expect("escribir en la shell B");

        let salida_a = leer_hasta(&mut shell_a, "marca-A-42").await;
        let salida_b = leer_hasta(&mut shell_b, "marca-B-42").await;

        assert!(
            !salida_a.contains("marca-B-42"),
            "la salida de B se cruzó al canal de A: {salida_a:?}"
        );
        assert!(
            !salida_b.contains("marca-A-42"),
            "la salida de A se cruzó al canal de B: {salida_b:?}"
        );

        // Cerrar una shell no tumba la otra: B sigue ejecutando tras cerrar A.
        let _ = shell_a.eof().await;
        let _ = shell_a.close().await;
        shell_b
            .data(&b"echo sigo-viva-$((6*8))\n"[..])
            .await
            .expect("escribir en B tras cerrar A");
        leer_hasta(&mut shell_b, "sigo-viva-48").await;
    }

    /// Un cambio de tamaño de una shell hija llega al PTY real por la tarea
    /// de tamaño del escritor (ya no lo manda el bucle lector): `stty size`
    /// en el servidor ve las filas y columnas nuevas.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_redimensionar_una_shell_hija_llega_al_pty() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;

        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);
        let handle = connect_and_auth(&server).await;
        let channel = open_shell_channel(&handle).await;
        let (on_data, mut data_rx) = capture_channel();
        let (shell_tx, shell_rx) = mpsc::unbounded_channel();
        let (cmd_tx, _cmd_rx) = mpsc::unbounded_channel::<SessionCommand>();
        let task = tokio::spawn(run_extra_shell(
            channel,
            "hija".to_string(),
            on_data,
            shell_rx,
            cmd_tx,
        ));

        shell_tx
            .send(ShellMsg::Resize {
                cols: 123,
                rows: 45,
            })
            .unwrap();
        // El tamaño viaja aparte de la entrada: se reintenta hasta verlo.
        let mut salida = Vec::new();
        let visto = async {
            loop {
                shell_tx
                    .send(ShellMsg::Input(b"stty size\n".to_vec()))
                    .unwrap();
                let pausa = tokio::time::sleep(Duration::from_millis(300));
                tokio::pin!(pausa);
                loop {
                    tokio::select! {
                        Some(bytes) = data_rx.recv() => salida.extend_from_slice(&bytes),
                        _ = &mut pausa => break,
                    }
                }
                if String::from_utf8_lossy(&salida).contains("45 123") {
                    break;
                }
            }
        };
        tokio::time::timeout(Duration::from_secs(15), visto)
            .await
            .unwrap_or_else(|_| panic!("el PTY no cambió: {}", String::from_utf8_lossy(&salida)));

        shell_tx.send(ShellMsg::Close).unwrap();
        tokio::time::timeout(Duration::from_secs(5), task)
            .await
            .expect("cierre")
            .unwrap();
    }

    /// Perfil SSH con comando al conectar, variables y TERM, resuelto como al
    /// conectar (internos y `${env:}` con el resolver por defecto).
    #[cfg(target_os = "linux")]
    fn launch_de_prueba(command: &str) -> crate::remote_launch::SessionLaunch {
        let mut profile: ConnectionProfile = serde_json::from_str(
            r#"{"id":"p","name":"Fixture","host":"127.0.0.1","port":22,"username":"u",
                "domain":null,"auth_type":"public_key","key_path":null,"group":null,
                "created_at":"2026-10-25T00:00:00Z"}"#,
        )
        .expect("perfil");
        profile.remote_command = Some(command.to_string());
        profile.term_type = Some("vt100".into());
        profile.env_vars = vec![
            crate::profiles::ProfileEnvVar {
                name: "RUSTTY_PRUEBA".into(),
                value: "valor de ${profileName}".into(),
            },
            crate::profiles::ProfileEnvVar {
                name: "NO_ADMITIDA".into(),
                value: "x".into(),
            },
        ];
        let resolver = crate::subst::DefaultResolver::new(crate::subst::SubstContext::from_profile(
            &profile,
        ));
        crate::remote_launch::resolve(&profile, &resolver)
    }

    /// **Integración**: el canal principal contra un `sshd` real con
    /// `AcceptEnv RUSTTY_*`, por los mismos pasos que `run_session`: variables
    /// con respuesta (la que el servidor no admite se anota como rechazada y
    /// no rompe nada), PTY con el TERM elegido y el comando al conectar por
    /// `exec` en vez del shell. El comando imprime lo que ve.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_comando_al_conectar_con_entorno_y_tipo_de_terminal() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::remote_launch::{choose_launch, Launch};
        use crate::ssh_fixture;

        let Some(server) =
            ssh_fixture::start_with_config("AcceptEnv RUSTTY_*").expect("arrancar sshd")
        else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);
        let handle = connect_and_auth(&server).await;
        let launch = launch_de_prueba(
            "printf 'fin:%s:%s:%s\\n' \"$RUSTTY_PRUEBA\" \"$TERM\" \"${NO_ADMITIDA:-nada}\"; tty -s && echo con-tty",
        );

        let mut channel = handle.channel_open_session().await.expect("abrir canal");
        let refused = send_env_vars(&mut channel, &launch.env, true).await;
        assert_eq!(refused, vec!["NO_ADMITIDA".to_string()]);
        channel
            .request_pty(true, launch.term(), 80, 24, 0, 0, &[])
            .await
            .expect("pedir PTY");
        let Launch::Command(command) = choose_launch(false, None, launch.command.as_deref()) else {
            panic!("con comando y sin sesión persistente manda el comando");
        };
        channel.exec(true, command).await.expect("ejecutar el comando");

        let mut acc: Vec<u8> = Vec::new();
        let lectura = async {
            while let Some(msg) = channel.wait().await {
                if let ChannelMsg::Data { data } | ChannelMsg::ExtendedData { data, .. } = msg {
                    acc.extend_from_slice(&data);
                }
                if String::from_utf8_lossy(&acc).contains("con-tty") {
                    break;
                }
            }
        };
        tokio::time::timeout(Duration::from_secs(15), lectura)
            .await
            .expect("plazo agotado esperando la salida del comando");
        let salida = String::from_utf8_lossy(&acc);
        assert!(
            salida.contains("fin:valor de Fixture:vt100:nada"),
            "salida del comando: {salida:?}"
        );
        assert!(salida.contains("con-tty"), "el comando corre sobre el PTY: {salida:?}");
    }

    /// **Integración**: «Nueva pestaña en esta conexión» por `open_extra_shell_channel`
    /// contra un `sshd` real: hereda el entorno y el TERM del perfil, pero abre
    /// un **shell** aunque el perfil tenga comando al conectar. El marcador usa
    /// `$((…))`: solo una shell viva lo evalúa.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_nueva_pestana_hereda_entorno_y_term_pero_abre_un_shell() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;

        let Some(server) =
            ssh_fixture::start_with_config("AcceptEnv RUSTTY_*").expect("arrancar sshd")
        else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);
        let handle = connect_and_auth(&server).await;
        let launch = launch_de_prueba("echo esto-no-debe-ejecutarse; exit 7");

        let (data_tx, mut data_rx) = mpsc::unbounded_channel::<Vec<u8>>();
        let on_data: Channel<Response> = Channel::new(move |body| {
            if let tauri::ipc::InvokeResponseBody::Raw(bytes) = body {
                let _ = data_tx.send(bytes);
            }
            Ok(())
        });
        let (cmd_tx, _cmd_rx) = mpsc::unbounded_channel::<SessionCommand>();
        let mut shells = HashMap::new();
        let channel = open_extra_shell_channel(&handle, (80, 24), &launch.env, launch.term())
            .await
            .expect("abrir la shell hija");
        start_extra_shell("hija", channel, on_data, cmd_tx, &mut shells);
        shells["hija"]
            .send(ShellMsg::Input(
                b"echo marca-$RUSTTY_PRUEBA-$TERM-$((6*7))\n".to_vec(),
            ))
            .expect("escribir en la shell hija");

        let mut acc = String::new();
        let lectura = async {
            while let Some(bytes) = data_rx.recv().await {
                acc.push_str(&String::from_utf8_lossy(&bytes));
                if acc.contains("marca-valor de Fixture-vt100-42") {
                    break;
                }
            }
        };
        tokio::time::timeout(Duration::from_secs(15), lectura)
            .await
            .unwrap_or_else(|_| panic!("plazo agotado; salida: {acc:?}"));
        assert!(!acc.contains("esto-no-debe-ejecutarse"), "{acc:?}");
        let _ = shells["hija"].send(ShellMsg::Close);
    }

    /// **Integración**: el núcleo del asistente de «acceso sin contraseña»
    /// por el camino real. Genera una clave ed25519 nueva en un tempdir
    /// (jamás el `~/.ssh` del desarrollador), la INSTALA con el comando
    /// idempotente de `key_setup` por un `exec` sobre la sesión autenticada —
    /// apuntado al `authorized_keys` que lee el sshd del fixture — y VERIFICA
    /// autenticando de verdad con ella. La segunda pasada del comando no
    /// duplica la línea.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd y ssh-keygen; se corre con --ignored"]
    #[tokio::test]
    async fn ssh_instalar_clave_nueva_y_autenticar_con_ella() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::key_setup;
        use crate::ssh_fixture;

        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);
        let handle = connect_and_auth(&server).await;

        let dir = std::env::temp_dir().join(format!("rustty-keysetup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let key_path = dir.join("id_ed25519");
        let (public, generated) = key_setup::ensure_local_key(&key_path).expect("genera la clave");
        assert!(generated, "no existía: debe generarse");
        let pub_line = key_setup::public_key_line(&public, "rustty-it").expect("línea pública");

        let target_dir = server
            .authorized_keys_path()
            .parent()
            .unwrap()
            .display()
            .to_string();
        let cmd = key_setup::install_command_at(&pub_line, &target_dir);
        // Dos pasadas: la primera instala, la segunda debe ser un no-op.
        for pasada in 0..2 {
            let mut channel = handle.channel_open_session().await.expect("abrir canal");
            channel.exec(true, cmd.as_str()).await.expect("exec instalar");
            let mut status = None;
            let espera = async {
                while let Some(msg) = channel.wait().await {
                    match msg {
                        ChannelMsg::ExitStatus { exit_status } => {
                            status = Some(exit_status);
                            break;
                        }
                        ChannelMsg::Close | ChannelMsg::ExitSignal { .. } => break,
                        // Eof puede llegar antes que el exit status.
                        _ => {}
                    }
                }
            };
            tokio::time::timeout(Duration::from_secs(10), espera)
                .await
                .expect("plazo del comando de instalación");
            assert_eq!(status, Some(0), "instalación (pasada {pasada})");
        }
        let contents = std::fs::read_to_string(server.authorized_keys_path()).unwrap();
        assert_eq!(
            contents.matches(&pub_line).count(),
            1,
            "idempotente: una sola línea tras dos pasadas: {contents}"
        );

        // Verificación real: autenticar con la clave recién instalada.
        let addr = format!("127.0.0.1:{}", server.port);
        let (handler, failure) = host_keys::client_with_known_hosts(
            "127.0.0.1".to_string(),
            server.port,
            server.known_hosts_path(),
        );
        let mut con_clave = russh_connect_addr(test_client_config(), &addr, handler)
            .await
            .unwrap_or_else(|e| {
                panic!("no conectó: {e}. {:?}", host_keys::take_failure(&failure))
            });
        let auth = authenticate_handle(
            &mut con_clave,
            &AuthType::PublicKey,
            &server.username,
            "127.0.0.1",
            None,
            None,
            Some(&key_path.display().to_string()),
        )
        .await
        .expect("autenticación con la clave nueva");
        assert!(
            matches!(auth, AuthResult::Success),
            "el servidor debió aceptar la clave instalada: {auth:?}"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Mata el servidor tmux del socket del test aunque el test falle a
    /// mitad: el tmux corre en esta misma máquina (sshd de localhost), así
    /// que un `kill-server` local llega igual.
    #[cfg(target_os = "linux")]
    struct TmuxServerGuard(String);
    #[cfg(target_os = "linux")]
    impl Drop for TmuxServerGuard {
        fn drop(&mut self) {
            let _ = std::process::Command::new("tmux")
                .args(["-L", &self.0, "kill-server"])
                .output();
        }
    }

    /// Bombea bytes del canal por el pipeline completo del modo control
    /// (parser → cliente → manager) hasta que el predicado dé por buena una
    /// actualización del modelo. Devuelve todo lo visto hasta entonces.
    #[cfg(target_os = "linux")]
    async fn pump_updates(
        channel: &mut russh::Channel<client::Msg>,
        control: &mut crate::tmux::client::ControlClient,
        manager: &mut crate::tmux::manager::TmuxManager,
        mut pred: impl FnMut(&crate::tmux::manager::ModelUpdate) -> bool,
    ) -> Vec<crate::tmux::manager::ModelUpdate> {
        let mut seen = Vec::new();
        let deadline = tokio::time::Instant::now() + Duration::from_secs(15);
        loop {
            let msg = tokio::time::timeout_at(deadline, channel.wait())
                .await
                .unwrap_or_else(|_| panic!("plazo agotado; visto hasta ahora: {seen:?}"));
            let Some(msg) = msg else {
                panic!("canal cerrado sin cumplirse el predicado; visto: {seen:?}");
            };
            let bytes = match msg {
                ChannelMsg::Data { data } => data.to_vec(),
                ChannelMsg::ExtendedData { data, .. } => data.to_vec(),
                _ => continue,
            };
            let mut matched = false;
            for ev in control.feed(&bytes) {
                for update in manager.apply(ev) {
                    if pred(&update) {
                        matched = true;
                    }
                    seen.push(update);
                }
            }
            if matched {
                return seen;
            }
        }
    }

    /// **Integración (F7.3 parcial)**: el stack completo de la Fase 1 del modo
    /// control —`tmux/protocol` + `tmux/client` + `tmux/layout` +
    /// `tmux/manager`— contra un **tmux real** hablando por un canal `exec`
    /// de un **sshd real**: arranque de `tmux -C new-session`, `split-window`
    /// con respuesta correlada y `%layout-change` parseado, `send-keys` cuyo
    /// `%output` (desescapado) llega a la sesión lógica de SU pane, y
    /// `kill-server` → `%exit` → el cliente se cierra y prohíbe escribir.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd, ssh-keygen y tmux; se corre con --ignored"]
    #[tokio::test]
    async fn tmux_control_mode_real_sobre_ssh() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;
        use crate::tmux::client::{ControlClient, SendError, ShutdownReason};
        use crate::tmux::manager::{ModelUpdate, TmuxManager};

        if std::process::Command::new("tmux").arg("-V").output().is_err() {
            eprintln!("tmux no disponible; test omitido");
            return;
        }
        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);

        let handle = connect_and_auth(&server).await;

        // Socket propio (-L) y config vacía (-f /dev/null): el servidor tmux
        // del test jamás toca el del usuario.
        let socket = format!("rustty-it-{}", uuid::Uuid::new_v4());
        let _tmux_guard = TmuxServerGuard(socket.clone());
        let mut channel = handle.channel_open_session().await.expect("abrir canal");
        let attach = format!("tmux -C -f /dev/null -L {socket} new-session -A -s rustty_it");
        channel.exec(true, attach.as_str()).await.expect("exec tmux -C");

        let mut control = ControlClient::new();
        let mut manager = TmuxManager::new("it");

        // 1. Arranque: la sesión se anuncia con su nombre.
        pump_updates(&mut channel, &mut control, &mut manager, |up| {
            matches!(up, ModelUpdate::SessionChanged { name, .. } if name == "rustty_it")
        })
        .await;

        // 2. split-window -h: respuesta correlada a NUESTRO tag (pese al
        // saludo con flags 0) y %layout-change real parseado a dos panes.
        let (tag, bytes) = control.send_command("split-window -h", 0).expect("split");
        channel.data(&bytes[..]).await.expect("escribir split");
        let mut command_ok = false;
        let mut added_panes = Vec::new();
        pump_updates(&mut channel, &mut control, &mut manager, |up| {
            match up {
                ModelUpdate::CommandDone { tag: t, success, .. } if *t == tag => {
                    assert!(success, "split-window falló: {up:?}");
                    command_ok = true;
                }
                ModelUpdate::LayoutChanged { added, .. } if added.len() == 2 => {
                    added_panes = added.clone();
                }
                _ => {}
            }
            command_ok && !added_panes.is_empty()
        })
        .await;
        assert_eq!(
            added_panes[0].logical_id,
            format!("it-p{}", added_panes[0].pane),
            "id lógico determinista"
        );

        // 3. send-keys a la PRIMERA pane: su %output llega a su sesión lógica
        // (comillas simples: tmux no debe expandir el $((…)), eso lo hace el
        // shell de la pane al recibir Enter).
        let objetivo = added_panes[0].clone();
        let keys = format!(
            "send-keys -t %{} 'echo hola-$((6*7))' Enter",
            objetivo.pane
        );
        let (_tag, bytes) = control.send_command(&keys, 0).expect("send-keys");
        channel.data(&bytes[..]).await.expect("escribir send-keys");
        let mut salida = Vec::new();
        pump_updates(&mut channel, &mut control, &mut manager, |up| {
            if let ModelUpdate::Output { pane, bytes } = up {
                if pane.logical_id == objetivo.logical_id {
                    salida.extend_from_slice(bytes);
                }
            }
            String::from_utf8_lossy(&salida).contains("hola-42")
        })
        .await;

        // 4. kill-server → %exit → cliente cerrado: escribir queda prohibido.
        let (_tag, bytes) = control.send_command("kill-server", 0).expect("kill-server");
        channel.data(&bytes[..]).await.expect("escribir kill-server");
        let updates = pump_updates(&mut channel, &mut control, &mut manager, |up| {
            matches!(
                up,
                ModelUpdate::Ended {
                    reason: ShutdownReason::Exit(_)
                }
            )
        })
        .await;
        assert!(control.is_closed(), "tras %exit el cliente queda cerrado: {updates:?}");
        assert_eq!(control.send_command("ls", 0), Err(SendError::Closed));
    }

    /// El log de sesión guarda salida del terminal: debe nacer privado (0600) y
    /// no heredar un `umask` permisivo. Y si ya existía con permisos laxos (log
    /// creado por una versión anterior), abrirlo lo endurece.
    #[cfg(unix)]
    #[tokio::test]
    async fn el_log_de_sesion_se_crea_y_endurece_a_0600() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("rustty-log-test-{}", uuid::Uuid::new_v4()));
        let path = dir.join("sesion.log");

        // 1. Creación: 0600 aunque el umask del proceso sea permisivo.
        let file = open_session_log(&path).await.expect("crea el log");
        drop(file);
        let mode = std::fs::metadata(&path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600, "log recién creado con modo {mode:o}");

        // 2. Log heredado con permisos laxos: al abrirlo se corrige.
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();
        let file = open_session_log(&path).await.expect("reabre el log");
        drop(file);
        let mode = std::fs::metadata(&path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600, "log reabierto con modo {mode:o}");

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Parser de entrada de red NO confiable: CONNECT válido con destino por
    /// nombre de dominio. El cliente recibe el `[5,0]` del método, pero NO la
    /// respuesta al CONNECT: esa llega solo cuando el canal se abre (aquí, lo
    /// simula el test al escribirla tras parsear) y hasta entonces el cliente
    /// no oye nada.
    #[tokio::test]
    async fn read_socks5_target_parsea_connect_valido() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let client = tokio::spawn(async move {
            let mut c = TcpStream::connect(addr).await.unwrap();
            // Greeting: VER=5, NMETHODS=1, métodos=[no-auth]
            c.write_all(&[5, 1, 0]).await.unwrap();
            let mut resp = [0u8; 2];
            c.read_exact(&mut resp).await.unwrap();
            assert_eq!(resp, [5, 0]);
            // Request: VER=5, CMD=CONNECT, RSV, ATYP=dominio, len, host, puerto
            let mut req = vec![5u8, 1, 0, 3, 11];
            req.extend_from_slice(b"example.com");
            req.extend_from_slice(&443u16.to_be_bytes());
            c.write_all(&req).await.unwrap();
            // Nada de «conectado» por adelantado: el canal aún no está abierto.
            let mut ok = [0u8; 10];
            assert!(
                tokio::time::timeout(Duration::from_millis(300), c.read_exact(&mut ok))
                    .await
                    .is_err(),
                "el cliente recibió una respuesta al CONNECT antes de abrirse el canal"
            );
            c.read_exact(&mut ok).await.unwrap();
            assert_eq!(ok, socks5_reply(SOCKS5_SUCCEEDED));
        });
        let (stream, _) = listener.accept().await.unwrap();
        let (mut stream, host, port) = read_socks5_target(stream).await.unwrap();
        assert_eq!(host, "example.com");
        assert_eq!(port, 443);
        // «Canal abierto»: ahora sí se contesta.
        tokio::time::sleep(Duration::from_millis(500)).await;
        stream.write_all(&socks5_reply(SOCKS5_SUCCEEDED)).await.unwrap();
        client.await.unwrap();
    }

    /// Si el canal no se abre, el cliente SOCKS recibe el código del motivo
    /// (aquí «connection refused») y el socket se cierra, en vez de un cierre
    /// mudo tras un «conectado» que era mentira.
    #[tokio::test]
    async fn un_canal_que_no_abre_se_explica_al_cliente_socks() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let client = tokio::spawn(async move {
            let mut c = TcpStream::connect(addr).await.unwrap();
            c.write_all(&[5, 1, 0]).await.unwrap();
            let mut resp = [0u8; 2];
            c.read_exact(&mut resp).await.unwrap();
            c.write_all(&[5, 1, 0, 1, 10, 0, 0, 1, 0, 80]).await.unwrap();
            let mut reply = [0u8; 10];
            c.read_exact(&mut reply).await.unwrap();
            assert_eq!(reply, socks5_reply(SOCKS5_CONNECTION_REFUSED));
            // Tras el rechazo, el servidor cierra.
            let mut rest = [0u8; 1];
            assert_eq!(c.read(&mut rest).await.unwrap(), 0);
        });
        let (stream, _) = listener.accept().await.unwrap();
        let (stream, host, port) = read_socks5_target(stream).await.unwrap();
        assert_eq!((host.as_str(), port), ("10.0.0.1", 80));
        let failure = TunnelOpenError::Ssh(russh::Error::ChannelOpenFailure(
            ChannelOpenFailure::ConnectFailed,
        ));
        socks5_reject(stream, socks5_failure_code(&failure));
        tokio::time::timeout(Duration::from_secs(5), client)
            .await
            .expect("el cliente debe recibir el rechazo")
            .unwrap();
    }

    /// Mapa de motivos del servidor SSH a códigos SOCKS5: puerto cerrado →
    /// «connection refused», prohibido por el servidor → «not allowed», sin
    /// respuesta en plazo → «host unreachable», el resto → fallo general.
    #[test]
    fn el_codigo_socks_describe_por_que_no_abrio_el_canal() {
        let ssh = |reason| TunnelOpenError::Ssh(russh::Error::ChannelOpenFailure(reason));
        assert_eq!(
            socks5_failure_code(&ssh(ChannelOpenFailure::ConnectFailed)),
            SOCKS5_CONNECTION_REFUSED
        );
        assert_eq!(
            socks5_failure_code(&ssh(ChannelOpenFailure::AdministrativelyProhibited)),
            SOCKS5_NOT_ALLOWED
        );
        assert_eq!(
            socks5_failure_code(&ssh(ChannelOpenFailure::ResourceShortage)),
            SOCKS5_GENERAL_FAILURE
        );
        assert_eq!(
            socks5_failure_code(&ssh(ChannelOpenFailure::UnknownChannelType)),
            SOCKS5_GENERAL_FAILURE
        );
        assert_eq!(
            socks5_failure_code(&TunnelOpenError::Timeout),
            SOCKS5_HOST_UNREACHABLE
        );
        assert_eq!(
            socks5_failure_code(&TunnelOpenError::Ssh(russh::Error::Disconnect)),
            SOCKS5_GENERAL_FAILURE
        );
        assert_eq!(socks5_reply(SOCKS5_SUCCEEDED), [5, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
    }

    /// Reconectar con el MISMO id de sesión reemplaza al worker anterior: se le
    /// manda desconectar y queda marcado como reemplazado (así no anuncia su
    /// cierre con el id del nuevo), y los comandos siguientes van al nuevo.
    /// Si el id era de una shell hija, se cierra solo esa shell, no su
    /// conexión.
    #[test]
    fn reconectar_con_el_mismo_id_reemplaza_al_worker_anterior() {
        let manager = SshManager::new();
        let (tx_a, mut rx_a) = mpsc::unbounded_channel();
        let flag_a = Arc::new(AtomicBool::new(false));
        manager.register("s".to_string(), SessionHandle::root(tx_a, flag_a.clone()));
        let (tx_b, mut rx_b) = mpsc::unbounded_channel();
        let flag_b = Arc::new(AtomicBool::new(false));
        manager.register("s".to_string(), SessionHandle::root(tx_b, flag_b.clone()));

        assert!(flag_a.load(Ordering::SeqCst), "el worker viejo debe quedar marcado");
        assert!(!flag_b.load(Ordering::SeqCst));
        assert!(matches!(rx_a.try_recv(), Ok(SessionCommand::Disconnect)));
        assert!(manager.send_input("s", b"x".to_vec()).is_ok());
        assert!(matches!(rx_b.try_recv(), Ok(SessionCommand::Input { .. })));
        assert!(rx_a.try_recv().is_err(), "nada más para el worker viejo");

        let (tx_h, mut rx_h) = mpsc::unbounded_channel();
        manager.register("h".to_string(), SessionHandle::child(tx_h, "h".to_string()));
        let (tx_n, _rx_n) = mpsc::unbounded_channel();
        manager.register(
            "h".to_string(),
            SessionHandle::root(tx_n, Arc::new(AtomicBool::new(false))),
        );
        assert!(matches!(
            rx_h.try_recv(),
            Ok(SessionCommand::CloseShell { shell_id }) if shell_id == "h"
        ));
        assert_eq!(manager.session_count(), 2);
    }

    /// Versión distinta de SOCKS5 y comandos que no son CONNECT deben
    /// rechazarse (el segundo con reply 0x07 «command not supported»).
    #[tokio::test]
    async fn read_socks5_target_rechaza_version_y_comando_invalidos() {
        // Versión 4: error inmediato, sin respuesta.
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let client = tokio::spawn(async move {
            let mut c = TcpStream::connect(addr).await.unwrap();
            c.write_all(&[4, 1, 0]).await.unwrap();
        });
        let (stream, _) = listener.accept().await.unwrap();
        assert!(read_socks5_target(stream).await.is_err());
        client.await.unwrap();

        // Comando BIND (2): reply 0x07 y error.
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let client = tokio::spawn(async move {
            let mut c = TcpStream::connect(addr).await.unwrap();
            c.write_all(&[5, 1, 0]).await.unwrap();
            let mut resp = [0u8; 2];
            c.read_exact(&mut resp).await.unwrap();
            c.write_all(&[5, 2, 0, 1, 127, 0, 0, 1, 0, 80])
                .await
                .unwrap();
            let mut reply = [0u8; 10];
            c.read_exact(&mut reply).await.unwrap();
            assert_eq!(reply[1], 0x07);
        });
        let (stream, _) = listener.accept().await.unwrap();
        assert!(read_socks5_target(stream).await.is_err());
        client.await.unwrap();
    }

    #[test]
    fn parse_jump_spec_basico_y_puerto() {
        assert_eq!(
            parse_jump_spec("host", "yo"),
            ("yo".into(), "host".into(), 22)
        );
        assert_eq!(
            parse_jump_spec("admin@host:2222", "yo"),
            ("admin".into(), "host".into(), 2222)
        );
    }

    #[test]
    fn parse_jump_spec_ipv6() {
        // IPv6 desnuda sin puerto: no debe partirse por el último `:`.
        assert_eq!(
            parse_jump_spec("fe80::1", "yo"),
            ("yo".into(), "fe80::1".into(), 22)
        );
        // IPv6 entre corchetes con y sin puerto.
        assert_eq!(
            parse_jump_spec("[::1]:2222", "yo"),
            ("yo".into(), "::1".into(), 2222)
        );
        assert_eq!(
            parse_jump_spec("user@[fe80::1]", "yo"),
            ("user".into(), "fe80::1".into(), 22)
        );
    }

    fn has_cipher(p: &Preferred, name: &str) -> bool {
        p.cipher.iter().any(|c| c.as_ref() == name)
    }
    fn has_kex(p: &Preferred, name: &str) -> bool {
        p.kex.iter().any(|k| k.as_ref() == name)
    }
    fn has_mac(p: &Preferred, name: &str) -> bool {
        p.mac.iter().any(|m| m.as_ref() == name)
    }
    fn has_key(p: &Preferred, name: &str) -> bool {
        p.key.iter().any(|k| k.as_str() == name)
    }

    fn present(p: &Preferred, category: &str, id: &str) -> bool {
        match category {
            "cipher" => has_cipher(p, id),
            "kex" => has_kex(p, id),
            "mac" => has_mac(p, id),
            "hostkey" => has_key(p, id),
            _ => false,
        }
    }

    #[test]
    fn legacy_preferred_none_includes_whole_catalog() {
        let p = legacy_preferred(None);
        for entry in legacy_catalog() {
            assert!(
                present(&p, entry.category, entry.id),
                "legacy_preferred(None) debería incluir {} ({})",
                entry.id,
                entry.category
            );
        }
    }

    #[test]
    fn legacy_preferred_some_filters_to_selection() {
        let sel = vec!["hmac-sha1".to_string()];
        let p = legacy_preferred(Some(&sel));

        // El único legacy seleccionado está presente.
        assert!(has_mac(&p, "hmac-sha1"));

        // Ningún otro extra legacy del catálogo se añade.
        for entry in legacy_catalog() {
            if entry.id == "hmac-sha1" {
                continue;
            }
            assert!(
                !present(&p, entry.category, entry.id),
                "selección parcial no debería añadir {} ({})",
                entry.id,
                entry.category
            );
        }

        // Los algoritmos modernos del default se conservan.
        let def = Preferred::default();
        assert!(p.cipher.len() >= def.cipher.len());
        assert!(p.kex.len() >= def.kex.len());
    }

    #[test]
    fn legacy_catalog_info_matches_catalog() {
        let info = legacy_catalog_info();
        let catalog = legacy_catalog();
        assert_eq!(info.len(), catalog.len());
        // El contenido (id, categoría) debe corresponderse uno a uno con el
        // catálogo real: es lo que la UI muestra como negociable.
        for (pair, entry) in info.iter().zip(catalog.iter()) {
            assert_eq!(pair.0, entry.id);
            assert_eq!(pair.1, entry.category);
        }
        // Ids únicos: un duplicado rompería el filtrado por nombre wire.
        let mut ids: Vec<_> = info.iter().map(|(id, _)| id.clone()).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), info.len());
    }

    /// Integración F7.3 (Fase 2): el `ControlBridge` — la pieza que consume el
    /// worker en producción — contra un tmux real por un canal exec de un sshd
    /// real, arrancado con el MISMO comando que produce `mux::control_command`
    /// (con socket y config aislados). Cubre: arranque → ventana+layout con
    /// ids deterministas, split correlado, teclado por `cmd_send_keys` (hex)
    /// cuya salida vuelve como `PaneOutput` de SU pane, captura de scrollback
    /// por `cmd_capture_pane`, y muerte del servidor → `Ended` + puente
    /// cerrado que rechaza escribir.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd, ssh-keygen y tmux; se corre con --ignored"]
    #[tokio::test]
    async fn tmux_control_bridge_sobre_ssh_real() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;
        use crate::tmux::bridge::{
            boot_notifications, cmd_boot_windows, cmd_capture_pane, cmd_send_keys, cmd_split_pane,
            BridgeOut, ControlBridge,
        };
        use crate::tmux::client::SendError;

        if std::process::Command::new("tmux").arg("-V").output().is_err() {
            eprintln!("tmux no disponible; test omitido");
            return;
        }
        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);
        let handle = connect_and_auth(&server).await;

        let socket = format!("rustty-it-{}", uuid::Uuid::new_v4());
        let _tmux_guard = TmuxServerGuard(socket.clone());
        let mut channel = handle.channel_open_session().await.expect("abrir canal");
        // El comando de producción, con el aislamiento del test delante.
        let control_cmd = crate::mux::control_command("rustty bridge");
        assert_eq!(control_cmd, "exec tmux -C new-session -A -s rustty-bridge");
        let cmd = control_cmd.replace("tmux -C", &format!("tmux -C -f /dev/null -L {socket}"));
        channel.exec(true, cmd.as_str()).await.expect("exec tmux -C");

        let mut bridge = ControlBridge::new("ssh-it");

        /// Bombea el canal por el puente hasta que el predicado acepte una salida.
        async fn pump_bridge(
            channel: &mut russh::Channel<client::Msg>,
            bridge: &mut ControlBridge,
            mut pred: impl FnMut(&BridgeOut) -> bool,
        ) -> Vec<BridgeOut> {
            let deadline = tokio::time::Instant::now() + Duration::from_secs(15);
            let mut seen = Vec::new();
            loop {
                let msg = tokio::time::timeout_at(deadline, channel.wait())
                    .await
                    .unwrap_or_else(|_| panic!("plazo agotado esperando salidas; visto: {seen:?}"));
                let Some(msg) = msg else {
                    panic!("canal cerrado esperando salidas; visto: {seen:?}");
                };
                let bytes = match msg {
                    ChannelMsg::Data { data } => data.to_vec(),
                    ChannelMsg::ExtendedData { data, .. } => data.to_vec(),
                    _ => continue,
                };
                let outs = bridge.feed(&bytes);
                let hit = outs.iter().any(&mut pred);
                seen.extend(outs);
                if hit {
                    return seen;
                }
            }
        }

        // Arranque como el worker: tmux no garantiza anunciar la ventana (al
        // reengancharse nunca lo hace y, desde la 3.8, tampoco en una sesión
        // nueva sin PTY) ni emite su layout salvo ante un cambio. Se declara
        // el tamaño del cliente y se piden ventanas, layouts y nombres, cuya
        // respuesta se reinyecta en el puente.
        let (_tag, bytes) = bridge
            .command(&crate::tmux::bridge::cmd_set_client_size(120, 40), 0)
            .expect("client size");
        channel.data(&bytes[..]).await.expect("escribir client size");
        let (boot_tag, bytes) = bridge.command(&cmd_boot_windows(), 0).expect("list-windows");
        channel.data(&bytes[..]).await.expect("escribir list-windows");
        let mut boot = pump_bridge(&mut channel, &mut bridge, |o| {
            matches!(o, BridgeOut::CommandDone { tag, .. } if *tag == boot_tag)
        })
        .await;
        let windows = boot
            .iter()
            .find_map(|o| match o {
                BridgeOut::CommandDone { tag, success: true, output } if *tag == boot_tag => {
                    Some(output.clone())
                }
                _ => None,
            })
            .expect("respuesta del list-windows del arranque");
        boot.extend(bridge.feed(boot_notifications(&windows).as_bytes()));
        assert!(
            boot.iter().any(|o| matches!(o, BridgeOut::WindowUpsert(w) if w.window == 0 && w.name.is_some())),
            "la ventana llega con su nombre: {boot:?}"
        );
        let first_pane = boot
            .iter()
            .find_map(|o| match o {
                BridgeOut::Layout(l) => l.added.first().cloned(),
                _ => None,
            })
            .expect("pane del arranque");
        assert_eq!(
            first_pane.logical_id,
            format!("ssh-it-p{}", first_pane.pane),
            "id lógico determinista"
        );

        // Split correlado: CommandDone con éxito + layout de dos panes.
        let (split_tag, bytes) = bridge.command(&cmd_split_pane(first_pane.pane, true), 0).expect("split");
        channel.data(&bytes[..]).await.expect("escribir split");
        let seen = pump_bridge(&mut channel, &mut bridge, |o| {
            matches!(o, BridgeOut::Layout(l) if l.layout.children.as_ref().is_some_and(|c| c.len() == 2))
        })
        .await;
        assert!(
            seen.iter().any(|o| matches!(o, BridgeOut::CommandDone { tag, success: true, .. } if *tag == split_tag)),
            "falta el CommandDone del split: {seen:?}"
        );

        // Teclado por la vía de producción (`send-keys -H` compuesto): la
        // salida vuelve como PaneOutput de ESA pane.
        let keys = cmd_send_keys(first_pane.pane, b"echo hola-$((6*7))\r");
        let (_tag, bytes) = bridge.command(&keys, 0).expect("send-keys");
        channel.data(&bytes[..]).await.expect("escribir teclas");
        let mut acc = String::new();
        pump_bridge(&mut channel, &mut bridge, |o| {
            if let BridgeOut::PaneOutput { pane, bytes } = o {
                if pane.logical_id == first_pane.logical_id {
                    acc.push_str(&String::from_utf8_lossy(bytes));
                }
            }
            acc.contains("hola-42")
        })
        .await;

        // Captura del scrollback (F5.1): el eco del comando está en el volcado.
        let (cap_tag, bytes) = bridge.command(&cmd_capture_pane(first_pane.pane, 200), 0).expect("capture");
        channel.data(&bytes[..]).await.expect("escribir capture");
        let seen = pump_bridge(&mut channel, &mut bridge, |o| {
            matches!(o, BridgeOut::CommandDone { tag, .. } if *tag == cap_tag)
        })
        .await;
        let capture = seen
            .iter()
            .find_map(|o| match o {
                BridgeOut::CommandDone { tag, success: true, output } if *tag == cap_tag => Some(output.clone()),
                _ => None,
            })
            .expect("salida de capture-pane");
        assert!(capture.contains("hola-42"), "la captura trae el scrollback: {capture:?}");

        // Muerte del servidor: Ended + puente cerrado para siempre.
        let (_tag, bytes) = bridge.command("kill-server", 0).expect("kill-server");
        channel.data(&bytes[..]).await.expect("escribir kill");
        pump_bridge(&mut channel, &mut bridge, |o| matches!(o, BridgeOut::Ended(_))).await;
        assert!(bridge.is_closed());
        assert_eq!(bridge.command("ls", 0), Err(SendError::Closed));
    }

    /// **Integración**: por qué el bucle de sesión descarta la entrada de la
    /// raíz en modo control. Un byte crudo en el canal de `tmux -C` no es
    /// teclado: una línea vacía (un Intro en blanco de un pegado, Ctrl+J) basta
    /// para que tmux cierre el modo control, y la conexión entera se daría por
    /// terminada.
    #[cfg(target_os = "linux")]
    #[ignore = "necesita sshd, ssh-keygen y tmux; se corre con --ignored"]
    #[tokio::test]
    async fn tmux_control_una_linea_cruda_en_la_raiz_cierra_el_modo_control() {
        let _guard = SSH_IT_LOCK.lock().await;
        use crate::ssh_fixture;
        use crate::tmux::bridge::{cmd_boot_windows, BridgeOut, ControlBridge};

        if std::process::Command::new("tmux").arg("-V").output().is_err() {
            eprintln!("tmux no disponible; test omitido");
            return;
        }
        let Some(server) = ssh_fixture::start().expect("arrancar sshd") else {
            eprintln!("sshd/ssh-keygen no disponibles; test omitido");
            return;
        };
        host_keys::set_strict_first_connect(false);
        let handle = connect_and_auth(&server).await;

        let socket = format!("rustty-it-{}", uuid::Uuid::new_v4());
        let _tmux_guard = TmuxServerGuard(socket.clone());
        let mut channel = handle.channel_open_session().await.expect("abrir canal");
        let cmd = crate::mux::control_command("rustty raiz")
            .replace("tmux -C", &format!("tmux -C -f /dev/null -L {socket}"));
        channel.exec(true, cmd.as_str()).await.expect("exec tmux -C");
        let mut bridge = ControlBridge::new("ssh-it-raiz");

        async fn wait_for(
            channel: &mut russh::Channel<client::Msg>,
            bridge: &mut ControlBridge,
            pred: impl Fn(&BridgeOut) -> bool,
        ) {
            let deadline = tokio::time::Instant::now() + Duration::from_secs(15);
            loop {
                let msg = tokio::time::timeout_at(deadline, channel.wait())
                    .await
                    .expect("plazo agotado esperando al puente");
                let Some(ChannelMsg::Data { data }) = msg else {
                    assert!(msg.is_some(), "canal cerrado antes de tiempo");
                    continue;
                };
                if bridge.feed(&data).iter().any(&pred) {
                    return;
                }
            }
        }

        // Modo control en marcha: un comando del puente obtiene su respuesta.
        let (boot_tag, bytes) = bridge.command(&cmd_boot_windows(), 0).expect("list-windows");
        channel.data(&bytes[..]).await.expect("escribir list-windows");
        wait_for(&mut channel, &mut bridge, |o| {
            matches!(o, BridgeOut::CommandDone { tag, .. } if *tag == boot_tag)
        })
        .await;

        // Lo que haría `channel.data` con un Intro en blanco dirigido a la raíz.
        channel.data(&b"\n"[..]).await.expect("escribir crudo");
        wait_for(&mut channel, &mut bridge, |o| matches!(o, BridgeOut::Ended(_))).await;
        assert!(bridge.is_closed());
    }

    // ─── Escritor desacoplado: un pegado que el servidor no lee ───────────

    /// Conecta al servidor en proceso fijando su huella (sin tocar ningún
    /// `known_hosts`) y autentica por contraseña, por el mismo camino que una
    /// sesión real.
    async fn connect_shell_server(
        server: &crate::shell_fixture::ShellServer,
    ) -> client::Handle<host_keys::KnownHostsClient> {
        let (mut handler, failure) =
            host_keys::client("127.0.0.1".to_string(), server.port, false, false);
        handler.expect_fingerprint(Some(server.fingerprint.clone()));
        let addr = format!("127.0.0.1:{}", server.port);
        let mut handle = russh_connect_addr(Arc::new(client::Config::default()), &addr, handler)
            .await
            .unwrap_or_else(|e| panic!("no conectó: {e}. {:?}", host_keys::take_failure(&failure)));
        let auth = authenticate_handle(
            &mut handle,
            &AuthType::Password,
            "ana",
            "127.0.0.1",
            Some(&crate::shell_fixture::PASSWORD.to_string()),
            None,
            None,
        )
        .await
        .expect("autenticación");
        assert!(matches!(auth, AuthResult::Success), "auth: {auth:?}");
        handle
    }

    /// Canal binario de salida que vuelca en un receptor local.
    fn capture_channel() -> (Channel<Response>, mpsc::UnboundedReceiver<Vec<u8>>) {
        let (tx, rx) = mpsc::unbounded_channel::<Vec<u8>>();
        let on_data: Channel<Response> = Channel::new(move |body| {
            if let tauri::ipc::InvokeResponseBody::Raw(bytes) = body {
                let _ = tx.send(bytes);
            }
            Ok(())
        });
        (on_data, rx)
    }

    /// Shell con PTY sobre el handle, como hace `open_extra_shell_channel`.
    async fn open_shell_channel(
        handle: &client::Handle<host_keys::KnownHostsClient>,
    ) -> russh::Channel<client::Msg> {
        let channel = handle.channel_open_session().await.expect("abrir canal");
        channel
            .request_pty(true, "xterm", 80, 24, 0, 0, &[])
            .await
            .expect("pty");
        channel.request_shell(true).await.expect("shell");
        channel
    }

    /// Lee del receptor hasta sumar `expected` bytes (o agotar el plazo).
    async fn drain_until(rx: &mut mpsc::UnboundedReceiver<Vec<u8>>, expected: usize) -> usize {
        let mut got = 0usize;
        let lectura = async {
            while got < expected {
                let Some(bytes) = rx.recv().await else { break };
                got += bytes.len();
            }
        };
        let _ = tokio::time::timeout(Duration::from_secs(20), lectura).await;
        got
    }

    /// **Regresión del bloqueo de la conexión entera.** El servidor anuncia una
    /// ventana de cero bytes (no lee: como un proceso remoto que no consume su
    /// stdin con la ventana llena) y a la vez vuelca 300 mensajes de salida,
    /// más que el buffer de 100 por canal del cliente russh. Con la escritura
    /// del pegado dentro del `select!` del lector, el bucle se quedaba parado en
    /// `data` para siempre, el buffer se llenaba y la tarea de sesión de russh
    /// se bloqueaba al entregar el mensaje 101: la salida nunca llegaba. Con el
    /// escritor desacoplado la salida llega entera y cerrar la shell no espera
    /// a un servidor que no lee.
    #[tokio::test]
    async fn un_pegado_que_el_servidor_no_lee_no_bloquea_la_salida_de_la_shell() {
        use crate::shell_fixture::{ShellServer, ShellServerOptions};
        let opts = ShellServerOptions::never_reads(Some((300, 16 * 1024)));
        let server = ShellServer::start(opts).await;
        let handle = connect_shell_server(&server).await;
        let channel = open_shell_channel(&handle).await;
        let (on_data, mut data_rx) = capture_channel();
        let (shell_tx, shell_rx) = mpsc::unbounded_channel();
        let (cmd_tx, mut cmd_rx) = mpsc::unbounded_channel::<SessionCommand>();
        // El pegado va por delante: 64 KiB que el servidor jamás absorberá.
        shell_tx
            .send(ShellMsg::Input(vec![b'p'; 64 * 1024]))
            .unwrap();
        let task = tokio::spawn(run_extra_shell(
            channel,
            "hija".to_string(),
            on_data,
            shell_rx,
            cmd_tx,
        ));

        let expected = opts.burst_len();
        let got = drain_until(&mut data_rx, expected).await;
        assert_eq!(got, expected, "la salida se atascó: {got} de {expected} bytes");
        assert!(
            server.received().is_empty(),
            "con ventana cero el servidor no debía recibir nada"
        );

        // Cerrar no espera al servidor: la tarea escritora se aborta y la hija
        // avisa al worker como siempre.
        shell_tx.send(ShellMsg::Close).unwrap();
        tokio::time::timeout(Duration::from_secs(5), task)
            .await
            .expect("la shell debe cerrar aunque el servidor no lea")
            .unwrap();
        assert!(matches!(
            cmd_rx.try_recv(),
            Ok(SessionCommand::ShellClosed { shell_id }) if shell_id == "hija"
        ));
    }

    /// Invariante del escritor: una sola cola por canal. Cientos de entradas
    /// encoladas de golpe, con una ráfaga de salida masiva a la vez, llegan al
    /// servidor enteras y en el orden en que se encolaron, y la salida llega
    /// entera al terminal.
    #[tokio::test]
    async fn la_entrada_de_la_shell_llega_entera_y_en_orden_con_salida_masiva_a_la_vez() {
        use crate::shell_fixture::{ShellServer, ShellServerOptions};
        let opts = ShellServerOptions::reads(Some((200, 16 * 1024)));
        let server = ShellServer::start(opts).await;
        let handle = connect_shell_server(&server).await;
        let channel = open_shell_channel(&handle).await;
        let (on_data, mut data_rx) = capture_channel();
        let (shell_tx, shell_rx) = mpsc::unbounded_channel();
        let (cmd_tx, _cmd_rx) = mpsc::unbounded_channel::<SessionCommand>();
        let task = tokio::spawn(run_extra_shell(
            channel,
            "hija".to_string(),
            on_data,
            shell_rx,
            cmd_tx,
        ));

        let mut expected_in = Vec::new();
        for i in 0..400u32 {
            let chunk = format!("{i:06}|").repeat(512).into_bytes();
            expected_in.extend_from_slice(&chunk);
            shell_tx.send(ShellMsg::Input(chunk)).unwrap();
        }
        let espera = async {
            while server.received().len() < expected_in.len() {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        };
        tokio::time::timeout(Duration::from_secs(20), espera)
            .await
            .unwrap_or_else(|_| {
                panic!(
                    "el servidor recibió {} de {} bytes",
                    server.received().len(),
                    expected_in.len()
                )
            });
        assert!(server.received() == expected_in, "la entrada llegó desordenada o alterada");

        let expected_out = opts.burst_len();
        let got = drain_until(&mut data_rx, expected_out).await;
        assert_eq!(got, expected_out, "salida perdida durante el pegado");

        shell_tx.send(ShellMsg::Close).unwrap();
        tokio::time::timeout(Duration::from_secs(5), task)
            .await
            .expect("cierre limpio")
            .unwrap();
    }

    /// Un cambio de tamaño no espera ventana: llega al servidor aunque un
    /// pegado que el servidor no lee siga esperándola (por la cola de datos
    /// se quedaría detrás de él). Y de varios seguidos llega el último.
    #[tokio::test]
    async fn un_cambio_de_tamano_no_espera_detras_de_un_pegado_sin_leer() {
        use crate::shell_fixture::{ShellServer, ShellServerOptions};
        let server = ShellServer::start(ShellServerOptions::never_reads(None)).await;
        let handle = connect_shell_server(&server).await;
        let channel = open_shell_channel(&handle).await;
        let (on_data, _data_rx) = capture_channel();
        let (shell_tx, shell_rx) = mpsc::unbounded_channel();
        let (cmd_tx, _cmd_rx) = mpsc::unbounded_channel::<SessionCommand>();
        shell_tx
            .send(ShellMsg::Input(vec![b'p'; 64 * 1024]))
            .unwrap();
        let task = tokio::spawn(run_extra_shell(
            channel,
            "hija".to_string(),
            on_data,
            shell_rx,
            cmd_tx,
        ));
        for cols in [100, 110, 120] {
            shell_tx.send(ShellMsg::Resize { cols, rows: 40 }).unwrap();
        }
        let llega = async {
            while server.window_changes().last() != Some(&(120, 40)) {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        };
        tokio::time::timeout(Duration::from_secs(5), llega)
            .await
            .unwrap_or_else(|_| panic!("el tamaño no llegó: {:?}", server.window_changes()));
        assert!(server.received().is_empty(), "el pegado no debía salir");
        shell_tx.send(ShellMsg::Close).unwrap();
        tokio::time::timeout(Duration::from_secs(5), task)
            .await
            .expect("cierre")
            .unwrap();
    }

    /// Shell hija sobre una conexión cuya cola de salida está llena y nadie
    /// vacía: es lo que ve cuando russh deja de vaciar esa cola común (ver
    /// `crate::channel_pump`). Para provocarlo, otro canal de la conexión
    /// recibe más de 100 mensajes que no se leen (la tarea de sesión se queda
    /// esperando para entregarlos) y se le encolan envíos hasta que no cabe
    /// ninguno más. Devuelve lo que hay que mantener vivo, el buzón de la
    /// shell, su tarea y el receptor de avisos al worker.
    async fn shell_with_stalled_outbound() -> (
        impl Sized,
        mpsc::UnboundedSender<ShellMsg>,
        JoinHandle<()>,
        mpsc::UnboundedReceiver<SessionCommand>,
    ) {
        use crate::shell_fixture::{ShellServer, ShellServerOptions};
        let opts = ShellServerOptions::reads(Some((150, 1024)));
        let server = ShellServer::start(opts).await;
        let handle = connect_shell_server(&server).await;
        let channel = open_shell_channel(&handle).await;
        let (on_data, mut data_rx) = capture_channel();
        let (shell_tx, shell_rx) = mpsc::unbounded_channel();
        let (cmd_tx, cmd_rx) = mpsc::unbounded_channel::<SessionCommand>();
        let task = tokio::spawn(run_extra_shell(
            channel,
            "hija".to_string(),
            on_data,
            shell_rx,
            cmd_tx,
        ));
        // La ráfaga de la shell, entera antes de parar la conexión.
        assert_eq!(
            drain_until(&mut data_rx, opts.burst_len()).await,
            opts.burst_len()
        );

        // Canal que no se lee: su ráfaga para la tarea de sesión.
        let (stalled_read, stalled_write) = handle
            .channel_open_direct_tcpip("127.0.0.1", 80, "127.0.0.1", 40000)
            .await
            .expect("direct-tcpip")
            .split();
        let queued = Arc::new(AtomicU32::new(0));
        let counter = queued.clone();
        let filler = tokio::spawn(async move {
            while stalled_write.data(&b"x"[..]).await.is_ok() {
                counter.fetch_add(1, Ordering::SeqCst);
            }
        });
        // Llena cuando el contador deja de avanzar (la tarea de sesión se
        // para en cuanto el canal sin leer recibe su mensaje 101).
        let llena = async {
            let mut last = u32::MAX;
            loop {
                tokio::time::sleep(Duration::from_millis(300)).await;
                let now = queued.load(Ordering::SeqCst);
                if now == last {
                    break;
                }
                last = now;
            }
        };
        tokio::time::timeout(Duration::from_secs(10), llena)
            .await
            .expect("la cola de salida no llegó a llenarse");
        (
            (server, handle, stalled_read, filler, data_rx),
            shell_tx,
            task,
            cmd_rx,
        )
    }

    /// Espera a que la shell cierre y avise al worker.
    async fn expect_shell_closed(
        task: JoinHandle<()>,
        cmd_rx: &mut mpsc::UnboundedReceiver<SessionCommand>,
    ) {
        tokio::time::timeout(Duration::from_secs(5), task)
            .await
            .expect("la shell se quedó colgada con la cola de salida llena")
            .unwrap();
        assert!(matches!(
            cmd_rx.try_recv(),
            Ok(SessionCommand::ShellClosed { shell_id }) if shell_id == "hija"
        ));
    }

    /// **Regresión: redimensionar no congela la shell.** Con la cola de salida
    /// llena, el `window_change().await` que había en el bucle lector no
    /// volvía: la shell dejaba de leer su canal (y, pasados 100 mensajes, la
    /// conexión entera quedaba parada). Ahora el bucle sigue atendiendo: aquí,
    /// el cierre que llega detrás.
    #[tokio::test]
    async fn redimensionar_con_la_cola_de_salida_llena_no_congela_la_shell() {
        let (_keep, shell_tx, task, mut cmd_rx) = shell_with_stalled_outbound().await;
        shell_tx
            .send(ShellMsg::Resize {
                cols: 100,
                rows: 40,
            })
            .unwrap();
        shell_tx.send(ShellMsg::Close).unwrap();
        expect_shell_closed(task, &mut cmd_rx).await;
    }

    /// Cerrar con la cola de salida llena tampoco se queda colgado: el EOF y
    /// el cierre del canal van con plazo (`finish_channel`), y la shell avisa
    /// al worker igual.
    #[tokio::test]
    async fn cerrar_con_la_cola_de_salida_llena_no_se_queda_colgado() {
        let (_keep, shell_tx, task, mut cmd_rx) = shell_with_stalled_outbound().await;
        shell_tx.send(ShellMsg::Close).unwrap();
        expect_shell_closed(task, &mut cmd_rx).await;
    }

    /// Un túnel remoto se valida antes de pedir nada al servidor: sin puerto
    /// remoto o sin puerto local de destino no sale ningún forward, y el
    /// destino vacío es `127.0.0.1`.
    #[test]
    fn un_tunel_remoto_se_valida_antes_de_pedir_el_forward() {
        let config = |remote_port: Option<u16>, local_port: u16, destino: Option<&str>| {
            SshTunnelConfig {
                id: None,
                name: Some("web".to_string()),
                tunnel_type: SshTunnelType::Remote,
                bind_host: None,
                local_port,
                remote_host: destino.map(str::to_string),
                remote_port,
            }
        };
        let plan = |c| plan_remote_forward("t".into(), "0.0.0.0".into(), c, Some("hija".into()));
        assert!(plan(config(None, 3000, None)).is_err());
        assert!(plan(config(Some(0), 3000, None)).is_err());
        assert!(plan(config(Some(8080), 0, None)).is_err());
        assert_eq!(
            plan(config(Some(8080), 3000, Some("  "))),
            Ok(RemoteForwardPlan {
                id: "t".into(),
                name: Some("web".into()),
                bind_host: "0.0.0.0".into(),
                remote_port: 8080,
                local_host: "127.0.0.1".into(),
                local_port: 3000,
                owner: Some("hija".into()),
            })
        );
        assert_eq!(
            plan(config(Some(8080), 3000, Some(" db.local "))).map(|p| p.local_host),
            Ok("db.local".to_string())
        );
    }

    /// Invariante: al cerrar una shell hija caen SOLO los túneles abiertos
    /// desde ella (dejan de escuchar en su puerto); los de la raíz y los de
    /// otras hijas siguen vivos. Y repetirlo sin túneles de esa shell no hace nada.
    #[tokio::test]
    async fn cerrar_una_shell_hija_para_sus_tuneles_y_deja_los_demas() {
        async fn listening_tunnel(id: &str, owner: Option<&str>) -> (ActiveTunnel, u16) {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let port = listener.local_addr().unwrap().port();
            let task = tokio::spawn(async move {
                loop {
                    let _ = listener.accept().await;
                }
            });
            let info = SshTunnelInfo {
                id: id.to_string(),
                name: None,
                tunnel_type: SshTunnelType::Local,
                bind_host: "127.0.0.1".to_string(),
                local_port: port,
                remote_host: Some("destino".to_string()),
                remote_port: Some(80),
                status: "running".to_string(),
                bytes_up: 0,
                bytes_down: 0,
            };
            let tunnel = ActiveTunnel::from_info(
                info,
                Some(task),
                Arc::new(TunnelTraffic::default()),
                owner.map(str::to_string),
            );
            (tunnel, port)
        }
        let mut tunnels = HashMap::new();
        let (hija, port_hija) = listening_tunnel("t-hija", Some("hija")).await;
        let (raiz, port_raiz) = listening_tunnel("t-raiz", None).await;
        let (otra, port_otra) = listening_tunnel("t-otra", Some("otra")).await;
        for tunnel in [hija, raiz, otra] {
            tunnels.insert(tunnel.info.id.clone(), tunnel);
        }

        let detached = detach_shell_tunnels(&mut tunnels, "hija");
        let ids: Vec<&str> = detached.iter().map(|t| t.info.id.as_str()).collect();
        assert_eq!(ids, ["t-hija"]);
        assert!(!tunnels.contains_key("t-hija"));
        assert!(tunnels.contains_key("t-raiz") && tunnels.contains_key("t-otra"));

        // El puerto de la hija queda libre (su listener abortado lo suelta)...
        let libre = async {
            while TcpListener::bind(("127.0.0.1", port_hija)).await.is_err() {
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        };
        tokio::time::timeout(Duration::from_secs(5), libre)
            .await
            .expect("el puerto del túnel de la hija debe quedar libre");
        // ...y los demás siguen escuchando.
        assert!(TcpStream::connect(("127.0.0.1", port_raiz)).await.is_ok());
        assert!(TcpStream::connect(("127.0.0.1", port_otra)).await.is_ok());
        assert!(detach_shell_tunnels(&mut tunnels, "hija").is_empty());
    }

    /// Mismo bloqueo en un túnel: con el servidor sin absorber la subida
    /// (ventana cero), la bajada por ese mismo canal tiene que seguir llegando
    /// entera al cliente local. Antes, `data` dentro del `select!` paraba el
    /// bombeo y, tras 100 mensajes, la conexión entera.
    #[tokio::test]
    async fn una_subida_por_tunel_que_el_servidor_no_absorbe_no_frena_la_bajada() {
        use crate::shell_fixture::{ShellServer, ShellServerOptions};
        let opts = ShellServerOptions::never_reads(Some((300, 16 * 1024)));
        let server = ShellServer::start(opts).await;
        let handle = connect_shell_server(&server).await;
        let channel = handle
            .channel_open_direct_tcpip("127.0.0.1", 80, "127.0.0.1", 40000)
            .await
            .expect("direct-tcpip");
        // Par de sockets locales: el «cliente» del túnel y el extremo bombeado.
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let mut client_sock = TcpStream::connect(addr).await.unwrap();
        let (pump_sock, _) = listener.accept().await.unwrap();
        let traffic = Arc::new(TunnelTraffic::default());
        let conn = TunnelConnection::open(traffic.clone(), Arc::new(|_| {}));
        let pump = tokio::spawn(pump_tunnel(channel, pump_sock, conn));
        assert_eq!(traffic.active_connections(), 1, "la conexión cuenta mientras bombea");

        // Subida que el servidor nunca absorberá...
        client_sock.write_all(&vec![b'u'; 64 * 1024]).await.unwrap();
        // ...y la bajada tiene que llegar entera.
        let expected = opts.burst_len();
        let mut got = 0usize;
        let mut buf = vec![0u8; 64 * 1024];
        let lectura = async {
            while got < expected {
                match client_sock.read(&mut buf).await {
                    Ok(0) | Err(_) => break,
                    Ok(n) => got += n,
                }
            }
        };
        let _ = tokio::time::timeout(Duration::from_secs(20), lectura).await;
        assert_eq!(got, expected, "la bajada se atascó: {got} de {expected} bytes");
        let (_up, down) = traffic.totals();
        assert_eq!(down as usize, expected);
        pump.abort();
        let _ = pump.await;
        assert_eq!(traffic.active_connections(), 0, "abortar el bombeo la descuenta");
    }
}
