# Bienvenido a Rustty

**Rustty** es un cliente de terminal y gestor de conexiones multiplataforma. Soporta **SSH**, **SFTP**, **FTP/FTPS**, **RDP**, **VNC** y **Telnet** en la misma aplicación, con una implementación 100 % Rust del backend SSH/SFTP (sin dependencia de `libssh2`) y una interfaz moderna sobre **Tauri** + **xterm.js**. RDP, VNC y Telnet se abren mediante [clientes externos](?page=ClientesExternos) del sistema.

![Pantalla de inicio de Rustty, con las conexiones en la barra lateral](img/inicio.png)

## ¿Qué puede hacer?

![Cuatro sesiones SSH en una vista dividida en rejilla](img/dividida.png)

- Abrir varias sesiones SSH a la vez y organizarlas en pestañas o vistas divididas.
- Listar, abrir conexiones SSH guardadas y ejecutar comandos remotos desde terminal con el [CLI SSH](?page=CLI), sin abrir la interfaz gráfica.
- Agrupar tus conexiones en **perfiles-contenedor (workspaces)** independientes con sus propias carpetas, mover conexiones en lote con selección múltiple, marcarlas como **favoritas** y alternar la sidebar entre *Workspace actual*, *Todos los perfiles* y *Favoritos* desde el botón ≡ de la cabecera. La cabecera incluye un icono de lupa de búsqueda rápida que abre solo el cuadro de filtro y un atajo global `Ctrl+K`. Al cambiar de pestaña, Rustty selecciona automáticamente la conexión asociada en la barra lateral y recuerda el árbol de carpetas abierto entre reinicios.
- **Ordenar conexiones** alfabéticamente (por defecto) o de forma **manual** con flechas *Mover arriba / abajo* en el menú contextual. El orden manual se guarda por carpeta y workspace.
- Crear conexiones más rápido con **plantillas**: Rustty incluye plantillas para Linux SSH, SSH con clave, bastión, SSH heredado, RDP Windows y FTPS, y puedes marcar perfiles propios como plantilla.
- **Anclar conexiones al dashboard** para tenerlas como tiles grandes en la pantalla de bienvenida desde el menú contextual ("Anclar / desanclar del dashboard"). Cada tile muestra el color de la carpeta del perfil y, en conexiones SSH, un botón secundario para abrir directamente el panel SFTP.
- **Zoom de UI** con `Ctrl+Alt +/-/0` para escalar el rail, la sidebar y las pestañas sin afectar al tamaño del terminal.
- Probar una conexión desde el modal antes de guardarla: diagnóstico SSH por etapas para perfiles SSH y comprobación TCP para RDP, FTP y FTPS. El centro global de actividad queda disponible desde el acceso **Historial y logs** del rail.
- Navegar el directorio remoto desde un **breadcrumb clicable** en la barra inferior: pulsa un segmento de la ruta para llevar el panel SFTP a esa carpeta, o copia la ruta completa al portapapeles.
- Transferir ficheros con un **panel SFTP/FTP** integrado de **vista dividida remoto / local**, transferencia recursiva de carpetas, seguimiento del directorio del terminal y elevación SFTP a `sudo` cuando el servidor lo permita.
- Crear **túneles SSH** locales, remotos y dinámicos / SOCKS desde una sesión activa o desde el acceso global **⇄** del rail, con panel de estado, tráfico, túneles guardados y autoconexión opcional por perfil.
- Configurar opciones avanzadas SSH por perfil: **keep-alive**, **bastión** (otra conexión guardada o una dirección), **agent forwarding**, **X11 forwarding** y compatibilidad opcional con cifrados / kex / MAC legacy.
- Poner un **salto activo** para que todas las conexiones nuevas (SSH, SFTP, RDP, VNC y Telnet) salgan por una máquina concreta —también un Windows con OpenSSH Server—, o elegir el salto de una sola conexión con clic derecho → **Conectar a través de**. Ver [Saltos y bastiones](?page=Saltos).
- Buscar dentro del buffer del terminal con `Ctrl+F`, **navegar entre prompts y salidas como bloques de comando** con `Alt+↑/↓` cuando el shell emite OSC 133, y filtrar perfiles desde la barra lateral.
- Redactar comandos largos con el **editor multilínea** (`Ctrl+Shift+E`): una hoja flotante que guarda un borrador por perfil y, al confirmar, inserta el comando en la sesión activa.
- Guardar **snippets remotos** y **comandos locales** en Preferencias → Comandos. Los snippets se insertan en la terminal activa y se sincronizan cifrados; los comandos locales ejecutan shell, abren URLs o rutas en este equipo y no se sincronizan. Todo aparece en la **paleta de comandos** (`Ctrl+Shift+P`), junto a perfiles, scripts, notas y acciones contextuales, ordenado por tu uso reciente.
- Recibir **avisos con criterio**: fin de comandos largos (OSC 133) y de transferencias SFTP — silencio si lo estás mirando, toast si estás en otra pestaña, notificación del sistema si la app está detrás. Y lanzar una **comprobación de salud** (DNS/TCP, sin autenticar) sobre tus favoritos o un workspace.
- Crear **scripts**: recetas de pasos (enviar comando, esperar su fin o un patrón, comprobar el exit code, enviar contraseñas del keyring o KeePass…) que se ejecutan sobre una conexión SSH, una carpeta o una selección, en paralelo o en modo canario, con previsualización por host y credenciales alternativas por tirada. También puedes **grabar scripts en vivo** directamente desde tus interacciones en una sesión SSH activa de forma automática y segura (redactando las contraseñas). Ver la [guía de scripts](?page=Scripts).
- Adjuntar una **nota Markdown por conexión (runbook)** con clic derecho: editor con previsualización en vivo, variables `${host}/${user}/…`, panel lateral junto a la sesión con casillas de tarea interactivas y sincronización. Ver la [guía de notas](?page=Notas).
- Guardar **varios usuarios por conexión**: cada perfil puede tener identidades adicionales (cada una con su contraseña, credencial maestra, clave SSH o agente). Por defecto conecta con la principal; con clic derecho → **Conectar con otro usuario** eliges otra, y `Ctrl+P` pega la contraseña de la que estés usando. Ver [Perfiles](?page=Perfiles).
- **Reconectar restaurando la pantalla anterior** ("Conectar y restaurar pantalla anterior" desde el menú del perfil): repinta lo que se vio en la última sesión antes de abrir la nueva (restauración visual, configurable y opt-out en Preferencias → Seguridad).
- Abrir una **sesión privada / efímera** ("Abrir en privado" desde el menú del perfil) que no deja rastro en recientes, actividad, borradores ni grabación de sesión.
- **Iniciar Rustty con el sistema** y, opcionalmente, **arrancar minimizado** en la bandeja, desde **Preferencias → Sistema** (opt-in).
- **Buscar un ajuste** desde el campo de la cabecera de Preferencias: enseña solo las opciones que coinciden, de todas las secciones a la vez, y la barra de secciones marca cuántas hay en cada una. Escape vacía la búsqueda.
- Elegir cuándo se ven los botones de cada pestaña (panel de archivos, túneles, nota) en **Preferencias → Terminal → Botones de la pestaña**: siempre, en la activa y al pasar el ratón, solo en la activa o nunca. El de un panel abierto, o el de túneles si hay alguno activo, se pinta en azul.
- **Exportar el historial** de una sesión a un fichero de texto desde el menú contextual de la pestaña: vuelca todo el buffer del terminal (comandos introducidos y salida del servidor) en texto plano.
- Renombrar pestañas con un **alias temporal** desde su menú contextual, sin modificar el perfil: útil al duplicar sesiones o abrir varias a la vez. Dejar el alias vacío restablece el nombre del perfil.
- **Desconectar todo** de golpe desde el botón de emergencia del rail o un atajo configurable: cierra las sesiones SSH, SFTP/FTP/FTPS, RDP, VNC, Telnet y consolas locales, cierra los túneles y cancela las transferencias en curso, tras confirmar con el recuento afectado.
- Gestionar en una sola sección **Preferencias → Credenciales** las credenciales locales del **keyring del sistema** (KWallet, GNOME Keyring, Keychain, Credential Store), las variables y una base **KeePass** (`.kdbx`), que puede **bloquearse sola** tras un rato sin usarla o al suspender el equipo.
- **Confirmar la huella del servidor en la primera conexión** (y avisar si cambia después): la clave de un host nuevo no se aprende en silencio salvo que tú lo elijas. Ver [Seguridad](?page=Seguridad).
- Sobrevivir a los sustos: si el fichero de conexiones se daña, Rustty **restaura la última copia válida** y te avisa (nunca borra el dañado); y tras suspender el equipo, comprueba qué sesiones siguen vivas y puede reconectar las caídas de forma escalonada.
- Crear **copias de seguridad cifradas** y sincronizar perfiles, carpetas, preferencias, temas, notas, snippets, credenciales maestras, variables y atajos con Google Drive, iCloud Drive, una carpeta local/NAS o WebDAV. La sincronización se dispara al iniciar y al detectar cambios; puedes restaurar snapshots anteriores cuando lo necesites.
- Personalizar la apariencia con **temas base y variantes** (Dracula, Nord, Catppuccin, Solarized, Gruvbox, Tokyo Night…), tema del terminal independiente del de UI, fuente configurable, **ligaduras tipográficas opcionales** (FiraCode, JetBrains Mono…) y **atajos de teclado** editables con presets *Vim-like* y *Tmux-like*.
- Lanzar **RDP**, **VNC** y **Telnet** mediante clientes externos del sistema, manteniéndolos dentro del árbol de perfiles, favoritos, notas y sincronización. Ver [Clientes externos](?page=ClientesExternos).
- Recordar tamaño y posición de la ventana y **actualizarse automáticamente**: en Windows, macOS y AppImage de Linux, Rustty descarga e instala la nueva versión desde dentro de la app y se reinicia; en el resto de formatos de Linux avisa y abre la página de descargas.

