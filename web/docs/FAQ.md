# FAQ

## Estoy en 1.67.0–2.0.0 y «Comprobar actualizaciones» da un error

Esas versiones llevan un fallo por el que la comprobación falla con
`ReferenceError: normalizeVersion` **precisamente cuando hay una versión nueva
que ofrecer**. Descarga la última versión a mano una única vez desde
[Descargas](/descargas) (o el release de GitHub) e instálala encima: perfiles,
preferencias y copias se conservan tal cual. Desde la 2.0.1 el updater vuelve
a funcionar con normalidad.

## ¿Rustty sube mis contraseñas a la nube?

Solo si lo activas explícitamente. En **Preferencias → Copias de seguridad** puedes marcar **Contraseñas guardadas (cifradas E2E)**. Entonces Rustty lee las contraseñas/passphrases del keyring local, las cifra dentro de `rustty-sync.bin` con tu passphrase y las restaura en el keyring de otros equipos.

La base KeePass desbloqueada nunca se sube. Si no marcas ese check, la sincronización incluye perfiles, carpetas, preferencias, temas, notas, snippets, atajos y metadatos de credenciales maestras/variables, pero no valores secretos.

## ¿Qué pasa si pierdo la passphrase de sincronización?

Rustty no puede recuperar el contenido cifrado. Tendrás que crear un estado remoto nuevo o importar una copia cuya passphrase recuerdes.

## ¿Google Drive puede leer mis perfiles?

No debería poder leer el contenido útil: Rustty sube `rustty-sync.bin` ya cifrado con `age`. Además usa `appDataFolder`, un espacio privado de la app, en vez de pedir acceso amplio a tus ficheros visibles.

## ¿Puedo usar OneDrive o Dropbox?

Sí, usando sus clientes de escritorio y seleccionando una carpeta local sincronizada en **Carpeta local / NAS**. La integración OAuth directa de la v1 se limita a Google Drive.

## ¿Cuándo sincroniza Rustty?

Al arrancar la app y cada vez que detecta un cambio local relevante (debounce de 1 minuto para agrupar ráfagas de renombrado/movimiento/borrado). No hay intervalo periódico ni botón de "Auto-sync Sí/No": la sincronización es por evento. Si pulsas **Sincronizar ahora**, se ejecuta al momento.

## ¿Rustty conserva versiones anteriores del backup remoto?

Sí. Antes de sobrescribir `rustty-sync.bin`, Rustty guarda un snapshot cifrado. Conserva 30 copias por defecto y puedes cambiar ese número en **Copias históricas**.

## ¿Puedo volver a una copia anterior?

Sí. Pulsa el estado de la sincronización en el pie de la barra lateral: se abre la lista de versiones, con lo que cambiaría cada una. Marca lo que quieras recuperar y pulsa **Restaurar lo marcado**; lo que has creado después no se toca.

## ¿Por qué al abrir la app comprueba actualizaciones?

La comprobación al iniciar es opcional. Puedes activarla o desactivarla en **Preferencias → Acerca de → Comprobar al iniciar**. La comprobación consulta la última release publicada en GitHub.

## ¿Cómo se actualiza Rustty?

En **Windows**, **macOS** y **AppImage de Linux**, Rustty se **actualiza desde dentro de la app**: descarga la nueva versión (verificando su firma), la instala y se reinicia. Lánzalo desde **Preferencias → Acerca de → Comprobar actualizaciones**, o deja activado **Comprobar al iniciar**.

En el resto de formatos de Linux (`.deb`, `.rpm`, Flatpak, Arch) la actualización la hace tu **gestor de paquetes**; Rustty solo te avisa y abre la página de descargas. En Windows, si actualizas con instalador, el `.msi` actualiza in-place; con el `.exe` (NSIS) elige "Uninstall before installing" (conserva tus datos).

## ¿Puedo añadir notas a una conexión?

Sí. Haz clic derecho sobre una conexión → **Añadir nota** y escribe en Markdown, con previsualización en vivo. Cada nota se guarda como un archivo `.md`, se sincroniza y puede mostrarse como **panel runbook** junto a la sesión con casillas de tarea. Más detalles en la [guía de notas](?page=Notas).

## ¿Rustty trae cliente RDP, VNC o Telnet integrado?

RDP, opcionalmente; VNC y Telnet, no. Por defecto los tres se abren en clientes externos del sistema. RDP usa `xfreerdp`/`rdesktop`, `mstsc` o el cliente registrado, pero en Preferencias → RDP puedes elegir verlo dentro de la pestaña con el cliente integrado de Rustty (portapapeles compartido y carpeta compartida opcionales). VNC usa un visor VNC como TigerVNC o el manejador `vnc://`; Telnet abre el comando `telnet` en una terminal externa. Más detalles en [Clientes externos](?page=ClientesExternos).

