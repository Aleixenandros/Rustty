mod app_log;
mod app_tray;
mod asbru;
mod atomic_file;
mod auth_prompt;
mod auth_totp;
mod channel_pump;
pub mod cli;
mod cli_lang;
mod commands;
mod credentials;
mod error;
mod ftps_certs;
mod external_client;
mod file_grants;
mod host_keys;
// `pub`: los EventKind de tmux (F2.1) aún no tienen emisor en producción (el
// wiring llega en la fase 2); como API pública de la lib no disparan
// `dead_code` con clippy bloqueante. Mismo criterio que `mux` y `tmux`.
pub mod ipc;
pub mod ipc_error;
mod jump_forward;
mod jump_pool;
mod jump_route;
mod keepass_manager;
// `pub` como `mux`/`tmux`: sus helpers puros (p. ej. `install_command_at`)
// los usa también el test de integración de otro módulo.
pub mod key_setup;
mod keyring_scope;
mod local_command;
mod local_command_policy;
mod local_fs_guard;
mod local_user;
mod local_shell_manager;
mod locks;
mod metrics;
// `pub`: la detección de versión para el modo control aún no tiene llamador
// en producción (llega con `tmux/client.rs`); como API pública de la lib no
// dispara `dead_code` con clippy bloqueante.
pub mod mux;
mod notes;
mod profile_import;
mod profiles;
#[cfg(all(test, target_os = "linux"))]
mod ftp_fixture;
#[cfg(test)]
mod kbd_fixture;
#[cfg(test)]
mod shell_fixture;
#[cfg(all(test, target_os = "linux"))]
mod rdp_fixture;
mod rdp_certs;
mod rdp_manager;
// Cliente RDP integrado (IronRDP). Sin la feature, un stub con los mismos
// comandos que responde «no disponible».
#[cfg(feature = "embedded-rdp")]
mod rdp_embedded;
#[cfg(not(feature = "embedded-rdp"))]
#[path = "rdp_embedded/stub.rs"]
mod rdp_embedded;
mod remote_file_ops;
mod remote_launch;
#[cfg(all(test, target_os = "linux"))]
mod ssh_fixture;
#[cfg(all(test, target_os = "linux"))]
mod webdav_fixture;
mod sandbox;
mod scripts;
mod session_ops;
mod sftp_manager;
mod shell_integration;
mod ssh_manager;
mod ssh_transport;
mod store_file;
mod subst;
mod sync;
// `pub` por el mismo motivo que `mux`: fase 1 del modo control, todavía sin
// llamador en producción.
pub mod tmux;
mod transfer_batch;
mod transfer_rate;
mod transfer_resume;
mod transfer_resume_upload;
mod workspace_index;
mod transfer_slots;
mod tunnel_throttle;

use std::path::PathBuf;
use std::time::Duration;

use credentials::CredentialStore;
use external_client::{TelnetManager, VncManager};
use local_command::LocalCommandRegistry;
use local_shell_manager::LocalShellManager;
use notes::NotesManager;
use profiles::ProfileManager;
use rdp_manager::RdpManager;
use scripts::ScriptManager;
use sftp_manager::SftpManager;
use ssh_manager::SshManager;
use sync::SyncManager;
use tauri::{Manager, WindowEvent};

/// Señal de arranque minimizado: la app fue lanzada por el autostart del SO
/// con el argumento `--minimized`. El frontend consulta este estado para decidir
/// si ocultar la ventana al tray en lugar de mostrarla al frente.
pub struct LaunchMinimized(pub bool);

/// Flags del plugin window-state: tamaño, posición y maximizado. Espejo de
/// `WINDOW_STATE_FLAGS_SIZE_POSITION_MAXIMIZED` en `main.js`; la visibilidad se
/// deja fuera **a propósito** (ver el registro del plugin en `run()`).
pub(crate) const WINDOW_STATE_FLAGS: tauri_plugin_window_state::StateFlags =
    tauri_plugin_window_state::StateFlags::SIZE
        .union(tauri_plugin_window_state::StateFlags::POSITION)
        .union(tauri_plugin_window_state::StateFlags::MAXIMIZED);

/// Plazo tras el que la ventana principal se muestra aunque el frontend no lo
/// haya pedido: red de seguridad para un bundle que no llega a ejecutarse.
const WINDOW_REVEAL_DEADLINE: Duration = Duration::from_secs(20);

