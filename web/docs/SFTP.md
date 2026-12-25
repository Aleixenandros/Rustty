# SFTP, FTP y FTPS

El panel de ficheros permite navegar, subir y descargar sin salir de Rustty. En perfiles SSH se abre como **SFTP** dentro de la sesión; en perfiles **FTP** o **FTPS** se abre directamente con el mismo explorador local/remoto.

## Abrir el panel

1. Conecta a un perfil SSH y pulsa el botón **SFTP** de la sesión, o abre directamente un perfil FTP/FTPS.
2. Rustty muestra un panel con dos columnas: **remoto** (a la izquierda) y **local** (a la derecha).

En SSH, el panel reutiliza los datos de conexión del perfil —incluidos el **Bastion / Jump host** y los cifrados antiguos si los tienes activados— pero abre su propia conexión SFTP. Si el perfil tiene bastión, el registro de actividad del panel muestra cada paso del salto en la etapa `bastion`. En FTP/FTPS, la pestaña es el propio panel de ficheros.

## Vista dividida local / remoto

El panel tiene una **cabecera superior común** a ambos lados con el botón de cerrar (✕), separado de las acciones de cada columna para no confundirlo con un botón de eliminar.

![Panel SFTP con el servidor a un lado y este equipo al otro](img/sftp.png)

Entre las dos columnas está el **divisor**, con los botones de bajar y subir lo seleccionado. Arrástralo para dar más ancho a un lado (entre el 20 % y el 80 %); con **doble clic** vuelve a la mitad. Con el teclado, sitúate en él y usa ← / → (de 5 en 5 %), Inicio / Fin (los extremos) o Intro (la mitad). El reparto se recuerda en este equipo y vale para todos los paneles.

Cada columna tiene su propia toolbar con:

- ← / → atrás y adelante en el historial de esa columna.
- ↑ subir un nivel.
- ⌂ ir al home.
- ⟳ refrescar.
- La ruta actual, como migas clicables.
- Nueva carpeta (icono de carpeta con «+»).
- Nuevo archivo (icono de documento con «+»).

### Historial y migas

Cada lado lleva **su propio historial**: atrás y adelante en el panel local no mueven el remoto, ni al revés. Refrescar la carpeta actual no añade entradas, y si una carpeta deja de existir (un USB desconectado, permisos retirados) se retira del historial para que el botón Atrás no vuelva a estrellarse contra ella.

La ruta se muestra como **migas clicables**: pulsa cualquier segmento para ir a esa carpeta. Para escribir una ruta a mano, pulsa **Ctrl+L** o haz clic en el hueco de la barra: aparece el campo de texto con su autocompletado. `Esc` o quitar el foco devuelven las migas.

Puedes elegir en qué lado se muestra el panel remoto (izquierda o derecha) desde **Preferencias → FTP/SFTP**; el local queda en el lado opuesto.

Entre las dos columnas están los botones centrales **⇨ Descargar** y **⇦ Subir**, con la flecha apuntando siempre al destino. La selección múltiple funciona con **Ctrl+click** (y **Mayús+clic** para un tramo); el doble clic en un fichero dispara la transferencia y el doble clic en una carpeta navega dentro de ella. La cabecera de cada lado cuenta los elementos de la carpeta («8 de 124» con el filtro puesto) y, si hay selección, cuántos van seleccionados y lo que pesan sus ficheros.

### Manejo con el teclado

Haz clic en un listado (o en sus botones de navegación) y ya puedes seguir con el teclado, como en cualquier explorador de archivos:

- **Teclea el principio de un nombre** y el cursor salta al primer fichero o carpeta que empieza así, sin distinguir mayúsculas ni acentos; las letras tecleadas seguidas se suman («co» lleva a `core.log`) y la misma letra otra vez pasa al siguiente que empieza por ella. Si nada empieza así, vale tras el punto de un fichero oculto (`ba` encuentra `.bashrc`) y, con dos letras o más, en cualquier parte del nombre. Lo tecleado aparece un momento en la esquina del listado. En **Preferencias → FTP/SFTP → Al teclear en el listado de archivos** puedes cambiarlo por «Filtrar el listado» (las letras abren el filtro) o desactivarlo.
- `↑` / `↓`, `Inicio` / `Fin` y `RePág` / `AvPág` mueven el cursor y seleccionan esa fila; con `Mayús` amplían la selección y con `Ctrl` mueven solo el cursor. `Espacio` (o `Ctrl+Espacio`) marca o desmarca la fila del cursor y `Ctrl+A` lo selecciona todo.
- `Intro` abre: entra en la carpeta o transfiere el fichero, como el doble clic. `Retroceso` (o `Alt+↑`) sube a la carpeta madre y deja el cursor sobre la carpeta de la que vienes; `Alt+←` / `Alt+→` van atrás y adelante en el historial. Lo mismo pasa al subir con el botón ↑ o con las migas.
- `F5` vuelve a leer la carpeta; la tecla **Menú** (o `Mayús+F10`) abre el menú del clic derecho sobre la fila del cursor; `F2` renombra y `Supr` elimina lo seleccionado.
- `Esc` deshace lo último: lo tecleado a medias, después el filtro y, por último, la selección.

En un Mac, `Cmd` hace de `Ctrl`, y `Cmd+↑` / `Cmd+↓` suben y abren como en el Finder.

Las carpetas se transfieren de forma recursiva en ambos sentidos.

Cada columna tiene además un botón de **búsqueda** (icono de lupa) en su toolbar; con el foco en el panel, **`Ctrl+F`** la abre en el lado en el que estás (el mismo atajo que busca en el terminal, que ahí no tendría dónde buscar). La caja de búsqueda empieza **plegada**: al pulsar la lupa se despliega y al volver a pulsarla (o con `Esc`) se pliega, limpia el filtro y devuelve el foco al listado. Es independiente del autocompletado de rutas: al escribir filtra las entradas del directorio actual sin distinguir mayúsculas ni acentos («cancion» encuentra «Canción.mp3»), y admite **comodines** como en un shell: `*.log` deja los que acaban en `.log` y `copia-??.tar` los que tienen dos caracteres en medio. `↓` o `Intro` pasan al listado filtrado con el cursor en la primera coincidencia. Activando el botón **Recursiva**, recorre los subdirectorios (con cancelación y límite de resultados, y el mismo criterio de nombres) para localizar ficheros en niveles inferiores. Pulsa un resultado para ir a su carpeta contenedora; `↑`/`↓` + `Enter` navegan los resultados.

La zona inferior del panel agrupa **Transferencias** y **Actividad** en pestañas. Está pegada a la parte inferior, recuerda su altura y se puede redimensionar hacia arriba para revisar logs largos o colas de transferencia con más comodidad.

Las transferencias y sus errores aparecen también en el centro global de actividad del rail, desde donde puedes volver al log o reintentar una transferencia fallida cuando el contexto sigue disponible.

## Seguir el directorio del terminal

Cuando **CWD** está activo, Rustty intenta seguir el directorio actual de la terminal usando OSC 7. Si el shell remoto lo soporta, al cambiar de carpeta en la terminal el panel SFTP puede moverse con ella.

El toggle **CWD** está en la propia toolbar del panel SFTP; ya no aparece en el formulario de conexión. Solo aplica a sesiones SSH/SFTP, no a perfiles FTP/FTPS.

La barra de estado inferior muestra el directorio remoto como un **breadcrumb clicable**: pulsa cualquier segmento de la ruta para llevar el panel SFTP a esa carpeta (lo abre si hace falta). Un clic en el icono 📂 copia la ruta completa, y `Ctrl/Cmd+clic` sobre un segmento copia su ruta acumulada.

## Operaciones disponibles

- Navegar carpetas locales y remotas.
- Crear carpetas en cualquiera de los lados.
- Renombrar ficheros o carpetas (con el botón de la fila, el menú contextual o pulsando **F2** sobre el elemento seleccionado).
- Eliminar entradas.
- Cambiar permisos cuando el backend lo permite.
- Subir y descargar ficheros y **carpetas completas** con progreso.

