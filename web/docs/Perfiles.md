# Perfiles de conexión

Los perfiles guardan los datos necesarios para abrir una conexión: nombre, host, puerto, usuario, tipo de conexión y método de autenticación. Las contraseñas no se guardan dentro del perfil.

![Formulario para editar una conexión](img/perfil.png)

## Perfiles-contenedor (workspaces)

Además del modelo "perfil = conexión", Rustty admite **perfiles-contenedor** (workspaces) que agrupan árboles independientes de carpetas y conexiones. El perfil actual es la primera fila del árbol, en seminegrita y con su total de conexiones: se pliega como una carpeta y su menú contextual es el del perfil. La cabecera de la barra lateral tiene un botón **≡** que abre un popover compacto con tres bloques:

- **Vista**: alterna entre *Workspace actual*, *Todos los perfiles* (árbol agrupado por workspace) y *Favoritos*.
- **Perfil**: cambia al workspace que quieras, crea un **Nuevo perfil**, **Renombra** el activo o **Elimina** uno (con confirmación si contiene conexiones; éstas se eliminan en cascada). En la vista *Todos los perfiles* puedes renombrar / eliminar cada workspace directamente desde el menú contextual de su nodo.
- **Orden de los perfiles**: arrastra un perfil de la lista a otra posición, usa las flechas de **Mover este perfil** (suben o bajan el activo) o, con el foco en un perfil de la lista, **Alt+↑ / Alt+↓**. En la vista *Todos los perfiles*, el menú contextual de cada perfil tiene **Mover arriba / Mover abajo**. El orden se ve igual en la barra lateral, en la vista *Todos*, en la bandeja y en los selectores de búsqueda, y viaja con la sincronización.
- **Buscar**: filtra conexiones por nombre, host, usuario o grupo. Debajo del campo, **Buscar en** elige dónde: el **perfil actual**, **todos los perfiles** o **uno concreto** aunque no sea el activo. El buscador del inicio tiene el mismo selector y los dos comparten el valor, que se recuerda (Preferencias → Apariencia → «Dónde buscan los buscadores de conexiones»). Si cierras este menú con una búsqueda escrita, la lista sigue filtrada y la barra fina de debajo lo indica con el término y el número de resultados: pulsa el término para volver a editarla o su ✕ para quitarla. Con la vista en *Todos los perfiles* o *Favoritos*, el ✕ junto a su nombre vuelve al workspace actual.
- **Guías de nivel**: una línea fina bajo cada carpeta abierta para seguir los niveles en árboles profundos. Están activadas de serie; se apagan con el botón **Guías de nivel** de este menú.
- **Perfil en el árbol**: el perfil actual como primera fila del árbol, sin sangrar lo que cuelga de él. Está activado de serie; si lo apagas, su nombre pasa a una barra fina encima de la lista. Con una búsqueda activa, en *Todos los perfiles* o en *Favoritos*, esa barra sale siempre, porque dice qué estás viendo y cómo volver.

En la vista *Workspace actual* la lista de la sidebar y el dashboard de inicio se filtran por el workspace activo; la búsqueda sigue su propio selector **Buscar en**. Cuando hay más de un workspace, el formulario de conexión muestra un selector de **Perfil** para mover la conexión a otro contenedor. Cada workspace mantiene además su **propio conjunto de carpetas**.

Los workspaces, las carpetas por workspace y el modo de vista viven en las preferencias y viajan con la sincronización en la nube.

Al cambiar de pestaña o enfocar un panel abierto, Rustty intenta sincronizar la sidebar con la conexión activa: cambia al workspace correspondiente, abre la carpeta que contiene el perfil y marca la conexión en la lista.

El estado visual del árbol (workspaces y carpetas abiertos) se recuerda localmente entre reinicios. Es una preferencia de interfaz del equipo actual y no se sincroniza con otros dispositivos.

## Probar sin guardar

El formulario de crear/editar conexión incluye el botón **Probar**. En perfiles SSH valida la resolución/conexión, la host key, la autenticación y la disponibilidad del subsistema SFTP reutilizando el mismo visor de diagnóstico que una sesión real. En perfiles RDP, FTP y FTPS comprueba que el puerto configurado responde y muestra la latencia aproximada. VNC y Telnet se lanzan con clientes externos y no tienen todavía una prueba dedicada.

La prueba no guarda el perfil ni escribe secretos nuevos en el keyring. Si la conexión usa KeePass, Rustty resuelve la contraseña desde la base desbloqueada igual que haría al conectar. El diagnóstico corre en segundo plano: la ventana sigue respondiendo mientras se completa, incluso contra un host que no contesta.

