# Seguridad

Rustty está diseñado como aplicación local-first: no requiere cuenta propia, no envía telemetría y no tiene servidores de Rustty entre tu equipo y tus máquinas.

## Pestaña Seguridad

**Preferencias → Seguridad** reúne las opciones sensibles en un solo lugar bajo un principio claro: Rustty **nunca bloquea** una acción; siempre ofrece opciones y deja que tú elijas el comportamiento. Allí encontrarás el ajuste de pegado de contraseña con broadcast, la confirmación de pegados peligrosos, el guardado de pantalla para restaurar, la gestión de `known_hosts` y la retención de logs de sesión.

![Preferencias → Seguridad](img/seguridad.png)

## Credenciales

- Las contraseñas guardadas van al keyring del sistema operativo.
- Las passphrases de claves privadas también pueden guardarse en el keyring.
- Las bases KeePass se descifran solo en memoria mientras están desbloqueadas.
- Los perfiles no guardan contraseñas en texto plano.
- Los **usuarios adicionales** de un perfil guardan sus secretos en el keyring bajo claves propias (`password:<perfil>:<id>` / `passphrase:<perfil>:<id>`), nunca en `profiles.json`; se sincronizan solo con el opt-in de contraseñas, como los de la identidad principal.
- La sincronización de contraseñas guardadas es opcional y viaja cifrada E2E dentro de `rustty-sync.bin`.
- La base KeePass desbloqueada nunca se sincroniza.
- En Unix, los ficheros locales sensibles (`profiles.json`, `credentials.json` y las notas `notes/*.md`) se escriben con permisos privados `0600`.

## Ficheros locales: la ruta la eliges tú

Importar y exportar (temas, conexiones, runbooks, atajos, diagnósticos, backups cifrados, la imagen de fondo del terminal…) pasa siempre por el **diálogo de ficheros del sistema**, y ese diálogo lo abre el núcleo de la aplicación, no la interfaz web. Lo que recibe la interfaz es la ruta, para enseñarla, y un **permiso** que vale para una sola operación —leer o escribir, no las dos— sobre esa ruta y durante quince minutos. Si un enlace de la ruta se cambia después de elegirla para apuntar a otro sitio, la operación se rechaza. Así, aunque algo llegara a ejecutar código en la interfaz, no podría leer tus claves de `~/.ssh` ni reescribir tus ficheros sin que tú los eligieras.

Al importar `~/.ssh/config`, sus `Include` se leen sin preguntar solo si están dentro de `~/.ssh` (o del `ssh` del sistema) y nunca si el fichero contiene una clave privada; un `Include` que apunte fuera aparece en la lista de lo no importado.

El panel de archivos local del SFTP es otra cosa: es un gestor de ficheros y trabaja con las carpetas por las que navegas. Aun así, desde la versión 2.15 **no puede tocar la carpeta de datos de Rustty** —ni descargar encima de un fichero de ahí, ni borrar, renombrar o crear nada dentro—: sobrescribir la lista de comandos autorizados anularía su diálogo de autorización. Y **subir algo sensible pide confirmación con un diálogo del sistema**: un fichero que parece una clave privada (por su contenido, no por su nombre), lo demás de `~/.ssh` salvo lo público y lo que salga de la carpeta de datos, como los registros de sesión. Los detalles están en la [guía de SFTP](?page=SFTP).

## Notas de conexión

Las notas son archivos Markdown (`notes/<id>.md`) pensados para runbooks: comandos, rutas o pasos de mantenimiento. Se renderizan de forma **segura** (el HTML de la nota se escapa; los enlaces solo abren `http`/`https`/`mailto`), así que una nota sincronizada desde otro equipo no puede inyectar código en la app. **No guardes secretos en las notas**: viajan en la copia E2E como el resto de la configuración (no tras el opt-in de contraseñas), pero su contenido no está pensado para credenciales; para eso usa el keyring, KeePass o las credenciales maestras.

## Snippets y comandos locales

Los snippets se insertan en la terminal activa y pueden sincronizarse dentro del backup cifrado. Trátalos como texto operativo: si contienen comandos destructivos, activa **Pedir confirmación** y revisa si deben enviar `Enter` automáticamente.