/// Al cerrar la app, un salto activo que no debe sobrevivir al reinicio
/// (`keep: Some(false)`) sale de `jump-settings.json`: la CLI no tiene que
/// seguir saliendo por un salto que la interfaz ya no tendrá puesto.
fn forget_unkept_active_jump(app: &tauri::AppHandle) {
    let pool = app.state::<jump_pool::JumpPool>();
    let mut settings = pool.settings();
    if settings.keep != Some(false) || settings.active().is_none() {
        return;
    }
    settings.active_profile_id = None;
    let data_dir = app.state::<DataDir>();
    if let Err(err) = jump_pool::save_settings(&data_dir.0, &settings) {
        log::warn!("no se pudo retirar el salto activo al salir: {err}");
    }
}

/// Directorio de datos efectivo de la aplicación.
///
/// Habitualmente coincide con `app.path().app_data_dir()` (en Linux:
/// `~/.local/share/com.rustty.app/`). Cuando el binario es la build portable
/// de Windows (`Rustty_<ver>_x64-portable.exe`), apunta a `.conf/com.rustty.app/`
/// junto al propio ejecutable, para que la configuración viaje con el USB.
///
/// Se inyecta como `State<DataDir>` en los comandos que necesitan la ruta
/// (p. ej. `get_data_dir`).
pub struct DataDir(pub PathBuf);

/// Devuelve `Some(path)` cuando el ejecutable actual es la versión portable
/// de Windows (filename termina en `-portable.exe`). En ese caso el data dir
/// vive en `<dir del exe>/.conf/com.rustty.app/`.
#[cfg(windows)]
fn portable_data_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let name = exe.file_name()?.to_str()?.to_ascii_lowercase();
    if !name.ends_with("-portable.exe") {
        return None;
    }
    let parent = exe.parent()?;
    Some(parent.join(".conf").join("com.rustty.app"))
}

#[cfg(not(windows))]
fn portable_data_dir() -> Option<PathBuf> {
    None
}

/// `true` cuando el ejecutable es la build portable de Windows. Lo consulta
/// [`app_log::override_dir`] para dejar el log junto al `.exe` en vez de en el
/// `%LOCALAPPDATA%` del equipo prestado.
pub fn is_portable() -> bool {
    portable_data_dir().is_some()
}

pub fn resolve_data_dir() -> PathBuf {
    portable_data_dir().unwrap_or_else(|| {
        dirs::data_dir()
            .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")))
            .join("com.rustty.app")
    })
}

/// Carpeta a la que se ha forzado el log, o `None` si escribe en la del
/// sistema operativo. Se resuelve **antes** de construir el plugin y se guarda
/// como estado para que la interfaz pueda enseñar la ruta efectiva sin volver a
/// adivinarla.
pub struct AppLogDir(pub Option<PathBuf>);

/// Nivel efectivo del log en este proceso, para enseñarlo en preferencias.
pub struct AppLogLevel(pub log::LevelFilter);

