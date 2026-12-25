# Rustty - Cliente SSH Multiplataforma🦀⚡

> 🌐 English version: [README.en.md](README.en.md)

> ⚠️ **Aviso**: este repositorio contiene código y documentación generados en parte con agentes de IA.
> Las contribuciones y/o críticas son bienvenidas. Al participar, sigue el [Código de conducta](CODE_OF_CONDUCT.md); para la firma de los binarios consulta [`CODE_SIGNING.md`](CODE_SIGNING.md).

**Rustty** es un cliente de terminal y gestor de conexiones multiplataforma, moderno y ligero, diseñado para ofrecer una experiencia fluida en la administración de servidores remotos. Construido con **Rust** y **Tauri**, combina la potencia de las herramientas de bajo nivel con una interfaz web moderna y ágil.

## Capturas

Pantalla de bienvenida con el tema claro del sistema:

![Pantalla de bienvenida](images/Captura1.png)

Varias sesiones abiertas en pestañas y menú contextual del panel de conexiones (tema oscuro):

![Pestañas y menú contextual](images/Captura2.png)

Vista dividida en rejilla: cuatro paneles en la misma pestaña con el selector de *layout* en la esquina superior derecha:

![Vista dividida en rejilla](images/Captura5.png)

Panel **SFTP** acoplado a la sesión, con el servidor a un lado y tu equipo al otro:

![Panel SFTP](web/docs/img/sftp.png)

**Monitor de recursos** del servidor, sin instalar nada en él:

![Monitor de recursos](web/docs/img/monitor.png)

**Túneles SSH** activos y guardados, en una sola ventana:

![Túneles SSH](web/docs/img/tuneles.png)

**Paleta de comandos**: acciones, conexiones, snippets y scripts desde el teclado:

![Paleta de comandos](web/docs/img/paleta.png)

Preferencias → **Apariencia**: tema global de la interfaz y tema independiente del terminal (con el *swatch* "Igual que la interfaz" para herencia):

![Selector de temas](images/Captura4.png)

Preferencias → **Idioma**: interfaz disponible en español, inglés, francés, portugués, alemán, chino tradicional e indonesio:

![Selector de idioma](images/Captura3.png)

## Características principales