Puedes acceder a estas acciones desde la toolbar, los botones centrales o el menú contextual con botón derecho dentro del panel local/remoto. Las acciones que necesitan pedir un nombre o confirmar una eliminación usan los modales propios de Rustty, integrados con el tema activo. Ya no aparecen diálogos nativos del navegador para crear carpeta, renombrar o borrar.

Las transferencias SFTP grandes están preparadas para superar el umbral de 1 GiB sin cortar la sesión por timeout durante la renegociación de claves.

## Acciones en el servidor (pestañas SSH)

Cuando el panel está abierto sobre una pestaña SSH, el menú contextual del lado remoto ofrece acciones que se ejecutan en el propio servidor, sin descargar nada:

- **Abrir terminal aquí**: pestaña nueva sobre la misma conexión, ya en esa carpeta.
- **Seguir en un terminal (tail -F)**: las últimas líneas del fichero y las que vayan llegando.
- **Calcular SHA-256**: con un campo para pegar el hash que esperas y ver si coincide.
- **Comprimir en .tar.gz…**: en la carpeta abierta; al terminar, el aviso permite descargarlo.
- **Extraer en una carpeta nueva…**: para `.tar`, `.tar.gz`, `.zip` y similares.
- **Cambiar propietario…**: usuario, `usuario:grupo` o `:grupo`, y opcionalmente todo el contenido de las carpetas.

Nunca se sobrescribe nada: si el nombre elegido ya existe, la acción se detiene y lo dice. Con el modo **sudo** del panel activado, también estas acciones se ejecutan con `sudo`. Necesitan que el servidor tenga los programas habituales (`tar`, `sha256sum`, `unzip`…); si falta alguno, el aviso dice cuál.

## Descargas a medias: nunca un fichero engañoso

Una descarga se escribe primero en un fichero temporal hermano del destino (`<nombre>.rustty-part`) y solo **ocupa su nombre definitivo cuando ha terminado bien**, incluida la verificación de tamaño si la tienes activada. Si la transferencia falla, se cancela o se corta la red, el temporal se borra y en tu carpeta no queda un fichero truncado con aspecto de completo. Lo que ves con el nombre bueno está entero.

## Enlaces simbólicos

Al transferir una carpeta, los enlaces simbólicos **no se copian** en ninguna de las dos direcciones: copiarlos tal cual apuntaría a rutas que no existen en el otro extremo, y seguirlos podría sacar la copia del árbol elegido o meterla en un ciclo. Rustty los cuenta y te lo dice al terminar («N enlaces simbólicos omitidos»), tanto en el aviso como en el registro de ACTIVIDAD, para que sepas que la copia no los incluye.

En el listado remoto, al detener el puntero sobre un enlace simbólico se ve **a dónde apunta** y si el destino es una carpeta, un fichero o no existe. El clic derecho ofrece **«Ir al destino del enlace»**: si es una carpeta, el panel entra en ella; si es un fichero, lo dice y ofrece abrir la carpeta que lo contiene. Se puede apagar en **Preferencias → FTP/SFTP** («Mostrar a dónde apuntan los enlaces simbólicos»); la acción del menú sigue disponible. Con FTP y FTPS no existe.

## Espacio libre del servidor

La cabecera del lado remoto enseña cuánto espacio queda en el disco de la carpeta abierta («149 GB libres de 930 GB») con una barra de ocupación que se vuelve amarilla al 85 % y roja al 95 %. Se pregunta al entrar en cada carpeta, sin retrasar el listado. Solo aparece con servidores que lo admiten (OpenSSH); con los demás, y con FTP y FTPS, no sale nada. Se apaga en **Preferencias → FTP/SFTP** («Mostrar el espacio libre del servidor en el panel SFTP»).

## Panel TRANSFERENCIAS / ACTIVIDAD

Justo debajo de la vista dividida hay dos secciones siempre visibles:

- **TRANSFERENCIAS**: cola con barra de progreso, velocidad, ETA y botones de cancelar/reintentar para cada transferencia en curso o terminada.
- **ACTIVIDAD**: log con cada operación del panel — etapas de conexión (`connect`, `host_key`, `auth`, `subsystem`, `ready` cuando aplica), `mkdir`, renombrar, eliminar, errores de listado e inicio/fin de cada transferencia. Cada fila muestra estado (`ok`, `error`, `skipped`, `canceled`), etiqueta y tiempo.

Si una transferencia falla o se cancela, el detalle muestra los bytes realmente transferidos junto al total del fichero, no solo el tamaño esperado.

### Aviso al terminar

Al terminar una transferencia, Rustty avisa según dónde estés mirando: si la sesión está a la vista no interrumpe; si la app está activa pero la sesión oculta, muestra un toast; y si la app está en segundo plano, envía una **notificación del sistema**. Los errores avisan siempre; los éxitos, solo si la transferencia fue larga (umbral configurable) o de más de 10 MiB. Se ajusta —o se desactiva— en **Preferencias → FTP/SFTP**.

## Control de las transferencias

Cuatro ajustes en **Preferencias → FTP/SFTP** deciden cuánto se lleva una copia y qué pasa cuando algo va mal. Todos son opcionales: de fábrica, el comportamiento es el de siempre.

**Límite de velocidad.** Un techo de bajada y otro de subida en KiB/s (`0` = sin límite). El techo es del enlace, no de cada transferencia: dos descargas a la vez se reparten el mismo caudal en lugar de duplicarlo. Sirve para dejar una copia larga corriendo de fondo sin que la videollamada se entrecorte ni el resto de sesiones vayan a tirones. Vale para SFTP, FTP y FTPS, y se aplica al instante, sin reconectar.

**Pausar todo.** El botón junto a la lista de transferencias detiene de golpe todas las transferencias de todas las sesiones abiertas, y las reanuda igual de rápido. Levantar la pausa general no reanuda las que hubieras pausado tú una a una: esas siguen donde las dejaste.

**Transferencias a la vez.** Un techo de copias simultáneas para toda la aplicación (`0` = sin techo). No es lo mismo que *Transferencias simultáneas (SFTP)*, que son las peticiones en vuelo dentro de una misma copia: esto cuenta las copias enteras, las de todas las sesiones. Las que sobran esperan turno y el panel las marca **En cola**; una carpeta completa ocupa un solo turno, no uno por fichero. Mientras una copia espera, su sesión sigue navegando con normalidad.

**Reanudar transferencias interrumpidas.** Con esta opción activada, lo ya copiado **se conserva** cuando una transferencia falla o se cancela, y el intento siguiente continúa desde donde iba en vez de empezar de cero. Vale para descargas y para subidas.

*Descargas.* Una descarga se escribe primero en un fichero temporal `<nombre>.rustty-part` y solo ocupa su nombre definitivo al terminar bien. Rustty solo la reanuda si el fichero del servidor sigue siendo el mismo: junto al temporal guarda una ficha con la ruta remota, el tamaño y la fecha de modificación del origen, y compara las tres antes de continuar. Si algo no cuadra —o si la ficha no está—, la descarga empieza de cero, porque pegar bytes nuevos detrás de los viejos produciría un fichero que no es ninguna de las dos versiones y que además pasaría la verificación de tamaño.