/// Plugin de logging técnico de diagnóstico. Escribe a stdout y a un fichero con
/// rotación acotada (`<carpeta>/rustty.log`), conservando un único fichero
/// rotado para no crecer sin límite. La carpeta es la del sistema operativo
/// salvo que el usuario elija otra o sea la build portable; el nivel es `Debug`
/// en desarrollo e `Info` en release, y se puede subir desde preferencias.
/// **No** registra contenido de terminal ni secretos: solo trazas de la propia
/// aplicación.
fn build_log_plugin<R: tauri::Runtime>(
    dir: Option<PathBuf>,
    level: log::LevelFilter,
) -> tauri::plugin::TauriPlugin<R> {
    let file_target = match dir {
        Some(path) => tauri_plugin_log::TargetKind::Folder {
            path,
            file_name: Some(app_log::LOG_FILE_STEM.into()),
        },
        None => tauri_plugin_log::TargetKind::LogDir {
            file_name: Some(app_log::LOG_FILE_STEM.into()),
        },
    };
    tauri_plugin_log::Builder::new()
        .level(level)
        .max_file_size(5_000_000) // ~5 MB por fichero antes de rotar
        .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepOne)
        .targets([
            tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
            tauri_plugin_log::Target::new(file_target),
        ])
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Detectar si la app fue lanzada por el autostart del SO con --minimized
    // ANTES de construir el Builder para que el estado esté disponible en setup().
    let launched_minimized = std::env::args().any(|a| a == "--minimized");

    // El log se configura antes que nada: dónde escribe y con qué nivel se
    // decide leyendo un JSON propio del directorio de datos, porque cuando hay
    // que instalar el logger todavía no existe ninguna preferencia del
    // frontend. Y el gancho de panics va justo detrás: desde aquí, cualquier
    // caída queda escrita en algún sitio en vez de morir en un `stderr` que en
    // Windows no va a ninguna parte.
    let log_data_dir = resolve_data_dir();
    let log_cfg = app_log::load_config(&log_data_dir);
    let log_level = app_log::level_filter(&log_cfg);
    let log_dir = app_log::override_dir(&log_data_dir, &log_cfg);
    app_log::install_panic_hook(log_data_dir);

    tauri::Builder::default()
        // Instancia única. **Debe registrarse el primero** (requisito del plugin).
        //
        // Dos motivos: (1) abrir dos ventanas de Rustty contra el mismo
        // `profiles.json` invita a que una pise los cambios de la otra —los
        // ciclos leer→modificar→escribir de los stores no están serializados entre
        // procesos—; (2) al usuario que relanza la app desde el lanzador del SO le
        // sirve más recuperar su ventana que abrir una nueva vacía.
        //
        // No afecta a la CLI: `main()` la despacha y sale **antes** de construir
        // este Builder, así que `rustty -c perfil` sigue funcionando con la GUI
        // abierta.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            // Segunda instancia: en vez de arrancar, devolvemos el foco a la que
            // ya está. (El reenvío de `argv` se implementará cuando haya un
            // consumidor real —deep links—; hoy no lo hay y no se crea superficie
            // muerta.)
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(build_log_plugin(log_dir.clone(), log_level))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        // Tamaño, posición y maximizado; **no** la visibilidad. Con los flags
        // por defecto (`StateFlags::all()`) el plugin hacía `show()` de la
        // ventana en `on_window_ready`, o sea con el webview recién creado y
        // sin haber cargado nada: anulaba el `"visible": false` de
        // `tauri.conf.json` y la app arrancaba enseñando un rectángulo vacío
        // hasta que el frontend pintaba. La ventana la revela el frontend
        // cuando tiene algo que enseñar (la pantalla de carga o la interfaz
        // montada): `revealMainWindow` en `main.js`, que restaura y guarda con
        // estos mismos flags.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(WINDOW_STATE_FLAGS)
                .build(),
        )
        .setup(move |app| {
            // El logger global ya está en pie: a partir de aquí un panic tiene
            // dónde escribirse y el gancho deja de usar el fichero de respaldo.
            app_log::mark_logger_ready();
            log::info!(
                "Rustty {} iniciando ({} {})",
                env!("CARGO_PKG_VERSION"),
                std::env::consts::OS,
                std::env::consts::ARCH
            );
            // La ruta efectiva del log, en el propio log: es lo primero que hay
            // que saber cuando alguien manda un informe de fallo.
            let effective_log_dir = log_dir.clone().or_else(|| app.path().app_log_dir().ok());
            log::info!(
                "log: nivel {}, carpeta {}",
                app_log::level_name(log_level),
                effective_log_dir
                    .as_ref()
                    .map(|d| d.display().to_string())
                    .unwrap_or_else(|| "desconocida".to_string())
            );
            app.manage(AppLogDir(log_dir.clone()));
            app.manage(AppLogLevel(log_level));
            // Updater de Tauri (solo escritorio): permite actualizar la app
            // desde dentro sin re-lanzar el instalador. Las actualizaciones se
            // verifican con la clave pública de `tauri.conf.json`.
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            // El handler TOFU necesita poder pedir confirmación de una host key
            // nueva al usuario (evento `ssh-hostkey-prompt`). Sin este registro
            // —caso de la CLI— cae al prompt por stdin.
            host_keys::register_app(app.handle().clone());
            // Igual para la confirmación de certificados FTPS (`ftps-cert-prompt`).
            ftps_certs::register_app(app.handle().clone());
            // Y para los certificados del RDP integrado (`rdp-cert-prompt`).
            rdp_embedded::certs::register_app(app.handle().clone());
            // Y para las preguntas de la autenticación interactiva —el segundo
            // factor— (`ssh-auth-prompt`). Sin ventana no hay a quién preguntar:
            // la CLI rechaza esas conexiones en vez de colgarse esperando.
            auth_prompt::set_app_handle(app.handle().clone());
            // Si es la build portable de Windows, los datos viajan junto al
            // .exe en `.conf/com.rustty.app/`. Si no, ruta estándar (identifier).
            let data_dir = resolve_data_dir();

            // Sin directorio de datos no hay perfiles, credenciales ni known_hosts
            // que valgan: parar aquí es preferible a arrancar una app que perderá
            // en silencio todo lo que el usuario guarde. El mensaje lleva la ruta
            // porque en modo portable no es la estándar.
            if let Err(err) = std::fs::create_dir_all(&data_dir) {
                panic!("No se pudo crear el directorio de datos {}: {err}", data_dir.display());
            }

            // Retira los temporales que dejó un cierre brusco (kill -9, corte de
            // luz) entre el `open` y el `rename` de una escritura atómica. Solo
            // toca los que llevan más de una hora inactivos: un temporal reciente
            // puede ser la escritura **viva** de otra instancia.
            let swept = atomic_file::sweep_orphan_temps(&data_dir, Duration::from_secs(3600));
            if swept > 0 {
                log::info!("Retirados {swept} temporales huérfanos del directorio de datos");
            }

            // Estado global gestionado por Tauri (inyectado en los comandos vía State<T>)
            app.manage(SshManager::new());
            app.manage(RdpManager::new());
            app.manage(rdp_embedded::EmbeddedRdpManager::new());
            app.manage(VncManager::new());
            app.manage(TelnetManager::new());
            app.manage(LocalShellManager::new());
            app.manage(LocalCommandRegistry::new());
            // Permisos de ruta de un solo uso: los emite `fs_pick` tras el
            // diálogo nativo y los consumen las lecturas/escrituras de ficheros.
            app.manage(file_grants::FileGrants::new());
            app.manage(SftpManager::new());
            app.manage(jump_pool::JumpPool::new());
            app.manage(jump_forward::ForwardRegistry::new());
            let profile_manager = ProfileManager::new(data_dir.clone());
            // Migración idempotente: vuelca el campo inline `notes` de los
            // perfiles a ficheros `notes/<id>.md` la primera vez. A partir de
            // aquí el `.md` es la fuente de verdad de las notas.
            let notes_manager = NotesManager::new(data_dir.clone());
            if let Ok(profiles) = profile_manager.load_all() {
                notes_manager.migrate_from_profiles(&profiles);
            }
            app.manage(profile_manager);
            app.manage(notes_manager);
            app.manage(CredentialStore::new(data_dir.clone()));
            app.manage(ScriptManager::new(data_dir.clone()));
            app.manage(SyncManager::new(data_dir.clone()));
            app.manage(local_command_policy::LocalCommandTrust::new(&data_dir));
            // Límites del panel de archivos local: la carpeta de datos no se toca
            // y subir algo sensible pide confirmación nativa.
            app.manage(local_fs_guard::LocalFsGuard::new(
                &data_dir,
                dirs::home_dir().as_deref(),
            ));
            app.manage(DataDir(data_dir));
            // Señal de arranque minimizado: el frontend la consulta al inicio
            // para decidir si ocultar la ventana en lugar de mostrarla.
            app.manage(LaunchMinimized(launched_minimized));
            app_tray::setup(app);

            // Red de seguridad del arranque visual. La ventana nace oculta
            // (`"visible": false`) y es el frontend quien la muestra en cuanto
            // ha pintado la pantalla de carga (o la interfaz, si el usuario
            // apagó la pantalla). Si el bundle no llegara a ejecutarse —un
            // WebKit demasiado viejo para el JS generado, un fichero dañado—
            // nadie la mostraría jamás y la app parecería no arrancar. Pasado
            // el plazo, si sigue oculta y no se pidió arrancar minimizada, se
            // muestra igualmente: ver algo a medias es mejor que no ver nada.
            if !launched_minimized {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(WINDOW_REVEAL_DEADLINE);
                    let Some(window) = handle.get_webview_window("main") else {
                        return;
                    };
                    if window.is_visible().unwrap_or(true) {
                        return;
                    }
                    log::warn!(
                        "la ventana seguía oculta {} s después de arrancar: se muestra sin esperar al frontend",
                        WINDOW_REVEAL_DEADLINE.as_secs()
                    );
                    let _ = window.show();
                });
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            // Trazas de cierre: sin ellas el log solo sabía decir «arranqué», y
            // una desaparición súbita era indistinguible de un cierre normal.
            match event {
                WindowEvent::Destroyed => {
                    log::info!("ventana '{}' destruida", window.label());
                }
                WindowEvent::CloseRequested { .. } => {
                    log::info!("cierre solicitado en la ventana '{}'", window.label());
                }
                _ => {}
            }
            if matches!(event, WindowEvent::CloseRequested { .. }) {
                // Una conexión parada en el diálogo del segundo factor esperaría
                // tres minutos a una ventana que ya no existe: se cancelan antes
                // de cerrar las sesiones para que ninguna quede colgada.
                auth_prompt::cancel_all();
                window.state::<SshManager>().disconnect_all();
                window.state::<SftpManager>().disconnect_all();
                window.state::<LocalShellManager>().close_all();
                window.state::<RdpManager>().disconnect_all();
                window.state::<rdp_embedded::EmbeddedRdpManager>().disconnect_all();
                window.state::<VncManager>().disconnect_all();
                window.state::<TelnetManager>().disconnect_all();
            }
        })
        .invoke_handler(tauri::generate_handler![
            // ── Aplicación
            commands::close_app,
            commands::autostart_apply,
            commands::autostart_is_enabled,
            commands::is_launched_minimized,
            commands::reveal_main_window,
            commands::save_workspace_index,
            commands::save_cli_language,
            commands::load_workspace_index,
            commands::is_appimage,
            commands::is_flatpak,
            app_tray::tray_update_quick_launcher,
            // ── Perfiles de conexión
            commands::get_profiles,
            commands::save_profile,
            commands::save_profiles,
            commands::delete_profile,
            commands::delete_profiles,
            commands::wake_on_lan,
            commands::hosts_health_check,
            commands::legacy_algorithm_catalog,
            // ── Catálogo de credenciales (master / var / secret)
            commands::master_cred_list,
            commands::master_cred_set,
            commands::master_cred_import,
            commands::master_cred_delete,
            commands::template_asks,
            // ── Motor de scripts (recetas interactivas por host)
            commands::scripts_get_all,
            commands::scripts_save,
            commands::scripts_import,
            commands::scripts_delete,
            commands::scripts_preview,
            commands::scripts_run,
            commands::scripts_abort,
            commands::scripts_history_get,
            commands::scripts_history_save,
            commands::scripts_history_clear,
            // ── Notas Markdown por conexión (runbooks)
            commands::note_get,
            commands::note_set,
            commands::note_delete,
            commands::note_list,
            commands::note_export_all,
            commands::note_import,
            commands::notes_dir,
            // ── Sesiones SSH
            commands::ssh_connect,
            commands::ssh_test_connection,
            commands::ssh_disconnect,
            commands::ssh_setup_key_access,
            commands::ssh_open_shell,
            commands::tmux_bind_pane,
            commands::tmux_send_keys,
            commands::tmux_split_pane,
            commands::tmux_kill_pane,
            commands::tmux_new_window,
            commands::tmux_kill_window,
            commands::tmux_rename_window,
            commands::tmux_resize_pane,
            commands::tmux_set_client_size,
            commands::tmux_capture_pane,
            commands::tmux_command,
            commands::ssh_send_input,
            commands::ssh_resize,
            commands::ssh_start_tunnel,
            commands::ssh_stop_tunnel,
            commands::ssh_set_keepalive,
            commands::ssh_set_metrics,
            commands::ssh_kill_process,
            commands::ssh_file_op,
            commands::get_profile_password,
            // ── Saltos (salto activo, pool, prueba)
            commands::jump_probe,
            commands::jump_pool_ready,
            commands::jump_settings_set,
            // ── Keyring (credenciales del SO)
            commands::keyring_set,
            commands::keyring_get,
            commands::keyring_delete,
            // ── KeePass
            commands::keepass_unlock,
            commands::keepass_lock,
            commands::keepass_status,
            commands::keepass_list_entries,
            // ── Sesiones RDP
            commands::rdp_connect,
            commands::rdp_disconnect,
            commands::rdp_forget_cert,
            // ── RDP integrado (IronRDP, pestaña con canvas)
            rdp_embedded::rdp_embed_available,
            rdp_embedded::rdp_embed_connect,
            rdp_embedded::rdp_embed_input,
            rdp_embedded::rdp_embed_resize,
            rdp_embedded::rdp_embed_ack,
            rdp_embedded::rdp_embed_disconnect,
            rdp_embedded::rdp_cert_response,
            rdp_embedded::rdp_known_certs_list,
            rdp_embedded::rdp_known_cert_remove,
            rdp_embedded::rdp_embed_clipboard_sync,
            rdp_embedded::rdp_embed_clipboard_save,
            rdp_embedded::rdp_embed_clipboard_cancel,
            rdp_embedded::drive::rdp_shared_folder_get,
            rdp_embedded::drive::rdp_shared_folder_pick,
            rdp_embedded::drive::rdp_shared_folder_clear,
            // ── Sesiones VNC / Telnet (lanzador externo)
            commands::vnc_connect,
            commands::vnc_disconnect,
            commands::telnet_connect,
            commands::telnet_disconnect,
            // ── Shell local
            commands::sweep_orphan_sessions,
            commands::local_shell_open,
            commands::local_shell_send_input,
            commands::local_shell_resize,
            commands::local_shell_close,
            commands::local_shell_has_job,
            commands::local_machine_info,
            commands::local_metrics_sample,
            // ── SFTP
            commands::sftp_connect,
            commands::sftp_disconnect,
            commands::sftp_list_dir,
            commands::sftp_home_dir,
            commands::sftp_disk_space,
            commands::sftp_read_link,
            commands::sftp_mkdir,
            commands::sftp_create_file,
            commands::sftp_remove,
            commands::sftp_rename,
            commands::sftp_chmod,
            commands::sftp_download,
            commands::sftp_upload,
            commands::sftp_download_dir,
            commands::sftp_upload_dir,
            commands::sftp_cancel_transfer,
            commands::sftp_pause_transfer,
            commands::sftp_resume_transfer,
            commands::sftp_set_pause_all,
            commands::sftp_pause_all_active,
            commands::set_transfer_rate_limits,
            commands::set_transfer_max_concurrent,
            commands::set_transfer_resume,
            // ── FS local (panel SFTP partido)
            commands::local_list_dir,
            commands::local_home_dir,
            commands::local_username,
            commands::local_mkdir,
            commands::local_create_file,
            commands::local_remove,
            commands::local_rename,
            commands::local_chmod,
            commands::local_path_join,
            // ── Utilidades
            commands::get_data_dir,
            commands::fs_pick,
            commands::write_text_file,
            commands::read_text_file,
            commands::read_ssh_config_include,
            commands::read_file_base64,
            asbru::parse_asbru,
            asbru::asbru_decrypt,
            commands::run_local_command,
            commands::local_command_cancel,
            commands::list_monospace_fonts,
            commands::tcp_ping,
            // ── Gestor de known_hosts
            commands::list_known_hosts,
            commands::remove_known_host_line,
            commands::set_host_key_policy,
            commands::set_host_key_change_policy,
            commands::ssh_hostkey_response,
            commands::ssh_auth_prompt_response,
            commands::ssh_auth_prompt_totp,
            commands::totp_prompt_pattern_check,
            commands::set_ftps_cert_policy,
            commands::ftps_cert_response,
            commands::profiles_recovery,
            // ── Sincronización en la nube
            commands::sync_get_config,
            commands::sync_save_config,
            commands::sync_get_device_id,
            commands::sync_run,
            commands::sync_test_backend,
            commands::sync_get_backend_folder,
            commands::sync_oauth_begin,
            commands::sync_oauth_complete,
            commands::sync_oauth_status,
            commands::sync_oauth_disconnect,
            commands::sync_export_file,
            commands::sync_import_file,
            commands::sync_list_snapshots,
            commands::sync_read_snapshot,
            commands::sync_peek_remote,
            commands::sync_cache_exists,
            commands::sync_wipe_remote,
            commands::sync_clear_local_cache,
            commands::sync_rotate_passphrase,
            // ── Log de diagnóstico de la aplicación
            commands::app_log_info,
            commands::app_log_set_config,
            commands::app_log_tail,
            commands::app_log_frontend,
            // ── Retención de logs de sesión
            commands::session_logs_dir,
            commands::session_logs_list,
            commands::session_logs_prune,
            // ── Snapshots de pantalla por sesión (restaurar sesión anterior)
            commands::session_snapshot_set,
            commands::session_snapshot_get,
            commands::session_snapshot_delete,
            commands::session_snapshot_list,
        ])
        .build(tauri::generate_context!())
        .expect("Error al iniciar la aplicación Rustty")
        // `build` + `run` con callback en vez de `run` a secas: es el único
        // sitio donde se ve la salida del proceso. Un cierre ordenado deja
        // rastro aquí; si el log termina sin estas líneas, el proceso murió por
        // fuera (crash nativo del webview, `TerminateProcess`, corte de luz) y
        // eso ya es un diagnóstico en sí mismo.
        .run(|app, event| match event {
            tauri::RunEvent::ExitRequested { .. } => {
                log::info!("salida solicitada");
            }
            tauri::RunEvent::Exit => {
                forget_unkept_active_jump(app);
                log::info!("Rustty finaliza");
            }
            _ => {}
        });
}