Los comandos locales se guardan solo en este equipo (`localStorage`) y **no se sincronizan**. Los de tipo shell se ejecutan con el shell del sistema (`sh -c` o `cmd /C`), así que la confirmación viene activada por defecto y el modal los trata como acciones sensibles. En snippets y comandos locales se resuelven variables internas, `${var:...}` y `${ask:...}`; los marcadores de secretos (`${master:...}` / `${secret:...}`) quedan literales para no exponer valores sensibles en el frontend.

Desde la versión 2.14, la interfaz ya no puede pedir que se ejecute una orden cualquiera: manda la **plantilla** del comando tal como la guardaste, y es el núcleo de la aplicación quien decide.

- **Autorización por equipo.** La primera vez que ejecutas un comando en un equipo —y cada vez que lo editas— aparece un diálogo **del sistema** con la orden completa, que solo tú puedes aceptar. Lo autorizado se recuerda por su huella (SHA-256) en `trusted_local_commands.json`, junto a los datos de la app y con permisos privados. Los comandos que ya tenías antes de actualizar preguntan una vez.
- **Los valores no se interpretan como órdenes.** Cada `${host}`, `${var:...}` o `${ask:...}` llega al shell como **un único argumento**, a través de una variable de entorno: un valor con `;`, `|` o `$(...)` se pasa tal cual y no ejecuta nada. Si tu plantilla contaba con que un `${ask:...}` se partiera en varias palabras, ahora llega entero. En Windows, un valor con comillas o saltos de línea se rechaza, y en todos los sistemas un `${host}`, `${user}` o `${port}` que empiece por `-` (se tomaría por una opción del programa).
- Lo que se garantiza es que **el shell de tu equipo** no reinterpreta los valores. Si la plantilla los entrega a otro intérprete —`sh -c '…'`, `ssh servidor "…"`, `eval`—, ese intérprete sí los analiza: es la orden que escribiste y autorizaste.

La ejecución está **acotada**: un plazo máximo configurable (30 s por defecto, desactivable), un tope de salida capturada y un botón **Cancelar** en el aviso mientras el comando corre. Al cancelar o agotarse el plazo se termina el comando **y el árbol de procesos que haya lanzado**, de modo que un comando que no termina no puede quedarse consumiendo recursos de fondo. Los detalles están en la [guía de scripts y comandos](?page=Scripts).

## Scripts

Los scripts (recetas de pasos sobre conexiones SSH) siguen las mismas reglas que el resto de secretos de Rustty:

- `scripts.json` **nunca guarda contraseñas**: los pasos «Enviar contraseña» almacenan solo la referencia al keyring o el UUID de la entrada KeePass, y las contraseñas se resuelven en el backend al ejecutar.
- Las **credenciales alternativas de una tirada** (credencial maestra, entrada KeePass o usuario/contraseña manuales) no se guardan con el script; las manuales viven solo en memoria durante la ejecución.
- La salida que se emite al panel pasa por **redacción de secretos**: cualquier valor enviado como secreto (incluida la contraseña de conexión) se sustituye por `••••`, también en los mensajes de error y en la previsualización por host.
- Los scripts se sincronizan dentro del blob cifrado E2E y nunca contienen contraseñas; el export es un runbook Markdown sin ids ni secretos.
- Cada host de una tirada abre su propia conexión SSH con la verificación de host key (TOFU) y las opciones del perfil de siempre.

Un script ejecuta comandos reales en tus servidores: revisa la previsualización antes de lanzar y usa el modo canario con objetivos amplios. Ver la [guía de scripts](?page=Scripts).

## Credenciales maestras y variables

En **Preferencias → Credenciales** puedes gestionar las tres fuentes en un solo
lugar: **Locales**, **KeePass** y **Variables**. Una credencial maestra local
(contraseña o token) se guarda una sola vez en el keyring del sistema y se
referencia con `${master:nombre}`; el perfil guarda únicamente la referencia,
nunca el valor, así que **rotar** la credencial actualiza a la vez todos los
perfiles que la usan. Las variables (`${var:nombre}`) son texto plano y sirven
para reutilizar valores comunes como un dominio o un usuario. La vista KeePass
mantiene su base cifrada y su ciclo de bloqueo independientes.

Cada fila local o de variable muestra su referencia, que se **copia al
portapapeles al pulsarla**. La cabecera resume el número de credenciales locales
y el estado de bloqueo de KeePass.

En el formulario de conexión, el selector **Origen de la contraseña** permite elegir entre *Contraseña propia*, *Credencial maestra* o *KeePass*. También puedes **promover** la contraseña propia de un perfil a credencial maestra desde su menú contextual.

