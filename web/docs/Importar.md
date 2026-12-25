# Importar conexiones

Rustty puede crear perfiles a partir de las conexiones que ya tienes en otras herramientas, sin reescribirlas a mano. Las opciones viven en **Preferencias → Copias de seguridad**.

## Importar desde `~/.ssh/config`

El botón **Importar ~/.ssh/config** lee tu fichero de configuración de OpenSSH y crea un perfil por cada `Host`. Resuelve `HostName`, `User`, `Port`, `IdentityFile`, `ProxyJump`, `ServerAliveInterval` (→ keep-alive), los reenvíos de puertos (`LocalForward`/`RemoteForward`/`DynamicForward` → túneles) y las directivas `Include`.

Antes de aplicar, Rustty muestra un resumen con los perfiles **nuevos**, los que se **actualizarían** y los que quedan **sin cambios**, además de las directivas no soportadas. Los hosts con comodines (`*`, `?`) se ignoran. Los perfiles se crean en la carpeta **SSH Config** del workspace activo.

## Importar desde otras aplicaciones

El botón **Importar datos de otros programas…** (en su propia sección de **Preferencias → Copias de seguridad**) abre un **asistente por pasos**. En el primer paso eliges el origen y, según cuál sea, el fichero a leer. Debajo del desplegable, una línea recuerda dónde guarda cada programa ese fichero o cómo se exporta.

![Primer paso del asistente para importar conexiones](img/importar.png)

| Origen | Fichero | Qué trae | Contraseñas |
|---|---|---|---|
| **mRemoteNG** | `confCons.xml` o un export `.xml` | SSH y RDP, con sus carpetas | Sí, con tu contraseña maestra |
| **Ásbrú Connection Manager** | `asbru.yml` | SSH y RDP, con sus carpetas | Sí |
| **MobaXterm** | `.mxtsessions` (*Export all sessions to file*) o `MobaXterm.ini` | SSH, SFTP, Telnet, RDP, VNC y FTP, con sus carpetas | No |
| **Remmina** | los `.remmina` de `~/.local/share/remmina` | SSH, SFTP, RDP y VNC; el grupo pasa a carpeta | No (van cifradas) |
| **RDCMan** | el fichero `.rdg` | Grupos y servidores RDP, con el usuario, el dominio y el puerto que heredan de su grupo | Solo las guardadas en claro |
| **PuTTY / KiTTY** | un `.reg` exportado del registro | Sesiones SSH y Telnet | No |
| **KiTTY portable** | los ficheros de su carpeta `Sessions` | Sesiones SSH y Telnet | No |
| **WinSCP** | `WinSCP.ini` (*Herramientas › Exportar configuración*) | SFTP, SCP, FTP y FTPS, con sus carpetas | Sí, salvo que uses contraseña maestra |
| **FileZilla** | `sitemanager.xml` (*Archivo › Exportar…*) | FTP, FTPS y SFTP, con sus carpetas | Sí, salvo que uses contraseña maestra |
| **CSV** | una tabla con cabecera | Lo que pongas en sus columnas | La columna `password`, si existe |

Para PuTTY, las sesiones viven en el registro de Windows: expórtalas con `reg export HKCU\Software\SimonTatham\PuTTY\Sessions putty.reg` (en KiTTY, `HKCU\Software\9bis.com\KiTTY\Sessions`) y elige ese `.reg`. En **Remmina** y **KiTTY portable** cada conexión es un fichero: se añaden de uno en uno (el botón pasa a **Añadir otro archivo…** y aparece **Quitar todos**).

En todos los casos las conexiones se crean en un **perfil-contenedor (workspace) nuevo**, reconstruyendo el árbol de carpetas original, y todo el proceso ocurre **en tu equipo**: el fichero no se sube a ningún sitio.

### Importar desde CSV

Vale cualquier tabla con **cabecera en la primera fila**, separada por coma, punto y coma o tabulador (es lo que exportan Excel, LibreOffice o un inventario). Solo es obligatoria la columna del servidor; el resto se reconoce por su nombre, sin distinguir mayúsculas ni acentos y en varios idiomas:

| Columna | También se reconoce como |
|---|---|
| `host` | `hostname`, `address`, `ip`, `server`, `servidor`, `dirección`… (admite `servidor:puerto`) |
| `name` | `nombre`, `title`, `alias`, `session`… |
| `port` | `puerto`, `porta` |
| `username` | `user`, `usuario`, `login`… |
| `protocol` | `protocolo`, `type`, `tipo`: `ssh`, `sftp`, `scp`, `rdp`, `vnc`, `telnet`, `ftp` o `ftps` (sin columna, SSH) |
| `folder` | `carpeta`, `group`, `grupo`, `path`…: los niveles se separan con `/` |
| `notes` | `notas`, `description`, `comment`… |
| `domain` | `dominio` (para RDP) |
| `password` | `contraseña`, `clave`, `pass`… |