## Primeros pasos

Al abrir Rustty sin ningún perfil guardado, el dashboard muestra un **centro de
primer inicio**: una **conexión rápida** que acepta `usuario@host[:puerto]` y
conecta al momento (guardando un perfil mínimo; la contraseña se pide al
conectar y va solo al almacén del sistema), junto a accesos directos para crear
un perfil, importar `~/.ssh/config` o la configuración de otro cliente, y
restaurar una copia de seguridad.

1. [Descarga](/descargas) el binario para tu plataforma.
2. Abre Rustty, pulsa **+** en la barra lateral para crear tu primera conexión.
3. Rellena host, usuario y método de autenticación. Pulsa **Guardar y conectar**.
4. Para ver el panel de ficheros, haz clic en el icono **SFTP** dentro de la sesión SSH abierta, o crea un perfil FTP/FTPS si solo necesitas transferencia de archivos. Para RDP, VNC o Telnet, instala primero el cliente externo correspondiente. Para túneles, usa el icono **⇄** de la pestaña o el acceso **⇄** del rail lateral.
5. Configura tus copias en **Preferencias → Copias de seguridad** si quieres mover Rustty entre equipos.

## ¿Problema o duda?

Abre un issue en [GitHub](https://github.com/Aleixenandros/Rustty/issues) o escríbeme por la [página del repositorio](https://github.com/Aleixenandros/Rustty).