Las credenciales maestras forman parte de un **motor de variables** que resuelve marcadores `${...}` al conectar:

- Internos: `${host}`, `${port}`, `${user}`, `${profileName}`, `${workspace}`, `${date}`, `${time}`.
- Entorno: `${env:NOMBRE}`.
- Variables de texto: `${var:nombre}`.
- Credenciales maestras (keyring): `${master:nombre}`.
- Preguntas al conectar: `${ask:Etiqueta}` o `${ask:Etiqueta|opción1|opción2}`, que se piden una vez al abrir la sesión y no se persisten.

Las variables de texto (`${var:nombre}`) y de entorno (`${env:VAR}`) se resuelven además en los campos **host**, **usuario** y **bastion** del perfil, no solo en la contraseña: por ejemplo, un host `servidor.${var:dominio}` se completa al conectar.

> Avisos: usar la misma credencial en varios hosts implica que, si se compromete, quedan afectados todos a la vez. Las credenciales maestras **no** son la passphrase de sincronización ni la contraseña maestra de KeePass: son conceptos distintos.

Los valores de credenciales maestras y secretos se resuelven en el backend en el momento de conectar; nunca se escriben en `profiles.json`, en exports sin cifrar ni en los logs de sesión. Solo viajan en la copia cifrada E2E si activas la opción de incluir secretos.

## Clientes externos

RDP, VNC y Telnet se lanzan fuera del WebView mediante clientes del sistema. Rustty conserva el perfil, las notas, los favoritos y el estado de la pestaña, pero el contenido de esas sesiones no pasa por el terminal embebido.

Si eliges ver RDP **dentro de la pestaña** (cliente integrado), la conexión la abre el backend de Rustty: TLS con verificación por huella (TOFU) antes de enviar ninguna credencial, autenticación NLA y sin la seguridad heredada de RDP. La contraseña se resuelve en el backend y no pasa por la interfaz salvo que la teclees. El portapapeles de ficheros y la carpeta compartida vienen apagados; con ellos activos, el remoto solo escribe en las carpetas que eliges en un diálogo del sistema (nunca una ruta que decida la interfaz), no puede compartirse la carpeta personal entera, `~/.ssh` ni los datos de Rustty, y ofrecer al remoto algo que parezca una clave privada pide confirmación.

RDP usa el flujo normal de secretos de Rustty cuando el cliente/plataforma permite pasar credenciales. Adicionalmente, al usar `xfreerdp` en Linux, se activa la verificación de certificado basada en TOFU (`/cert:tofu`) en lugar de ignorar la verificación en silencio, de modo que el cliente recuerda el certificado del servidor y advierte al usuario si cambia de forma inesperada. Cuando cambia, Rustty muestra la huella recordada y la recibida y deja decidir: si aceptas el cambio, olvida el certificado guardado y vuelve a conectar en la misma pestaña; si lo rechazas, no se modifica nada. La preferencia «Preguntar si el certificado de un servidor RDP cambia» (Preferencias → RDP, activa por defecto) permite volver al aviso con instrucciones manuales. En VNC y Telnet, el visor o cliente externo pide sus propias credenciales; Rustty no inyecta contraseñas VNC/Telnet en procesos externos.

Telnet no cifra el tráfico. Úsalo solo cuando el dispositivo o la red lo exijan y asumiendo que las credenciales y comandos pueden verse en tránsito.

## Sincronización cifrada

Cuando activas sincronización o exportas un backup cifrado, Rustty genera `rustty-sync.bin` con `age` y tu passphrase maestra. El backend remoto recibe ese fichero ya cifrado.

Rustty puede conectar con Google Drive, WebDAV, iCloud Drive o una carpeta local/NAS solo cuando lo configuras expresamente en **Preferencias → Copias de seguridad**.

Antes de sobrescribir el estado remoto, Rustty crea snapshots históricos cifrados. Esto ayuda a recuperar estados anteriores si una sincronización no era la esperada.

Si marcas **Contraseñas guardadas (cifradas E2E)**, Rustty lee del keyring local las contraseñas/passphrases guardadas, las mete en el estado cifrado y las restaura en el keyring local de otros equipos. Sin la passphrase de sync no se pueden descifrar.

## Firma de código y actualizaciones