Con el origen **CSV** elegido aparece **Descargar plantilla CSV**: un fichero de ejemplo con esas columnas y una fila por tipo de conexión, listo para rellenar. Las columnas que no se reconocen se ignoran y se indican en el resumen.

### Paso 1 · Origen

Elige el origen y selecciona el fichero. Rustty lo analiza y muestra un resumen: cuántas conexiones contiene, cuántas son importables, cuántas carpetas y qué protocolos aparecen.

Debajo, el asistente enumera **lo que el fichero trae y no se puede traer tal cual**, con las conexiones afectadas:

- **Protocolos sin equivalente** (rlogin, serie, SPICE, WebDAV, S3…): esas conexiones salen desactivadas en el paso siguiente.
- **Ficheros de clave**: la conexión entra con autenticación por contraseña; elige la clave al editarla.
- **Servidores de salto, pasarelas, proxies, túneles y comandos al conectar**: la conexión se importa sin ellos.
- **FTPS implícito**: Rustty usa FTPS explícito, así que conviene revisar el puerto de esas conexiones.
- **Puertos no válidos** (se usa el propio del tipo) y, en CSV, **columnas que no se reconocen**.
- **Contraseñas que no se pueden recuperar**: las que el programa de origen cifra con una contraseña maestra o con la cuenta de Windows.

Desde **mRemoteNG** y **Ásbrú** se importan SSH y RDP; el resto de orígenes traen también VNC, Telnet, FTP y FTPS. Las sesiones **SFTP** y **SCP** entran como conexiones **SSH** (el panel de archivos se abre desde ellas). Si el origen no indica puerto, se usa el propio de cada tipo.

### Paso 2 · Selección

- Da nombre al **perfil-contenedor** que se creará (por defecto el del fichero, o el del programa de origen).
- Marca o desmarca protocolos completos con los *chips* superiores.
- En el árbol puedes marcar/desmarcar carpetas y conexiones concretas. Marcar una carpeta arrastra a sus descendientes.

### Paso 3 · Contraseñas (opcional)

Este paso solo aparece si el fichero trae contraseñas que se puedan importar. Si activas **Importar contraseñas guardadas** (desmarcado de serie), Rustty las guarda en el **keyring del sistema** (nunca en `profiles.json`).

- **mRemoteNG**: introduce la **contraseña maestra** que usabas. Si nunca configuraste una, déjala en blanco: se probará la predeterminada del programa. El botón **Validar contraseña** confirma que es correcta antes de importar. Solo se admite el cifrado moderno **AES-GCM** (el de las versiones actuales).
- **Ásbrú**: no hay que introducir nada. Ásbrú cifra las contraseñas con una clave fija, así que Rustty las descifra automáticamente al importar.
- **WinSCP y FileZilla**: guardan las contraseñas ofuscadas, no cifradas, y Rustty las lee tal cual. Si las protegiste con una contraseña maestra en el programa de origen, no se pueden recuperar y el resumen lo dice.
- **CSV y RDCMan**: se importan las que el fichero trae en claro.

Las contraseñas de las conexiones **VNC** y **Telnet** no se guardan: Rustty las abre sin credenciales almacenadas.

Si no activas esta opción, se importan estructura, host y usuario, y las contraseñas se añaden después a mano o mediante [credenciales maestras](?page=Seguridad).

### Resultado

Una barra de progreso muestra cuántas conexiones se van importando. Al terminar, Rustty crea el workspace, lo activa y te indica cuántas conexiones (y contraseñas, si las pediste) se importaron. Como cualquier otro workspace, viaja con la [sincronización en la nube](?page=Copias) si la tienes activada.

## Privacidad

El análisis y el descifrado de los ficheros se hacen **localmente** en Rustty. El fichero de origen no se copia ni se envía a ningún servidor. Las contraseñas, si decides importarlas, acaban únicamente en el keyring del sistema.

## Ficheros aceptados

Cada import tiene un tamaño máximo razonable para lo que espera leer (por ejemplo, 1 MB para un `~/.ssh/config` y 16 MB para el export de otro cliente o una copia de seguridad completa; en los orígenes de varios ficheros, 16 MB entre todos). Los ficheros de otros programas se aceptan en UTF-8, UTF-16 (los `.reg` de Windows) o Windows-1252. Un fichero binario, o uno que supere ese tope, se rechaza con un aviso claro en vez de intentar cargarse entero: así, apuntar sin querer a un fichero enorme o equivocado no bloquea la aplicación.

El tamaño no lo es todo: un fichero pequeño también puede ser dañino. Los formatos de estos exports (YAML de Ásbrú, XML de mRemoteNG) permiten que una parte del documento se refiera a otra, y un fichero manipulado puede abusar de ello para que unos pocos kilobytes se conviertan en millones de elementos al abrirlo, agotando la memoria del equipo. Rustty **estima ese coste antes de leer el fichero** y lo rechaza si se dispara. Del mismo modo, un import admite como máximo **20.000 conexiones** y **64 niveles** de carpetas anidadas; si los supera, la importación falla con un aviso en lugar de cargar un catálogo a medias.