## Plantillas

Al crear una conexión nueva, el formulario muestra el selector **Plantilla** en la cabecera. Sirve para rellenar valores habituales sin guardar todavía el perfil.

Plantillas integradas:

- **Linux SSH (contraseña)**: SSH en puerto 22 con autenticación por contraseña.
- **SSH con clave**: SSH en puerto 22 con clave pública.
- **SSH con bastión**: SSH con clave y campo **Bastion / Jump host** preparado.
- **SSH heredado**: SSH con compatibilidad de algoritmos legacy activada.
- **RDP Windows**: RDP en puerto 3389.
- **FTPS (ficheros)**: FTPS explícito en puerto 21.

También puedes marcar un perfil propio como plantilla desde su menú contextual (**Usar como plantilla**). Rustty lo listará en el mismo selector para reutilizar tipo de conexión, puerto, usuario, autenticación y opciones avanzadas comunes. El perfil original no se modifica.

## Modo control de tmux (pestañas y panes nativos)

Con la casilla **Modo control de tmux** del formulario (pestaña Avanzado), la
sesión tmux del servidor se muestra dentro de Rustty como pestañas y splits
nativos: cada **ventana** tmux es una pestaña y cada **pane** un panel con su
propio terminal. Eso da las tres promesas de tmux sin salir de la app:
**sesiones persistentes** (cierra Rustty o pierde la red: el trabajo sigue vivo
en el servidor y al volver te reenganchas), **varias shells sobre una única
conexión** (sin repetir autenticación ni MFA) y **panes reales**.

Detalles a saber:

- Necesita **tmux 3.2 o superior** en el servidor. Sin él, la conexión abre un
  shell normal y lo avisa en el log de conexión.
- El nombre de la sesión es el del reenganche clásico (o el nombre del perfil);
  si marcas ambas casillas, gana el modo control.
- Dividir, cerrar panes, crear ventanas o **renombrar la ventana** se hace desde
  el menú contextual de la pestaña; cerrar una ventana o un pane **mata sus
  procesos en el servidor**, por eso pide confirmación. El nombre que pongas es
  el de la ventana en el servidor: lo verá cualquier otro cliente enganchado a
  esa sesión.
- Al reenganchar, cada pane recupera parte de su historia
  (**Preferencias → Terminal → Scrollback al reenganchar tmux**; 0 = enganche
  instantáneo sin historia).
- Los tamaños los dicta tmux: si otro cliente más pequeño está attachado a la
  misma sesión, el espacio lo limita él (Rustty lo avisa). La selección y la
  búsqueda son las nativas del terminal de Rustty, no el copy-mode de tmux.

## Entorno del perfil (PROD, STAGE, DEV y los tuyos)

Cada perfil puede declarar su **entorno** en el formulario de conexión. La
insignia correspondiente aparece en la pestaña, la barra lateral, el inicio y la
barra de estado, de modo que producción se distingue de un vistazo. El texto
transmite el entorno; el color solo lo refuerza (también en modo daltónico).

Rustty trae PROD, STAGE y DEV, y puedes tener los que necesites:

- **Desde el formulario de conexión**: el botón **+** junto a *Entorno* crea uno
  (nombre, color y si se trata como producción) y lo deja elegido. Queda guardado
  aunque canceles la conexión.
- **Desde Preferencias → Seguridad → Entornos**: añadir, renombrar, cambiar el
  color, ordenar y borrar, también los tres de serie. Si borras uno en uso, dice
  cuántas conexiones lo tienen y eliges a cuál pasan. Nada cambia hasta **Guardar**.

**Tratar como producción** añade la franja de aviso de la barra de estado. Si
además activas *Abrir en solo lectura las conexiones de producción*, sus sesiones
se abren sin aceptar teclado hasta que las desbloqueas.

La lista viaja con la sincronización. Un equipo con una versión anterior a la
2.40.0 no muestra los entornos nuevos, y si editas y guardas allí una de esas
conexiones, la deja sin entorno: actualiza antes todos tus equipos.

![Sesión marcada como PROD en la pestaña, la barra lateral y la barra de estado](img/entorno.png)

## Papelera y Deshacer