Los binarios de **macOS** se firman con **Apple Developer ID** y se **notarizan** con Apple, así que Gatekeeper no muestra avisos en una instalación limpia. La firma de código de **Windows** está en evaluación; hasta entonces los instaladores de Windows se publican sin firma Authenticode y conviene verificar su `sha256`. Los detalles (mecanismos, roles, construcción verificable y cómo verificar una descarga) están en la [política de firma de código](?page=Firma).

La auto-actualización (Windows, macOS y AppImage de Linux) está **firmada criptográficamente**. Cada artefacto publicado lleva una firma generada con una clave privada que solo vive en los secretos del CI del proyecto; la app incluye embebida la **clave pública** correspondiente. Antes de instalar una actualización, Rustty descarga el artefacto y su firma y la **verifica contra la clave pública**: si no cuadra (descarga manipulada o de origen no fiable), la actualización se rechaza. Por eso los ficheros `.sig` aparecen junto a cada binario en la página de releases: son firmas públicas, no exponen ningún secreto.

## Verificación de host SSH

### La primera conexión: confirmar la huella

Cuando te conectas por primera vez a un servidor, Rustty te muestra la **huella SHA256** de su clave y te pide que la confirmes antes de guardarla. Compruébala con el administrador del servidor por un canal en el que confíes (no por la propia conexión que estás abriendo). Si aceptas, la clave se recuerda y a partir de ahí se te avisará si cambia.

Este paso importa: el aviso de "host key cambiada" solo protege *después* de haber aprendido la clave buena. Si alguien se interpone ya en esa primera conexión, su clave sería la que Rustty aprendiera como legítima, y ninguna alarma saltaría nunca.

Si prefieres el comportamiento clásico —aceptar y recordar la primera clave automáticamente, sin preguntar (TOFU)—, desactiva **Confirmar la huella en la primera conexión** en Preferencias → Seguridad. Es más cómodo, pero renuncias a esa comprobación.

La **CLI** aplica estas mismas preferencias (la interfaz las deja guardadas para ella al abrirse) y, además, tiene dos opciones para scripts que corren sin terminal: `--accept-host-key`, que aprende la clave de un servidor desconocido sin preguntar solo en esa ejecución, y `--host-key <huella>`, que acepta únicamente la huella SHA256 que tú declaras, sin consultar ni escribir `known_hosts`. La segunda es la recomendable para automatizar: comprobar la huella por un canal de confianza y fijarla en el script. Ambas se describen en la [guía de la CLI](?page=CLI).

### Cuando la clave cambia

Si la huella de un servidor conocido cambia más adelante, la app **rechaza la conexión** y muestra un aviso explícito ("Host key cambiada") con el fingerprint anterior y el recibido, además de la línea de `~/.ssh/known_hosts` a limpiar. Un cambio inesperado puede indicar una reinstalación legítima del servidor o un ataque de intermediario.

La verificación se aplica también cuando el servidor **cambia de algoritmo de host key** (por ejemplo `ssh-rsa` → `ssh-ed25519`): Rustty compara la clave recibida con todas las entradas previas del host, no solo con las del mismo algoritmo, así rotaciones de tipo de clave no se aprenden en silencio.

Cuando necesites resolver un conflicto, **Preferencias → Seguridad → Gestionar known_hosts** abre un gestor visual que lista las entradas de `~/.ssh/known_hosts` (host, puerto, algoritmo y huella SHA256) y permite eliminar la línea conflictiva con confirmación, sin editar el fichero a mano. Tras borrarla, la próxima conexión vuelve a aprender la clave nueva (TOFU).

## Protecciones del terminal

La salida de un servidor remoto es contenido no confiable, así que Rustty añade dos defensas en el propio terminal:

- **Validación de enlaces**: al pulsar un enlace detectado en la salida, Rustty abre directamente solo los esquemas `http`, `https` y `mailto`. Cualquier otro esquema (o una URL que no se pueda interpretar) pide confirmación antes de abrirse, para que la salida remota no pueda lanzar esquemas arbitrarios.
- **Confirmación de pegado peligroso**: antes de enviar al terminal un texto **multilínea**, **muy largo** o con **caracteres de control**, Rustty muestra una previsualización y pide confirmación. Así se evita ejecutar comandos pegados por error o secuencias de control ocultas. Está activado por defecto, se ajusta en **Preferencias → Seguridad** y puede desactivarse por perfil en sus opciones avanzadas.
- **Aviso al activar agent forwarding**: el reenvío del agente SSH comparte tu agente local con el host remoto, de modo que un servidor comprometido podría usar tus claves para saltar a otros equipos. Por eso, al activar el toggle de *agent forwarding* en un perfil, Rustty muestra una advertencia y pide confirmación; habilítalo solo en hosts de confianza.
- **Pegado de contraseña (`Ctrl+P`)**: el atajo pega la contraseña del **usuario con el que se conectó** la sesión activa (la principal o la identidad adicional elegida con «Conectar con otro usuario»). En condiciones normales solo la envía a la sesión SSH **conectada y enfocada**. Si el **modo *broadcast*** está replicando la entrada en varias panes, Rustty no bloquea el pegado: el comportamiento lo decides en **Preferencias → Seguridad** — difundir la contraseña a todas las panes (por defecto), pegarla solo en la pane activa o preguntar en cada pegado. El valor no aparece en logs, historial ni previsualizaciones (ni siquiera al difundirlo, porque no pasa por el historial de comandos).

## Sesión privada

Desde el menú contextual de un perfil, **"Abrir en privado"** inicia una sesión SSH **efímera** que no deja rastro local: no se añade a recientes ni al quick launcher, no registra detalle en el centro de actividad, no guarda borrador de comandos y **desactiva la grabación de sesión** aunque el perfil la tenga habilitada (también al reconectar). La pestaña se marca con un distintivo para recordarte que estás en modo privado.

## Logs de sesión

La grabación de sesión por perfil vuelca la salida a ficheros en `<data_dir>/session_logs/`. Esos registros pueden contener información sensible (comandos y respuestas del servidor), así que en **Preferencias → Seguridad → Logs de sesión** puedes ver cuántos hay y cuánto ocupan, fijar límites de **retención por edad (días)** y **tamaño total (MB)**, limpiarlos manualmente con un botón y abrir su carpeta directamente.

En Unix los logs se crean con permisos **`0600`** (solo tu usuario puede leerlos), sin depender del `umask` del sistema, que por defecto los habría dejado legibles para el resto de usuarios del equipo. Un log heredado de una versión anterior con permisos más laxos se endurece automáticamente al volver a abrirlo. En Windows la confidencialidad se apoya en los permisos de tu carpeta de perfil, igual que el resto de ficheros de la aplicación. Esto vale también para la ruta personalizada, si la cambias.

## Restauración de pantalla anterior

«Conectar y restaurar pantalla anterior» repinta lo que se vio en la última sesión de un perfil. Para ello Rustty guarda en disco un *snapshot* por perfil en `<data_dir>/session_snapshots/<id>.snapshot` (en Unix con permisos `0600`). Ese contenido es la **salida visual** del terminal y puede incluir datos sensibles, igual que los logs de sesión. Por eso: está acotado en tamaño, **nunca se captura en sesiones privadas**, **no se sincroniza** y puede desactivarse en **Preferencias → Seguridad → «Guardar pantalla para restaurar»**. Al borrar el perfil se elimina también su snapshot. Es restauración visual, no reanudación del proceso remoto.

## Datos excluidos

Por diseño quedan fuera de la sincronización:

- Bases KeePass desbloqueadas en memoria.
- Rutas locales como `keepassPath` y `keepassKeyfile`.
- Ficheros transferidos por SFTP/FTP/FTPS.
- Contenido de sesiones SSH/RDP/VNC/Telnet.
- Snapshots de pantalla para restaurar sesiones (`session_snapshots/`).
- Comandos locales de Preferencias → Comandos.
- Scripts (`scripts.json`); se mueven entre equipos con el export/import Markdown.

Los exports JSON locales sí pueden incluir una sección `secrets`, pero solo después de confirmación explícita. Ese JSON no va cifrado por sí mismo.

## Reporte de vulnerabilidades

Si encuentras un fallo de seguridad, repórtalo de forma privada: usa el formulario «Report a vulnerability» de la pestaña *Security* del [repositorio en GitHub](https://github.com/Aleixenandros/Rustty/security/advisories/new) o el correo de contacto del proyecto. Evita abrir un issue público hasta que exista una corrección. Los detalles completos (versiones soportadas y modelo de seguridad) están en el fichero [`SECURITY.md`](https://github.com/Aleixenandros/Rustty/blob/main/SECURITY.md) del repositorio.

## Sitio web

rustty.es es estático, sin cookies de analítica ni SDKs de tracking. Consulta GitHub para mostrar la última versión publicada y carga fuentes desde Google Fonts.