- **Multi-protocolo**: conexiones SSH, SFTP, FTP, FTPS, RDP, VNC y Telnet (VNC y Telnet mediante los clientes externos del sistema, `vncviewer`/TigerVNC y `telnet`; RDP, con el cliente externo `xfreerdp`/`mstsc` o **dentro de la pestaña**). El **escritorio RDP integrado** (Preferencias → RDP → «Abrir el escritorio remoto») comparte el portapapeles de texto y, si lo activas, copia ficheros en los dos sentidos y monta una carpeta local como unidad del remoto; el certificado del servidor se confirma por huella la primera vez y avisa si cambia. En Windows, RDP entra directo sin repetir la contraseña (credencial `TERMSRV` inyectada por la API del sistema y retirada al cerrar); en Linux, si el cliente RDP externo falla al arrancar, Rustty muestra el motivo real (p. ej. certificado del servidor cambiado). La **ventana del escritorio remoto** es configurable —redimensionable, pantalla completa, área de trabajo o tamaño fijo—, global y por perfil; y una sesión externa cerrada ofrece **Reconectar** en su misma pestaña.
- **Terminal moderno**: xterm.js con renderizado por GPU (WebGL), temas, cursor configurable, scrollback, **búsqueda dentro del buffer** (Ctrl+F), **selección por doble clic** que corta en separadores de campo (`:`, `@`, `/`, `=`, `.`, `|`) para aislar trozos en salidas densas (`grep`, logs), cola de salida con drenado por lotes para que comandos muy verbosos (`cat` de logs grandes, `journalctl`, etc.) no congelen la interfaz, barra inferior con estado/latencia/diagnóstico, soporte de OSC 7 (seguimiento del `cwd` remoto) y **editor multilínea de comandos** (Ctrl+Shift+E) para redactar instrucciones largas con borrador por perfil y un **historial de comandos compartido entre pestañas** (opt-in) con **autocompletado** en ese mismo editor: al escribir filtra los comandos previos por coincidencia (primero por prefijo) y se navega con las flechas, aceptando con `Tab` o `Intro`. **Marcas de tiempo por línea** opcionales (la hora de cada línea, atenuada en el margen) y **exportación de la transcripción** de la sesión con las horas y con los datos sensibles ocultos por reglas (contraseñas, tokens, credenciales en URL, claves privadas).
- **Snippets, comandos y paleta**: biblioteca de **snippets** insertables en el terminal activo y catálogo de **comandos locales** (ejecutar un comando, abrir una URL o una carpeta) configurables en Preferencias → Comandos, ambos con sustituciones `${host}/${user}/${var:…}/${ask:…}` y confirmación opcional; un comando local nuevo o editado se autoriza una vez por equipo en un diálogo del sistema, y cada valor sustituido le llega como un único argumento, sin que el shell lo interprete. Una **paleta de comandos global** (`Ctrl+Shift+P`) ofrece búsqueda difusa sobre perfiles, snippets, comandos y acciones de la app. Además, **plantillas de perfil** integradas (Linux SSH, SSH con clave, bastión, SSH heredado, RDP, FTPS) para crear conexiones con valores por defecto, pudiendo marcar tus propios perfiles como plantilla.
- **Notas Markdown por conexión (runbooks)**: clic derecho sobre una conexión para **añadir o editar una nota en Markdown**, con editor de previsualización en vivo, barra de formato, título y etiquetas. Cada nota se guarda como un archivo `.md` autocontenido (sincronizable, opt-in en Copias de seguridad), resuelve variables `${host}/${user}/…` en la vista y puede mostrarse como **panel runbook** junto a la sesión con casillas de tarea interactivas. Atajo `Ctrl+Shift+M`.
- **Panel de ficheros integrado**: explorador SFTP/FTP/FTPS con **vista dividida remoto / local** (con el remoto a la izquierda o a la derecha, configurable en Preferencias → Estética), transferencia recursiva de carpetas, drag & drop entre paneles **y desde el explorador del sistema operativo** (soltar ficheros/carpetas sobre el panel remoto los sube), conflictos configurables, cola de transferencias, logs en pestañas redimensionables, menús contextuales, **renombrado rápido con F2**, **historial atrás/adelante y ruta en migas clicables** por lado (`Ctrl+L` para escribirla a mano), **autocompletado de rutas** (`Tab` y desplegable de sugerencias), **búsqueda de ficheros** por nombre en el directorio actual o recursiva, creación de carpetas y archivos vacíos en ambos lados, seguimiento opcional del directorio del terminal en SSH y modo elevado a **sudo** cuando el servidor lo permita. Las transferencias SFTP usan **pipelining** (peticiones simultáneas en vuelo de 256 KiB, configurable en Preferencias) y saturan el ancho de banda real de la conexión en lugar de quedarse limitadas por el RTT; el número de peticiones en paralelo se puede bajar para servidores con límite de handles (p. ej. Hetzner Storage Box). Al transferir carpetas, los **ficheros pequeños viajan varios a la vez** dentro de ese mismo límite, que es lo que acelera las carpetas con cientos o miles de ellos. Con «Reanudar transferencias interrumpidas», una **subida SFTP cortada continúa** desde lo que el servidor ya había confirmado, y el fichero solo ocupa su nombre al terminar.
- **CLI para scripts**: sin abrir la interfaz gráfica, `rustty -l` lista las conexiones guardadas, `rustty -c <perfil>` conecta y `--exec` ejecuta un comando y **sale con su código**; `--workspace`/`--group`/`--all` lo lanzan en varios servidores a la vez (con salida `--json` o `--ndjson` en streaming), `--script` manda un script local, `--get`/`--put` copian ficheros o carpetas enteras (`-r`) por SFTP y `--import` carga conexiones desde un JSON.
- **Túneles SSH integrados**: redirección de puertos **local** (`-L`), **remota** (`-R`) y **dinámica / SOCKS** (`-D`) sobre una sesión activa o desde acceso rápido global, con panel de estado, tráfico, túneles guardados y autoconexión opcional por perfil.
- **Opciones avanzadas SSH por perfil**: **mantener la sesión activa** (keep-alive contra desconexiones por inactividad/NAT; desactivado por defecto, se activa por conexión y con clic derecho en la pestaña, con efecto inmediato), **reconexión automática con backoff** ante caídas, **grabación de sesión** a fichero, bastion / ProxyJump, agent forwarding, X11 forwarding y opción para permitir cifrados / kex / MAC legacy (aes-cbc, 3des-cbc, dh-sha1, hmac-sha1, ssh-rsa) en servidores antiguos, pudiendo elegir qué algoritmos concretos ofrecer.
- **Varios usuarios por conexión**: añade identidades adicionales a un perfil (cada una con su propia autenticación: contraseña, credencial maestra, clave SSH o agente). Al conectar se usa la principal; con clic derecho → **«Conectar con otro usuario»** eliges una identidad alternativa, y `Ctrl+P` pega la contraseña del usuario con el que se inició esa sesión. Disponible en SSH, RDP y SFTP/FTP.
- **Restaurar pantalla anterior**: clic derecho → **«Conectar y restaurar pantalla anterior»** reconecta repintando lo que se vio en la última sesión (restauración *visual* del scrollback, no del proceso remoto). La captura se guarda por perfil en disco y puede desactivarse en Preferencias → Seguridad; no se sincroniza.
- **Multi-pestaña y vistas divididas**: trabaja con varias sesiones simultáneas, distribúyelas en *split* horizontal / vertical / grid y activa el *broadcast* para teclear en varias a la vez.
- **Sidebar pulida**: rail vertical de iconos (Perfiles, Favoritos, Túneles, Actividad, Sync, Preferencias y acciones rápidas), **drag & drop** entre carpetas y workspaces, colores por carpeta, recuerdo del árbol abierto, **renombrado de la conexión seleccionada con F2** y selección automática de la conexión asociada a la pestaña activa.
- **Diagnóstico y actividad**: botón **Probar** en el modal de conexión sin guardar el perfil, logs SSH por etapas, comprobación TCP para RDP/FTP/FTPS y centro global de actividad persistente con transferencias, sync, errores y actualizaciones agrupados por día.
- **Bandeja del sistema / quick launcher**: acceso rápido a favoritos, recientes, workspaces, consola local, **Wake On LAN** de los perfiles con MAC y abrir/ocultar ventana desde el icono de tray. La **consola local** lleva su propia barra inferior (usuario y equipo, carpeta actual, tamaño del terminal y, en Linux, el monitor de recursos de este equipo), que se puede ocultar en Preferencias → Terminal. Opción de **iniciar Rustty con el sistema** y **arrancar minimizado** en la bandeja (opt-in, en Preferencias → Sistema).
- **Exportación granular**: exporta todos los perfiles, los de una carpeta o los de un workspace a JSON desde el menú contextual, preguntando antes si debe incluir contraseñas/passphrases guardadas.
- **Importación desde otras herramientas**: importa tu `~/.ssh/config` o, con un **asistente por pasos**, conexiones de **PuTTY / KiTTY**, **WinSCP**, **MobaXterm**, **FileZilla**, **Remmina**, **RDCMan**, **mRemoteNG**, **Ásbrú Connection Manager** o cualquier tabla **CSV** (con plantilla de ejemplo) — reconstruye el árbol de carpetas en un perfil-contenedor nuevo, deja elegir qué importar, enumera lo que no se puede traer tal cual, muestra el progreso e importa opcionalmente las contraseñas guardadas al llavero del sistema (todo en local).
- **Seguridad**:
  - Integración nativa con el keyring del sistema (Secret Service/KWallet en Linux, macOS Keychain, Windows Credential Store).
  - Soporte para bases de datos **KeePass** (`.kdbx`) como fuente de contraseñas.
  - **Credenciales maestras** reutilizables: define una contraseña una vez y refiérela desde varios perfiles con `${master:nombre}`; el valor vive solo en el keyring y rotarlo actualiza todos los perfiles que la usan. Forma parte de un **motor de variables** (`${host}`, `${env:…}`, `${var:…}`, `${ask:…}`) que se resuelve al conectar, también en campos como el host o el usuario.
  - Gestión unificada en **Preferencias → Credenciales**, con vistas separadas para credenciales locales, KeePass y variables; unifica el acceso sin mezclar sus almacenamientos.
  - Atajo `Ctrl+P` para pegar la contraseña del perfil activo (la del **usuario con el que se conectó** la sesión, si se usó un usuario adicional) sin exponerla en pantalla. Con *broadcast* activo no se bloquea: una preferencia decide si se difunde a todas las panes, solo a la activa o se pregunta (ver pestaña Seguridad).
  - **Pestaña Seguridad** en Preferencias que centraliza las opciones sensibles bajo un principio claro —nunca bloquear, siempre ofrecer opciones— incluyendo el pegado de contraseña con *broadcast*, la confirmación de pegados peligrosos, el guardado de pantalla, la gestión de `known_hosts` y la retención de logs.
  - **Sesión privada / efímera** ("Abrir en privado" desde el menú del perfil): no deja rastro en recientes, centro de actividad, borradores ni grabación de sesión, y la pestaña se marca como privada.
  - Verificación de `known_hosts` con TOFU y aviso ante cambios de fingerprint, más un **gestor visual de `known_hosts`** en Preferencias → Seguridad para revisar huellas y eliminar entradas conflictivas.
  - **FTPS con certificado autofirmado por huella (TOFU)**: los NAS y servidores internos con certificado propio se aceptan confirmando su huella la primera vez —igual que las claves SSH— y se avisa si el certificado cambia, en vez de exigir una CA pública o ignorar la verificación. Aviso visible al conectar por **FTP plano** (credenciales y datos en claro).
  - Aviso y confirmación al **activar el agent forwarding**, para no compartir el agente SSH con hosts no confiables sin darse cuenta.
  - **Mínimo privilegio entre la interfaz y el núcleo**: los diálogos de abrir y guardar los abre el núcleo en Rust y la interfaz solo recibe un permiso de un solo uso sobre la ruta elegida, así que no puede leer ni escribir ficheros que no hayas escogido tú; los comandos locales se autorizan por equipo en un diálogo nativo; y el panel de archivos no puede tocar la carpeta de datos de la app ni subir una clave privada sin confirmarlo en un diálogo nativo.
  - **Retención configurable de los logs de sesión** (por edad y tamaño) con limpieza manual y aviso de contenido sensible.