Borrar una conexión, una carpeta o un workspace muestra un aviso con **Deshacer**
y deja una copia en la **papelera local** (menú contextual de la zona vacía de la
barra lateral → *Papelera…*). Desde ahí puedes restaurar o eliminar
definitivamente cada elemento, vaciarla y elegir la retención (de 7 días a 1
año). Restaurar un elemento sincronizado lo re-guarda con fecha nueva, por lo que
también reaparece en tus otros equipos. Las contraseñas nunca pasan por la
papelera: viven solo en el almacén del sistema, y al reconectar un perfil
restaurado se piden de nuevo.

## Restaurar las pestañas de la última sesión

Con la opción de **Preferencias → Sistema** activada (viene desactivada), Rustty
recuerda el orden de pestañas y sus perfiles al cerrar —nunca el contenido del
terminal, ni secretos, ni sesiones privadas— y al arrancar ofrece **reconectarlas
en lote** desde un aviso.

## Selección múltiple y movimiento

En la sidebar puedes seleccionar varias conexiones con **Ctrl/Cmd+click** y rangos con **Shift+click**. Al arrastrar una conexión seleccionada hacia una carpeta o workspace, Rustty mueve el lote completo de conexiones seleccionadas dentro del mismo workspace origen. Si las sueltas en la carpeta en la que ya están, un aviso lo dice y no cambia nada.

El borrado también opera sobre el lote: si eliminas una conexión que forma parte de una selección múltiple, Rustty borra todas las seleccionadas tras una única confirmación con el recuento.

## Clusters de conexiones

Un **cluster** es un grupo con nombre de conexiones que se abren juntas. Selecciona varias conexiones y elige **«Crear un cluster con las N conexiones seleccionadas…»** en su menú contextual (también sirve con una sola, y luego añades más). En el diálogo das nombre al cluster, marcas sus conexiones, eliges la disposición (rejilla, columnas o filas) y decides si la **difusión del teclado** se activa al abrirlo; viene desactivada.

Los clusters aparecen en una sección propia al pie de la lista de conexiones. Un clic abre todas sus conexiones —reutilizando las que ya estén abiertas— en una vista dividida; el botón **⋯** (o el clic derecho) ofrece abrirlo con la difusión al revés de lo guardado, editarlo, renombrarlo o eliminarlo (sus conexiones no se borran). Las conexiones que no existen en el equipo se ignoran al abrirlo y se conservan en el cluster, por si llegan con la sincronización.

Con la difusión activada, cada panel lleva la etiqueta **Difusión** en su esquina: un clic **excluye** esa sesión (ni recibe lo que se escribe en las demás ni envía lo que se escribe en ella) y otro la vuelve a incluir. Lo mismo hace **«Excluir de la difusión»** en el menú de la pestaña. La exclusión dura lo que la sesión, también si reconecta en su pestaña. Los clusters viajan con la sincronización junto al resto de preferencias.

## Conexiones favoritas

Cada conexión incluye un botón **estrella** (☆/★) en la sidebar, también accesible desde su menú contextual. Las favoritas se listan completas en la vista **Favoritos** del popover ≡, sin importar a qué workspace pertenezcan, y forman parte del bundle de sincronización junto al resto de preferencias.

## Comprobación de salud

Desde la paleta de comandos (`Ctrl+Shift+P` → «Comprobar salud de los favoritos» / «del workspace») o desde el menú de workspaces puedes lanzar un barrido rápido sobre un grupo de conexiones: **resolución DNS + conexión TCP** con tiempo límite, en paralelo acotado. El resultado muestra por conexión si el nombre resuelve, si el puerto acepta conexión y la latencia; el detalle del error aparece al pasar el ratón. **Nunca se intenta iniciar sesión**: un barrido no puede provocar bloqueos de cuenta.

## Aviso de fin de comando largo

Si tu shell remoto emite las marcas semánticas **OSC 133** (bash, zsh y fish modernos; en la consola local basta con activar la **Integración de shell** de Preferencias → Terminal), Rustty puede avisarte cuando termina un comando que superó cierta duración — útil para builds, copias o migraciones que dejas corriendo mientras haces otra cosa. El aviso elige el canal según dónde estés mirando: con la sesión a la vista no interrumpe; con la app activa y la sesión oculta muestra un toast; con la app en segundo plano envía una **notificación del sistema**. Solo viajan la duración y el código de salida — nunca la salida del comando — y las sesiones privadas no avisan. Se activa (está apagado por defecto) y se ajusta el umbral en **Preferencias → Terminal**; cada perfil puede definir su propio umbral en sus opciones avanzadas.

## Tipos soportados