## ¿Los snippets y comandos locales se sincronizan?

Los **snippets remotos** sí: viajan dentro del backup cifrado como `snippet:<id>` y aparecen también en la paleta de comandos. Los **comandos locales** no se sincronizan porque pueden depender de rutas, binarios o asociaciones propias de este equipo.

## ¿Los scripts guardan contraseñas o se sincronizan?

No guardan contraseñas, pero sí se sincronizan. Los scripts se guardan en un `scripts.json` local que **nunca contiene contraseñas**: los pasos de contraseña solo referencian el keyring o una entrada KeePass, y la salida que muestra el panel redacta los secretos enviados. Desde la v2.31.0 viajan cifrados con la sincronización (casilla **Scripts y recetas**). También puedes exportar un script como Markdown desde el panel de Scripts e importarlo en otro equipo. Más detalle en la [guía de scripts](?page=Scripts).

## ¿Se pueden grabar scripts directamente a partir de lo que tecleo en la terminal?

Sí. Rustty incluye un grabador interactivo (botón **Grabar desde la sesión…** en el panel de Scripts). Cuando está activo en una sesión SSH conectada, captura los comandos que envías e inserta automáticamente las esperas al prompt. Por seguridad, las contraseñas introducidas bajo eco apagado se detectan heurísticamente y no se graban literales; en su lugar, se genera un paso genérico para que asocies tu credencial guardada al terminar la grabación.

## ¿iCloud necesita Client ID o secret?

No. iCloud Drive se usa como carpeta local de macOS; Rustty escribe el blob cifrado y el sistema se encarga de subirlo.

## ¿Qué son los perfiles-contenedor (workspaces)?

Son árboles independientes de carpetas y conexiones que conviven en la misma instalación. Te permiten separar, por ejemplo, **Trabajo** y **Personal**, o un cliente de otro. Se crean, renombran, eliminan y conmutan desde el popover del botón **≡** de la cabecera de la sidebar. Cada conexión guarda el `workspace_id` al que pertenece y la lista, el dashboard y la búsqueda se filtran por el workspace activo. Los workspaces viajan con la sincronización en la nube.

## ¿Dónde están mis datos locales?

En el directorio de datos de Tauri:

- Linux: `~/.local/share/com.rustty.app/`
- macOS: `~/Library/Application Support/com.rustty.app/`
- Windows: `%APPDATA%\com.rustty.app\`

## ¿Rustty recuerda el tamaño de la ventana?

Sí. Rustty guarda tamaño, posición y estado maximizado para que no tengas que redimensionar la ventana en cada arranque.

## ¿Los túneles SSH se cierran solos?

Sí. Los túneles viven asociados a una sesión SSH. Si cierras la sesión o la pestaña, Rustty cierra los listeners locales/remotos que haya creado para ella.

## ¿Puedo abrir túneles sin entrar primero en la pestaña SSH?

Sí. El botón **⇄** del rail lateral abre la vista global de túneles. Desde ahí puedes elegir un perfil SSH, crear un túnel nuevo o arrancar uno guardado. Si el perfil no tiene una sesión activa, Rustty abre la conexión y levanta el túnel al conectar.

## ¿Puedo guardar túneles por perfil?

Sí. En el panel **⇄** puedes marcar **Guardar** para persistir el túnel, o **Auto** para que se abra automáticamente al conectar ese perfil.

## ¿Por qué las transferencias SFTP iban tan lentas?

Hasta la 1.2.x el camino SFTP era serie con buffer de 64 KiB, así que el techo de velocidad era `chunk_size / RTT` (~5 MB/s con 12-15 ms de latencia). Desde la **1.3.0** Rustty mantiene **varias peticiones SFTP en vuelo** con chunks de 256 KiB, lo que satura el ancho de banda real en lugar de quedarse limitado por la latencia. El número de peticiones en paralelo es **configurable** en **Preferencias → FTP/SFTP** (`sftpMaxConcurrent`, 4 por defecto); súbelo para más velocidad o bájalo para servidores con límite de handles (p. ej. Hetzner Storage Box).

## Una URL larga aparece partida en varias líneas y no puedo hacer clic ni copiarla entera

Depende de **quién** partió la línea. Si el terminal la envuelve visualmente porque no cabe en el ancho de la ventana (salto "blando"), Rustty la trata como una sola URL: se puede pulsar entera y copiarla selecciona el texto seguido, sin saltos de línea de por medio. El problema aparece cuando es el **programa remoto** quien decide insertar saltos de línea reales dentro de la URL —algunas herramientas de CLI, sobre todo flujos de login OAuth, envuelven las URLs largas "a mano" antes de imprimirlas—. En ese caso son líneas de verdad distintas para cualquier terminal, Rustty incluido: no hay forma de reconstruir la URL original a partir de fragmentos separados por saltos reales. Si te lo encuentras, la salida suele traer la URL completa igualmente (aunque partida); cópiala a mano uniendo los fragmentos, o usa la opción del programa para abrir el navegador automáticamente si la ofrece.

Desde la **1.58.0**, además, Rustty pide el tamaño real de tu ventana para el pseudo-terminal remoto desde el primer instante de la conexión (antes usaba un 80×24 fijo hasta el primer redimensionado). Esto reduce los casos en los que un programa lanzado nada más conectar —un banner, un `motd`, un script de arranque— formatea su salida pensando en un terminal mucho más estrecho del real.

## ¿Por qué la sidebar cambia sola al moverme entre pestañas?

Es intencional: cuando activas una pestaña asociada a un perfil, Rustty abre su workspace/carpeta en la sidebar y marca esa conexión. Así puedes ubicar rápidamente qué perfil corresponde a la sesión activa.

## ¿Por qué ahora me pide confirmar la huella al conectar a un servidor nuevo?

Porque el aviso de "la clave del servidor ha cambiado" solo te protege *después* de haber aprendido la clave buena. Si alguien se interpone ya en esa primera conexión, su clave sería la que Rustty recordara como legítima y ninguna alarma saltaría nunca. Comprueba la huella con el administrador del servidor por un canal de confianza y acéptala una vez; a partir de ahí no se te vuelve a preguntar por ese servidor. Si prefieres el comportamiento anterior, desactiva **Confirmar la huella en la primera conexión** en Preferencias → Seguridad. En la CLI, que respeta esa misma preferencia, un script sin terminal puede además fijar la huella esperada con `--host-key <huella>` (sin tocar `known_hosts`) o aprender la de un servidor desconocido con `--accept-host-key`; ver la [guía de la CLI](?page=CLI).

## He abierto Rustty otra vez y me ha traído la ventana que ya tenía. ¿Es un fallo?

No, es deliberado. Dos ventanas de Rustty trabajando sobre el mismo fichero de conexiones pueden pisarse los cambios entre ellas, así que al relanzar la app se te devuelve la ventana existente. La línea de comandos (`rustty -c perfil`) sigue funcionando con la app abierta.

## ¿Qué pasa si el fichero de conexiones se corrompe?

Rustty guarda siempre una copia de la última versión válida. Si al arrancar el fichero no se puede leer (un corte de luz a mitad de un guardado, por ejemplo), lo aparta con el nombre `profiles.json.corrupt-<fecha>`, **restaura la copia buena** y te avisa. El fichero dañado nunca se borra, por si quisieras rescatar algo de él a mano. Si no hubiera copia previa, te lo dice explícitamente para que no guardes cambios encima hasta decidir qué hacer.

## ¿Qué es el fichero `profiles.json.v1-<fecha>.bak` que ha aparecido?

Es una **copia de seguridad automática**. Cuando una versión nueva de Rustty necesita cambiar el formato interno de tus ficheros de datos (conexiones, credenciales o scripts), guarda antes una copia intacta del original con ese nombre y **no la borra nunca**. Sirve para dos cosas: recuperar tus datos si algo fuera mal durante la actualización, y volver a una versión anterior de Rustty (que no entiende el formato nuevo) restaurando esa copia sobre el fichero original. Puedes borrarla a mano si estás seguro de que ya no la necesitas.

## He instalado una versión anterior y Rustty dice que no puede leer mis conexiones

Es a propósito, y tus datos están intactos. Si el fichero lo escribió una versión **más reciente** que la instalada, Rustty se detiene y lo dice en vez de intentar interpretarlo: si lo hiciera, lo tomaría por un fichero dañado y acabaría escribiendo encima, perdiendo lo que hubieras hecho con la versión nueva. Tienes dos salidas: volver a instalar la versión reciente (lo más simple), o restaurar a mano la copia `profiles.json.v1-<fecha>.bak` que se guardó al actualizar.

## Cierro el portátil y al abrirlo mis sesiones parecen conectadas pero no responden

Es lo que pasaba antes: la conexión moría mientras el equipo dormía y nadie se enteraba. Ahora Rustty nota que ha estado suspendido, comprueba las sesiones abiertas y te avisa de las que ya no responden. En Preferencias → Seguridad puedes pedirle además que **reconecte** las caídas (lo hace de forma escalonada, para no saturar el servidor) o que no haga nada.