*Subidas.* Con la opción activada, una subida de más de 256 KiB ya no escribe encima del destino: va a un temporal `<nombre>.<código>.rustty-part` en la misma carpeta del servidor y solo ocupa su nombre al terminar, así que nunca queda en el servidor un fichero a medias con el nombre bueno. Si ya existía un fichero con ese nombre y tenías permiso para sustituirlo, el nuevo **conserva sus permisos y su dueño**; y si el destino aparece mientras subías —otro lo ha creado—, Rustty no lo pisa: te pregunta como ante cualquier conflicto, y el temporal entero espera a que decidas. Lo que dice que ese temporal es tuyo es una ficha que se guarda **en tu equipo** (el perfil, la ruta de destino, y la ruta, el tamaño y la fecha del fichero local); antes de continuar, Rustty comprueba además que el temporal sigue ahí y que sus primeros y últimos bytes coinciden con los del fichero local. Si algo no cuadra se empieza de cero, y lo único que se borra es ese temporal: un fichero del servidor que no salga de una ficha no se toca nunca. Como las subidas mandan varios trozos a la vez, lo que cuenta no es lo que mide el temporal sino lo que el servidor **ha confirmado**, que se apunta cada 15 segundos, al pausar y al cancelar: tras un corte de red se vuelve a mandar, como mucho, lo de esos últimos segundos.

El precio de poder continuar es que un fallo deja el temporal en vez de borrarlo, en tu equipo o en el servidor; con la opción apagada, el comportamiento es el de siempre —descargas sin restos y subidas directas sobre el destino—, y la siguiente subida al mismo sitio retira el temporal que hubiera quedado. Las fichas de subidas que no se retoman se olvidan a los 30 días; su temporal se queda en el servidor, donde puedes borrarlo a mano. Si el destino es un enlace simbólico, o el servidor no deja crear el temporal o conservar el dueño del fichero, esa subida va directa, como siempre. Vale para SFTP, FTP y FTPS.

*En FTP y FTPS.* Las mismas reglas —temporal, ficha en tu equipo, nombre definitivo solo al terminar, un destino que aparece a mitad no se pisa—, con dos diferencias que impone el protocolo. Una subida FTP va por un solo canal y en orden, así que lo que tiene el servidor es siempre el principio exacto del fichero: Rustty continúa desde lo que mide el temporal (`SIZE`), después de comprobar que sus últimos bytes coinciden con los del fichero local, y añade el resto con `APPE` (o con `REST` + `STOR` si el servidor no entiende `APPE`). Un servidor que no admite `REST` no deja leer el final del temporal para comprobarlo, y entonces la subida empieza de cero. Y como FTP no tiene una forma común de copiar los permisos y el dueño de un fichero, una subida que **sustituye** un fichero que ya existía va directa sobre él, como siempre, para que los conserve; solo se publica con un temporal la que empezó cuando el destino no existía. Las descargas FTP y FTPS se reanudan igual que las SFTP, pidiendo al servidor que siga desde donde iba (`REST`); si no sabe, se bajan enteras.

## Rendimiento (pipelining)

Las descargas y subidas mantienen varias peticiones SFTP simultáneamente en vuelo con chunks de 256 KiB. Eso elimina el techo de velocidad `chunk × RTT` típico de los clientes SFTP en serie: con un RTT de 12-15 ms y buffer de 64 KiB el techo era de ~5 MB/s; con varios MiB de datos en vuelo a la vez, la transferencia satura el ancho de banda real de la conexión.

Si el servidor limita el ancho de banda por sesión (por ejemplo a 100 Mbps), verás velocidades estables cerca de ese tope, sin importar la latencia.

En las descargas, la lectura adelantada está acotada: Rustty no lee más allá de un margen fijo por delante de lo ya escrito en disco, así que descargar ficheros o carpetas enormes no dispara el consumo de memoria aunque el disco local vaya más lento que la red.

### Peticiones simultáneas configurables

El número de peticiones SFTP en paralelo por transferencia se ajusta en **Preferencias → FTP/SFTP → Transferencias simultáneas (SFTP)** (por defecto **4**, rango 1–64, acotado internamente por el límite de pipelining). Súbelo para exprimir más velocidad en redes con latencia alta; **bájalo** si el servidor devuelve `Limit exceeded: Handle limit reached`.

Algunos servidores con SFTP restringido —como el **Storage Box de Hetzner**— imponen un límite bajo de *handles* (ficheros abiertos) por sesión. Un valor de concurrencia alto abre demasiados handles a la vez y dispara ese error, sobre todo al descargar carpetas recursivas. Con el valor por defecto de 4 no debería ocurrir. El cambio se aplica a las **sesiones nuevas**.