- **SSH**: sesión interactiva con terminal, SFTP integrado y autenticación por contraseña, clave pública o agente SSH.
- **RDP**: lanzamiento de escritorio remoto usando `xfreerdp3` / `xfreerdp`, `rdesktop`, `mstsc` o el cliente disponible en el sistema.
- **VNC**: lanzamiento del escritorio remoto en el visor VNC del sistema (TigerVNC / `vncviewer` en Linux, Pantalla compartida en macOS, el visor instalado o `vnc://` en Windows). El visor pide la contraseña VNC si el servidor la requiere.
- **Telnet**: abre el cliente `telnet` del sistema dentro de un emulador de terminal. Útil para equipos de red y dispositivos antiguos; recuerda que Telnet no cifra el tráfico.
- **FTP**: panel de ficheros para servidores FTP heredados.
- **FTPS**: FTP explícito sobre TLS para servidores que no ofrecen SFTP.

RDP se abre por defecto en una ventana externa (mstsc / xfreerdp), con una pestaña de estado en la app. En Preferencias → RDP puedes elegir verlo **dentro de la pestaña**, con el cliente integrado, que comparte el portapapeles (texto y, si lo activas, ficheros) y, si la eliges, una carpeta local como unidad del remoto: detalles en [Clientes externos](?page=ClientesExternos). VNC y Telnet se abren siempre como [clientes externos](?page=ClientesExternos).

## Credenciales

Según el tipo de perfil, puedes elegir:

- **Contraseña**: se pide al conectar o se guarda opcionalmente en el keyring.
- **Clave pública**: en SSH, selecciona el fichero de clave privada; la passphrase puede guardarse en el keyring.
- **Agente SSH**: en SSH, usa el agente del sistema cuando está disponible.

También puedes asociar una entrada KeePass al perfil para resolver la contraseña desde una base `.kdbx` desbloqueada.

### Origen de la contraseña

Cuando el método es **Contraseña**, un selector **Origen de la contraseña** permite elegir de dónde sale:

- **Propia**: la contraseña de este perfil (escrita al conectar o guardada en el keyring).
- **Credencial maestra**: reutiliza una credencial definida en **Preferencias → Credenciales** (ver [Seguridad](?page=Seguridad)). El perfil guarda solo la referencia `${master:nombre}`; rotar el valor de la maestra actualiza a la vez todos los perfiles que la usan.
- **KeePass**: resuelve la contraseña desde una entrada `.kdbx` desbloqueada.

Desde el menú contextual de un perfil con contraseña propia, **Promover a credencial maestra** convierte esa contraseña en una credencial reutilizable y reapunta el perfil para usarla. También puedes teclear marcadores `${...}` (como `${master:nombre}` o `${ask:Etiqueta}`) directamente en el campo de contraseña; se resuelven al conectar.

El check de guardar contraseña/passphrase aparece marcado por defecto para favorecer flujos multi-equipo; desmárcalo si no quieres guardar ese secreto en el keyring local. Si activas la sincronización de contraseñas guardadas en **Copias de seguridad**, esos secretos viajan cifrados E2E y se restauran en el keyring de los demás equipos.

En perfiles RDP, **Guardar y conectar** usa la contraseña escrita en el formulario para esa conexión aunque no marques guardarla en el keyring. Si no hay contraseña disponible, Rustty la pedirá con el mismo modal integrado con el tema.

En perfiles VNC y Telnet, el cliente externo pide sus propias credenciales cuando las necesita. Rustty guarda host, puerto y metadatos del perfil, pero no inyecta contraseñas en esos clientes.

### Varios usuarios por conexión

Un mismo equipo se suele administrar con distintas cuentas (p. ej. tu usuario y `root`). En el formulario, la sección **Usuarios adicionales** permite añadir identidades extra con el botón **Añadir otro usuario**. Cada identidad tiene su propio usuario y su propia autenticación (contraseña, credencial maestra, clave SSH o agente), independiente de la principal.

- Al conectar normalmente (doble clic o **Conectar**) se usa siempre la identidad **principal**.
- Con **clic derecho → Conectar con otro usuario** eliges una de las identidades adicionales; se abre una sesión nueva con esa cuenta.
- La sesión recuerda con qué usuario se conectó, de modo que el atajo **Ctrl+P** (pegar contraseña) envía la contraseña **de esa** identidad, no la principal.

Las contraseñas/passphrases de las identidades adicionales viven en el keyring (nunca en `profiles.json`) y, si activas la sincronización de contraseñas, viajan cifradas E2E igual que las de la principal. Funciona en SSH, RDP, FTP y FTPS.