- **Copias de seguridad y sincronización E2E**: perfiles, preferencias, temas, atajos, notas de conexión y, si lo activas, contraseñas guardadas pueden sincronizarse con Google Drive, iCloud Drive, carpeta local / NAS o WebDAV. El blob remoto se cifra localmente con `age` y una passphrase maestra. Sincronización **por evento** (comprueba al iniciar y sincroniza si hay cambios locales/remotos) y **restauración de snapshots históricos** desde la pestaña de Copias.
- **Organización**: agrupa conexiones en **perfiles-contenedor (workspaces)** independientes, en carpetas dentro de cada workspace, **conexiones favoritas** y vistas de la sidebar (workspace actual, todos los perfiles, favoritos), búsqueda rápida con selector **«Buscar en»** (el perfil actual, uno concreto o todos) y duplicación de conexiones / sesiones desde el menú contextual. **Orden alfabético o manual** de carpetas y conexiones: en modo manual, «Mover arriba / abajo» desde el menú contextual de cada carpeta o máquina. Los **perfiles-contenedor también se ordenan**: arrastrándolos en la lista del menú ≡, con «Mover este perfil» o con `Alt+↑/↓`, y el orden viaja con la sincronización.
- **Personalización**: 12 temas base integrados y una biblioteca ampliada de 223 temas Rustty v2 precargados para interfaz y terminal, además de ajustes de cursor, scrollback y *bell*. Posibilidad de importar temas personalizados en formato JSON v2 con tokens de UI y terminal; consulta la [guía para crear un tema personalizado](web/docs/Temas.md#crear-un-tema-personalizado). **Tamaño de la interfaz ajustable** (rail, sidebar, pestañas y modales) independiente del terminal, con control en Preferencias y atajos `Ctrl+Alt` con `+` / `-` / `0`, y **densidad de la interfaz** en tres niveles (Espaciosa / Cómoda / Compacta). En Preferencias → Apariencia hay además ajustes de **accesibilidad** (contraste reforzado, reducir movimiento, foco visible, contraste mínimo del terminal y modo daltónico) y las **descripciones al pasar el ratón** o al llegar con el teclado, propias de Rustty para que también se vean en Linux y desactivables. La ventana de **Preferencias se mueve y se redimensiona** y recuerda su posición y tamaño.
- **Internacionalización**: interfaz traducida a español, inglés, francés, portugués, alemán, chino tradicional e indonesio. (Traducciones realizadas con IA)

## Atajos de teclado

Rustty incluye un **editor de atajos** en Preferencias → *Atajos* que permite reasignar cualquier acción con captura en vivo (pulsa "Editar" y la nueva combinación). Los atajos por defecto son:

| Atajo                          | Acción                                                 |
|--------------------------------|--------------------------------------------------------|
| `Ctrl+Shift+N`                 | Nueva conexión                                         |
| `Ctrl+Shift+T`                 | Nueva consola local                                    |
| `Ctrl+W`                       | Cerrar pestaña activa                                  |
| `Ctrl+Tab`                     | Pestaña siguiente                                      |
| `Ctrl+Shift+Tab`               | Pestaña anterior                                       |
| `Ctrl+,`                       | Abrir preferencias                                     |
| `Ctrl+Alt+C`                   | Copiar selección del terminal                          |
| `Ctrl+Alt+V`                   | Pegar en el terminal                                   |
| `Ctrl+P`                       | Pegar la contraseña del perfil activo en el shell      |
| `Ctrl+Shift+E`                 | Abrir el editor multilínea de comandos                 |
| `Ctrl+Shift+P`                 | Abrir la paleta de comandos global                     |
| `Ctrl+K`                       | Buscar conexiones desde cualquier vista                |
| `Ctrl+F`                       | Buscar dentro del buffer del terminal                  |
| `Alt+↑` / `Alt+↓`             | Bloque de comando OSC 133 anterior / siguiente         |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Aumentar / disminuir / restablecer el tamaño de fuente |

La navegación por bloques solo consume `Alt+↑/↓` cuando el shell emite OSC 133
y existe un destino; en caso contrario las teclas siguen llegando al remoto.

## CLI SSH

Rustty también puede usarse desde terminal para trabajar con conexiones SSH guardadas:

```bash
rustty -l
rustty --list
rustty -l --json
rustty -c <nombre|id|ip|host>
rustty --connect <nombre|id|ip|host>
rustty -c <nombre|id|ip|host> --exec "uptime"
rustty -c <nombre|id|ip|host> -- hostname
rustty -c <nombre|id|ip|host> "hostname"
rustty -c <nombre|id|ip|host> --tty -- sudo systemctl status nginx
rustty -c <perfil> --script parche.sh --sudo --timeout 60
rustty --workspace Produccion --exec "uptime" --ndjson
rustty -c <perfil> -r --get /var/www/sitio ./copias/
rustty --import conexiones.json --workspace Clientes
rustty -c <perfil> --host-key SHA256:… --exec "uptime"
rustty --workspace Produccion --accept-host-key --exec "uptime"
```

`-c` reutiliza los datos del perfil, el keyring del sistema, `known_hosts`, ProxyJump, keepalive, agent forwarding y la compatibilidad legacy configurada en la conexión. Si una contraseña o passphrase no está guardada en el keyring, la pedirá en la terminal sin mostrarla. La contraseña del perfil vale también en servidores que solo admiten `keyboard-interactive` (PAM), y un segundo factor se pregunta por la terminal. Para scripts sin terminal, `--host-key <huella>` acepta solo esa huella SHA256 del servidor sin tocar `known_hosts` y `--accept-host-key` aprende la de un servidor desconocido sin preguntar.

Cuando se añade un comando remoto, Rustty abre un canal SSH `exec`, escribe `stdout`/`stderr` en la terminal local y termina con el código de salida remoto. `--exec` es la forma recomendada para comandos con comillas o tuberías; `--` acepta una forma breve similar a `ssh`, y el texto extra después del perfil queda como alias cómodo. `--tty` solicita pseudo-terminal para comandos que lo necesiten, como algunos usos de `sudo`.

Con `--workspace`, `--group` o `--all` el comando se ejecuta en todos los perfiles SSH que casen, varios a la vez: la salida llega agrupada por servidor, como un array con `--json` o **línea a línea según termina cada uno** con `--ndjson`. `--get` y `--put` copian por SFTP un fichero o, con `-r`, una carpeta entera (los enlaces simbólicos se omiten y un fichero que falla no detiene el resto). La referencia completa —códigos de salida, entrada estándar, `--import`, limitaciones— está en [`web/docs/CLI.md`](web/docs/CLI.md).

## Instalación

En cada release de GitHub encontrarás binarios precompilados para Linux, Windows y macOS. Puedes descargarlos desde la página de [Releases](https://github.com/Aleixenandros/Rustty/releases) o desde la web del proyecto: [rustty.es/descargas](https://rustty.es/descargas).

### Instalación rápida con script

En Linux y macOS puedes instalar Rustty con el script oficial:

```bash
curl -sSf https://rustty.es/install.sh | sh
```

El script consulta la última release publicada, detecta tu sistema y descarga el artefacto adecuado. Internamente invoca `sudo` solo cuando lo necesita el gestor de paquetes; **no** ejecutes `sudo sh` sobre todo el script.

Si prefieres revisarlo antes:

```bash
curl -sSf https://rustty.es/install.sh -o install.sh
less install.sh
sh install.sh
```

| Sistema detectado | Artefacto usado | Instalación |
| --- | --- | --- |
| Arch / Manjaro / EndeavourOS | `.pkg.tar.zst` | `sudo pacman -U` |
| Debian / Ubuntu / Mint | `.deb` | `sudo apt-get install` |
| Fedora / RHEL / CentOS / Rocky / AlmaLinux | `.rpm` | `sudo dnf install` |
| openSUSE / SUSE | `.rpm` | `sudo zypper install` |
| Otras distribuciones Linux | `AppImage` | copia en `~/.local/bin/rustty` |
| macOS (Apple Silicon e Intel) | `.app.tar.gz` | extrae en `~/Applications/Rustty.app` |

Para actualizar a una nueva versión, vuelve a ejecutar el mismo comando. En Linux reemplazará el paquete mediante el gestor correspondiente; en macOS reemplazará `~/Applications/Rustty.app`.

> El instalador automático no está disponible para Windows. Usa el MSI, NSIS o portable de la release.

### Linux

Rustty necesita **WebKitGTK 4.1** y **libayatana-appindicator** en tiempo de ejecución (en la mayoría de distribuciones ya están instalados o se resuelven como dependencia al instalar el paquete).

- **AppImage (`Rustty_<version>_amd64.AppImage`)** — portable, no requiere instalación:

  ```bash
  chmod +x Rustty_*_amd64.AppImage
  ./Rustty_*_amd64.AppImage
  ```

- **.deb (Debian / Ubuntu / Mint / ...)**:

  ```bash
  sudo apt install ./Rustty_*_amd64.deb
  ```

- **.rpm (Fedora / openSUSE / RHEL / ...)**:

  ```bash
  sudo dnf install ./Rustty-*-1.x86_64.rpm        # Fedora
  sudo zypper install ./Rustty-*-1.x86_64.rpm     # openSUSE
  ```

- **.pkg.tar.zst (Arch / Manjaro / EndeavourOS / ...)**:

  ```bash
  sudo pacman -U Rustty-*-1-x86_64.pkg.tar.zst
  ```

- **Flatpak (`Rustty-<version>-x86_64.flatpak`)** — bundle autocontenido, sin añadir remotos:

  ```bash
  flatpak install ./Rustty-*-x86_64.flatpak
  flatpak run es.rustty.Rustty
  ```

  Requiere el runtime `org.gnome.Platform 50` (Flatpak lo descarga la primera vez). WebKitGTK viene dentro del runtime, así que aquí no hace falta instalarlo en el sistema.

### Windows

La forma recomendada es **winget**:

```powershell
winget install rustty
```

O descarga un binario directamente del release:

- **MSI (`Rustty_<version>_x64.msi`)** — instalador tradicional. Doble clic y seguir el asistente.
- **NSIS (`Rustty_<version>_x64-setup.exe`)** — instalador alternativo, más ligero.
- **Portable (`Rustty_<version>_x64-portable.exe`)** — ejecutable único sin instalar, ideal para memorias USB o equipos bloqueados.

En todos los casos se requiere **Microsoft Edge WebView2 Runtime** (ya incluido en Windows 10 22H2 y Windows 11). Si tu sistema no lo tiene, el instalador MSI/NSIS lo descargará automáticamente; para el portable, instálalo a mano desde [aquí](https://developer.microsoft.com/microsoft-edge/webview2/).

> Los binarios de Windows **aún no están firmados** (la firma de código está en evaluación; ver [`CODE_SIGNING.md`](CODE_SIGNING.md)). Mientras tanto, algún antivirus puede marcar un falso positivo: verifica el `sha256` publicado en el release.

#### Modo portable real

Cuando Rustty se ejecuta como `Rustty_<version>_x64-portable.exe` (filename con sufijo `-portable.exe`), **no usa `%APPDATA%`**. Almacena toda la configuración en una carpeta `.conf\com.rustty.app\` creada automáticamente **junto al propio ejecutable**. Esto incluye `profiles.json` y otros datos de la app, así que el USB queda *self-contained*: cópialo a otro equipo y la configuración viaja con él.

Salvedades:

- El **keyring de Windows** (Credential Manager) sigue siendo del usuario que ejecuta el binario, no del USB. Para mover credenciales entre equipos puedes usar una base **KeePass `.kdbx`** junto al portable o activar la sincronización E2E de contraseñas guardadas en **Preferencias → Copias de seguridad**.
- El estado de la ventana (tamaño, posición) sí se guarda en el perfil de usuario (plugin `tauri-plugin-window-state`); la sesión visual del USB no es 100% portable.
- Si renombras el `.exe` y le quitas el sufijo `-portable.exe`, vuelve al modo normal y leerá `%APPDATA%\com.rustty.app\`.

### macOS (Apple Silicon e Intel)

Las builds se firman con **Developer ID Application** y se notarizan con el servicio de Apple, así que Gatekeeper no muestra avisos en una instalación limpia.

La forma más rápida es el instalador automático (ver [Instalación rápida con script](#instalación-rápida-con-script)): `curl -sSf https://rustty.es/install.sh | sh`. O descarga un binario directamente del release:

- **DMG (`Rustty_<version>_universal.dmg`)**: abrir el `.dmg` y arrastrar `Rustty.app` a `Aplicaciones`.
- **App bundle (`Rustty_<version>_universal.app.tar.gz`)**: descomprimir y ejecutar `Rustty.app`.

> El paquete es **universal**: el mismo fichero sirve para los Mac con Apple Silicon y para los Mac con Intel. Las versiones hasta la 2.28.0 sólo se publicaron para Apple Silicon (`_aarch64`) y no arrancan en un Mac Intel.

### Verificación de integridad

Junto a cada artefacto se publica su `.sig` (firma del updater de Tauri) y, desde la v1.68.0, un fichero **`SHA256SUMS.txt`** con la huella de todos los artefactos del release:

```bash
# Descarga SHA256SUMS.txt y el artefacto que quieras, en el mismo directorio:
sha256sum --check --ignore-missing SHA256SUMS.txt
```

Ese manifiesto lleva además una **atestación de procedencia** de GitHub, que lo ata al workflow, al commit y al runner que lo produjeron. Comprobarla no depende de la integridad de la página del release, así que responde a la pregunta que el `sha256` por sí solo no puede responder —«¿y si quien alteró el binario alteró también el número de al lado?»—:

```bash
gh attestation verify SHA256SUMS.txt --repo Aleixenandros/Rustty
```

Los binarios de **macOS** están firmados con Apple Developer ID y notarizados, y las **actualizaciones automáticas** van firmadas con minisign y se verifican contra la clave pública embebida. La firma de código de **Windows** está en evaluación. El modelo de firma completo (mecanismos, roles, construcción verificable y cómo verificar una descarga) está en [`CODE_SIGNING.md`](CODE_SIGNING.md).

## Tecnologías utilizadas

- **Backend**: [Rust](https://www.rust-lang.org/) — 100% puro para SSH/SFTP y FTPS sobre `rustls` (sin dependencia de `libssh2`).
- **Framework de App**: [Tauri v2](https://tauri.app/)
- **Frontend**: [Vite](https://vitejs.dev/) + Vanilla JavaScript / CSS
- **Terminal**: [xterm.js](https://xtermjs.org/)
- **Protocolos**: [russh](https://github.com/Eugeny/russh) (SSH), [russh-sftp](https://github.com/AspectUnk/russh-sftp) (SFTP), [`suppaftp`](https://github.com/veeso/suppaftp) (FTP/FTPS), [IronRDP](https://github.com/Devolutions/IronRDP) (escritorio RDP integrado)
- **Seguridad**: [keyring-rs](https://github.com/hwchen/keyring-rs), [keepass-rs](https://github.com/sseemayer/keepass-rs)

## Copias de seguridad y sincronización

Rustty incluye una pestaña **Preferencias → Copias de seguridad** con tres flujos:

- **Sincronización en la nube**: Google Drive, iCloud Drive, Carpeta local / NAS o WebDAV.
- **Backup cifrado**: exporta/importa un `.rustty-sync.bin` cifrado con tu passphrase, independiente de cualquier backend.
- **Datos locales**: export/import JSON de perfiles para interoperabilidad y copias simples.

La sincronización es opt-in y cifra el estado antes de subirlo. Se sincronizan perfiles, preferencias, temas personalizados, atajos, notas de conexión y snippets. Las **contraseñas/passphrases guardadas** tienen su propio check: si lo activas, Rustty lee los secretos `password:<profile_id>` / `passphrase:<profile_id>` del keyring local, los mete en el blob cifrado E2E y los restaura en el keyring de otros equipos. La base KeePass desbloqueada y rutas locales como `keepassPath` o `keepassKeyfile` nunca se sincronizan.

Los exports JSON locales de conexiones/carpetas/workspaces preguntan antes de incluir secretos. Si eliges incluirlos, el JSON contiene credenciales legibles; usa preferiblemente el backup cifrado `.rustty-sync.bin` para transportar contraseñas.

La sincronización comprueba el estado al iniciar la app, se dispara cuando detecta cambios locales (debounce de 1 minuto) y, si lo activas, también de forma **periódica con el intervalo que tú elijas** (1–60 min o desactivada, en Preferencias → Copias de seguridad) para recoger cambios de otros equipos sin reiniciar. Si el contenido lógico local y remoto ya coincide, no reescribe el blob remoto, no crea un snapshot nuevo y no toca la interfaz. Antes de sobrescribir un blob remoto distinto se guarda un snapshot cifrado; al pulsar el estado de la sincronización en la barra lateral se abren las **versiones** guardadas, con lo que cambiaría cada una, para recuperar solo lo que elijas.

Además: la **primera sincronización** contra un servidor ya poblado muestra una vista previa (qué se añadiría, cambiaría o borraría) y pide confirmación; un **registro de actividad** cuenta qué hizo cada pasada y desde qué equipo (cada equipo puede tener nombre propio); al **cerrar la app** con cambios pendientes se hace una sincronización final rápida (desactivable); los cortes de red se muestran como estado «sin conexión» con reintento automático; la passphrase tiene **medidor de fortaleza, generador local y un asistente de rotación** que re-cifra el estado remoto (y opcionalmente el histórico); y un botón permite **eliminar del servidor** el estado cifrado y todas las copias.

Backends:

- **Google Drive**: OAuth en navegador con callback local; Rustty usa el espacio `appDataFolder` y guarda el refresh token en el keyring.
- **iCloud Drive**: escribe en la carpeta local de iCloud Drive en macOS y deja que el sistema sincronice.
- **Carpeta local / NAS**: útil para Syncthing, carpetas compartidas o clientes cloud externos.
- **WebDAV**: compatible con Nextcloud, ownCloud y servidores WebDAV genéricos.

## Desarrollo y Construcción

Si deseas compilar el proyecto desde el código fuente, sigue estos pasos:

### Requisitos previos

1. **Rust**: [Instalar Rust](https://www.rust-lang.org/tools/install). La versión la fija `src-tauri/rust-toolchain.toml` (hoy 1.99.1) y `rustup` la descarga sola la primera vez que compilas.
2. **Node.js**: v24 recomendado para igualar el workflow de CI.
3. **Dependencias de sistema**:

   #### Linux (compilación)

    **Ubuntu / Debian**:

    ```bash
    sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf libdbus-1-dev libssl-dev pkg-config
    ```

    **Fedora**:

    ```bash
    sudo dnf install webkit2gtk4.1-devel libayatana-appindicator-devel librsvg2-devel dbus-devel openssl-devel
    ```

    **Arch Linux**:

    ```bash
    sudo pacman -S webkit2gtk-4.1 libayatana-appindicator librsvg dbus openssl
    ```

    **openSUSE**:

    ```bash
    sudo zypper install webkit2gtk3-devel libayatana-appindicator3-devel librsvg-devel dbus-1-devel libopenssl-devel
    ```

   #### macOS (compilación)

    Es necesario tener instaladas las **Xcode Command Line Tools** y [Homebrew](https://brew.sh/).

    ```bash
    brew install openssl pkg-config
    ```

   #### Windows (compilación)

    Es necesario instalar las [Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) y tener instalado el **WebView2 Runtime** (incluido por defecto en Windows 10 y 11).

### Pasos para ejecutar en desarrollo

1. Clona el repositorio:

    ```bash
    git clone https://github.com/Aleixenandros/Rustty.git
    cd Rustty
    ```

2. Instala las dependencias de Node.js:

    ```bash
    npm install
    ```

3. Ejecuta la aplicación en modo desarrollo:

    ```bash
    npm run tauri dev
    ```

### Construcción para producción

Para generar el ejecutable optimizado para tu sistema operativo:

```bash
npm run tauri build
```

El binario y los paquetes (`.deb`, `.rpm`, `.AppImage`, `.msi`, `.dmg`, según plataforma) quedan en `src-tauri/target/release/bundle/`.

### Release automático

El workflow de GitHub Actions (`.github/workflows/build.yml`) compila binarios para Linux, Windows y macOS (universal: Apple Silicon e Intel) al empujar un tag `v*`:

La fuente única de versión es `package.json`. Para preparar una release, cambia sólo el campo `version` ahí y ejecuta:

```bash
npm run sync-version
```

Ese comando sincroniza `Cargo.toml`, `Cargo.lock` y `package-lock.json`. La web pública resuelve su versión desde la última release de GitHub, no desde `package.json`. `npm run build`, `npm run tauri dev` y `npm run tauri build` también ejecutan la sincronización automáticamente.

```bash
git tag v1.0.0
git push --tags
```

Los artefactos quedan en un release de GitHub en modo borrador.

Para que las builds oficiales incluyan Google Drive, define estos secretos en GitHub Actions:

```text
RUSTTY_GOOGLE_DRIVE_CLIENT_ID
RUSTTY_GOOGLE_DRIVE_CLIENT_SECRET
```

## Rutas de datos

- **Linux**: `~/.local/share/com.rustty.app/` (perfiles, configuración)
- **macOS**: `~/Library/Application Support/com.rustty.app/`
- **Windows**: `%APPDATA%\com.rustty.app\`

Las contraseñas no se guardan en estos ficheros: viven en el keyring del sistema con el servicio `rustty`, o se resuelven desde una base KeePass referenciada por UUID. Si activas la sync de contraseñas, solo viajan dentro del blob cifrado E2E y se rehidratan de nuevo al keyring local.

La configuración de sincronización vive en `sync_config.json` y el último snapshot local en `sync_state.json` (que se limpia al desactivar la sincronización). Los secretos de sync (passphrase maestra, contraseña WebDAV y token OAuth y client secret de Google Drive) se guardan en el keyring del sistema.

---

## 📄 Licencia

Rustty se distribuye bajo la licencia [Apache License, Version 2.0](LICENSE).

```text
Copyright 2026 Alejandro Soriano

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0
```

Ver el fichero [NOTICE](NOTICE) para las atribuciones requeridas al redistribuir.

---