### Carpetas con muchos ficheros pequeños

Al subir o bajar una carpeta por SFTP, los ficheros de hasta 256 KiB viajan **varios a la vez** —tantos como el valor de *Transferencias simultáneas (SFTP)*— en vez de uno detrás de otro. En una carpeta con cientos o miles de ficheros pequeños (código, configuraciones, un sitio web) el tiempo lo marcaba la ida y vuelta de abrir y cerrar cada fichero, no la velocidad de la red; ahora esas esperas se solapan. Cada fichero pequeño usa un solo *handle*, así que nunca hay más ficheros abiertos a la vez que ese mismo valor: el límite de servidores como el Storage Box se respeta igual. Los ficheros más grandes siguen de uno en uno, con su propio pipelining, y las carpetas por FTP/FTPS, en serie como siempre (una conexión FTP no puede mover dos ficheros a la vez).

Una subida se da por buena solo cuando el servidor ha **confirmado cada escritura y cerrado el fichero**. Si el servidor falla al escribir —disco lleno, cuota agotada—, la transferencia termina con error en vez de dejar un fichero incompleto con aviso de éxito.

## Límites del panel local

El panel local es un gestor de ficheros, pero hay dos cosas que no hace sin más:

- **No toca la carpeta de datos de Rustty** (donde viven tus conexiones y la lista de comandos locales autorizados): no descarga ahí, no crea, borra, renombra ni cambia permisos dentro, ni borra o mueve una carpeta que la contenga. Si lo intentas, lo dice.
- **Subir algo sensible pide confirmación** con un diálogo del sistema: un fichero que por su contenido parece una clave privada —esté donde esté, aunque se llame `.pub`—, cualquier otro de `~/.ssh` salvo los públicos (`*.pub`, `known_hosts`, `config`, `authorized_keys`) y lo que salga de la carpeta de datos, como los registros de sesión. Una carpeta que contenga alguno de ellos también pregunta. «Cancelar» (o cerrar el diálogo) cancela esa subida y no sube nada.

## SFTP elevado

El botón **sudo** reconecta el SFTP usando `sudo sftp-server` en el servidor remoto. Requiere que el usuario tenga `NOPASSWD` configurado para el binario `sftp-server` correspondiente.

Si el servidor no permite esa elevación, desactiva **sudo** y usa SFTP normal. Esta opción solo existe para SFTP sobre SSH; no aparece en perfiles FTP/FTPS.

## Seguridad de FTP y FTPS

**FTPS con certificado autofirmado.** Un NAS o un servidor interno rara vez tiene un certificado firmado por una CA pública. Antes esos servidores eran inconectables (Rustty exigía una cadena hasta una CA raíz); ahora se aceptan por **huella**, con el mismo modelo *Trust On First Use* que las claves SSH: la primera vez que conectas se muestra la huella SHA-256 del certificado y se pide confirmarla; una vez guardada, se acepta en silencio, y si el certificado **cambia** más adelante la conexión se rechaza con un aviso. No es un «ignorar certificado» global: cada huella se guarda por servidor.

Puedes desactivar la confirmación en **Preferencias → Seguridad** («Confirmar el certificado FTPS en la primera conexión»); entonces la primera huella se recuerda automáticamente. Sigue avisando si cambia después. La firma del handshake TLS se comprueba siempre; lo único que este modo relaja es la exigencia de una CA raíz.

**FTP plano.** El FTP sin cifrar transmite el usuario, la contraseña y los archivos **en claro**. Al conectar por FTP (no FTPS), Rustty muestra un aviso recordándolo y sugiriendo FTPS si el servidor lo admite.

## Cerrar el panel con una transferencia en curso

Si intentas cerrar la pestaña o pulsas `Ctrl+W` con una transferencia activa, Rustty pregunta antes de continuar y cancela las transferencias en curso si confirmas. El mismo aviso aparece para sesiones SSH vivas: evita perder progreso por error.