### Restaurar la pantalla anterior

Con **clic derecho → Conectar y restaurar pantalla anterior** Rustty reconecta repintando lo que se vio en la última sesión de ese perfil, separado con una línea de la sesión nueva. Es una restauración **visual** del historial en pantalla (scrollback): el proceso remoto anterior no se reanuda (para eso usa `tmux`/`screen` en el servidor). La captura se guarda por perfil en disco, puede desactivarse en **Preferencias → Seguridad → Guardar pantalla para restaurar**, no se sincroniza y nunca se captura en sesiones privadas.

## CLI SSH

Los perfiles SSH guardados también se pueden usar desde terminal para listar conexiones, abrir sesiones interactivas o ejecutar comandos remotos. Rustty reutiliza host/IP, puerto, usuario, método de autenticación, keyring, `known_hosts`, ProxyJump, keepalive, agent forwarding y compatibilidad legacy si estaba activada. Consulta la [guía del CLI SSH](?page=CLI) para ejemplos completos.

## Seguimiento del directorio remoto (CWD)

El toggle **CWD** vive ahora en la toolbar del panel SFTP, no en el formulario de conexión. Pulsa el botón **CWD** del panel para activar o desactivar el seguimiento del directorio actual del terminal por perfil. Por defecto está activo.

## Opciones avanzadas

En el formulario de perfil, la sección **Opciones avanzadas** expone toggles SSH adicionales:

- **Keep-alive (segundos)**: 0 deshabilita; cualquier valor mayor envía un paquete keepalive al servidor cada N segundos para evitar caídas por NAT.
- **Aviso de comando largo (segundos)**: umbral propio de este perfil para el aviso de fin de comando largo (ver abajo). Vacío = usar el umbral global de **Preferencias → Terminal**.
- **Permitir cifrados / kex / MAC antiguos**: extiende la negociación con algoritmos legacy (`aes-cbc`, `3des-cbc`, `dh-sha1`, `hmac-sha1`, `ssh-rsa`) para conectar con servidores antiguos. Al activarlo se despliega una lista de casillas, agrupadas por categoría (Cifrados, Intercambio de claves, MAC y Claves de host), para elegir exactamente qué algoritmos ofrecer; por defecto se ofrecen todos. ⚠️ Reduce la seguridad: úsalo sólo cuando lo necesites.
- **Reenviar agente SSH**: reusa `$SSH_AUTH_SOCK` (sólo Unix) para autenticar saltos desde el host remoto sin copiar las claves. ⚠️ Al activarlo Rustty pide confirmación: un host comprometido podría usar tu agente para saltar a otros equipos, así que habilítalo solo en hosts de confianza.
- **Reenviar X11**: solicita el canal X11 con cookie sintética `MIT-MAGIC-COOKIE-1` y lo redirige a `localhost:6000+display`. Requiere un X server local.
- **Bastión**: conecta primero a un servidor intermedio y abre el destino real a través de él (equivalente a `ProxyJump`). Puede ser **otra conexión guardada**, que entra con sus propias credenciales, o una dirección manual. La casilla **No usar nunca el salto activo** deja la conexión fuera del salto activo. Todo en [Saltos y bastiones](?page=Saltos).
- **Desactivar confirmación de pegado peligroso**: la confirmación al pegar texto multilínea, muy largo o con caracteres de control está activa de forma global; este toggle del perfil la **desactiva** solo para esta conexión.
- **Reanudar sesión persistente (tmux/screen)**: ver la sección siguiente.

Todas las opciones son **opt-in** y se guardan en el perfil; los toggles permanecen apagados hasta que los actives explícitamente.

## Sesiones persistentes (tmux/screen)

Con **Reanudar sesión persistente** activado en el perfil, al conectar Rustty no abre un shell pelado: se **reengancha a una sesión tmux (o screen) con nombre** en el servidor, creándola si aún no existe. La diferencia se nota cuando algo va mal: si la conexión se cae, o cierras la app, o apagas el portátil, **lo que estaba corriendo sigue vivo en el servidor** — y la siguiente conexión continúa exactamente donde estaba, con la reconexión automática reenganchando sola.

- **Herramienta**: tmux (recomendado) o screen, según lo que haya en tu servidor.
- **Nombre de la sesión**: por defecto se deriva del nombre del perfil; puedes fijar el que quieras. Dos perfiles con el mismo nombre de sesión contra el mismo host comparten sesión (es el comportamiento natural de tmux/screen).
- **Sin nada que instalar en Rustty**: se usa el tmux/screen que ya esté en el servidor. Si no está, Rustty lo detecta al conectar, abre un **shell normal** y te lo avisa en el terminal — nunca falla en silencio.

Límites honestos: los atajos y paneles internos de tmux (`Ctrl+B …`) son los de tmux, se dibujan dentro del terminal y conviven con los de Rustty; y el seguimiento del directorio para el panel SFTP (CWD) puede no funcionar dentro de tmux, porque tmux filtra la secuencia que lo comunica.

## Túneles guardados

Los perfiles SSH pueden guardar túneles locales, remotos o dinámicos / SOCKS. Al crear un túnel desde el panel **⇄** de una sesión o desde el acceso global **⇄** del rail puedes marcar **Guardar** para dejarlo asociado al perfil, o **Auto** para que Rustty lo levante automáticamente tras conectar la sesión.

Los túneles guardados forman parte del perfil y se incluyen en backups y sincronización cifrada.

## Duplicar perfiles y sesiones

Desde el menú contextual de un perfil de la sidebar puedes **Duplicar conexión**: crea una copia con nuevo UUID, mismo grupo y nombre sufijado con " (copia)" lista para editar antes de guardar. Si el perfil original tenía contraseña o passphrase guardadas en el keyring, también se copian a la nueva entrada, así que la copia queda lista para conectar sin reintroducir credenciales.

Sobre la pestaña de una sesión activa, el menú contextual permite **Duplicar sesión**: abre una nueva sesión con el mismo perfil. Para shell local replica con un nuevo PTY; para RDP, VNC y Telnet relanza el cliente externo.

### Conectar / duplicar con cambios

Para abrir una sesión puntual sin tocar el perfil guardado, usa **Conectar con cambios…** (menú contextual del perfil) o **Duplicar con cambios…** (menú contextual de la pestaña, solo SSH). Se abre un mini formulario prefijado con los valores del perfil donde puedes cambiar:

- **Usuario** y **puerto**.
- **Carpeta inicial**: al abrir el shell, Rustty entra automáticamente en ese directorio.
- **Bastión**: escribe una dirección para usar otro bastión solo en esa sesión (sustituye también al bastión guardado), o vacía la dirección manual para conectar sin él. Para ir sin ningún salto, usa **Conectar a través de → Sin saltos** (ver [Saltos y bastiones](?page=Saltos)).
- **Autenticación**: igual que el perfil, preguntar contraseña, clave privada (con su ruta y passphrase opcional) o agente SSH.

Los cambios solo aplican a esa sesión: el perfil no se modifica y nada se guarda en el keyring. Si la sesión se cae y se reconecta, los cambios se reaplican (con autenticación puntual se vuelve a pedir el secreto). Cuando cambias el usuario, la pestaña lo muestra como `Nombre (usuario)`.

## Organización

Los perfiles pueden agruparse en carpetas de la barra lateral. Cada workspace tiene su propio árbol de carpetas; las carpetas manuales, incluidas las vacías, se sincronizan entre equipos cuando está activa la sincronización de perfiles/preferencias.

Las carpetas se guardan como rutas completas dentro de cada workspace, por ejemplo `Producción/Web`. Si tienes subcarpetas con el mismo nombre bajo padres distintos, Rustty opera sobre la ruta completa y el workspace real del nodo seleccionado.

Por defecto las **carpetas se pintan antes que las conexiones** dentro de cada nodo. Puedes invertirlo desde el popover ≡ → "Carpetas primero"; el orden interno de cada grupo (alfabético o manual) se aplica por separado.

El menú contextual de una carpeta incluye además **Ejecutar script…**, que lanza una receta sobre todas las conexiones SSH de esa carpeta y sus subcarpetas; la misma opción aparece en el menú de cada conexión SSH. Ver la [guía de scripts](?page=Scripts).

Al renombrar, mover o borrar una carpeta en un equipo, el cambio viaja con la sincronización y se refleja en el resto de equipos.

## Copias y sincronización

Los perfiles forman parte de los backups cifrados y de la sincronización en la nube. Rustty usa marcas de tiempo por perfil para resolver cambios simultáneos con last-write-wins.

Los exports JSON de perfiles, carpetas y workspaces preguntan antes de incluir contraseñas. Si aceptas, el JSON tendrá una sección `secrets`; trátalo como material sensible. Los exports conservan también las carpetas por workspace para evitar mezclas al importar.
