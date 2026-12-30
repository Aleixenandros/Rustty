# Changelog

Todas las novedades reseñables del proyecto Rustty.

## [2.42.1] - 2026-12-30

### Cambiado

- El icono y la etiqueta de las conexiones SSH pasan a un azul más vivo y claro en los temas Claro y Oscuro: el de la versión anterior quedaba apagado. En los demás temas no cambia.
- Dependencias y herramientas de compilación al día, entre ellas el lector de bases de KeePass y lo que recuerda el tamaño y la posición de la ventana.

## [2.42.0] - 2026-12-30

### Añadido

- Botón para pasar de tema claro a oscuro y al revés con un clic, en la barra de iconos, encima de «Desconectar todo». Alterna entre el último tema claro y el último oscuro que hayas usado en ese equipo. Se puede quitar en Preferencias → Apariencia.

### Cambiado

- El icono y la etiqueta de las conexiones SSH pasan a un azul acero, más suave que el azul de los botones. La etiqueta se lee mejor, en claro y en oscuro.
- En «Historial y logs», «Limpiar» y «Exportar…» están en la cabecera, junto al botón de cerrar, y los filtros quedan en una sola fila alineada con el título.
- Una carpeta vacía ya no lleva flecha ni parece abierta: daba la impresión de que las conexiones que venían debajo eran suyas.

### Corregido

- Al arrastrar conexiones o carpetas a la carpeta en la que ya están, Rustty no dejaba soltarlas y no decía por qué. Ahora un aviso lo explica.
- Con la ventana baja o la interfaz ampliada, los botones de la barra de iconos se ajustan para que quepan todos.
- Dependencias: resueltos dos avisos de seguridad nuevos en la biblioteca con la que Rustty habla con el escritorio en Linux; otro programa podía dejarla sin comunicación o hacerle gastar mucha memoria.

## [2.41.1] - 2026-12-29

### Cambiado

- La barra de la izquierda y el icono de cada conexión toman el color de su estado: verde si está conectada, naranja mientras conecta o reconecta, y rojo si hay un error o se ha desconectado y su pestaña sigue abierta. Antes la barra era azul y el icono se quedaba en verde aunque la conexión fallara.

### Corregido

- Al cerrar una conexión y pasar a otra, la fila de la anterior se quedaba sombreada en la barra lateral. Ahora solo queda marcada la de la pestaña que estás viendo.

## [2.41.0] - 2026-12-29

### Añadido

- El perfil en el que estás es ahora la primera fila del árbol de conexiones: enseña cuántas conexiones tiene y se pliega como una carpeta. Si prefieres verlo como antes, se apaga con «Perfil en el árbol» en las opciones de la barra lateral.

### Cambiado

- Lista de conexiones más descansada a la vista, en claro y en oscuro: iconos y fondos más suaves, para que destaquen el nombre y el verde de las que están conectadas.
- El estado de la sincronización queda integrado al pie de la barra lateral, sin recuadro ni línea de color a la izquierda.

### Corregido

- «Todos los perfiles» respeta el orden elegido, alfabético o manual, en vez de mezclar las conexiones.
- Las etiquetas de entorno (PROD, STAGE…) ya no salen cortadas por abajo en la lista de conexiones.
- Un perfil que habías plegado ya no se vuelve a abrir solo al sincronizar.
- Dependencias: resuelto un aviso de seguridad en la biblioteca con la que Rustty habla con el escritorio en Linux; otro programa podía dejarla sin comunicación.

## [2.40.2] - 2026-12-26

### Cambiado

- Las opciones de la barra lateral ocupan menos: «Alfabético» y «Manual» van en la misma fila.

### Corregido

- Las opciones de la barra lateral se cortaban por abajo si la ventana no era lo bastante alta, y tapaban su propio botón. Ahora se quedan debajo de él y lo que no quepa se desplaza.
- La lupa de la barra lateral enseña solo el buscador, sin las opciones de orden y de guías.
- Con la interfaz ampliada, las listas desplegables pegadas al borde derecho (por ejemplo, en Preferencias) se salían de la ventana.
- Formulario de conexión: el selector de carpeta y la lista de KeePass ya no tapan los botones de guardar, y sus iconos de carpeta se ven en los temas oscuros.
- Submenús y sugerencias de ruta de los archivos: se ajustan al hueco que haya en ventanas y paneles bajos.

## [2.40.1] - 2026-12-26

### Cambiado

- Tema claro renovado (*Arctic Slate*): superficies limpias y luminosas en blanco puro y blanco-hielo en lugar de tonos grisáceos, y carpetas en pizarra neutro que pasan a azul al abrirse o pasar el ratón (respetando los colores personalizados).

### Corregido

- Eliminado el hueco blanco entre la barra lateral y el área de terminales: el tirador de redimensionado se superpone ahora sobre el borde de 1 px manteniendo su zona de agarre.

## [2.40.0] - 2026-12-26

### Añadido

- Entornos a tu medida: además de PROD, STAGE y DEV puedes crear los tuyos (QA, PRE, UAT…) con su nombre y su color, renombrarlos, ordenarlos y borrarlos en Preferencias → Seguridad, o crear uno sobre la marcha con el botón «+» del formulario de conexión. Al borrar uno en uso eliges a cuál pasan sus conexiones. La lista se sincroniza entre equipos.
- «Tratar como producción»: cualquier entorno puede llevar la franja de aviso de la barra de estado y abrirse en solo lectura, no solo PROD.

### Cambiado

- Formulario de conexión reordenado: primero el servidor, después cómo se entra (tipo de autenticación y origen de la contraseña) y solo entonces los campos que pide esa elección; la carpeta, el entorno y las opciones van al final. Los usuarios adicionales siguen el mismo orden.
- La pestaña activa y la barra de estado toman el color de cualquier entorno, también el de DEV.

### Corregido

- El usuario de ejemplo es «root» en SSH, FTP y demás; «Administrador» queda solo para el escritorio remoto de Windows.
- Los usuarios adicionales de conexiones RDP, FTP y similares ya no ofrecen clave ni agente SSH, que ahí no sirven.

### Mantenimiento

- Dependencias y herramientas de compilación al día.

## [2.39.1] - 2026-12-25

### Cambiado

- 98 temas de la biblioteca se leen mejor: el texto de los paneles y las zonas más oscuras llega ahora al contraste mínimo recomendado (AA).
- Diálogos de confirmación más limpios: sin rayas de más, con «Cancelar» a un lado y la decisión al otro. El aviso al cerrar el panel de túneles va al grano y distingue uno de varios.

### Corregido

- Los botones al pie de los diálogos ya no parten su texto en dos líneas, y en el formulario de conexión caben los cuatro en una fila.
- Barra de estado: con el monitor de recursos encendido, el servidor y la latencia se partían en dos líneas y salían cortados.
- Monitor de recursos: las velocidades de red ya no pisan el título de la columna de al lado.
- Preferencias: la lista de pasos de la sincronización y el salto activo quedan alineados con el resto.

### Mantenimiento

- Dependencias y herramientas de compilación al día.

## [2.39.0] - 2026-12-25

### Añadido

- Botón de la paleta de comandos en la barra de pestañas, junto a los controles de la ventana.
- Temas Catppuccin Mocha y Catppuccin Latte en la biblioteca de temas: son los que hasta ahora se llamaban «Oscuro» y «Claro». Para seguir con ellos, elígelos en Preferencias → Apariencia.

### Cambiado

- Diseño renovado: los temas «Oscuro» y «Claro» estrenan paleta, también en el terminal, con esquinas más rectas. Las cabeceras, el inicio, la paleta de comandos y el monitor de recursos se han redibujado a juego.
- La línea de la pestaña activa pasa al borde superior, y el progreso que informa el servidor, al inferior.
- Sesiones marcadas como PROD: la barra de estado lleva franjas rojas de fondo, además del filo.
- Vista dividida: el panel activo se señala con las cuatro esquinas marcadas.
- «Nueva conexión» va con relleno de color en la barra de iconos.
- En casi todos los temas base, los paneles y la barra de iconos se distinguen mejor del fondo de trabajo.

### Corregido

- El nombre del perfil de trabajo, en la barra lateral, y el título del monitor de recursos siguen ahora «Tamaño del texto de la interfaz».
- Solarized Light, Solarized Dark y VS Code Dark+: textos secundarios más legibles en la barra lateral, los diálogos y la barra de estado.

## [2.38.1] - 2026-12-17

### Corregido

- Versiones de la sincronización: el apartado «Contraseñas» salía en todas las versiones con todas las guardadas, aunque no hubiera cambiado ninguna. Ahora solo aparecen las que difieren de las de este equipo, con el nombre de su conexión, y se eligen una a una.
- Panel de archivos: el aviso de un comprimido listo ofrece «Descargar» en lugar de «Descarga».

### Cambiado

- Dependencias al día, entre ellas las del escritorio RDP integrado y las conexiones cifradas de FTPS.

## [2.38.0] - 2026-12-17

### Añadido

- Sincronización: pulsar el estado del pie de la barra lateral (Google Drive, WebDAV, carpeta…) abre las versiones guardadas, de la más reciente a la más antigua, con lo que cambiaría cada una respecto a lo que tienes ahora. Se recupera solo lo que marques: conexiones una a una, preferencias, temas, atajos, notas, scripts, snippets y credenciales.
- Sincronización: al restaurar una versión, lo que has creado después no se toca, y las contraseñas solo se recuperan si las marcas. Con «Al pulsar el estado de la sincronización», en Preferencias → Copias de seguridad, la tarjeta puede seguir abriendo las preferencias.
- Panel de archivos de una pestaña SSH: calcular el SHA-256 en el servidor y compararlo con el que esperas, sin descargar nada.
- Panel de archivos de una pestaña SSH: comprimir la selección en un .tar.gz (con un botón para descargarlo al terminar) y extraer .tar, .tar.gz, .zip y similares en una carpeta nueva. Nunca se sobrescribe nada en el servidor.
- Panel de archivos de una pestaña SSH: seguir un log en una pestaña nueva sobre la misma conexión, y cambiar el propietario de lo seleccionado, también de todo lo que hay dentro de las carpetas.
- Inicio: en el historial, una conexión cuya sesión terminó con error ofrece «Reconectar».

### Cambiado

- Los iconos de las conexiones se dibujan con una línea más fina.
- Inicio: la cabecera ocupa una sola línea, con el logo, el nombre y el workspace, y deja más sitio al buscador y a las conexiones.
- En los formularios largos, los botones de guardar y cancelar se quedan siempre a la vista al desplazarse.

### Corregido

- Inicio: el botón de Telnet de «Crear por protocolo» ya no sale cortado en ventanas normales.
- Sincronización: si no se podía leer la lista de versiones de Google Drive o WebDAV, se mostraba como si no hubiera ninguna; ahora se dice cuál ha sido el error.
- Sincronización: cambiar la passphrase comprueba que el histórico se puede leer antes de re-cifrar nada, para no dejar el cambio a medias si falla la conexión.

## [2.37.1] - 2026-12-12

### Corregido

- El icono de cada conexión en la barra lateral va sin recuadro: el dibujo es el icono y ocupa todo su hueco, con el color del protocolo y en verde al conectar.
- Inicio: los botones por protocolo de «Acceso rápido» pasan a una rejilla ordenada de tres columnas (terminal, ficheros y escritorio remoto) con el título «Crear por protocolo», todos del mismo tamaño y con el color solo en el icono.

## [2.37.0] - 2026-12-11

### Añadido

- Panel de archivos: «Abrir terminal aquí» en el menú del lado remoto de una pestaña SSH abre una pestaña nueva sobre la misma conexión, sin volver a autenticarse, ya situada en la carpeta seleccionada o en la que se está viendo.
- Panel de archivos: «Copiar ruta» copia las rutas de lo seleccionado, una por línea, o la carpeta actual si no hay nada seleccionado, en los dos lados.
- Inicio: bajo «Acceso rápido», un botón por protocolo (SSH, RDP, VNC, Telnet, FTP, FTPS) abre el formulario de conexión con ese tipo y su puerto por defecto ya elegidos.
- Inicio: en el historial, un punto de color indica si esa conexión tiene ahora una sesión abierta (verde), conectando (amarillo) o con error (rojo), y se actualiza solo.

### Cambiado

- Preferencias: «Copias de seguridad» tiene su propio icono; compartía el de «FTP/SFTP».

### Corregido

- El icono de una conexión en la barra lateral vuelve a ponerse verde al conectar, que en la 2.36.0 había dejado de hacerlo, ahora en todos los protocolos; y el dibujo del icono ocupa todo su recuadro.

## [2.36.0] - 2026-12-11

### Añadido

- Cada protocolo tiene su color y su icono, iguales en la barra lateral, el inicio, los favoritos, los anclados y los resultados de búsqueda: SSH azul, SFTP/FTP/FTPS verde azulado, RDP melocotón, VNC malva y Telnet amarillo. VNC y Telnet ya no se confunden con SSH, y los perfiles SFTP importados se distinguen de los SSH.
- Iconos dibujados para cada protocolo en lugar de los símbolos de texto (▣ ▢ T> ↕ ⇅ >_), que cambiaban de tamaño según la fuente del sistema; el panel de RDP, VNC y Telnet los muestra en grande con su color.
- Preferencias → Apariencia: «Desenfocar el fondo de los diálogos». Sin ella, el fondo se sigue oscureciendo pero queda nítido, y pesa menos en equipos lentos.
- Los estados vacíos del inicio (favoritos, historial, búsqueda sin resultados) y de las listas de túneles, scripts, claves de host, credenciales, fragmentos y comandos locales llevan un icono de lo que falta.

### Cambiado

- Barra de iconos más clara: «Nueva conexión», la acción más habitual, lleva el color de acento en contorno, y Preferencias deja de destacar; un separador más agrupa crear, navegar y paneles; y los túneles abiertos se señalan solo con su contador, sin teñir el icono como si fuera la vista activa.
- Todos los diálogos comparten el mismo velo, el mismo desenfoque y la misma sombra; en los temas claros el velo es más suave y la paleta de comandos ya no lleva una sombra oscura propia.
- Los accesos rápidos del inicio llevan el icono sobre un fondo de su color, y «Nueva conexión» enumera los protocolos que admite en lugar de «SSH o RDP».
- Las flechas del selector de carpeta, del selector de temas y de los campos numéricos son iconos en lugar de caracteres, con el mismo tamaño en todos los sistemas.

## [2.35.0] - 2026-12-10

### Añadido

- Panel de archivos (SFTP) con el teclado: pulsar una letra lleva al primer nombre que empieza por ella; pulsarla otra vez pasa al siguiente y teclear varias seguidas («co») busca por el prefijo, sin distinguir mayúsculas ni acentos. Una burbuja en la esquina enseña lo tecleado y avisa si no hay coincidencias.
- Moverse por el listado sin ratón: flechas, Inicio/Fin y Re Pág/Av Pág mueven el cursor (con Mayús amplían la selección), Intro abre la carpeta o el fichero, Retroceso o Alt+↑ suben a la carpeta de arriba y dejan el cursor en la carpeta de la que se viene, Alt+←/→ recorren el historial, Ctrl+A selecciona todo, Espacio marca filas sueltas, F5 recarga y Mayús+F10 o la tecla de menú abren el menú contextual de la fila.
- Esc por capas en el listado: primero borra lo tecleado, después quita el filtro y por último deshace la selección.
- Ctrl+F (o el atajo de buscar en el terminal) con el foco en el panel abre el filtro de ese lado en lugar de la búsqueda del terminal; ↓ o Intro desde el filtro pasan al listado con el cursor en la primera coincidencia.
- El filtro admite comodines (`*.log`, `foto-??.jpg`) e ignora mayúsculas y acentos.
- La cabecera de cada lado cuenta los elementos, cuántos quedan con el filtro puesto y cuántos hay seleccionados con su tamaño.
- Preferencias → FTP/SFTP: «Al escribir en el listado» permite saltar al nombre (por defecto), filtrar el listado o no hacer nada.
- La chuleta de atajos incluye las teclas del panel de archivos.

### Cambiado

- Tras navegar con los botones, las migas de la ruta o el teclado, el foco vuelve al listado para seguir con el teclado.
- Dependencias al día: Tauri 2.13 (con el diálogo de ficheros nuevo), el cifrado de la sincronización (age 0.13) y el lector de KeePass (0.18) en sus versiones nuevas, además de las de desarrollo.

### Corregido

- La revisión de la cadena de suministro volvía a fallar por avisos de seguridad en dependencias de criptografía; ahora pasa limpia, sin excepciones pendientes por `curve25519-dalek` 4.

## [2.34.0] - 2026-12-05

### Añadido

- Clusters de conexiones: guarda un grupo con nombre a partir de la selección de la barra lateral (o con «+» en su sección «Clusters») y ábrelo con un clic. Todas sus conexiones se abren juntas en una vista dividida en rejilla, columnas o filas, y con la difusión del teclado ya encendida si lo eliges (por defecto, apagada). Se pueden editar, renombrar y borrar, y se sincronizan entre equipos con el resto de preferencias.
- Excluir una sesión de la difusión: con la difusión encendida, cada panel enseña una etiqueta «Difusión»; un clic la cambia a «Excluida» y esa sesión deja de recibir y de enviar lo que se teclea en las demás. También desde el menú de su pestaña. La exclusión se mantiene si la sesión reconecta.
- Soltar ficheros o carpetas desde el explorador sobre el terminal de una sesión SSH los sube por SFTP a la carpeta en la que está el terminal y, al terminar, pega sus rutas en la línea de órdenes, citadas y sin ejecutar nada. Usa la cola de transferencias de siempre: conflictos, límite de velocidad, reintentos y centro de actividad.
- Preferencias → FTP/SFTP: «Al soltar ficheros sobre un terminal SSH» permite preguntar antes de subir (por defecto), subir directamente o no hacer nada. Si no se sabe en qué carpeta está el terminal, siempre pregunta y propone la carpeta de inicio.

### Cambiado

- Pie de sincronización de la barra lateral: arriba el destino («Google Drive», «Carpeta local / NAS») y debajo el estado con la hora de la última sincronización («Sincronizado · hoy, 0:29», «ayer, 18:02» o la fecha). El punto de color pasa a ser una nube que cambia con el estado: con flechas en azul mientras sincroniza, con una marca en verde al quedar al día, con una exclamación en rojo si falla y tachada sin conexión o con la sincronización desactivada. Al pasar el ratón se ve la fecha completa.
- Mientras sincroniza, la nube late con un halo de su color y el botón de sincronizar muestra una rueda; al terminar, la nube nueva entra con un destello verde o rojo. Con «Reducir movimiento» no late, no destella y la rueda se queda quieta; sin «Pulsos en los indicadores», la nube deja de latir.
- La etiqueta fija «BROADCAST» de la esquina de los paneles se sustituye por la etiqueta de difusión de cada panel, que además permite excluirlo.

### Corregido

- El pie de sincronización se quedaba con el texto «Sync desactivado» al cambiar el idioma de la interfaz hasta la siguiente sincronización; ahora se traduce en el momento.

## [2.33.0] - 2026-12-03

### Añadido

- Paneles laterales del terminal: los bloques de comando, la nota de la conexión y el diagnóstico de la conexión comparten ahora un mismo cajón a la derecha de su sesión, con el mismo aspecto y el mismo ancho. El ancho se cambia arrastrando su borde izquierdo (o con las flechas, con el borde enfocado), se recuerda en este equipo y vuelve al de serie con doble clic.
- Importar conexiones desde más programas: el asistente lee ahora las sesiones de PuTTY y KiTTY (un `.reg` exportado o las sesiones sueltas de KiTTY portable), WinSCP (`WinSCP.ini`), MobaXterm (`.mxtsessions` o `MobaXterm.ini`), FileZilla (`sitemanager.xml`), Remmina (`.remmina`), RDCMan (`.rdg`) y cualquier tabla CSV con cabecera, además de mRemoteNG y Ásbrú. Cada origen explica dónde está su fichero o cómo se exporta, y los nuevos traen también conexiones VNC, Telnet, FTP y FTPS.
- Importar desde CSV: las columnas se reconocen por su nombre (en varios idiomas, sin distinguir mayúsculas ni acentos), separadas por coma, punto y coma o tabulador; solo es obligatoria la del servidor. «Descargar plantilla CSV» guarda un ejemplo listo para rellenar.
- El asistente de importación enumera lo que el fichero trae y no se puede traer tal cual —protocolos sin equivalente, ficheros de clave, saltos, proxies, túneles, comandos al conectar, puertos no válidos— con las conexiones afectadas, y cuenta las contraseñas que el programa de origen cifra y no se pueden recuperar.
- Marcas de tiempo por línea en el terminal: activadas desde el menú de la pestaña o la paleta, cada línea nueva enseña la hora a la que se escribió, atenuada en el margen derecho. Es opcional y por sesión; Preferencias → Terminal permite que las sesiones nuevas nazcan con ellas.
- «Exportar transcripción…» en el menú de la pestaña y en la paleta: prepara el texto de la sesión para compartirlo, con las líneas largas enteras, la hora de cada línea con milisegundos si la sesión las fecha, y los datos sensibles ocultos por reglas que se eligen (contraseñas y secretos, cabeceras Authorization y tokens Bearer, credenciales en URL, claves de nube conocidas, bloques de clave privada e IP privadas). Dice cuántos datos oculta antes de guardar o copiar.
- Preferencias → Apariencia: «Pulsos en los indicadores». Desactivado, los avisos que laten (conectando, reconexión, grabación, sincronización, zona de soltar archivos) se quedan fijos y la actividad de una pestaña da un único destello, sin quitar el resto de animaciones.

### Cambiado

- Paneles laterales del terminal: abrir uno cierra el que hubiera abierto en esa sesión, en lugar de taparlo. Con la vista dividida, el panel de bloques se abre sobre la sesión de la que habla y ya no tapa la de al lado.
- Monitor de recursos: cuando el panel es ancho, el resumen (CPU, memoria, red y discos) y la tabla de procesos van lado a lado; el buscador y las cabeceras de la tabla se quedan a la vista al desplazarla.
- Monitor de recursos: cada muestra actualiza las cifras y las gráficas en su sitio en lugar de redibujar el panel entero. La fila bajo el ratón, el texto seleccionado y el botón de terminar un proceso ya no saltan cada pocos segundos.
- El inicio, la barra de estado, el panel de túneles, los diálogos de túneles y scripts y la edición en lote se reorganizan según el espacio que tienen de verdad (con la barra lateral ancha o la vista dividida), no según el ancho de la ventana. En el inicio a dos columnas, «Historial» sube junto a «Acceso rápido» en lugar de dejar huecos.
- Barra lateral: al conectar, reconectar o cerrar una sesión solo se actualiza el estado de su fila; antes se redibujaba la lista entera, lo que con muchas conexiones hacía perder el resaltado bajo el ratón.
- Asistente de importación: las contraseñas de WinSCP, FileZilla, CSV y RDCMan que se pueden leer se importan, si lo pides, al llavero del sistema como las de mRemoteNG y Ásbrú; el paso de contraseñas solo aparece cuando el fichero trae alguna. Si el origen no indica puerto se usa el propio de cada tipo de conexión.

### Corregido

- Inicio: en «Historial», una conexión de nombre largo dejaba fuera de la tarjeta el protocolo y la hora de la última conexión. Ahora el nombre se acorta con puntos suspensivos.
- Monitor de recursos: un punto de montaje de nombre largo ya no descuadra la lista de discos; se acorta y se ve entero al pasar el ratón.
- Asistente de importación: cambiar de programa de origen con un fichero ya leído dejaba a la vista el resultado del anterior; al cerrarlo se quedaba en memoria lo leído; la casilla de importar contraseñas se heredaba de un fichero al siguiente; una contraseña que el llavero rechazaba se contaba como importada; un nombre de perfil solo con espacios creaba un perfil sin nombre, y las carpetas con barras de más (`a//b`) dejaban niveles vacíos.
- Asistente de importación: los botones del pie quedaban pegados al borde del diálogo y la barra de progreso iba de lado a lado.

## [2.32.0] - 2026-11-27

### Añadido

- Preferencias tiene buscador: el campo de la cabecera enseña solo los ajustes que coinciden, de todas las secciones a la vez, sin distinguir mayúsculas ni acentos. La barra de secciones marca cuántas coincidencias hay en cada una y atenúa las demás, y Escape vacía la búsqueda sin cerrar el diálogo.
- Panel de archivos: el divisor entre los dos lados se arrastra para darle más ancho a uno de ellos (del 20 % al 80 %); con doble clic vuelve a la mitad. También se maneja con el teclado y el reparto se recuerda en este equipo.
- Barra lateral: si cierras el menú con una búsqueda escrita, la barra de debajo lo indica con el término y el número de resultados; pulsar el término vuelve a editarla y su ✕ la quita. En «Todos los perfiles» o «Favoritos», un ✕ junto al nombre vuelve al workspace actual.
- Barra lateral: guías de nivel, una línea fina bajo cada carpeta abierta para seguir los niveles en árboles profundos. Se apagan con el botón «Guías de nivel» del menú de la barra.
- Pestañas: nuevo modo «En la activa y al pasar el ratón» en Preferencias → Terminal → Botones de la pestaña, para que las pestañas de fondo no enseñen sus botones de panel de archivos, túneles y nota.

### Cambiado

- Pestañas: el botón de un panel abierto, o el de túneles si la sesión tiene alguno activo, se pinta en azul; con «En la activa y al pasar el ratón» se queda a la vista también en las pestañas de fondo.
- La densidad de la interfaz (Compacta / Espaciosa) se aplica también al panel de archivos, la tabla de procesos del monitor, los menús del clic derecho, los desplegables, la paleta de comandos, el centro de actividad y el inicio. Con la densidad normal todo mide lo mismo que antes.
- Los iconos de Atajos y de Acerca de en la barra de Preferencias son ahora iconos como los demás, en lugar de símbolos de texto.

## [2.31.0] - 2026-11-26

### Añadido

- Sincronización: los scripts y recetas viajan entre equipos y entran en las copias de seguridad. Se pueden excluir con la nueva casilla «Scripts y recetas» de Preferencias → Sincronización. Como siempre, los scripts no llevan contraseñas, solo la referencia a dónde están guardadas.

### Cambiado

- Sincronización: cada preferencia se sincroniza por separado. Si en un equipo cambias el tema y en otro el tamaño de letra antes de sincronizar, ahora se conservan los dos cambios; antes ganaba entero el último equipo en sincronizar y el otro cambio se perdía. Los equipos con versiones anteriores siguen sincronizando como hasta ahora.
- Se puede seleccionar y copiar el texto de los diálogos, los avisos, las ayudas bajo los campos y los mensajes de error. La barra lateral, las pestañas y los botones siguen sin seleccionarse al arrastrar.
- Con el modo de alto contraste de Windows, el campo que tiene el foco vuelve a verse en los buscadores, el editor de notas, la paleta de órdenes y el resto de campos de texto.

### Corregido

- Copia de seguridad con contraseñas: ahora incluye también los valores de las credenciales maestras y secretos del catálogo, y las contraseñas de los usuarios adicionales de cada conexión. Antes se quedaban fuera aunque se eligiera incluir contraseñas.
- Sincronización con Google Drive: si otro equipo sube cambios justo mientras este sincroniza, se vuelven a leer y mezclar en lugar de pisarlos.
- Sincronización con WebDAV: guardar la copia en el histórico ya no anulaba la comprobación que evita pisar los cambios que otro equipo acaba de subir.

## [2.30.1] - 2026-11-25

### Añadido

- Panel de archivos: el clic derecho sobre una transferencia (subida o descarga) abre su menú: pausar, reanudar, reintentar o cancelar según cómo vaya, «Mostrar en la carpeta de destino» (lleva el otro lado del panel a esa carpeta y marca el fichero), «Copiar la ruta de destino», «Quitar de la lista» y «Limpiar completadas». Hasta ahora no hacía nada.
- Panel de archivos: la tecla Supr (Cmd+Retroceso en macOS) pide confirmar el borrado de lo seleccionado, como «Eliminar» del clic derecho.
- Panel de archivos: Mayús+clic selecciona todas las filas entre la última pulsada y esta, como en cualquier explorador de archivos. Ctrl+clic sigue sumando o quitando filas sueltas.
- Pestañas: cuando hay más de las que caben, el borde de la barra por el que quedan pestañas ocultas se difumina, para que se note que hay más.
- Una sesión de producción tiñe de rojo la línea de su pestaña activa y el filo de la barra de estado (de amarillo si es de preproducción): una señal que se ve sin buscar la insignia antes de escribir una orden.

### Cambiado

- Panel de archivos: Alt+clic ya no selecciona varias filas; un clic con Alt no toca la selección.
- Las explicaciones bajo los campos de los formularios salen en gris neutro; el amarillo queda para los avisos que piden atención.
- Barra lateral: al pasar el puntero por una conexión, sus botones aparecen encima del final de la fila y el nombre ya no se recorta de golpe ni salta en cada fila.
- «Tamaño del texto de la interfaz» agranda también la lista de conexiones, las pestañas, la barra de estado, el panel de archivos, los menús, la navegación de Preferencias y los avisos.
- Con el zoom de la interfaz alto, la papelera, los túneles, los scripts, el editor de notas y otros diálogos ya no se salen de la ventana. El diálogo de KeePass y varios más usan el mismo fondo y las mismas sombras que el resto, más suaves en los temas claros.
- Los iconos de Idioma en Preferencias, de la consola local en el inicio y la marca del tema elegido son dibujos en vez de letras, y se ven iguales con cualquier fuente.

### Corregido

- Panel de archivos: la velocidad de las transferencias pequeñas salía sin redondear («54.054054054054056 B/s»).

## [2.30.0] - 2026-11-24

### Añadido

- Monitor de recursos: las barras de CPU, núcleos, memoria y disco cambian de color según la carga: amarillas desde el 75 % y rojas desde el 90 %, como el espacio libre del panel SFTP. Con el modo para daltónicos llevan además una trama distinta en cada nivel.
- Monitor de recursos: las cabeceras de la tabla de procesos (PID, usuario, orden, %CPU, %MEM) se quedan arriba al bajar por la lista, y se puede seguir ordenando sin volver al principio.

### Cambiado

- Inicio: con la tarjeta «Anclados» a la vista, las cuatro tarjetas se reparten en dos filas de dos, en vez de dejar «Historial» sola en una segunda fila con dos tercios vacíos.
- Dependencias puestas al día: Tauri 2.12.7, las bibliotecas de SFTP y FTP en su nueva versión mayor y el resto con sus últimas correcciones compatibles, incluido un aviso de seguridad de una de ellas.

### Corregido

- Panel de archivos: en una carpeta con muchos ficheros (más de 200) ya se puede bajar por la lista. Al pasar de la fila 12, el listado volvía solo arriba y no había forma de llegar a un fichero de más abajo.
- Panel de archivos: la ruta de arriba ya no empieza por una barra doble («//home/…»). La raíz y el separador salían juntos, y una ruta escrita o recibida del terminal con barras repetidas se guardaba tal cual.

## [2.29.1] - 2026-11-14

### Corregido

- macOS: la ventana vuelve a tener los botones de cerrar, minimizar y maximizar. Los pone el sistema, en su esquina superior izquierda, y la interfaz les deja sitio: también con la barra lateral plegada y en modo zen. A pantalla completa, donde el sistema los retira, la interfaz recupera esa esquina. Hasta ahora la ventana salía en los Mac sin ningún botón.

## [2.29.0] - 2026-11-14

### Añadido

- macOS: Rustty ya se puede instalar en los Mac con procesador Intel. El paquete pasa a ser universal: el mismo `.dmg` sirve para Intel y para Apple Silicon, y las actualizaciones automáticas llegan a los dos.
- Segundo factor con KeePass: cada conexión SSH tiene en «Avanzado» la opción, apagada por defecto, «Responder el código de verificación con el TOTP de KeePass». Con ella, cuando el servidor pide el código (Google Authenticator, PAM…), el diálogo ofrece «Usar código de KeePass»; Rustty lo calcula con la semilla del campo «otp» de la entrada y lo envía sin mostrarlo. El formulario avisa de que guardar la contraseña y la semilla en la misma base reduce los dos factores a uno.
- Una segunda casilla, también apagada, envía ese código sin preguntar, también en las reconexiones y al abrir el panel SFTP. Si el servidor lo rechaza no se reintenta: se vuelve a preguntar, con el motivo a la vista, hasta que acepte un código de KeePass pedido a mano.
- La semilla puede salir de la entrada de la contraseña o de otra (el selector lista solo las que tienen código), y la pregunta a la que se responde se reconoce con una expresión regular que se puede cambiar en cada conexión.
- Si la base KeePass está bloqueada, el diálogo de verificación lo dice y lleva a desbloquearla; y si el código vigente ya se usó con ese servidor (pasa al abrir el panel SFTP justo después de conectar), espera al siguiente y avisa de los segundos que faltan.
- El panel SFTP enseña, en la cabecera del lado remoto, el espacio libre y total del disco del servidor en el que está la carpeta abierta, con una barra de ocupación que cambia de color cuando se llena. Aparece con los servidores que lo admiten (OpenSSH); con los demás, y con FTP y FTPS, no sale nada.
- Al detener el puntero sobre un enlace simbólico del servidor se ve a dónde apunta y si el destino es una carpeta, un fichero o no existe. El clic derecho ofrece «Ir al destino del enlace»: si es una carpeta, el panel entra en ella; si es un fichero, lo dice y ofrece abrir la carpeta que lo contiene.
- Dos preferencias nuevas en Preferencias → FTP/SFTP, activadas por defecto: «Mostrar el espacio libre del servidor en el panel SFTP» y «Mostrar a dónde apuntan los enlaces simbólicos».
- Cada entrada del historial de actividad tiene un botón para copiarla (fecha, tipo, estado, título y detalle), y «Exportar…» guarda en un fichero de texto o JSON las entradas del filtro que se está viendo.

### Cambiado

- Los ficheros de descarga de macOS pasan a llamarse `Rustty_<versión>_universal.dmg` y `Rustty_<versión>_universal.app.tar.gz` (antes terminaban en `_aarch64`). Quien ya tiene Rustty en un Mac con Apple Silicon no tiene que hacer nada: se actualiza solo, como siempre.

## [2.28.0] - 2026-11-11

### Añadido

- Cada perfil de la lista de perfiles tiene su propio menú de opciones, con el clic derecho o con el botón «⋯» de su fila: renombrar, mover arriba o abajo, comprobar la salud de sus conexiones, exportarlas, editarlas en bloque, cambiar su color y eliminarlo. Actúa sobre el perfil elegido, no solo sobre el activo.
- Al cerrar una pestaña que tiene túneles abiertos, la confirmación dice qué túneles se van a cerrar: los de esa pestaña y, si es la conexión principal, los de las pestañas abiertas sobre ella. Al cerrar varias pestañas a la vez y en «Desconectar todo» se dice cuántos túneles se cierran.
- El historial de actividad muestra cuántas entradas tiene cada filtro, añade el filtro «Errores» (de cualquier tipo) y marca como «Nuevo» lo registrado desde la última vez que se abrió. El botón «Historial y logs» de la barra lateral lleva un distintivo rojo con los errores que aún no se han visto.

### Cambiado

- Eliminar un perfil dice siempre qué perfil es y cuántas conexiones se lleva, y pide escribir su nombre para confirmar, también si está vacío.
- Bajo la lista de perfiles solo queda «Nuevo perfil…»: renombrar, mover, comprobar la salud y eliminar han pasado al menú de cada perfil.
- La pista de teclado del buscador del inicio muestra el atajo que está configurado de verdad, y se oculta si no tiene ninguno.
- Las flechas de los submenús son iconos, como el resto de la interfaz.
- Los botones de Perfiles y Favoritos de la barra lateral anuncian cuál está puesto a los lectores de pantalla.
- Dependencias puestas al día con las últimas correcciones compatibles.

### Corregido

- Los submenús del clic derecho ya no se pierden al llevar el ratón hasta ellos cuando el menú tiene barra de desplazamiento: siguen abiertos mientras se cruza el borde del menú, y la opción que los abre se mantiene resaltada.
- Los iconos de un submenú conservan su color en vez de tomar el de la opción resaltada, con el que se perdían contra el fondo.
- Las opciones de perfil del clic derecho en la vista «Todos los perfiles» (renombrar, mover, exportar, editar en bloque y eliminar) no hacían nada; vuelven a funcionar.

## [2.27.2] - 2026-11-10

### Corregido

- Los submenús del clic derecho (como «Nota ▸» y «Túneles ▸» de una conexión) se ven enteros cuando el menú no cabe en la ventana y tiene barra de desplazamiento: salen por encima de la caja del menú en vez de quedar cortados por ella. El arreglo de la 2.27.1 no bastaba en Linux.

## [2.27.1] - 2026-11-10

### Corregido

- Los submenús del clic derecho (como «Nota ▸» y «Túneles ▸» de una conexión) vuelven a verse cuando el menú no cabe entero en la ventana y aparece con barra de desplazamiento.

## [2.27.0] - 2026-11-10

### Añadido

- El clic derecho sobre una nota en lectura (en su ventana y en el panel de nota de la pestaña) ofrece Copiar, Seleccionar todo y «Copiar como Markdown», que copia el texto original de la nota con su formato.

### Cambiado

- Los últimos símbolos de texto de la interfaz pasan a ser iconos: las flechas de las carpetas, plegar la barra lateral, el botón de herramientas de la barra, el de más pestañas, los botones de refrescar del panel de archivos, el de añadir en el panel de inicio, en las reglas de resaltado y en el selector de workspaces, y el punto de color de cada workspace. Se ven igual de nítidos y centrados en Linux, Windows y macOS.

### Corregido

- El texto de una nota en lectura ya se puede seleccionar con el ratón y copiar con Ctrl+C sin pasar al editor; Ctrl+A selecciona solo la nota.

## [2.26.0] - 2026-11-08

### Añadido

- Las notas de conexión se pueden ver sin abrir el editor: el clic derecho sobre una conexión con nota ofrece «Nota ▸» con Ver, Editar y Eliminar; la vista de lectura muestra el texto con formato, el título y las etiquetas, deja marcar las casillas de tarea y pasa al editor con «Editar». El icono de nota de la barra lateral y la paleta de comandos abren también esa vista.
- Los campos de texto de toda la aplicación recuperan el menú del botón derecho: Deshacer, Rehacer, Cortar, Copiar, Pegar, Eliminar y Seleccionar todo. En la nota se añade «Formato ▸» con negrita, cursiva, código, bloque de código, enlace, encabezado, listas, casilla y cita; si el texto ya lleva ese formato, se lo quita, y Ctrl+Z deshace cada cambio. La barra del editor de notas gana la lista numerada, la cita y el bloque de código.
- Al pasar el ratón por una conexión de la barra lateral aparecen «Conectar» y, si tiene nota, «Ver nota» junto a favorito, editar y eliminar, para poder pulsarlos aunque la barra sea estrecha.
- Cada túnel muestra cuántas conexiones tiene abiertas en ese momento, y los túneles locales permiten copiar su dirección o abrirla en el navegador.
- La tabla de procesos del monitor de recursos se filtra por nombre, PID o usuario, se ordena por columna y se puede pausar para mirar un pico sin que salte; al terminar un proceso se elige entre un cierre limpio (SIGTERM) o forzado (SIGKILL).
- Los botones de cada pestaña (SFTP, túneles, nota) se pueden mostrar siempre, solo en la pestaña activa o nunca (Preferencias → Apariencia); sus paneles también se abren desde el menú del clic derecho de la pestaña.

### Cambiado

- Duplicar una conexión abre el formulario relleno con los datos del original y la copia solo se crea al pulsar Guardar; cancelar ya no deja ningún clon.
- Las operaciones del panel de archivos esperan su respuesta sin dejar un hilo del sistema bloqueado mientras dura cada transferencia.
- La galería de temas sabe de antemano si cada tema es claro u oscuro, con el mismo criterio que al aplicarlo, y ya no lo mide tarjeta a tarjeta al abrirla o filtrarla.

### Corregido

- La comprobación de salud de los hosts ya no se queda colgada cuando el DNS no responde: la resolución tiene un plazo de tres segundos y da un error claro.
- Crear un fichero nuevo desde el panel SFTP espera la confirmación del servidor y avisa si falla al cerrarlo.

## [2.25.0] - 2026-11-03

### Añadido

- El escritorio remoto dentro de la pestaña se ajusta al tamaño de la ventana: al redimensionarla, maximizarla, plegar la barra lateral, dividir la vista o cambiar el zoom, el servidor recibe el tamaño nuevo sin reconectar. Con clic derecho en la pestaña → «Resolución» se elige «Ajustar a la pestaña» o un tamaño fijo (de 1024×768 a 2560×1440), que se ve entero y sin deformar; con servidores que no admiten el cambio en caliente, la elección reconecta la pestaña con ese tamaño.
- Preferencias tiene una sección RDP propia con todas las opciones del escritorio remoto, que antes estaban repartidas entre Sistema y Seguridad.
- Con «Reanudar transferencias interrumpidas» activado, las subidas y las descargas por FTP y FTPS que se cortan continúan donde se quedaron, como en SFTP; la subida se escribe en un temporal que solo ocupa su nombre al terminar, y con servidores que no saben continuar se repite entera.
- La línea de órdenes (`rustty -c`, `-l`, `--exec`, `--get`/`--put`…) habla también inglés: ayuda, errores, resúmenes y preguntas de huella salen en el idioma de la interfaz o, si no hay, en el del sistema.

### Cambiado

- La librería de SSH pasa a su versión 0.65, que corrige las conexiones que dejaban de enviar cuando un canal se quedaba sin ventana; también se actualizan Tauri y sus complementos, la librería de SFTP y la de KeePass, y el actualizador automático deja atrás los avisos de seguridad de su librería de compresión.

### Corregido

- La conexión SSH ya no puede congelarse al mantenerla activa, al leer el monitor de recursos, al abrir o cerrar un túnel remoto ni al abrir una pestaña nueva cuando el servidor deja de leer lo que se le manda.
- Al reconectar el escritorio remoto en su misma pestaña, el cierre de la sesión anterior ya no marcaba la nueva como cerrada.

## [2.24.0] - 2026-11-02

### Añadido

- Escritorio remoto RDP dentro de la pestaña, como alternativa a la ventana externa (Preferencias → Sistema → «Abrir el escritorio remoto»; la ventana externa sigue siendo la opción por defecto): portapapeles de texto compartido, copia de ficheros en los dos sentidos (opcional) y una carpeta local como unidad del remoto (opcional). El certificado del servidor se confirma por huella la primera vez y avisa si cambia; los ficheros que llegan del remoto solo se guardan donde eliges y la carpeta compartida no puede ser la personal entera, la de claves SSH ni la de datos de Rustty. Basado en el trabajo de Rosdyana Kusuma.
- La interfaz, también en chino tradicional e indonesio, con detección del idioma del sistema; aportados por Rosdyana Kusuma.
- Todos los iconos y botones dicen qué hacen al pasar el ratón o al llegar a ellos con el teclado, también en Linux, donde el webview no pintaba la descripción del sistema; se puede desactivar en Preferencias → Apariencia.
- Preferencias se mueve arrastrando su cabecera y se redimensiona desde cualquier borde o esquina; recuerda posición y tamaño en el equipo y el doble clic en la cabecera la devuelve a su sitio. Estrecha, la barra de secciones se queda en iconos. El formulario de conexión también se mueve.
- Los buscadores de conexiones (barra lateral e inicio) tienen un selector «Buscar en»: el perfil actual, uno concreto o todos. Sustituye al interruptor de Preferencias, que pasa a ser un desplegable con las mismas opciones.
- Los perfiles se ordenan: arrastrándolos en la lista del menú ≡, con «Mover este perfil» (arriba/abajo) o con Alt+↑/↓, y desde el menú contextual de cada perfil en la vista «Todos». El orden viaja con la sincronización.
- Con «Reanudar transferencias interrumpidas» activado, una subida SFTP que se corta continúa donde el servidor la había confirmado; el fichero se escribe en un temporal y solo ocupa su nombre al terminar, y un destino que aparece a mitad no se pisa.
- La consola local tiene barra inferior: usuario y equipo, carpeta actual, tamaño del terminal y, en Linux, el monitor de recursos de este equipo con su panel ampliado. Se puede ocultar en Preferencias → Terminal.

### Cambiado

- Preferencias abre más ancha y más alta, con el pie separado del borde; el icono de Idioma ya no se parte en dos líneas y en ventanas estrechas los campos bajan de línea en vez de salirse.
- Con el zoom de la interfaz distinto de 100 %, los menús contextuales, las listas de los desplegables, el popover de pestañas y los avisos crecen con ella y salen en su sitio, y los diálogos ya no se salen de la ventana.
- La galería de temas separa claros y oscuros con el mismo criterio que se usa al aplicar el tema.
- El workspace por defecto se muestra con su nombre traducido.

### Corregido

- Las cabeceras de los diálogos ya no asoman un pico cuadrado sobre las esquinas redondeadas.
- La línea de órdenes ya no se queda colgada cuando el comando remoto no lee su entrada (pegado en una sesión interactiva, `--script` o el stdin repartido entre varios servidores).
- Los túneles remotos, el reenvío del agente y el de X11 ya no congelan la conexión SSH entera cuando el otro extremo deja de leer.
- Redimensionar o cerrar una pestaña SSH ya no puede congelar la conexión cuando el servidor deja de leer lo que se le manda.
- El formulario de conexión recordaba un tamaño mayor del elegido con el zoom de la interfaz activo.

## [2.23.0] - 2026-10-31

### Añadido

- Edición en lote de conexiones: con varias seleccionadas, o desde el menú de una carpeta o de un workspace, «Editar N conexiones…» cambia a la vez usuario, puerto, autenticación y clave, credencial maestra, bastión, keepalive, reconexión, entorno, algoritmos antiguos, grabación, solo lectura y carpeta; solo lo que se marca se toca.
- Buscar y reemplazar en el host de muchas conexiones a la vez (texto literal, con vista previa), para migraciones de dominio. Antes de aplicar, un resumen dice cuántos campos cambian en cuántas conexiones y cuántas se saltan por ser de un tipo incompatible; después, el aviso ofrece «Deshacer».
- La paleta de comandos ofrece «Editar las N conexiones seleccionadas…» cuando hay varias seleccionadas.
- El pie de la sesión muestra cuántos túneles tiene abiertos la conexión, con la lista al pasar el ratón; pulsarlo abre el panel de túneles.
- Con muchas pestañas abiertas, la rueda del ratón sobre ellas desplaza la barra; en Preferencias → Terminal se puede elegir que cambie de pestaña o que no haga nada.
- Los desplegables se manejan con el teclado: flechas, Inicio y Fin, RePág y AvPág, búsqueda tecleando el principio de una opción, Enter para elegir y Escape para cerrar; los lectores de pantalla los anuncian como lo que son.
- Opción «Usar los desplegables del sistema» en Apariencia → Accesibilidad, para quien prefiera el control nativo con su lector de pantalla.
- Los submenús de los menús contextuales («Túneles», «Conectar a través de», «Conectar con otro usuario») se abren con la flecha derecha, se cierran con la izquierda o Escape y se anuncian como submenús.
- Las pestañas describen su estado en palabras para los lectores de pantalla (conectada, desconectada, con actividad, con aviso, solo lectura, difusión, privada, anclada) y la barra se recorre con las flechas, Inicio y Fin.
- Acción de teclado «Ir al último aviso» (sin combinación de serie, se asigna en Preferencias → Atajos): lleva el foco a la acción del aviso más reciente —«Copiar error», «Ver log»…— y lo devuelve a donde estaba al salir con Escape o Tab, también con un diálogo abierto.
- Columna «Permisos» con su título en la cabecera del panel de archivos.
- Los botones, la barra lateral de iconos, el menú contextual, las herramientas del inicio y las pestañas responden visualmente al pulsarlos; con «Reducir movimiento» solo cambia el tono.
- La comprobación de estilos avisa también de colores escritos a mano en formato rgb/hsl, de colores con nombre y de transiciones con duraciones sueltas.
- El árbol de conexiones se maneja con el teclado: las carpetas y las conexiones se enfocan, las flechas se mueven y despliegan, Inicio y Fin saltan a los extremos, el asterisco despliega las carpetas hermanas, teclear un nombre salta a esa conexión y Shift+flechas amplía la selección. La tecla Menú o Shift+F10 abren el menú contextual de la fila enfocada.
- La galería de temas de Preferencias se recorre con el teclado: las flechas prueban cada tema al vuelo y Enter lo confirma.
- La conexión rápida (primer inicio y paleta) propone el usuario local del equipo, como hace `ssh host`; `root` solo si el sistema no lo dice.

### Cambiado

- Los avisos se muestran sobre el fondo de panel, con el borde y el icono del color de su severidad siempre visibles, y se apilan por encima de la barra de estado junto al indicador de la sincronización de arranque.
- En un panel de archivos estrecho la ruta baja a su propia línea en vez de quedar oculta tras los botones, y las columnas de permisos y fecha se retiran según el ancho de cada lado.
- La barra de disposición de la vista múltiple se aparta del panel de bloques y de la búsqueda, y el diagnóstico de la conexión se apila sobre el aviso de reconexión en vez de taparlo.
- Las transiciones de la interfaz usan las mismas duraciones del sistema de movimiento en toda la aplicación.
- Tab atraviesa la barra lateral en una sola parada (más las acciones de la fila enfocada) en lugar de detenerse en cada conexión; los campos de formulario, los desplegables y los ítems de los menús muestran el mismo anillo de foco que los botones, y con el movimiento reducido activo la barra lateral ya no se desplaza con animación.
- Al cerrar una pestaña abierta sobre otra conexión SSH, los túneles que se abrieron desde ella se cierran de verdad (antes desaparecían de la lista pero seguían escuchando).
- La sesión interactiva de la línea de órdenes (`rustty -c perfil`) termina con el código de salida del shell remoto, como ya hacía `--exec`.
- Las transferencias FTP y FTPS reaccionan en segundos, y no en minutos, cuando el servidor deja de responder a mitad de una transferencia o de un listado, y «Cancelar» responde en ese mismo plazo.
- Dependencias: tokio, uuid, rand, log y tauri-build en el backend; Vite, la CLI de Tauri y el plugin de JSDoc en el frontend; dos acciones del CI al día.

### Corregido

- Escape sobre un desplegable abierto ya no cierra también el diálogo (Nueva conexión, Preferencias).
- Los desplegables sustituidos al repintar un formulario dejaban listas vacías ocultas acumulándose; ahora se barren.
- Los menús contextuales no se metían en un submenú al bajar con las flechas ni dejaban volver de él.
- El texto de los avisos no llegaba al contraste mínimo en los temas claros, y los lectores de pantalla anunciaban dos veces cada aviso.
- La cabecera del panel de archivos no caía sobre sus columnas, y los botones de pausar y cerrar de una transferencia tapaban su barra de progreso.
- El centro de actividad no se anunciaba como diálogo con su título, sus filtros no indicaban cuál estaba puesto y algunos textos no eran traducibles.
- Las casillas, barras de desplazamiento del sistema, desplegables y campos de búsqueda se pintan en el esquema claro u oscuro del tema activo, también con los temas incluidos y los personalizados.
- Las sombras suaves de los temas claros llegan a todos los temas claros, no solo a dos; el tono correcto se aplica ya en el arranque, sin parpadeo. Los temas de alto contraste llevan el anillo de foco grueso.
- Marcar un favorito, renombrar o una sincronización ya no expulsan el foco de la barra lateral; los lectores de pantalla anuncian solo el nombre de la carpeta, no todo su contenido; y las acciones de una conexión aparecen también al enfocarla con el teclado.
- Con el zoom de la interfaz, el selector de carpeta de Nueva conexión ya no se escalaba dos veces y el menú de herramientas de la barra lateral vuelve a salir junto a su botón.
- Pegar un bloque grande en una shell cuyo proceso no lo absorbía podía dejar colgada la conexión SSH entera, con todas sus pestañas y túneles.
- Los túneles SOCKS confirmaban la conexión antes de abrirla; ahora solo confirman cuando el destino responde y, si falla, el cliente recibe el motivo (destino rechazado, no permitido, inalcanzable).
- Reconectar una sesión con el mismo identificador dejaba viva la conexión anterior; ahora se cierra sin anunciarse como la nueva.
- Cuando una conexión FTP o FTPS deja de responder, el panel de ficheros la da por perdida y lo dice claramente en vez de encadenar errores confusos o quedarse esperando al cerrar.
- Descargar o subir un fichero suelto ya no sobrescribe un destino que haya aparecido después de abrir la carpeta: el panel pregunta antes (sobrescribir, renombrar, omitir o cancelar) y respeta la política de conflictos elegida.
- Arrastrar una carpeta como si fuera un fichero ya no deja un fichero vacío en el otro lado: se rechaza antes de tocar nada.
- Pruebas: unas ciento cincuenta pruebas nuevas, entre ellas un servidor SSH en proceso que no lee para reproducir el bloqueo del pegado, un servidor FTP que se queda mudo, y ocho secciones nuevas de extremo a extremo por la interfaz (teclado, avisos, capas del terminal, árbol, tono del tema y edición en lote).

## [2.22.0] - 2026-10-26

### Añadido

- Salto activo: elige una conexión SSH y todas las conexiones nuevas (SSH, el panel de archivos, SFTP, RDP, VNC y Telnet) saldrán por ella. Se pone desde la barra lateral, desde el menú de una conexión («Usar como salto activo») o desde la paleta, y por defecto se quita al cerrar Rustty.
- El bastión de una conexión puede ser otra conexión guardada, que entra con su propio usuario, contraseña o clave, y los bastiones se pueden encadenar. La dirección escrita a mano sigue funcionando.
- «Conectar a través de» en el menú de cada conexión, para ir una sola vez por otro salto o sin ningún salto, sin cambiar la conexión.
- Las sesiones que van por el mismo salto comparten una sola conexión con él: una sola contraseña y una sola pregunta de huella, y se cierra sola tras un rato sin uso.
- RDP, VNC y Telnet también pueden ir por un salto: Rustty abre un túnel en tu equipo y el cliente se conecta a través de él.
- «Probar el salto» dice si el servidor del salto deja abrir túneles y qué cambiar si no.
- Cada pestaña y la barra inferior muestran por dónde va la sesión, y la barra lateral indica si las conexiones nuevas salen directas o por un salto.
- Preferencias → Saltos: mantener el salto activo al reiniciar, compartir la conexión con el salto entre sesiones y qué hacer con FTP, FTPS y WebDAV, que no pueden ir por un salto.
- Cada conexión puede quedarse fuera del salto activo para siempre, útil para los equipos de tu red local.
- La línea de órdenes sale por el salto activo y por el bastión de la conexión, con -J para elegir otro salto y --direct para ir sin ninguno.
- Al importar ~/.ssh/config, un ProxyJump que nombra otro Host del mismo fichero queda enlazado a esa conexión.
- Guía en la ayuda para usar un equipo Windows con OpenSSH Server como salto.

### Cambiado

- Borrar una conexión que hace de bastión lo avisa, y «Deshacer» la vuelve a enlazar con las conexiones que la usaban.
- En «Conectar con cambios», un bastión escrito a mano sustituye también al bastión guardado, en el terminal, en el panel de archivos y al reconectar.
- Un Host repetido en ~/.ssh/config se importa una sola vez, como hace ssh.
- Pruebas: casi un centenar de pruebas nuevas, entre ellas conexiones reales a través de uno y dos saltos con credenciales distintas, la conexión compartida, un salto que no deja abrir túneles y un destino que no contesta, y cuarenta comprobaciones nuevas de extremo a extremo por la interfaz, trece de ellas contra dos servidores SSH reales.

### Corregido

- «Guardar y conectar» en una conexión VNC o Telnet abre su visor en lugar de intentar conectar por SSH.

## [2.21.0] - 2026-10-25

### Añadido

- Selección rápida en el terminal: con Ctrl+Shift+Espacio cada IP, URL, ruta, hash, UUID o ID de contenedor de la pantalla recibe una o dos letras; al teclearlas se copia, y en mayúscula además se pega en el prompt. Funciona en SSH, en la consola local, en las panes de tmux y dentro de less, htop o vim.
- En Preferencias → Terminal se pueden añadir patrones propios para la selección rápida (si llevan un grupo entre paréntesis, se copia solo el grupo) y desactivar los patrones de serie.
- Lo que copias en Neovim, tmux o helix dentro de un servidor puede llegar a tu portapapeles: actívalo en Preferencias → Seguridad (desactivado por defecto, o «Preguntar» para ver antes qué se va a copiar); el servidor nunca puede leer tu portapapeles.
- Un script puede avisarte al terminar con las secuencias de aviso habituales de los terminales; es opcional y se activa en Preferencias → Terminal.
- Cuando un programa informa de su progreso, la pestaña muestra una barra fina con el avance, en rojo si falla y en amarillo si se pausa.
- El título que ponen bash, zsh o vim aparece en el tooltip de la pestaña, o junto a su nombre si lo eliges; si renombras la pestaña, manda tu nombre.
- Las ventanas de tmux en modo control también entienden el portapapeles, los avisos y el progreso.
- Nuevo modo solo lectura para vigilar un log o un proceso largo sin riesgo: desde el menú de la pestaña (o un atajo que puedes asignar) bloquea teclado, pegado, Ctrl+P, snippets, el editor de comandos y el broadcast; un candado lo indica y el aviso que sale al teclear permite desbloquear.
- Cada conexión puede abrirse siempre en solo lectura, y una opción hace que todas las PROD se abran así.
- Cada conexión SSH puede abrir directamente un comando en lugar del shell (entrar ya como administrador, en una carpeta o dentro de un contenedor), con valores que se rellenan o se preguntan al conectar.
- Las conexiones SSH pueden enviar variables de entorno al servidor (idioma, zona horaria, un nombre de operador…), también en las pestañas nuevas de la misma conexión, y el diagnóstico avisa de las que el servidor no acepta.
- Se puede elegir el tipo de terminal de cada conexión para equipos antiguos o de red que no entienden el habitual.
- Al importar ~/.ssh/config se traen también el comando remoto, las variables de entorno y el tipo de terminal de cada servidor.
- La línea de órdenes respeta el comando, las variables y el tipo de terminal de la conexión; con --exec manda el comando que se le indique.

### Cambiado

- La pantalla de carga y la cabecera del inicio muestran el icono de Rustty en lugar de una terminal genérica.
- Dependencias: `crypto-bigint` sube a 0.7.9, porque la versión que llevaba la 2.20.0 se retiró del registro, y una acción del CI al día.
- Pruebas: casi un centenar de pruebas nuevas, entre ellas el comando y las variables de entorno contra un servidor SSH real, y pruebas de extremo a extremo del progreso, el título, el modo solo lectura y la selección rápida en una consola local.

### Corregido

- Al reconectar a mano se vuelven a preguntar los valores que la conexión pide al conectar, en vez de mandarlos vacíos.

## [2.20.0] - 2026-10-25

### Añadido

- Chuleta de atajos de teclado (Ctrl+Shift+H, o desde la paleta de comandos): muestra todos tus atajos agrupados por contexto, con filtro y un enlace para editarlos.
- La paleta de comandos enseña junto a cada acción el atajo que la lanza, y permite escribir usuario@servidor:puerto (o una IP) para conectar al momento; si ya tienes guardada una conexión a ese servidor, se usa esa.
- El panel de archivos SFTP de un servidor detrás de un bastión conecta a través de él, igual que el terminal, y su registro muestra cada paso del salto. También respeta «Permitir cifrados antiguos», así que los servidores que solo admiten cifrados viejos abren en el panel como en el terminal.
- Duración de los avisos en Preferencias → Apariencia: normal, larga o hasta que los cierres. Cada aviso tiene botón para cerrarlo y no desaparece mientras tiene el ratón o el foco encima.

### Cambiado

- El modo zen también oculta la barra de estado inferior, y todo vuelve como estaba al salir. La ayuda del botón para salir nombra tu atajo, no el de fábrica.
- La pantalla de inicio, el centro de actividad, el panel de túneles SSH, el menú del botón derecho del panel de archivos, su registro, los colores de carpeta y los avisos que incluyen un nombre o un error (abrir una carpeta, mover, renombrar o duplicar conexiones, reconectar, exportar, importar o restaurar copias) salen en el idioma elegido. Los lectores de pantalla anuncian en tu idioma los botones del lateral, de la ventana y del editor de notas.
- Si el keyring del sistema rechaza guardar una contraseña, el aviso lo explica igual que la pestaña de sincronización. La prueba del proveedor de sincronización dice si ya había datos guardados, en lugar de un código interno.
- Escape cierra solo la ventana de arriba: cerrar un desplegable o un diálogo secundario ya no cierra Nueva conexión ni Preferencias ni borra lo escrito, y la Papelera, el Centro de actividad, Salud, Diferencias y las preguntas al conectar también se cierran con Escape.
- Al abrir un diálogo el foco entra en él y al cerrarlo vuelve a donde estaba; mientras está abierto, el teclado no se escapa al terminal ni los atajos actúan sobre las sesiones de detrás (el zoom de la interfaz sí funciona). Las confirmaciones de borrado empiezan en «Cancelar» y el lector de pantalla lee qué se va a borrar.
- Los avisos se ven siempre por encima de cualquier ventana.
- El texto de los botones, avisos y menús de color se lee bien en todos los temas, también en los claros y en los descargados, y el anillo de foco se distingue del fondo en todos ellos y también en «Cancelar» y en los demás botones secundarios.
- El nombre de las pestañas siempre se ve, aunque lleven etiqueta de entorno o estén ancladas, y las pestañas General/Avanzado/Notas del formulario de conexión quedan fijas bajo la cabecera al desplazarse.
- La interfaz deja de usar emojis: el inicio, Preferencias, las pestañas ancladas y las transferencias usan iconos propios.
- Dependencias: russh 0.64.1 (correcciones de seguridad), sha2, libc, futures y el plugin de logs al día, y una acción del CI actualizada. `crypto-bigint` y `ctutils` resuelven dos avisos de seguridad sobre operaciones que deben tardar siempre lo mismo en la criptografía de SSH, y `clipboard-win` sube a una versión que no está retirada del registro.
- Pruebas: más de cien pruebas nuevas, entre ellas el panel SFTP a través de un bastión real, servidores FTP que dejan de responder, known_hosts con comentarios, sincronizaciones con borrados deshechos y restauraciones, y la comprobación de textos sin traducir, que ahora vigila también las plantillas, los ternarios, los módulos y el HTML de la interfaz.

### Corregido

- Seguridad: al conectar por Telnet, VNC o RDP, un host con caracteres extraños se rechaza; en Windows y macOS podía ejecutar otras órdenes al pulsar Conectar en una conexión importada o sincronizada. En Windows, abrir Telnet, el visor VNC del sistema o RDP por sus caminos alternativos vuelve a funcionar como se espera.
- Seguridad: descargar desde el panel de archivos ya no puede escribir fuera de la carpeta elegida aunque el servidor dé un nombre con ruta.
- Aceptar la nueva clave de un servidor que la ha cambiado ya no borra por error la entrada de otro servidor cuando known_hosts tiene comentarios, y los números de línea que se enseñan coinciden con los del fichero. Si known_hosts cambia mientras decides, Rustty no lo toca y te pide volver a conectar.
- Si llegan a la vez varias preguntas de huella del servidor, de verificación en dos pasos o de contraseña, aparecen una detrás de otra en vez de cancelarse entre sí; pulsar Intro justo cuando aparece una huella o un certificado nuevo ya no los acepta sin querer, y si una pregunta caduca antes de responderla, la app lo avisa.
- Que falle una conexión a través de un túnel ya no marca la sesión como caída ni bloquea el teclado, un túnel muy usado ya no deja de aceptar conexiones por un fallo pasajero, y los túneles dejan de aparecer como activos cuando su conexión se corta, se reconecta o se cierra. El tráfico de un túnel muestra el total de todas sus conexiones.
- La reconexión automática vuelve a tener todos sus reintentos tras cada caída de una sesión que llevaba un rato funcionando, y reconectar una pestaña a mano ya no abre conexiones duplicadas y funciona también con RDP, VNC y Telnet; si cancelas, el aviso vuelve a «Sesión cerrada».
- tmux en modo control: las ventanas ya no se quedan en blanco al cambiar de pestaña, al reengancharse a una sesión existente sus pestañas llevan el nombre real de cada ventana, Ctrl+Tab y Ctrl+1…9 ya no llevan a una pestaña vacía en la que lo tecleado podía cortar la conexión, reconectar recupera las ventanas, y cerrar en lote o «Desconectar todo» ya no deja pestañas imposibles de cerrar. Un servidor que manda una disposición anidada sin fin ya no puede cerrar la aplicación.
- Panel de archivos: las transferencias en cola van a la carpeta que estaba abierta al lanzarlas aunque navegues a otra, y el aviso de que un fichero ya existe dice en qué carpeta; en Windows y macOS, descargar un fichero cuyo nombre solo cambia en mayúsculas pregunta antes de reemplazarlo; doble clic en un enlace a una carpeta entra en ella; y en Windows, subir de carpeta desde C:\Users lleva a C:\.
- Transferencias: cancelar una que esperaba turno la quita de la cola al momento sin dejar vacío el fichero del servidor; pausar o cancelar una carpeta frena también el fichero que se está copiando; cerrar la pestaña o el panel cancela de verdad lo que estaba en curso (el panel pide confirmación si hay algo en marcha, y salir del shell del terminal ya no lo cierra mientras transfiere); una descarga o subida SFTP cuyo fichero cambia de tamaño a mitad falla en vez de darse por buena cortada; y no se puede cambiar a sudo con transferencias en marcha, que se cortarían.
- Las conexiones FTP y FTPS ya no se quedan colgadas para siempre si el servidor deja de responder, y el panel de archivos abierto y sin tocar ya no pierde la conexión con servidores que comprueban si el cliente sigue vivo.
- Los perfiles FTP y FTPS con la contraseña en KeePass o en una credencial maestra conectan (antes el clic no hacía nada), y el panel de archivos abierto desde una sesión SSH usa el usuario con el que te conectaste («Conectar como…»).
- Subir una carpeta demasiado grande para revisarla entera pide confirmación, por si contiene claves privadas, en vez de subirla sin avisar.
- Sincronización: deshacer el borrado de una conexión, o restaurarla desde la Papelera, ya no hace que la siguiente sincronización la vuelva a borrar; restaurar una copia de la nube o importar una copia cifrada ya no se deshace en la siguiente; y editar una conexión o un atajo mientras se sincroniza ya no vuelve a la versión anterior al terminar.
- Rotar la frase de cifrado de la sincronización vuelve a funcionar: decía siempre que las frases no coincidían.
- Workspaces: importar conexiones de un workspace que este equipo no tiene lo crea con su nombre y se ven al momento; si otro equipo borra el workspace que tenías abierto, la barra lateral pasa a otro; «Eliminar workspace» del menú de la barra lateral funciona en Linux y macOS y pide escribir el nombre y permite Deshacer, como el resto de borrados; y en la vista «Todos los workspaces» plegar y desplegar cada uno funciona a la primera.
- Arrastrar una conexión desde los resultados de búsqueda ya no la mueve sin querer a la raíz, y la barra lateral ya no se vuelve más lenta al arrastrar tras mucho rato de uso. Borrar una carpeta ya no muestra dos avisos seguidos.
- La consola local: soltar ficheros del sistema sobre ella por fin escribe su ruta en el prompt (los nombres con caracteres de control se rechazan), y el borrador del editor de comandos se comparte entre consolas locales. La carpeta inicial de «Duplicar con cambios» por fin se aplica.
- Un comando local que deja un programa en segundo plano termina enseguida y se puede cancelar, y la comprobación de salud de un workspace ya no congela la ventana mientras espera a los hosts que no responden.
- En la versión Flatpak, la consola local tiene su terminal bien configurado, los comandos locales reciben los datos de la conexión y RDP con contraseña guardada conecta con FreeRDP 3.
- Si cierras la pestaña de Google sin autorizar y vuelves a pulsar «Conectar cuenta», se abre un intento nuevo en vez de fallar durante tres minutos.
- Línea de órdenes: la pregunta para confiar en un servidor sale en la terminal aunque redirijas la salida, sin ensuciarla; salir del shell remoto vuelve al instante sin pulsar Intro; resuelve las variables en el servidor, el usuario y el bastión igual que la aplicación; y las conexiones que actualiza `rustty --import` ya no las deshace la siguiente sincronización.
- En macOS, los atajos se rotulan con la tecla que de verdad los lanza (Control), en vez de anunciar Cmd.
- El tirador entre paneles divididos vuelve a enseñar su ayuda en lugar de un nombre interno.
- El color «Rosa» de las carpetas funciona, el contador de túneles del rail sale en negrita y el halo de grabación sigue el color del tema.
- El aviso de un fichero de conexiones dañado ya no desaparece al instante.

## [2.19.0] - 2026-10-22

### Añadido

- El estado de la cuenta de Google Drive distingue una cuenta que nunca se conectó en este equipo, o que se desconectó a propósito, de una cuya autorización ha desaparecido del keyring del sistema: en ese caso lo dice en rojo y pide volver a conectarla. Pasa, por ejemplo, cuando una actualización cambia el servicio de contraseñas del sistema (en Fedora 45, `oo7` en lugar de gnome-keyring) y el llavero anterior deja de leerse.

### Corregido

- Si el keyring del sistema rechaza guardar o leer un secreto (como el `oo7` en beta de Fedora 45, que se niega a guardar si la contraseña del llavero tiene menos de cuatro caracteres), el aviso lo nombra a él y muestra el detalle técnico, en vez de presentarlo como un fallo de OAuth, del backend o de la sincronización. «Conectar cuenta» y «Probar conexión» separan ese fallo al guardar la passphrase de su propio paso, y Guardar en Preferencias avisa si la passphrase o la contraseña WebDAV no han podido guardarse, en vez de dejarlo solo en la consola.
- «Desconectar» confirma que ha desconectado la cuenta o avisa de que no había ninguna conectada en este equipo; antes no mostraba nada y parecía no funcionar.
- Un fallo de sincronización ya no aparece como «Sync: [object Object]» en el aviso ni en el registro de actividad.
- Las carpetas FTP y FTPS de servidores que envían la fecha con milisegundos, como FileZilla Server, ya no aparecen vacías (suppaftp 12.2.1).
- El indicador «(configurada)» de la passphrase y de la contraseña WebDAV se traduce a los cinco idiomas, y la comprobación de textos sin traducir vigila también los marcadores de posición que se asignan desde el código.

### Cambiado

- Dependencias: plugins de Tauri de portapapeles, notificaciones, actualizador y apertura de enlaces, tokio y suppaftp al día, y acciones del CI actualizadas. Las firmas de la última versión publicada se verificaron con el actualizador nuevo antes de subirlo. `rustls-webpki` y `webpki-root-certs` resuelven dos avisos de seguridad: las conexiones TLS (FTPS, WebDAV, Google Drive) ya no aceptan certificados que pasen por los intermedios de emSign retirados de la confianza.
- Pruebas: la prueba de la interfaz espera a que termine de arrancar antes de pulsar nada y cubre los avisos de un keyring que rechaza escrituras y de una cuenta de Drive sin token; gitleaks deja de marcar como secretos las huellas SHA256 de host keys, que son públicas.

## [2.18.0] - 2026-10-17

### Añadido

- CLI para tareas desatendidas: `--accept-host-key` aprende la clave de un servidor desconocido sin preguntar (una clave que haya cambiado se sigue rechazando) y `--host-key <huella>` acepta solo esa huella SHA256 sin consultar ni escribir `known_hosts`, como `plink -hostkey`. La huella se admite tal como la muestran Rustty, `ssh-keygen -lf` o plink. El aviso de «host key desconocida» sin terminal enumera ahora las salidas, con la huella recibida ya puesta en `--host-key` para copiarla tal cual.
- La contraseña del perfil vale también en servidores que solo admiten `keyboard-interactive` (PAM con `PasswordAuthentication no`, lo habitual en entornos corporativos): Rustty la entrega a la primera pregunta del intercambio en vez de fallar con «métodos restantes: keyboard-interactive». Vale en la interfaz, en SFTP, en scripts y en la CLI; un segundo factor posterior se sigue preguntando, y una contraseña incorrecta sigue siendo un rechazo.
- La CLI pregunta por la terminal las rondas de `keyboard-interactive` (códigos de verificación, MFA) cuando hay una consola real; sin terminal, el error dice a quién y por qué no se pudo contestar.

### Corregido

- La CLI respeta las preferencias de host keys de Preferencias → Seguridad (confirmar la huella en la primera conexión; preguntar si cambia): hasta ahora corría siempre con la política por defecto aunque el propio mensaje de error mandara allí. La interfaz las deja guardadas para la CLI al abrirse con esta versión.

### Cambiado

- Dependencias: tokio, suppaftp, libunftp, tauri-plugin-opener y rustls (cuatro avisos de seguridad) en Rust; `@tauri-apps/*`, eslint, vite y vitest en npm; actions de CI al día. Los avisos de `zip` que llegan por el plugin de actualización quedan como excepción documentada hasta que el plugin suba de versión: solo descomprime paquetes de nuestra release ya verificados por firma.
- Pruebas: un servidor SSH en proceso que solo admite `keyboard-interactive` cubre el camino de PAM en todas las plataformas, y la huella fijada se prueba contra un `sshd` real.

## [2.17.1] - 2026-10-03

### Cambiado

- El panel de túneles SSH agrupa minimizar y cerrar a la derecha, distribuye el formulario en columnas equilibradas y ajusta las filas a ventanas estrechas. Abrir, borrar y las acciones de listas de scripts, credenciales y comandos comparten los botones de la aplicación, incluidos el foco de teclado y los estados deshabilitados.

### Corregido

- La sincronización distingue los cambios enviados de los recibidos y registra también las subidas en el historial. Crear una carpeta o mover conexiones ya no muestra «0 cambios» cuando la operación ha enviado esas modificaciones; si no queda nada pendiente, indica que todo está al día.
- La publicación crea un único borrador antes de compilar las plataformas y comparte su identificador. Así se evita repartir los instaladores entre varios borradores del mismo tag; además, se exige que el manifiesto del actualizador incluya Linux, Windows y macOS antes de publicar.

## [2.17.0] - 2026-10-02

### Añadido

- Botón **Sincronizar ahora** junto al estado al pie de la barra lateral, también en el modo de solo iconos. Usa la configuración guardada, indica el progreso y se desactiva durante la sincronización o si no está habilitada; pulsar el estado sigue abriendo las preferencias de copias de seguridad.

### Cambiado

- El catálogo, el editor y el manejo de los atajos de teclado pasan a módulos independientes, con pruebas de combinaciones, ámbitos y persistencia. Las pruebas de la aplicación cubren la navegación por Preferencias, la captura, la cancelación, los presets y la ejecución de atajos personalizados.
- Dependencias actualizadas: Tauri y sus plugins de JavaScript y Rust se actualizan juntos; suppaftp 12 usa el cierre explícito de sus streams para comprobar el resultado de las transferencias FTP/FTPS. También se actualizan reqwest, rcgen, el plugin de logs y las herramientas de CI.

### Corregido

- Editar, desactivar o restablecer un atajo registra y sincroniza esa modificación. Restablecer los valores de fábrica, también al aplicar presets o importar atajos, comunica la retirada del atajo personalizado para que no reaparezca desde otro equipo.
- Al capturar un atajo ya asignado se guarda la combinación sin ejecutar su acción global; Escape cancela la captura y devuelve el foco al editor. Cancelar la primera sincronización también restaura el estado previo y libera el botón lateral.

## [2.16.0] - 2026-10-01

### Añadido

- **Pruebas de la aplicación desde GitHub Actions.** El workflow manual E2E Rustty abre la app en un escritorio virtual, comprueba la consola, la recuperación desde una nube cifrada, las preferencias, los límites de archivos y una transferencia SFTP real. Conserva logs y capturas para investigar fallos sin utilizar datos ni cuentas reales.

### Cambiado

- La primera sincronización distingue **Recuperar en este equipo**, para descargar la configuración existente en una instalación nueva aunque sus ajustes locales sean más recientes, de **Combinar y sincronizar**, para reunir datos propios. La pantalla explica la cuenta y la frase de cifrado que hay que usar, sitúa la acción junto a esos campos y aclara que conectar la cuenta todavía no transfiere los datos. Si falla la vista previa, no se inicia una subida sin confirmación.
- Los valores de fábrica y la carga y el guardado de preferencias pasan a módulos independientes con pruebas de persistencia y migración. Cada carga tiene sus propias listas y mapas, para que editar un espacio o un atajo no altere los valores de fábrica compartidos.

### Corregido

- Al configurar la sincronización en una instalación nueva, guardar Preferencias ya no convierte los valores de fábrica en cambios más recientes que los del equipo anterior: se conservan los nombres de los espacios de trabajo, el tema y el pegado con botón derecho de la nube. Guardar o cancelar un formulario que estaba abierto durante la descarga tampoco revierte los ajustes recibidos, y las ediciones hechas durante la primera sincronización se conservan.
- Crear, importar o renombrar un espacio de trabajo marca la modificación para sincronizarla; algunos menús guardaban el nombre solo en el equipo, sin fecharlo ni programar su subida. El nombre y la plataforma del dispositivo también llegan al registro de sincronización.

## [2.15.0] - 2026-09-28

### Añadido

- **Las carpetas con muchos ficheros pequeños se transfieren mucho más rápido por SFTP.** Al subir o bajar una carpeta, los ficheros de hasta 256 KiB viajan varios a la vez —tantos como marque «Transferencias simultáneas (SFTP)», 4 por defecto— en vez de uno detrás de otro. En una carpeta con cientos o miles de ficheros pequeños (código, configuraciones, un sitio web) el tiempo lo marcaba la ida y vuelta de abrir y cerrar cada uno, no la velocidad de la red; ahora esas esperas se solapan, y cuanto más lejos está el servidor, más se nota. Cada fichero pequeño usa un solo fichero abierto en el servidor, así que el límite de servidores como el Storage Box de Hetzner se respeta igual. Los ficheros grandes siguen de uno en uno con su propio pipelining, y FTP/FTPS en serie como siempre.

### Cambiado

- **El panel de archivos no puede tocar la carpeta de datos de Rustty.** Ni descargar encima de un fichero de ahí, ni crear, borrar, renombrar o cambiar permisos dentro, ni borrar o mover una carpeta que la contenga; si lo intentas, lo dice. Ahí viven tus conexiones y la lista de comandos locales autorizados en la 2.14: sobrescribirla desde una descarga habría anulado ese diálogo de autorización sin que lo vieras.
- **Subir algo sensible pide confirmación.** Un fichero que por su contenido parece una clave privada —esté donde esté y se llame como se llame, también si se ha renombrado a `.pub`—, cualquier otro de `~/.ssh` salvo los públicos (`*.pub`, `known_hosts`, `config`, `authorized_keys`) y lo que salga de la carpeta de datos, como los registros de sesión, abren un diálogo del sistema con el fichero, el destino y el motivo. Una carpeta que contenga alguno de ellos también pregunta. «Cancelar» cancela esa subida y el panel la marca como cancelada, no como fallida.
- Los estados de una transferencia («Subiendo…», «Descargando…», «Subido a…», «Guardado en…», «X de Y») y los errores del panel de archivos se muestran en el idioma de la aplicación; algunos salían siempre en castellano.
- **Bibliotecas al día**: `thiserror`, la CLI de Tauri, `vite` y las acciones de la integración continua.

### Corregido

- **Una subida SFTP ya no se da por terminada antes de que el servidor la confirme.** Las últimas escrituras de cada fichero podían seguir en camino cuando Rustty marcaba la subida como completada, y si el servidor fallaba al escribirlas —disco lleno, cuota agotada— el error se perdía y el fichero quedaba incompleto con aviso de éxito. Ahora la subida espera a que el servidor confirme cada escritura y cierre el fichero, y si algo falla, lo dice. La línea de comandos (`--put`) no tenía este problema.

## [2.14.0] - 2026-09-27

### Cambiado

- **Los ficheros que importas o exportas los eliges tú, y solo esos.** Temas, conexiones, runbooks, atajos, diagnósticos, instantáneas del monitor, historiales, bloques de comando, backups cifrados, la imagen de fondo del terminal, el `~/.ssh/config` y los ficheros de mRemoteNG y Ásbrú pasan por el diálogo de ficheros del sistema como siempre, pero ahora ese diálogo lo abre el núcleo de la aplicación y no la interfaz. Lo que recibe la interfaz es la ruta y un permiso que vale para una sola operación —leer o escribir, no las dos— sobre ese fichero y durante quince minutos; si un enlace de la ruta se cambia después de elegirla para apuntar a otro sitio, la operación se rechaza. Hasta ahora bastaba que algo llegara a ejecutar código dentro de la interfaz para leer tus claves de `~/.ssh` o reescribir cualquier fichero de tu usuario; ahora no puede tocar nada que no hayas elegido tú. No cambia nada de lo que ves: el mismo diálogo, los mismos pasos.
- **Los `Include` de `~/.ssh/config` se leen solo dentro de `~/.ssh`.** Al importar tu configuración de OpenSSH, los ficheros incluidos se siguen leyendo solos si están en `~/.ssh` (o en el `ssh` del sistema), y nunca si contienen una clave privada; un `Include` que apunte fuera aparece en la lista de lo que no se ha podido importar.
- **Los comandos locales se autorizan una vez en cada equipo.** La primera vez que ejecutas un comando de tipo shell en un equipo, y cada vez que cambias su texto, aparece un diálogo del sistema con la orden completa: «Autorizar y ejecutar» lo recuerda en ese equipo y «Cancelar» no ejecuta nada. Los que ya tenías preguntan una vez tras actualizar. Es independiente de «Pedir confirmación», que sigue preguntando en cada ejecución si lo tienes activo. Hasta ahora la interfaz podía mandar a ejecutar cualquier orden; ahora solo puede pedir una que hayas autorizado.
- **Cada valor de un comando local llega como un único argumento, sin que el shell lo interprete.** `${host}`, `${var:…}` y `${ask:…}` viajan como variables de entorno, así que un valor con espacios, `;`, `|` o `$(…)` se pasa tal cual y no ejecuta nada. `ping -c 3 ${host}` funciona igual que antes; si alguna plantilla contaba con que un `${ask:…}` se partiera en varias palabras, ahora llega entero. Un `${host}`, `${user}` o `${port}` que empiece por `-` se rechaza (se tomaría por una opción del programa), igual que un marcador justo detrás de `\` o dentro de `$'…'`; en Windows, además, un valor con comillas o saltos de línea.
- **Bibliotecas al día**: `uuid`, `regex`, `thiserror` y `fontdb` (que deja de arrastrar tres dependencias), las herramientas de desarrollo y las acciones de la integración continua. Sale del proyecto el paquete del diálogo de ficheros de la interfaz, que ya no se usa.

### Corregido

- Los errores al importar conexiones, al leer un `~/.ssh/config` o cuando un fichero elegido deja de estar disponible se muestran en el idioma de la aplicación; algunos salían siempre en castellano.

## [2.13.0] - 2026-09-20

### Añadido

- **La línea de comandos copia carpetas enteras.** `rustty -c servidor -r --get /var/www/sitio ./copias/` baja la carpeta con todo lo que cuelga de ella, y `--put -r` la sube. Sin `-r`, una carpeta es un error que lo dice, como en `scp`: copiar un árbol entero nunca ocurre por accidente. Dónde acaba la copia sigue la regla de `cp -r`: sobre una carpeta que ya existe, el árbol cuelga de ella con su nombre; sobre un destino que no existe, el destino es la copia. Los enlaces simbólicos no se siguen ni se copian —permitirían salirse del árbol pedido o entrar en un bucle— y el resumen dice cuántos se han omitido. Un fichero que no se puede leer no detiene el resto: su error sale por la salida de errores, la copia sigue y el comando termina con `1`. El resumen, también en `--json`, cuenta ficheros, carpetas, bytes, omitidos y errores.
- **Resultados en streaming con `--ndjson`.** Al ejecutar en varios servidores a la vez, `--json` espera a que acabe el último para imprimir un array; con `--ndjson` cada servidor sale en cuanto termina, como un objeto JSON en una sola línea, así que una tubería con `jq` o un `while read` va procesando los rápidos sin esperar al lento. También vale con un solo servidor y con `--get`/`--put`.

### Corregido

- **Los acentos y los caracteres de caja ya no se rompen en salidas largas.** En cualquier sesión —SSH, tmux o consola local—, una «ñ», una vocal acentuada o las líneas de los recuadros de `htop` o `mc` podían aparecer como `��` de vez en cuando. La salida llega troceada en bloques y cada bloque se interpretaba por separado: cuando un carácter de varios bytes caía justo en la frontera entre dos, se perdía en los dos lados. Cuanto más larga la salida y más texto en castellano, más a menudo pasaba.
- **Una consola local que termina deja su aviso después de su salida, no encima.** El «Consola finalizada» podía pintarse antes que las últimas líneas del comando que acababa de terminar, porque el aviso y la salida viajan por caminos distintos. Ahora el aviso espera a que la salida haya llegado entera.
- **Las consolas locales ya no dejan procesos sueltos.** Un shell que ignorase la señal de cierre quedaba como proceso «zombi» hasta salir de Rustty, uno por cada consola cerrada. Y si la interfaz se recargaba con consolas o conexiones abiertas, seguían vivas sin ninguna pestaña que las mostrara ni forma de cerrarlas —túneles incluidos—: ahora la interfaz, al arrancar, cierra lo que hubiera quedado de la anterior. Los escritorios remotos y demás programas externos no se tocan: son ventanas que sigues viendo y cierras tú.

### Cambiado

- La documentación de la línea de comandos y el README recogen todo lo que la CLI hace desde la 2.10: varios servidores a la vez, scripts, copias por SFTP e importación.

## [2.12.0] - 2026-09-20

### Añadido

- **La integración de shell de la consola local llega a fish y a PowerShell.** Hasta ahora los bloques de comando, el aviso de comando largo y la carpeta actual solo funcionaban con bash y zsh; al activar «Integración de shell en la consola local» (Preferencias → Terminal) ya funcionan también en fish y en PowerShell. Como con los otros dos, Rustty no toca tus ficheros de configuración: arranca el shell con uno propio que se carga **después** del tuyo, así que un tema que dibuje el prompt —oh-my-posh, starship o el que sea— se respeta tal cual y sigue mandando él. En fish hace falta la versión 3 o posterior. En PowerShell, si tu directiva de ejecución no permite cargar el fichero, la consola abre igual, sin marcas y sin ningún error; y el instante en que empieza a correr un comando se detecta con PSReadLine, así que en una consola sin PSReadLine los bloques empiezan en el prompt en vez de en la salida.
- **Renombrar una ventana de tmux desde la propia pestaña.** En una sesión en modo control, el menú del botón derecho de la pestaña incluye «Renombrar ventana tmux…». El nombre es el de la ventana **en el servidor**: lo verá cualquier otro cliente enganchado a esa sesión de tmux, y aparece al momento en la pestaña.

### Cambiado

- **Pantalla de inicio más ordenada.** Los mensajes de «Favoritos» e «Historial» cuando no hay nada que enseñar comparten ahora la misma caja centrada y ocupan la tarjeta entera —el de Favoritos se quedaba a media anchura, pegado a la izquierda—, y las tres tarjetas quedan a la misma altura. «Nueva conexión» y «Consola del sistema» ya no se parten a media palabra: si no caben en dos columnas, se apilan. Los cuatro botones de «Empieza a trabajar» se reparten en una rejilla de columnas iguales en vez de caer tres arriba y uno suelto debajo. Y cuando no tienes ninguna conexión guardada, los dos accesos de la barra lateral («Añadir la primera» e «Importar de otro cliente…») son botones a todo lo ancho en lugar de dos enlaces subrayados de distinto tamaño.
- **Bibliotecas al día**, incluida la de SSH (`russh` 0.63), que estrena certificados de clave de servidor. Rustty sigue comprobando la identidad del servidor por su huella en `known_hosts`, como siempre: si un servidor presentara un certificado firmado por una autoridad, la conexión se rechaza diciéndolo con todas las letras en vez de darlo por bueno.

### Corregido

- Importar conexiones desde la línea de comandos ya no convierte un perfil de **solo ficheros** (SFTP, como un StorageBox sin terminal) en uno de SSH. Conservaba el tipo de los demás protocolos, pero ese lo cambiaba, y con él se perdía la marca que usa la propia línea de comandos para aceptarlo en `--get` y `--put` y para listarlo con su tipo.
- En una consola local de Windows, la carpeta actual aparecía en la barra inferior con una barra de más delante de la unidad (`/C:/Users/ana`).

## [2.11.0] - 2026-09-16

### Añadido

- **Importar conexiones desde la línea de comandos.** `rustty --import conexiones.json` lee un perfil o un array de perfiles en el formato nativo de Rustty y los guarda por el mismo camino que la interfaz, en una sola operación. Sirve para volcar lo que ya tengas exportado y descifrado de otro cliente, como mRemoteNG, sin pasar por el asistente gráfico: la carpeta llega como `group`, y `SSH2`, `RDP`, `VNC` o `Telnet` se reconocen tal cual. Cada entrada puede traer `password` y `passphrase` en claro; el importador los saca del perfil y los guarda en el keyring del sistema, como hace la interfaz, así que nunca acaban en `profiles.json`. Lo importado no se mezcla con lo que ya tienes: sin `--workspace` va a un workspace nuevo llamado `import_<fecha>_<hora>`; con `--workspace` y un nombre existente se añade a ese; con un nombre nuevo se crea con ese nombre, y aparece en la interfaz la próxima vez que se abra. Si una entrada trae un `id` conocido, o un nombre que ya existe en ese workspace, se actualiza conservando su id y sus contraseñas. `--dry-run` cuenta lo que haría sin escribir nada, y el resumen, también en `--json`, dice cuántas se importaron, actualizaron u omitieron y por qué.

### Corregido

- Actualizada la biblioteca TLS (`rustls`) a la versión que corrige un fallo en el reparto de mensajes del saludo de TLS 1.3 (RUSTSEC-2026-0285). Afecta a las conexiones cifradas que hace Rustty por su cuenta: FTPS, sincronización por WebDAV o Google Drive y el comprobador de actualizaciones.

## [2.10.0] - 2026-09-14

### Añadido

- **La línea de comandos sirve por fin para scripts.** `rustty -c servidor --exec "…"` termina ahora con el código de salida del comando remoto, en vez de 255 pase lo que pase: el servidor manda ese código justo después de cerrar la salida y Rustty dejaba de escuchar un instante antes. Y un comando que lea de la entrada estándar, como `plesk db` o `mysql`, ya no se queda colgado para siempre: sin `--tty`, si la entrada es un terminal se cierra al momento, como hace `ssh -n`; si es una tubería o un fichero se reenvía, así que `--exec "bash -s" < script.sh` funciona tal cual. La pregunta de contraseña y los avisos van por la salida de errores, y `--quiet` los calla.
- **Workspaces en la línea de comandos.** `rustty -l` muestra el workspace y el tipo de cada perfil (también en `--json`, con `workspace: {id, name}`), y `--workspace <nombre>` o `--group <carpeta>` filtran el listado o acotan la búsqueda de `-c`. La interfaz vuelca los nombres de los workspaces a un fichero al guardar preferencias para que la CLI los conozca; hasta que se abra una vez con esta versión, se ven los ids.
- **Ejecutar en varios servidores a la vez.** `rustty --workspace Omnia --exec "uptime"` (o `--group`, o `--all`) lanza el comando en todos los perfiles SSH que casen, varios a la vez (`--parallel`, 4 por defecto), con la salida agrupada por servidor o, con `--json`, un objeto por servidor con su salida, sus errores, el código de salida y la duración. Sale con 0 si todos fueron bien y con 1 si alguno no.
- **Scripts locales, sudo y tiempo límite.** `--script fichero.sh` manda el script por la entrada estándar a `bash -s` sin codificarlo ni pegarlo; `--sudo` lo ejecuta con `sudo -n` (con `--tty`, sudo puede pedir la contraseña); `--timeout <segundos>` acota cada servidor, conexión incluida, y sale con 124 al agotarse.
- **Copiar ficheros por SFTP desde la línea de comandos.** `--get <remoto> <local>` y `--put <local> <remoto>` copian un fichero, también con perfiles SFTP sin shell como un StorageBox, que ahora aparecen en el listado con tipo `sftp`. Si el destino es una carpeta, el fichero conserva su nombre.
- **Copiar el host o la IP de una conexión** desde el menú del botón derecho de la barra lateral.

### Cambiado

- En la línea de comandos, `--exec` toma el comando como un único argumento: las opciones como `--json` o `--timeout` pueden ir detrás sin que se confundan con parte del comando. Las palabras sueltas después del comando siguen sumándose a él, como antes.

## [2.9.0] - 2026-09-14

### Añadido

- **La aplicación ya no se abre en blanco.** Hasta ahora, al lanzar Rustty aparecía un rectángulo vacío del color del tema y no se pintaba nada hasta que la interfaz terminaba de arrancar. Ahora la ventana se abre ya con el logotipo, una barra de progreso e «Iniciando…» en tu idioma, y esa pantalla se funde sobre la interfaz en cuanto está lista. El origen era doble: un complemento restauraba la visibilidad de la ventana antes de que hubiera nada que enseñar, y la revelación desde la interfaz esperaba a un fotograma que una ventana oculta nunca pinta, así que cada arranque sumaba segundo y medio en negro. La pantalla se puede apagar en Preferencias → Apariencia; entonces la ventana no aparece hasta que la interfaz está montada. El log de diagnóstico anota ahora cuánto tardó el arranque.
- **La consola local también entiende de bloques de comando.** Con la opción nueva **Integración de shell en la consola local** (Preferencias → Terminal, apagada por defecto), bash y zsh emiten en las consolas locales las mismas marcas que Rustty ya aprovechaba en las sesiones remotas: navegación por bloques con `Alt+↑/↓`, panel de bloques, aviso de fin de comando largo y carpeta actual en la barra inferior. Rustty arranca el shell con un fichero de inicio propio que carga primero tu configuración de siempre y después añade los hooks, así que tus `.bashrc`, `.zshenv` y `.zshrc` no se tocan; los hooks van detrás de temas como starship o powerlevel10k, que reescriben el prompt en cada ciclo. Otros shells arrancan como siempre.

### Corregido

- **El panel de transferencias hablaba español aunque la app estuviera en otro idioma.** Los estados de cada copia («En cola», «Preparando…», «Descargando…», «En pausa», «Cancelado», «Omitido por política de conflictos»…) y los avisos de cancelar, pausar y reanudar no pasaban por el catálogo de traducciones. Ahora sí, y el paso de «Preparando…» a «Descargando…» ya no depende del texto en pantalla.

## [2.8.0] - 2026-09-10

### Añadido

- **Una descarga que se corta ya no se pierde.** Hasta ahora, un fichero grande interrumpido en el minuto 55 había que bajarlo entero otra vez: el temporal se descartaba siempre. Con la opción nueva de Preferencias → FTP/SFTP, el trozo ya bajado se conserva y la descarga siguiente continúa desde donde iba. Rustty solo reanuda si el fichero del servidor sigue siendo el mismo —guarda junto al temporal la ruta, el tamaño y la fecha del origen, y compara las tres antes de seguir—; si algo cambió, empieza de cero, porque pegar bytes nuevos detrás de los viejos daría un fichero que no es ninguna de las dos versiones y que además pasaría la verificación de tamaño. El precio de poder continuar es que un fallo deja el fichero temporal en el disco en vez de borrarlo, así que la opción viene apagada: sin tocarla, el comportamiento es el de siempre. De momento vale para SFTP.
- **Techo de transferencias a la vez.** Otro campo nuevo pone un máximo de copias simultáneas para toda la aplicación, no para cada sesión. No es lo mismo que «Transferencias simultáneas (SFTP)», que son las peticiones en vuelo dentro de una misma copia: esto cuenta las copias enteras, vengan de la sesión que vengan. Las que sobran esperan turno y el panel las marca «En cola» —una transferencia parada con una explicación, no una barra a cero sin motivo—, y una carpeta completa ocupa un solo turno en vez de uno por fichero. Mientras una copia espera su turno, su sesión sigue navegando con normalidad. `0` = sin techo, que es lo de siempre.

### Cambiado

- La documentación del panel de archivos reúne en un solo sitio los cuatro mandos de una transferencia: el límite de velocidad y «Pausar todo» (que llegaron en la versión anterior sin quedar escritos) y los dos de esta.

## [2.7.0] - 2026-09-09

### Añadido

- **Los servidores con verificación en dos pasos ya se pueden usar.** Hasta ahora, un servidor que pide un código de un solo uso además de la contraseña —Google Authenticator, Duo, un SMS, una cadena PAM— rechazaba la conexión sin más: Rustty no sabía contestar a preguntas hechas durante el acceso. Ahora sí. Cuando el servidor pregunta, Rustty se detiene, te enseña la pregunta tal como el servidor la escribe y espera tu respuesta; si son varias, te las va pidiendo una a una. El diálogo dice siempre a qué servidor le estás entregando el código, y lo que tecleas no se guarda en ninguna parte: un código de un solo uso caduca en segundos, así que no hay nada que conservar.
- Si el servidor acepta tu contraseña o tu clave y **después** pide el segundo factor, no hay que configurar nada: Rustty encadena la pregunta sola. El nuevo tipo de autenticación «Interactiva (código de verificación)» del formulario de conexión es para los servidores que piden el código de entrada, sin contraseña previa. Vale igual para el terminal y para el panel de archivos.
- **Límite de velocidad para las transferencias de ficheros.** En Preferencias → FTP/SFTP hay dos campos nuevos, bajada y subida, en KiB/s. Sirven para dejar una copia larga corriendo de fondo sin que la videollamada se entrecorte ni el resto de sesiones vayan a tirones. El techo es del enlace y no de cada transferencia, así que dos descargas a la vez se reparten el mismo caudal en lugar de duplicarlo. Vacío o `0` = sin límite, que es lo de siempre; el cambio se aplica al instante, sin reconectar, y vale para SFTP, FTP y FTPS.
- **«Pausar todo» en el panel de archivos.** Un botón junto a la lista de transferencias detiene todas de golpe —de todas las sesiones abiertas— y las reanuda igual de rápido. Pausar una a una no servía de nada cuando lo que está en marcha es una carpeta con cientos de ficheros. Levantar la pausa general no reanuda las que hubieras pausado tú por separado: esas siguen donde las dejaste.
- **Se ve qué túneles tienes abiertos sin abrir nada.** El botón de túneles de la barra lateral lleva ahora un contador de los que están activos y, al pasar por encima, la lista completa. Cada conexión guardada que tenga un túnel abierto muestra además su propio distintivo en la barra lateral, con el detalle en el tooltip. Hasta ahora, cerrar el panel dejaba los túneles funcionando sin nada en pantalla que lo dijera.
- El panel de túneles gana un botón de **minimizar**, que es lo que en realidad hacía el aspa: esconder la ventana y dejar los túneles como estaban. El aspa pasa a preguntar qué hacer con ellos cuando hay alguno abierto —dejarlos o cerrarlos todos—, y es el primer sitio desde el que se pueden cerrar todos de una vez. Al pie del panel se lee cuántos seguirán funcionando al salir.
- **Los túneles de una conexión están donde está la conexión.** El menú del botón derecho tiene ahora un apartado «Túneles» que se despliega con los túneles guardados de esa conexión: cada uno se abre o se para desde ahí, y al final queda la opción de crear uno nuevo. Antes solo estaba «Nuevo túnel…» y reutilizar uno ya definido obligaba a ir al panel global y buscarlo entre los de todas las conexiones.

### Cambiado

- Las notas de cada publicación en GitHub llevan ya el detalle de la versión en la propia página, en vez de remitir al registro de cambios completo.
- Actualizadas las bibliotecas del proyecto: cliente SFTP, cliente FTP, lectura de bases KeePass y utilidades de identificadores, más las herramientas de desarrollo y de integración continua.

## [2.6.0] - 2026-08-28

### Añadido

- **Si Rustty se cierra solo, ahora queda escrito por qué.** Hasta ahora el registro técnico sabía decir «arranqué» y nada más: si la aplicación se caía, el motivo viajaba por una salida de error que en Windows no va a ninguna parte —la ventana desaparecía y el fichero de registro se quedaba mudo—. Ahora cualquier caída interna queda anotada con su causa y el punto exacto, incluso si ocurre antes de que el registro esté en pie; también se anota cada salida ordenada (cerrar la ventana, salir desde la bandeja, cerrar la aplicación), de modo que un registro que termina sin ninguna de esas líneas señala por sí mismo que el proceso murió por fuera.
- Los errores de la interfaz —una excepción de JavaScript o una promesa rechazada— también van al registro. Antes solo existían en una consola del navegador interno que nadie abre en una versión publicada, y se perdían al cerrarse la ventana.
- **Preferencias → Sistema enseña el registro y lo pone a mano.** Se ve la carpeta en la que se está escribiendo y su tamaño, se puede cambiar a cualquier otra carpeta (o volver a la predeterminada), elegir el nivel de detalle —normal o detallado, para reproducir un fallo y enviarlo—, abrirla en el explorador, y leer o copiar el registro sin salir de la aplicación. La carpeta y el nivel se aplican al reiniciar; una carpeta sin permiso de escritura se rechaza en el momento, no en el arranque siguiente.

### Corregido

- La versión portable de Windows deja el registro junto al ejecutable, con el resto de sus datos. Antes lo escribía en la carpeta del sistema del equipo prestado: ni viajaba con el USB ni se encontraba cuando hacía falta.

## [2.5.0] - 2026-08-23

### Corregido

- **Toda la interfaz habla tu idioma: la deuda de traducción queda a cero.** Quedaban 123 textos que salían en castellano aunque la aplicación estuviera en inglés, francés, portugués o alemán: los diálogos de confirmación del panel de archivos (crear carpeta, renombrar, eliminar, permisos, conflictos de transferencia), los de exportar e importar conexiones y contraseñas, los de las copias de seguridad cifradas, el aviso al cerrar pestañas con la conexión viva, el panel de túneles entero (tipos, botones, listas vacías), las cabeceras y pestañas del panel de archivos, la pantalla de reconexión del terminal, el diagnóstico de conexión, las pruebas de conexión del formulario y una tanda de avisos sueltos (KeePass, Wake On LAN, perfil guardado…). Todos salen ya en los cinco idiomas.
- El registro de actividad también traduce sus etiquetas («Listar remoto», «Renombrar», «Permisos»…) y los botones de acción de los avisos («Abrir», «Reintentar», «Ver», «Conectar»).
- El comprobador que impide colar textos sin traducir se queda **sin lista de excepciones**: a partir de ahora cualquier texto visible nuevo fuera del sistema de traducciones rompe la integración continua directamente.

## [2.4.0] - 2026-08-20

### Añadido

- **El panel de archivos aguanta carpetas enormes.** Hasta ahora el listado completo se dibujaba de golpe, con seis escuchadores de ratón por fila: un directorio con decenas de miles de ficheros —un `/usr/lib`, una carpeta de fotos, un servidor de correo— dejaba la ventana congelada varios segundos y a veces sin recuperarse. Ahora solo se dibujan las filas que caben en pantalla y el resto aparece al desplazarse, con la barra de scroll midiendo siempre el directorio entero. Por debajo de 200 entradas —el caso de todos los días— nada cambia: se sigue pintando el listado completo.
- La selección de ficheros vive ahora aparte de lo que se ve, así que seleccionar, desplazarse y borrar o descargar sigue actuando sobre todo lo marcado, aunque esas filas ya no estén en pantalla. Cada fila anuncia además su posición y el total a los lectores de pantalla.

### Corregido

- **Navegar rápido ya no te devolvía a la carpeta anterior.** Si un directorio tardaba en listarse y mientras tanto se entraba en otro, el listado que llegaba tarde se pintaba encima y el panel «volvía» solo a la carpeta que se acababa de dejar. Cada navegación lleva ahora su marca y la respuesta atrasada se descarta.
- La comprobación de si un nombre ya existe en el destino miraba las filas dibujadas, de modo que con un filtro de búsqueda puesto podía dar por libre un nombre que sí estaba y sobrescribirlo sin preguntar. Ahora mira el listado completo.
- **Los botones del panel de archivos, los túneles y la búsqueda del terminal hablan tu idioma.** Cuarenta y nueve textos —«Directorio padre», «Nueva carpeta», «Puerto local», «Coincidir mayúsculas/minúsculas»…— seguían en castellano en las cinco traducciones; ya salen en inglés, francés, portugués y alemán.

### Cambiado

- Las dependencias del proyecto y las herramientas de compilación suben a su última versión, incluidas las que iban a dejar de funcionar cuando GitHub retire el motor Node 20 de sus servidores de integración.

## [2.3.0] - 2026-08-17

### Cambiado

- **Un certificado RDP cambiado ya no bloquea la conexión: se pregunta.** El cliente de escritorio remoto recuerda el certificado de cada servidor y, si cambia, cancela la sesión sin poder preguntar nada; hasta ahora Rustty se limitaba a avisar y a mandar al usuario a borrar un fichero a mano. Ahora muestra la huella que tenía registrada y la que acaba de recibir y deja decidir, igual que con la clave de un servidor SSH: al aceptar el cambio, olvida el certificado guardado y vuelve a conectar en la misma pestaña; al rechazarlo, no se modifica nada. La preferencia **«Preguntar si el certificado de un servidor RDP cambia»** (activa por defecto, pestaña Seguridad) devuelve el aviso con instrucciones manuales a quien lo prefiera.

### Corregido

- Las instrucciones de ese aviso nombraban `~/.config/freerdp/known_hosts2`, que **ya no existe** en FreeRDP 3: el certificado de cada servidor vive ahora en `~/.config/freerdp/server/`. Rustty atiende las dos formas del almacén —la de FreeRDP 3 y la de FreeRDP 2— y las dos rutas de configuración posibles, para que también funcione desde Flatpak, donde el cliente se ejecuta en el sistema del usuario.

## [2.2.0] - 2026-08-13

### Añadido

- **Rustty preparada para Flathub.** El manifest `packaging/flatpak/es.rustty.Rustty.yml` compila desde fuente y sin red, como exige Flathub, con las dependencias de Cargo y npm declaradas por `scripts/flatpak-gen-sources.sh` a partir de los lockfiles. El workflow `.github/workflows/flathub.yml` abre el PR de actualización en el repositorio de Flathub en cada release. El envío inicial sigue siendo manual y está documentado en `packaging/flatpak/README.md`.
- Dentro del sandbox, la consola local, el cliente RDP, los visores externos (VNC, telnet) y los comandos locales del catálogo se ejecutan en el sistema del usuario mediante `flatpak-spawn --host`, no dentro del contenedor: son sus herramientas y su shell, con sus dotfiles. Fuera de Flatpak nada cambia.
- Ficha de aplicación completa: descripción e interfaz en inglés por defecto con traducción al español, capturas, colores de marca y notas de versión.
- La versión Flatpak lleva su propia copia de AppIndicator, así que la bandeja del sistema funciona igual que en el resto de formatos.

### Corregido

- **Abrir el panel SFTP desde una sesión SSH fallaba** con «No se pudo listar: TypeError: undefined is not an object». El historial de rutas que estrenó la 1.60.0 se creaba en la primera navegación, pero esa misma navegación intentaba escribir en él antes: JavaScript resuelve el destino de una asignación antes de llamar a la función de la derecha, y era esa función la que creaba el contenedor. Ahora nace con el resto del estado del panel.

- **El paquete `.flatpak` de las releases no arrancaba** desde la v1.10.2, por dos motivos que se sumaban. Se construía sobre `org.freedesktop.Platform`, que no incluye `libwebkit2gtk-4.1` —la biblioteca contra la que enlaza Tauri en Linux—; y ningún runtime trae AppIndicator, cuya ausencia no degrada la bandeja sino que tumba la aplicación al arrancar. El bundle se generaba sin error y la aplicación moría al abrirse. Ahora usa `org.gnome.Platform` y empaqueta la biblioteca de bandeja.

### Cambiado

- Bajo Flatpak, Rustty ya no comprueba actualizaciones: la versión la gestiona el repositorio (Flathub) y avisar de las releases de GitHub llevaba a descargar un paquete distinto del instalado.

## [2.1.0] - 2026-08-11

### Añadido

- **Búsqueda de conexiones agrupada por relevancia** (sidebar y dashboard). Los resultados dejan la lista plana alfabética: se ordenan por lo bien que coinciden (nombre > servidor > usuario > protocolo > carpeta > nota; exacto > prefijo > subcadena) y se agrupan en secciones — conexiones, **carpetas** (cada carpeta coincidente es una única entrada con su recuento que al pulsarla salta a esa carpeta en el árbol, en vez de volcar todas sus conexiones sueltas) y coincidencias en notas. Cada resultado muestra su ruta (workspace › carpeta) y resalta el texto que coincide.
- El buscador ignora los acentos («produccion» encuentra «Producción»), admite varias palabras que se combinan entre campos («rancher prod» encuentra la subcarpeta `rancher/prod`, también pegando la ruta con barra), y funciona igual con nombres con emoji o ligaduras pegadas de un PDF. Intro sigue el orden visible: conecta la mejor conexión o, si solo coinciden carpetas, abre la primera en el árbol.
- Nueva preferencia en Apariencia, activada por defecto: «Agrupar los resultados de búsqueda por relevancia». Desactivada, vuelve la lista plana clásica de siempre.

### Cambiado

- Buscar un protocolo («ssh», «rdp», «ftp») sigue listando esas conexiones por coincidencia exacta o de prefijo, pero ya no por subcadena: teclear «sh» ya no arrastra todos los perfiles SSH a los resultados.

## [2.0.1] - 2026-08-09

### Arreglado

- **«Comprobar actualizaciones» fallaba con `ReferenceError: normalizeVersion` justo cuando había una versión nueva que ofrecer** (desde v1.67.0: la función se extrajo a un módulo y dos llamadas se quedaron sin su import; el fallo no saltaba mientras estabas al día, por eso pasó inadvertido). **Si estás en 1.67.0–2.0.0, esta actualización hay que descargarla a mano una única vez** desde [las descargas](https://rustty.es/descargas) o el release de GitHub; a partir de 2.0.1 el updater vuelve a funcionar solo.
- El mismo tipo de fallo, aún sin estrenar, en el modo control de tmux de 2.0.0: crear la primera pane refería opciones de enlaces de otra función y habría reventado el pintado de la ventana.
- Para que esta clase de error no vuelva a colarse, `main.js` entra ahora en el lint con la regla que caza identificadores inexistentes (`no-undef`): un `ReferenceError` de este tipo romperá el CI en vez de esperar al usuario.

## [2.0.0] - 2026-08-09

### Añadido

- **Modo control de tmux: la sesión tmux del servidor, como pestañas y panes nativos**. Márcalo en el perfil (pestaña Avanzado) y cada **ventana** de la sesión tmux es una pestaña de Rustty y cada **pane** un panel con su propio terminal — con el chrome de siempre: temas, búsqueda, bloques de comando. Cierra de una vez las tres promesas por las que la gente no suelta tmux:
  - **Sesiones persistentes**: cierra la app o pierde la red; el trabajo sigue vivo en el servidor y al volver te reenganchas donde estabas, con parte del scrollback recuperado (líneas configurables en Preferencias → Terminal).
  - **Varias shells sobre una única conexión**: ventanas y panes nuevos no repiten handshake, ni autenticación, ni MFA.
  - **Panes reales**: dividir en columnas o filas, cerrar panes y crear ventanas desde el menú de la pestaña; arrastrar un divisor pide el redimensionado a tmux y la app pinta el layout que tmux dicte. Necesita tmux 3.2 o superior en el servidor; sin él, la conexión abre un shell normal y lo dice claramente. Cerrar una ventana o un pane mata sus procesos en el servidor, así que pide confirmación en rojo. La entrada de teclado nunca viaja en crudo: va como `send-keys` agrupado por fotograma, y si tmux muere no se escribe ni un byte más en el canal (acabaría en el shell). Todo el protocolo está cubierto por tests contra un tmux real hablando por un SSH real.

### Cambiado

- **Rustty pasa a versión 2**: el salto de major abre el programa v2 — este modo control primero; el modelo de datos (credenciales independientes, herencia por carpeta, clusters) y la rearquitectura interna llegarán como 2.x. Los perfiles, preferencias y copias de seguridad existentes se leen tal cual: no hay migración que hacer.
- El job de integración del CI instala tmux y el servidor OpenSSH para ejercitar el modo control real en cada release.

## [1.69.0] - 2026-08-08

### Añadido

- **Panel de bloques de comando**: una vista lateral del terminal que lista cada bloque (comando y estado de salida), colapsa o expande su salida, filtra por texto y salta al punto exacto del buffer con un clic, con copiar comando o salida en cada fila. Está en la paleta de comandos y en Preferencias → Atajos, sin combinación de fábrica. Si el shell no emite las marcas OSC 133, los bloques se **infieren con una regex de prompt** —configurable por perfil en la pestaña Avanzado— y el panel lo señala con un distintivo «regex».
- **Papelera con Deshacer**: borrar conexiones, carpetas o workspaces deja copia en una papelera local con retención configurable (de 7 días a 1 año) y ofrece **Deshacer** en el propio aviso. Restaurar re-guarda el elemento con fecha nueva, de modo que también se impone al borrado en la sincronización. Las contraseñas nunca pasan por la papelera: al reconectar se piden de nuevo. Se abre desde el menú contextual de la zona vacía de la barra lateral.
- **Fondo de terminal opcional** (Preferencias → Apariencia): una imagen local tras el terminal con opacidad y desenfoque a elegir. Las imágenes grandes se reducen antes de guardarse y las animadas tienen tope de peso; el fondo se pausa al redimensionar o al pasar la ventana a segundo plano, nunca se sincroniza y, mientras está activo, el contraste mínimo del texto sube solo a nivel AA para que la letra no se pierda sobre la foto.
- **Badge de entorno por perfil**: marca un perfil como PROD, STAGE o DEV y el distintivo aparece en la pestaña, la barra lateral, el dashboard y la barra de estado. El texto transmite el entorno; el color solo lo refuerza.
- **Centro de primer inicio**: sin perfiles guardados, el dashboard ofrece a un clic la conexión rápida (`usuario@host[:puerto]`), crear un perfil, importar `~/.ssh/config` o de otro cliente y restaurar una copia de seguridad.
- **Restaurar las pestañas de la última sesión** (opt-in, Preferencias → Sistema): guarda el orden de pestañas y sus perfiles —nunca el contenido del terminal, ni secretos, ni sesiones privadas— y al arrancar ofrece reconectarlas en lote desde un aviso.
- **Tamaño del texto de la interfaz** (Preferencias → Apariencia): tres niveles que suben el mínimo del chrome sin tocar el terminal ni el zoom.

### Arreglado

- **Los menús contextuales ya no se cortan en ventanas pequeñas**: se ajustan al borde, hacen scroll interno cuando ni siquiera caben enteros y el submenú se abre hacia la izquierda o hacia arriba según el espacio disponible. Al redimensionar la ventana se cierran, en vez de quedar descolocados.
- **Borrar un workspace registra los borrados en la sincronización**: los perfiles de un workspace eliminado pasan ahora por la misma vía común que el resto de borrados (transacción única, tombstones y limpieza de credenciales); antes podían resucitar en otro equipo al sincronizar.

### Cambiado

- **Sistema visual consolidado**: superficies y bordes con nombre semántico, escala única de radios, sombras multicapa en menús y modales, controles con estados deshabilitado y peligro compartidos, y filas con el mismo hover y la misma selección en todas las listas (sidebar, SFTP, temas, paleta).
- **Chrome adaptativo**: cortes de ancho compartidos en toda la app; en ventanas estrechas la barra de estado prioriza conexión y latencia, las toolbars SFTP envuelven en vez de solapar y los modales grandes pasan a pantalla completa. Sus cabeceras y pies quedan fijos cuando el cuerpo hace scroll.
- **Lectores de pantalla**: los menús contextuales anuncian rol de menú y cada entrada el suyo; el árbol de conexiones expone expansión y selección de cada nodo, y el panel de archivos es una lista multiselección de verdad.
- **Las tarjetas de Copias de seguridad llevan su acción directa**: «Sincronizar ahora» en la activa y «Usar este backend» en las demás, sin pasar por el formulario.
- **El panel SFTP carga con skeletons** en lugar de un «Cargando…» plano, y la barra lateral sin conexiones ofrece crear o importar directamente.
- **Los idiomas se cargan bajo demanda**: los catálogos viven ahora en un fichero JSON por idioma; francés, portugués y alemán solo se descargan al activarlos. Español e inglés siguen en el arranque por ser la reserva de cualquier clave que falte.

## [1.68.0] - 2026-08-06

### Añadido

- **Los bloques de comando ya se pueden copiar, exportar y comparar**: sobre los marcadores OSC 133 que el shell emite, Rustty distingue el comando de su salida y ofrece copiar cualquiera de los dos, copiar el bloque entero como Markdown (con host, directorio, fecha y código de salida) o exportarlo a un fichero `.md`. Las acciones están en la paleta de comandos y en Preferencias → Atajos, sin combinación asignada de fábrica.
- **Diferencias entre dos ejecuciones**: comparar la salida de un bloque con la del anterior —dos `df -h` seguidos, dos `kubectl get pods`— en una vista lado a lado con numeración por columna y resaltado de líneas añadidas y eliminadas, copiable en formato unificado para pegar en un ticket.
- **Informe de diagnóstico** (Preferencias → Sistema): genera un fichero con la versión, la plataforma, las preferencias y los últimos eventos para adjuntar a un informe de fallo. Nunca incluye contraseñas, passphrases, tokens ni contenido del terminal; los hosts salen con un alias estable y las rutas reducidas a su forma, salvo que se autorice lo contrario con una casilla.
- **Barras de desplazamiento del sistema** (Preferencias → Apariencia): opción de accesibilidad que devuelve las barras anchas y siempre visibles del sistema operativo, sin ningún estilizado propio.
- **Elección del motor de dibujado del terminal** (Preferencias → Terminal): GPU con reserva —el comportamiento de siempre— o solo CPU, para máquinas virtuales y controladores que producen parpadeos.

### Cambiado

- **El terminal recupera la GPU por su cuenta**: si el contexto gráfico se pierde (suspensión, cambio de tarjeta, reinicio del controlador), la sesión sigue pintando en CPU y reintenta la aceleración con espera creciente, repintando la pantalla al recuperarla. Antes la caída era definitiva hasta reabrir la pestaña.
- **Los fallos de conexión llegan clasificados**: conectar por SSH o SFTP y sincronizar distinguen ahora entre credenciales rechazadas, clave de host desconocida, clave de host cambiada, red inalcanzable, tiempo agotado y conflicto de sincronización. Un aviso de clave de host cambiada se muestra más tiempo y ya no se confunde con una contraseña incorrecta.
- **Publicación verificable**: cada release incorpora un manifiesto `SHA256SUMS.txt` con la huella de todos sus artefactos y una atestación de procedencia de GitHub, de modo que el `sha256` publicado deja de depender solo de la integridad de la página del release.

### Corregido

- **El comando copiado ya no arrastra el prompt**: los bloques registran también la columna de cada marcador, así que el texto empieza donde empieza el comando.
- **Los bloques dejan de descolocarse al llenarse el historial**: al podar el scrollback se reajustaba solo la línea del prompt, no las del comando, la salida y el final.
- Dos gestores (escritorio remoto y clientes externos) volvían a tomar un cerrojo de forma que un fallo previo en otro hilo podía dejar sesiones colgadas al desconectar todo.

### Seguridad

- **Cadena de suministro del release endurecida**: todas las acciones de CI están fijadas por huella de commit, hay revisión de avisos de seguridad y licencias de las dependencias de Rust (`cargo-deny`), escaneo de secretos, y cada ejecución publica el inventario de dependencias (SBOM) del backend y del frontend.
- Actualizadas `rustls`, `serde_json`, `thiserror`, `futures` y `vite`.

## [1.67.0] - 2026-08-05

### Añadido

- **Navegación entre bloques de comando**: cuando el shell ofrece marcadores OSC 133, Rustty conserva cada prompt como un bloque del scrollback y permite saltar al anterior o siguiente con `Alt+↑` / `Alt+↓`. Los atajos son configurables y no secuestran la tecla si no hay destino o una aplicación de pantalla completa está usando el terminal.

### Cambiado

- **KeePass vive ahora dentro de Preferencias → Credenciales**: las fuentes Locales, KeePass y Variables comparten una única sección con selector interno, recuento de credenciales y estado de bloqueo, sin mezclar sus almacenamientos ni ciclos de seguridad.
- **Preferencias es más accesible con teclado y lector de pantalla**: sus secciones exponen pestaña/panel asociados, selección y foco correctos, y se recorren con flechas, Inicio y Fin.
- **Menor superficie en la aplicación final**: Tauri elimina de la build los comandos de plugins que Rustty no autoriza ni utiliza.

### Corregido

- Las fechas relativas del dashboard ya usan el idioma activo.
- La comparación de versiones del actualizador ordena correctamente prereleases y metadatos SemVer, y el estado de KeePass ya no vuelve a castellano al refrescarse.

### Interno

- La agrupación del centro de actividad, la resolución de conflictos SFTP, la comparación SemVer, los bloques OSC 133 y la navegación de pestañas tienen núcleos puros con pruebas de regresión.
- Dependencias de build y runtime actualizadas a `actions/checkout@v7`, `actions/setup-node@v7`, `@xterm/addon-ligatures` 0.11.0, `@xterm/addon-web-links` 0.12.0 y `serde_json` 1.0.143.

## [1.66.0] - 2026-08-01

### Añadido

- **Nueva pestaña en esta conexión**: el menú contextual de una pestaña SSH conectada puede abrir más terminales **sobre la misma conexión**, sin repetir el handshake ni volver a pedir contraseña o segundo factor. Cada pestaña hija es independiente (teclado, tamaño, cierre); cerrar la pestaña original cierra la conexión entera, y se avisa antes si hay hijas abiertas.
- **Acceso sin contraseña en un clic**: botón derecho sobre un perfil con contraseña → «Acceso sin contraseña (clave SSH)…». Rustty usa tu clave `~/.ssh/id_ed25519` (la crea si no existe), la instala en el servidor como haría `ssh-copy-id`, **comprueba que funciona** reconectando con ella y solo entonces cambia el perfil a autenticación por clave. Opcionalmente añade un alias a tu `~/.ssh/config` para el `ssh` de la terminal, sin tocar jamás entradas existentes.
- **Aviso al cambiar la clave de un servidor**: si la clave de un host ya conocido cambia (lo que antes obligaba a editar `known_hosts` a mano), Rustty muestra ahora un aviso con las huellas registrada y recibida y deja decidir: aceptar reemplaza la entrada antigua y la conexión continúa; rechazar no toca nada. Desactivable en Preferencias → Seguridad para volver al rechazo clásico.
- **Scripts en segundo plano**: el panel de ejecución de un script se puede minimizar a una barra flotante con el progreso en vivo (paso a paso con una conexión, N de M con varias) y seguir usando el terminal mientras corre; un clic recupera el panel completo.
- **Vista previa al restaurar una copia**: antes de restaurar un snapshot de las copias de seguridad, el diálogo muestra qué va a cambiar de verdad (perfiles nuevos, cambiados y eliminados, temas, atajos, notas…), en vez de un «¿seguro?» a ciegas.

### Cambiado

- **La aplicación ocupa bastante menos**: el binario baja alrededor de un 44 % gracias a un perfil de compilación optimizado, sin cambiar nada de su funcionamiento.

## [1.65.0] - 2026-07-31

### Cambiado

- **Las copias de seguridad sincronizadas ahora se comprimen antes de cifrarse**: el estado (perfiles, temas, notas…) ocupa bastante menos en Google Drive, WebDAV o la carpeta local y viaja más rápido, sin tocar nada de tu configuración. Rustty sigue leyendo sin problema las copias creadas por versiones anteriores; eso sí, una versión anterior no puede leer las copias nuevas — si sincronizas varios equipos, actualízalos todos.

## [1.64.0] - 2026-07-30

### Añadido

- **Sesiones persistentes tmux/screen por perfil**: nueva opción «Reanudar sesión persistente» en las opciones avanzadas del perfil SSH. Al conectar, Rustty se reengancha (o crea) una sesión tmux o screen con nombre en el servidor: si la conexión se cae o cierras la app, lo que estaba corriendo sigue vivo, y la siguiente conexión —o la reconexión automática— continúa donde estaba. Usa el tmux/screen que ya tenga el servidor; si no está, Rustty abre un shell normal y lo avisa en el propio terminal.
- **Alertas de umbral en el monitor de recursos**: Rustty puede avisar cuando la CPU, la memoria o un disco del servidor superan el porcentaje que elijas, con umbral propio por métrica. Cada métrica avisa una vez por episodio (no se repite mientras siga alta) y funciona también con la sesión en segundo plano. Es opcional y se configura en Preferencias → Monitor.

## [1.63.0] - 2026-07-30

### Añadido

- **CPU por core en el monitor de recursos**: el panel muestra, bajo la gráfica de CPU, una columna por cada core del servidor con su uso en vivo (el detalle exacto, al pasar el ratón por encima). Estilo htop, sin instalar nada.
- **Terminar procesos remotos desde el monitor**: cada fila de la tabla de procesos tiene ahora un botón para terminar ese proceso en el servidor. Pide confirmación antes (es una acción destructiva) y avisa si el servidor lo rechaza —por ejemplo, por falta de permisos—.
- **Exportar instantánea del monitor**: un botón del panel guarda en un archivo JSON la última muestra completa (CPU, memoria, discos, red, procesos) y la historia reciente de las gráficas. Útil para informes o para comparar el estado del servidor en dos momentos.

### Corregido

- **Ctrl+Z ya funciona en los campos de texto en Linux**: deshacer (Ctrl+Z) y rehacer (Ctrl+Shift+Z o Ctrl+Y) no hacían nada al escribir en los diálogos —por ejemplo, al añadir una conexión— porque el navegador embebido de Linux no trae ese atajo de serie. Ahora funcionan en todos los campos de la app. En el terminal nada cambia: Ctrl+Z sigue llegando al servidor, como siempre.

## [1.62.2] - 2026-07-24

### Corregido

- **El panel ampliado del monitor de recursos ya muestra sus gráficas**. En las versiones anteriores se abría con un error y no pintaba nada. Ya funciona.
- **La vista vertical del panel ya no se corta**: al ponerlo a un lado del terminal, ocupa su espacio correctamente en vez de quedar aplastado contra el borde.

### Añadido

- **El panel del monitor se puede redimensionar** arrastrando su borde, y el tamaño se recuerda.

### Cambiado

- **Los ajustes del monitor de recursos tienen su propia sección «Monitor»** en Preferencias, en vez de estar dentro de «Sistema».

## [1.62.1] - 2026-07-24

### Corregido

- **El panel ampliado del monitor de recursos ya se pinta**. En la 1.62.0 el panel se abría vacío. Ahora muestra sus gráficas y, si algo del servidor no encajara, lo indica en el propio panel en vez de quedarse en blanco.

### Añadido

- **Ajustes del monitor de recursos en Preferencias → Sistema**: activar el monitor automáticamente al conectar, elegir la **tasa de refresco** (desde «Tiempo real» cada segundo hasta cada 10 segundos) y la **orientación por defecto** del panel (debajo del terminal o a un lado).
- **Los botones del monitor explican qué hacen** al pasar el ratón por encima.

## [1.62.0] - 2026-07-24

### Añadido

- **Monitor de recursos del servidor por sesión SSH**. Cada sesión puede mostrar, en vivo, cómo va el servidor remoto: uso de CPU, memoria y disco aparecen de forma compacta en la barra inferior, junto a la latencia, con solo pulsar el botón del monitor. Un segundo botón abre un **panel con gráficas** —evolución de CPU y de red, barras de memoria y de cada disco, tiempo encendido y la tabla de procesos que más consumen—, que se puede colocar **dividiendo la pantalla en vertical o en horizontal**. No hace falta instalar nada en el servidor: Rustty lee la información por la propia conexión SSH y dibuja las gráficas él mismo, así que funciona contra cualquier servidor Linux al que ya te conectes. Es opcional y se enciende por sesión; el intervalo de muestreo es configurable.
- **El tamaño del terminal se muestra ahora en píxeles** en la barra inferior, más intuitivo, y se actualiza al redimensionar la ventana. Las columnas × filas (lo que ve el shell) siguen disponibles en el tooltip.

## [1.61.1] - 2026-07-24

### Corregido

- **Conectar por FTPS ya no cierra la aplicación**. La conexión FTPS estrenada en la 1.61.0 fallaba siempre: al preparar el cifrado, Rustty no elegía cuál de los dos motores criptográficos que lleva dentro debía usar, y la aplicación se cerraba de golpe en cuanto se pulsaba conectar. Ahora lo elige de forma explícita. Si estrenaste FTPS con la 1.61.0 y no llegaste a conectar nunca, era esto: actualiza y vuelve a probar.

### Añadido

- **Pruebas automáticas contra servidores de verdad** para las transferencias FTP y FTPS, los túneles SSH y la sincronización por WebDAV. Cada versión se valida ahora levantando servidores reales y comprobando el camino completo, en vez de solo las piezas por separado. El fallo de FTPS de arriba lo encontró justamente una de estas pruebas nuevas, antes de que lo sufriera nadie.

## [1.61.0] - 2026-07-23

### Añadido

- **FTPS con certificado autofirmado, por huella (TOFU)**. Un NAS o un servidor interno con certificado propio ya se puede usar: antes eran inconectables porque Rustty exigía una cadena hasta una CA pública. Ahora se aceptan igual que las claves SSH — la primera vez se muestra la huella SHA-256 del certificado y se pide confirmarla; una vez guardada se acepta en silencio, y si el certificado cambia más adelante la conexión se rechaza con un aviso. No es un «ignorar certificado» global: cada huella se guarda por servidor, y la firma del handshake TLS se sigue comprobando. La confirmación se puede desactivar en Preferencias → Seguridad (entonces la primera huella se aprende sola).
- **Aviso al conectar por FTP plano**: recuerda que el usuario, la contraseña y los archivos viajan sin cifrar, y sugiere FTPS.

## [1.60.0] - 2026-07-22

### Añadido

- **La ventana del escritorio remoto ya no está clavada a un tamaño**. Las sesiones RDP abren en una ventana redimensionable: se puede maximizar y arrastrar, y el escritorio remoto sigue el tamaño. También se puede pedir pantalla completa o que ocupe el área de trabajo del monitor. El valor por defecto está en Preferencias → Sistema y cada perfil puede llevar el suyo. Los servidores anteriores a Windows 8 / Server 2012 no admiten ese ajuste: para ellos queda la opción «Tamaño fijo», que es el comportamiento de siempre.
- **Una sesión RDP, VNC o Telnet cerrada ofrece reconectar**, además de cerrar la pestaña. La reconexión reutiliza la misma pestaña, así que conserva su sitio en la barra y el panel dividido donde estuviera.
- **Atrás, adelante y ruta en migas en el panel de ficheros**. Cada lado (local y remoto) lleva su propio historial, independiente del otro. La ruta se muestra como segmentos clicables: pulsa cualquiera para ir a esa carpeta, o `Ctrl+L` para escribirla a mano con el autocompletado de siempre. Refrescar no llena el historial de repeticiones, y una carpeta que deja de existir se retira de él en vez de hacer que Atrás falle una y otra vez.

### Cambiado

- Actualizadas las dependencias de `tokio`, `serde`, `async-trait`, `tauri-plugin-dialog`, `vite` y `eslint-plugin-jsdoc`.

## [1.59.0] - 2026-07-22

### Corregido

- **Las conexiones RDP vuelven a funcionar en Linux con FreeRDP 3**. La sesión moría nada más empezar con un volcado de `tcgetattr()`/`tcsetattr()` y un `ERRCONNECT_CONNECT_CANCELLED`: la versión 3 del cliente exige un terminal real para leer la contraseña y ya no la acepta por la tubería que usaba Rustty. Ahora se le entrega por el mecanismo que sí soporta, sin que el secreto pase por la línea de comandos, por el entorno ni por el disco. De paso, se le indica siempre el dominio —vacío incluido—, porque su ausencia disparaba otra pregunta imposible de contestar.
- **Un fallo de RDP por falta de contraseña se explica en una frase**, en vez de enseñar el volcado del cliente: si el perfil no la trae guardada, el aviso dice justamente eso y qué hacer.

### Cambiado

- **El acceso al gestor de credenciales del sistema queda acotado a lo que Rustty gestiona**. Las peticiones que llegan desde la interfaz ya no pueden nombrar un servicio ajeno ni una entrada fuera de las categorías propias de la aplicación (contraseñas y passphrases de perfiles, credenciales del catálogo y secretos de la sincronización). Es una barrera preventiva: ante un fallo futuro en la capa visual, el daño no alcanza a las credenciales que otras aplicaciones guardan en el mismo llavero.

## [1.58.1] - 2026-07-20

### Corregido

- **Los enlaces del terminal vuelven a comportarse como enlaces normales**. Tanto las URLs impresas como texto como los enlaces OSC 8 —incluidos los que ocupan varias líneas— se abren con un clic izquierdo en el navegador del sistema. El clic ya no muestra el diálogo interno con «OK», y los botones del ratón sobre un enlace no se reenvían al terminal como caracteres o secuencias de control.

## [1.58.0] - 2026-07-20

### Corregido

- **Editar una credencial maestra o secreta ya muestra su valor guardado**. El campo aparecía vacío pese al icono de «ver valor», porque el catálogo de credenciales nunca guarda el secreto — solo vive en el keyring del sistema — y el editor no llegaba a pedirlo. Ahora lo recupera al abrir el editor, igual que ya hacía el formulario de conexión con la contraseña de un perfil.

### Cambiado

- **Las sesiones SSH piden el tamaño real del terminal desde el primer instante**, en vez de un 80×24 fijo que solo se corregía tras la primera redimensión. Reduce los casos en los que un banner, un `motd` o un comando lanzado nada más abrir la shell llega formateado para un terminal mucho más estrecho del real.

## [1.57.0] - 2026-07-18

### Añadido

- **La paleta de comandos ahora lo encuentra todo**: además de acciones, perfiles, snippets y comandos locales, busca y lanza **scripts** (se ejecutan directamente), abre **notas de conexión**, los túneles SSH y el panel SFTP o la nota de la sesión activa cuando aplican. Y aprende del uso: mientras no escribes, lo reciente y frecuente aparece primero; al escribir, manda la coincidencia del texto.
- **Aviso de fin de comando largo** (opcional, apagado por defecto): con las marcas semánticas del shell (bash/zsh/fish modernos), Rustty avisa cuando un comando supera la duración elegida — en silencio si estás mirando la sesión, con un toast si estás en otra pestaña y con una notificación del sistema si la app está en segundo plano. El umbral es global y cada perfil puede afinar el suyo. Solo viajan la duración y el código de salida, nunca la salida del comando; las sesiones privadas no avisan.
- **Comprobación de salud de conexiones**: un barrido rápido (resolución de nombre + conexión TCP con tiempo límite) sobre los favoritos o el workspace actual, desde la paleta o el menú de workspaces, con la latencia de cada host. Nunca intenta iniciar sesión, así que no puede provocar bloqueos de cuenta.
- **Fundido al cambiar de vista** entre el panel de inicio y el terminal, con su propio interruptor en Apariencia; «Reducir movimiento» también lo anula.

### Cambiado

- **La barra lateral de iconos se reorganiza**: Nueva conexión y Consola local suben arriba como acciones de creación, y Preferencias baja abajo del todo con el color destacado que antes llevaba Nueva conexión.
- **Los avisos de fin de transferencia siguen el mismo criterio por foco** que los de comandos largos, con textos en los cinco idiomas y, por primera vez, interruptor y umbral propios en Preferencias → FTP/SFTP.
- **La galería de temas previsualiza cada tema con un mini terminal real** — prompt, comando con selección y salida pintados con la paleta exacta — también en los temas base, que aún mostraban un mosaico de colores.
- **Casi todo el chrome es ya vectorial**: cierres de ventana y panel, botones de fila de la barra lateral, toolbars del panel SFTP, búsqueda del terminal, breadcrumb de ruta, barra de layouts y los avisos de los formularios pasan de glifos y emojis a iconos SVG coherentes con el tema activo.

## [1.56.0] - 2026-07-15

### Añadido

- **Barras de desplazamiento superpuestas** (Preferencias → Apariencia): una opción nueva para que el pulgar de las barras flote sobre el contenido, fino en reposo y más ancho al pasar el ratón. Viene desactivada; con ella apagada se mantienen las barras finas de siempre.

### Cambiado

- **Los iconos de tipo de fichero del panel SFTP son ahora vectoriales**. Carpetas, imágenes, vídeo, audio, comprimidos, documentos, código y demás se dibujan con iconos de trazo que siguen el color de cada tipo y el tema activo, en lugar de emojis. Se distinguen por su forma, no solo por el color, y se ven igual en cualquier sistema.

### Interno

- Puesta al día de dependencias: TypeScript 7, `tauri-plugin-log`, `socket2`, `tauri-plugin-single-instance` y la acción `setup-node` del CI.

## [1.55.0] - 2026-07-14

### Corregido

- **Borrar varias conexiones a la vez ya no deja ninguna «resucitada»**. Al eliminar una selección múltiple —o un espacio de trabajo con sus conexiones—, cada baja se aplicaba por su cuenta y podían pisarse entre ellas: alguna conexión reaparecía al recargar. Ahora el borrado se aplica de una sola vez.
- **Importar ya no puede dejar la mitad de las conexiones dentro**. Los tres caminos de importación (copia de seguridad, `~/.ssh/config` y el asistente de otros clientes) guardaban conexión a conexión, así que un fallo a media importación dejaba una parte aplicada y otra no, sin decir cuál. Ahora entran todas o no entra ninguna, y si algo falla se avisa.

### Cambiado

- **Los ficheros de datos (conexiones, credenciales y scripts) declaran su formato** y se pueden actualizar sin riesgo. Antes de cambiarlos a un formato nuevo, Rustty guarda una copia intacta del original junto a ellos (`profiles.json.v1-<fecha>.bak`), que **no se borra nunca**: es la vuelta atrás si algo va mal o si instalas una versión anterior.
- **Una versión antigua de Rustty ya no puede pisar los datos de una más nueva**: si encuentra un fichero escrito por una versión posterior, se detiene y lo dice en vez de tratarlo como corrupto. Antes lo habría reemplazado en silencio.

### Interno

- La versión del compilador de Rust queda **fijada** en el proyecto (`rust-toolchain.toml`), y el CI y la publicación la leen de ahí. Actualizar Rust pasa a ser una decisión deliberada: hasta ahora, una versión nueva del compilador podía romper una publicación sin haber tocado una línea de código (ocurrió al publicar la 1.54.0).
- Nuevo aviso de mantenimiento (`npm run check:backlog`) que detecta tareas del backlog que el código dice que ya están hechas. Avisa; no cierra nada.

## [1.54.0] - 2026-07-13

### Añadido

- **Bloqueo automático de KeePass**: nueva opción en Preferencias → KeePass para cerrar la base sola tras 5, 15, 30 o 60 minutos **sin usarla** (o nunca, que es lo que hacía hasta ahora). El contador solo se reinicia cuando usas la base de verdad —consultar o insertar una credencial—, no con la actividad del terminal: una sesión con un comando largo en marcha ya no mantiene tus contraseñas abiertas toda la tarde. Junto al estado ves cuánto queda para el cierre.
- **Bloqueo de KeePass al suspender el equipo** (activado por defecto): si cierras el portátil con la base abierta, al despertar la encuentras bloqueada.
- **Rustty detecta que el equipo ha estado suspendido** y que la red ha vuelto. Tras despertar, una sesión puede seguir apareciendo como conectada aunque su conexión ya esté muerta: ahora se comprueban y se avisa de las que no responden. En Preferencias → Seguridad puedes elegir que además **reconecte** las caídas (de forma escalonada, para no saturar el servidor) o que no haga nada.
- **El importador de runbooks avisa de lo que no entiende**: al importar un script desde un fichero Markdown editado a mano, la app enumera las líneas que no ha sabido interpretar (con su número de línea) y te deja decidir si importas igualmente. Antes las descartaba en silencio y el script quedaba incompleto sin que nadie lo dijera.

### Cambiado

- **La primera conexión a un servidor ahora pide confirmar su huella**. Hasta ahora Rustty aprendía la clave del servidor en silencio y solo avisaba si *cambiaba* más adelante; eso deja pasar desapercibido a un intermediario que ya estuviera ahí en esa primera conexión. Ahora se muestra la huella y tú decides. Puedes volver al comportamiento anterior desactivando **Confirmar la huella en la primera conexión** en Preferencias → Seguridad. Los servidores que ya conocías no se ven afectados.
- **Una sola ventana de Rustty**: si la app ya está abierta y la vuelves a lanzar desde el lanzador del sistema, se te devuelve la ventana que tenías en vez de abrir una segunda. Dos ventanas sobre el mismo fichero de conexiones podían pisarse los cambios entre ellas. La línea de comandos (`rustty -c perfil`) sigue funcionando con la app abierta, igual que antes.
- **Los runbooks exportados usan etiquetas independientes del idioma** (`**Target:**`, `## Steps`, `recursive=yes`…). Antes las etiquetas del fichero estaban fijas en castellano, así que quien usa la app en francés, alemán o portugués exportaba un documento con encabezados en un idioma que no es el suyo. **Los runbooks antiguos se siguen leyendo sin cambios**: al reexportarlos se guardan con el formato nuevo. Lo que tú escribes (nombre, descripción y comandos) no se toca.
- Puesta al día de las dependencias del proyecto (Rust y JavaScript).

### Corregido

- **Un fichero de conexiones dañado ya no te deja con la lista vacía**. Si `profiles.json` no se puede leer (un corte de luz a mitad de un guardado, un disco lleno), Rustty conserva el fichero dañado a un lado, **restaura la última copia buena** y te lo dice. Antes, un fichero corrupto podía presentarte un catálogo vacío como si nada — y el siguiente guardado lo habría rematado. Lo mismo vale ahora para las credenciales y los scripts.
- **Las escrituras aguantan un corte de luz**: además del contenido, ahora se sincroniza también la carpeta, de modo que un apagón justo después de guardar no puede dejar el fichero sin nombre. Los temporales que deje un cierre brusco se limpian solos al arrancar.
- **La actualización automática de Windows podía apuntar a un instalador inexistente**: al preparar la publicación, el instalador `.msi` se renombra, y ni su firma ni el fichero que consulta el actualizador se corregían. Un equipo con Windows podía recibir un error al buscar actualizaciones. Ahora la publicación comprueba que todo lo que anuncia el actualizador existe realmente antes de hacer pública la versión.
- **La política de seguridad ya no se queda anclada a una versión antigua**: `SECURITY.md` anunciaba soporte para la línea 1.35.x cuando la app ya iba por la 1.53. La versión se propaga sola desde ahora y la publicación falla si alguien la deja desactualizada.
- **Un fallo interno ya no puede dejar una sesión colgada en silencio**: los cierres de RDP, VNC, KeePass, la bandeja del sistema y la sincronización resisten ahora el mismo tipo de error interno del que ya estaban protegidas las sesiones SSH y SFTP, en vez de matar el hilo y dejar la sesión zombi.

### Seguridad

- **Importaciones de otros clientes acotadas**: un fichero de Ásbrú o mRemoteNG manipulado podía agotar la memoria del equipo aunque ocupara pocos kilobytes, aprovechando las referencias internas del formato para expandirse desmesuradamente al abrirlo. Rustty ahora estima ese coste antes de leerlo y rechaza el fichero, además de limitar cuántas conexiones y cuántos niveles de carpetas admite un import. El límite de tamaño que ya existía no cubría este caso.
- **Publicar una versión exige pasar toda la batería de pruebas**: el proceso de release no compila, ni firma, ni publica nada hasta que lint, tipos, tests, contraste, i18n y la comprobación de que la versión etiquetada cuadra con el código han pasado.

## [1.53.0] - 2026-07-13

### Añadido

- **Los comandos locales ya no se pueden quedar colgados**: cada comando tiene un límite de tiempo (30 s por defecto, configurable o desactivable en Preferencias → Comandos) y un botón **Cancelar** en el aviso mientras se ejecuta. Al cancelarlo, o al agotarse el plazo, se detiene también todo lo que el comando hubiera lanzado por su cuenta.
- **Límite de salida capturada**: eliges cuánta salida guarda cada comando local (64 KiB a 8 MiB). Si un comando escribe sin parar, la app ya no se queda sin memoria: se queda con lo que cabe y avisa de que la salida está truncada.
- **Aviso de enlaces simbólicos**: al copiar una carpeta por SFTP, los enlaces simbólicos se omiten (como siempre), pero ahora la app te dice cuántos ha saltado, en el aviso y en el registro de actividad. Antes desaparecían en silencio y parecía que se había copiado todo.

### Cambiado

- **Las descargas nunca dejan un fichero a medias con aspecto de completo**: el fichero se baja a un temporal y solo toma su nombre definitivo cuando ha terminado bien. Si se corta la red o cancelas, no queda basura en tu carpeta: lo que ves con el nombre bueno está entero.
- **Ficheros de importación acotados**: cada importación (tema, copia de seguridad, `~/.ssh/config`, export de otro cliente…) tiene un tamaño máximo razonable y rechaza ficheros binarios con un aviso claro, en vez de intentar cargar entero un fichero enorme o equivocado y bloquear la aplicación.

### Seguridad

- **Los logs de sesión se crean privados**: en Linux y macOS solo tu usuario puede leerlos (permisos `0600`). Antes, según la configuración del sistema, podían quedar legibles para el resto de usuarios del equipo. Los logs antiguos con permisos abiertos se corrigen solos al volver a usarlos.

### Dependencias

- Actualizados `tauri` (2.11.5), `russh` (0.62), `keepass` (0.13.15) y las herramientas de desarrollo (`vite`, `vitest`, `eslint-plugin-jsdoc`).

## [1.52.0] - 2026-07-10

### Añadido

- **RDP en Windows sin doble contraseña**: la contraseña del perfil se entrega de forma segura al cliente de Escritorio remoto de Windows, que conecta directo sin volver a pedirla. Al cerrar la última sesión del host la credencial se retira; si ya tenías una guardada por tu cuenta, no se toca.
- **Vista previa de la primera sincronización**: al activar la sincronización en un equipo cuando el servidor ya tiene datos, la app muestra qué se añadiría, cambiaría o borraría y pide confirmación antes de aplicar nada.
- **Actividad de sincronización**: la pestaña Copias de seguridad registra qué hizo cada pasada (cuántos perfiles, temas o notas cambiaron y desde qué equipo). Puedes dar un nombre a cada equipo («Portátil del trabajo») para que el registro sea legible.
- **Cambiar la passphrase con un asistente**: re-cifra los datos del servidor (y, si quieres, también las copias históricas) con la nueva passphrase. Si otro equipo aún tiene la antigua, verá un aviso claro con lo que debe hacer en lugar de un error técnico.
- **Generador y medidor de passphrase**: el campo indica la fortaleza de lo que escribes y un botón genera una passphrase fuerte y pronunciable, todo en local.
- **Eliminar los datos del servidor**: botón para borrar del servidor el estado cifrado y todas las copias históricas; al desactivar la sincronización también se limpia la caché local del equipo.
- **Sincronizar al salir**: si cierras la app con cambios pendientes de subir, se hace una sincronización final rápida para que no se pierdan hasta el próximo arranque (desactivable).
- **Indicador discreto al arrancar**: un aviso pequeño en la esquina inferior muestra «Sincronizando…» y «Al día» mientras corre la sincronización de arranque (desactivable).

### Cambiado

- **Sincronización más resistente**: los microcortes de red y los errores pasajeros del servidor se reintentan solos; sin conexión, la app queda en estado «sin conexión» y reintenta en un minuto, sin llenar el centro de actividad de errores.
- **Equipos con el reloj desajustado ya no mandan**: un equipo con la hora adelantada ya no gana siempre los conflictos de sincronización, y la app avisa si tu reloj difiere mucho del servidor.
- **Registros de borrado con caducidad configurable**: lo borrado se recuerda unos días para que no «resucite» desde otro equipo; ahora eliges cuántos (90 por defecto, o «conservar siempre» si algún equipo pasa meses apagado).
- **Credencial de Google Drive mejor guardada**: el secreto de cliente de Drive pasa del archivo de configuración al almacén de claves del sistema.

### Corregido

- **Sesiones RDP en Linux que se cerraban sin explicación**: cuando el cliente RDP externo falla al arrancar (por ejemplo porque el certificado del servidor cambió desde la última conexión), ahora se muestra el motivo real con instrucciones, en vez de un simple «sesión cerrada».
- **Dos equipos estrenando la sincronización a la vez**: si ambos creaban el archivo en Google Drive en el mismo momento, cada uno podía quedarse con una copia distinta y no verse nunca; ahora se detecta, se fusionan y queda una sola.
- **Ediciones simultáneas desde dos equipos (WebDAV)**: si otro equipo subía cambios justo mientras el tuyo sincronizaba, ya no se pisan: se detecta el choque, se vuelve a fusionar y se sube el resultado combinado.
- **Compatibilidad WebDAV más amplia**: el listado de copias históricas funciona ahora con más servidores WebDAV, no solo Nextcloud/ownCloud.
- **Menos escrituras en disco**: la configuración de sincronización ya no se reescribe entera en cada pasada.

## [1.51.0] - 2026-07-10

### Añadido

- **Sincronización periódica con el intervalo que tú elijas**: nueva opción en Preferencias → Copias de seguridad para buscar cambios de otros equipos cada 1, 5, 15, 30 o 60 minutos (o nunca) mientras la app está abierta. Hasta ahora, lo que cambiabas en otro equipo solo llegaba al reiniciar la app.

### Cambiado

- **La sincronización deja de interrumpir**: si una pasada (la del arranque o una periódica) no trae ningún cambio, la interfaz no se toca — nada de redibujar la barra lateral, perder el foco o cerrar menús a mitad de trabajo. El centro de actividad solo anota las sincronizaciones con cambios reales o las lanzadas a mano.
- **Lo que cambias mientras se sincroniza ya no se pierde**: si tocas una preferencia (un favorito, un color, el tema…) justo cuando hay una sincronización en marcha, tu cambio se conserva y se sube en la siguiente pasada, en vez de revertirse en silencio.
- **Google Drive bastante más rápido**: la app recuerda la autorización y la ubicación del archivo entre operaciones; cada sincronización hace muchas menos llamadas a Google (antes pedía un permiso nuevo en cada paso).

### Corregido

- **Conectar Google Drive al segundo intento**: si cerrabas el navegador sin autorizar y volvías a pulsar «Conectar», la app no podía abrir el puerto de retorno durante 3 minutos. El intento abandonado se descarta y el nuevo funciona a la primera.
- **Aviso claro si revocas el acceso a Google Drive**: al retirar el permiso desde tu cuenta de Google, la app lo detecta, desconecta el proveedor y te pide reconectar, en vez de fallar para siempre con un error técnico.
- **Guardado más robusto de la copia en carpeta local**: el archivo de sincronización en carpeta local/NAS y la identidad del equipo se escriben de forma atómica; un corte a mitad ya no puede dejarlos corruptos.

## [1.50.0] - 2026-07-09

### Corregido

- **Scripts con una orden larga que se quedaban «en marcha» sin terminar**: si un paso lanzaba un comando que a su vez abría conexiones `ssh`/`rsync` (por ejemplo una réplica a varios servidores), el indicador de progreso se quedaba clavado en el último paso y el script no llegaba a desconectar, aunque la salida completa sí aparecía. La detección del fin de cada comando es ahora inmune a ello: el script termina y marca su resultado como debe.

### Cambiado

- **Botones de acción con el color del tema**: los botones del panel de ejecución de scripts y de los túneles (Reintentar, Exportar, Copiar, Abortar…) ya no se ven grises; toman el acento del tema activo —azul para las acciones normales, rojo para las destructivas— y se intensifican al pasar el ratón.

## [1.49.0] - 2026-07-09

### Añadido

- **Mantener la sesión SSH activa**: nueva opción para evitar que el servidor te desconecte por inactividad (por ejemplo detrás de un router con NAT). Se activa por conexión en el formulario y también con el botón derecho sobre la pestaña de la sesión, con efecto inmediato sin reconectar. Viene **desactivada por defecto**.
- **Francés y portugués completos**: la pestaña de Copias de seguridad y sincronización, el formulario de conexión, las opciones de apariencia y los textos de «hace un momento / hace 3 min» dejan de aparecer en español cuando la app está en francés o portugués. Los cinco idiomas quedan ya al 100 %, y una comprobación interna vigila que ninguno se quede atrás en el futuro.

### Cambiado

- **Más solidez frente a errores internos**: si un fallo puntual bloqueaba un «cerrojo» interno, las sesiones de terminal, ficheros y consola local podían quedarse colgadas en silencio; ahora se recuperan y siguen funcionando.
- **Menos rastro de contraseñas en memoria**: las contraseñas y la clave maestra de KeePass se borran de la memoria en cuanto dejan de usarse, en vez de quedar ahí hasta que el sistema reutilice ese espacio.

### Corregido

- **Pestañas que se quedaban «conectando» o «conectadas» para siempre**: cerrar una conexión SSH justo mientras conectaba podía dejar una sesión huérfana por detrás; y una conexión RDP, VNC, Telnet o de consola local que se cerraba en el primer instante podía dejar la pestaña marcada como conectada sin estarlo. Ambos casos quedan resueltos.
- **Avisos de los scripts traducidos**: los mensajes de validación del editor de scripts (nombre obligatorio, demasiados pasos, patrón inválido…) respetan ahora el idioma de la app en vez de salir siempre en español.
- **Limpieza de seguridad**: se retiran diez órdenes internas que ya no usaba nadie —una de ellas permitía borrar cualquier fichero sin restricción— y se refuerza el gestor de known_hosts.

## [1.48.0] - 2026-07-08

### Añadido

- **Más idiomas en los avisos**: los mensajes emergentes (túneles, conexiones, transferencias, pruebas de conexión, selección de archivos…) y el diálogo de eliminar una conexión respetan ahora el idioma elegido en los cinco idiomas de la app (español, inglés, francés, portugués y alemán), en vez de aparecer siempre en español. Una comprobación interna vigila además que ningún idioma se quede sin traducir esos mensajes.

### Cambiado

- **Permisos del sistema más ajustados**: Rustty pide ahora solo los permisos que realmente usa para abrir enlaces y carpetas. Se han retirado un permiso de «mostrar en la carpeta» que no se utilizaba y una lista de direcciones permitidas que no tenía ningún efecto.

### Corregido

- **La latencia deja de medirse en sesiones caídas**: cuando una sesión se cierra o falla, la barra inferior ya no sigue midiendo la latencia contra un host que puede estar inaccesible.
- **Menos saturación al mover mucho tráfico por un túnel**: el contador de tráfico de los túneles SSH se actualiza de forma agrupada (varias veces por segundo) en lugar de por cada fragmento, evitando sobrecargar la interfaz en transferencias grandes; al terminar muestra siempre el total exacto.

## [1.47.0] - 2026-07-07

### Añadido

- **Copiar y exportar la salida de los scripts**: cada conexión tiene ahora un botón «Copiar» que lleva al portapapeles su registro y su salida, y el pie de la ejecución incluye «Exportar .log» para guardarlo todo en un fichero. La salida y el registro también se pueden seleccionar con el ratón.
- **Ejecuciones recientes**: la sección «Scripts» guarda las últimas ejecuciones en este equipo (botón «Ejecuciones recientes»). Puedes reabrir cualquiera para ver su registro y su salida, exportarla, o borrar todo el historial. El historial se guarda con permisos privados (0600) y nunca contiene contraseñas.
- **Reintentar**: cuando una ejecución termina, aparecen «Reintentar fallidos» y «Reintentar todo», que relanzan la misma receta reutilizando el modo y las credenciales del run (solo los equipos con error, o todos).

### Corregido

- **Caracteres raros en la salida de los scripts**: la salida se limpia ahora de las secuencias de control del terminal (colores, títulos de ventana, el modo «bracketed paste» que se veía como `[?2004h`) y de las barras de progreso redibujadas, tanto en pantalla como al copiar o exportar.
- **El paso «Desconectar» ya no se adelanta al comando anterior**: si la receta envía un comando y a continuación desconecta (sin un paso de espera entre medias), ahora se espera a que el comando termine antes de cerrar la conexión, en lugar de cortarlo a mitad.
- **Al cerrar la ejecución ya terminada no se pregunta por abortar**: si todas las conexiones han acabado, cerrar la ventana no vuelve a preguntar si se quiere abortar. El aviso de «esperando la salida final» se ha reescrito para dejar claro que se está esperando a que termine el último comando.

## [1.46.0] - 2026-07-07

### Añadido

- **Registro de ejecución en los scripts**: al lanzar un script, cada conexión muestra ahora una línea de tiempo con lo que va ocurriendo —conexión establecida, cada paso con su comando, y el resultado con la duración—, además de la salida de los comandos con un contador de líneas. Antes solo se veía el estado final sin ningún detalle.

### Corregido

- **Los scripts que terminaban en un comando ya muestran su salida**: si la receta acababa con un «Enviar comando» sin un paso de espera posterior, la conexión se cerraba al instante y no se mostraba nada (el comando podía incluso no llegar a ejecutarse). Ahora se espera a que termine y se recoge su salida.
- **Al soltar un fichero en la consola local de Windows**, un nombre con caracteres especiales (`$(...)`, comillas, `%VAR%`) ya no puede ejecutar comandos al pulsar Intro.
- **El asistente de importar conexiones** ya no interpreta como HTML los nombres de protocolo de un fichero manipulado.
- **Exportar e importar copias cifradas y restaurar una copia histórica** vuelven a mostrar los diálogos de contraseña y confirmación (antes, en algunas plataformas, el botón parecía no hacer nada).
- Corregidas varias **fugas de recursos** al cerrar paneles de archivos (SFTP) y conexiones FTP/FTPS.

## [1.45.0] - 2026-07-06

### Añadido

- **Grabar scripts desde la sesión**: en la sección «Scripts», el botón «Grabar desde la sesión…» captura lo que tecleas en una conexión SSH y lo convierte en un script listo para editar. Cada comando se guarda como un paso y entre comandos se inserta automáticamente la espera del prompt.
  - **Las contraseñas nunca se graban**: cuando el servidor pide una contraseña (por ejemplo `sudo` o un `ssh` anidado), la grabadora detecta que el eco está apagado y, en lugar del texto tecleado, deja un paso «enviar contraseña» en blanco para que elijas keyring o KeePass al editar.
  - Al detener la grabación se abre el editor con los pasos capturados y la conexión de origen ya seleccionada como objetivo, para que revises y ajustes antes de guardar.

## [1.44.0] - 2026-07-05

### Añadido

- **Scripts reproducibles**: nueva sección «Scripts» (botón en la barra lateral) para crear recetas de pasos que se ejecutan contra tus conexiones SSH.
  - **Editor paso a paso**: enviar un comando, esperar el prompt o un patrón (con tiempo límite), comprobar el código de salida, enviar la contraseña guardada (keyring o KeePass, siempre por referencia), pausar y desconectar. Hasta 50 pasos por script.
  - **Ejecución sobre varios equipos a la vez**: el objetivo puede ser una conexión, una carpeta entera (con o sin subcarpetas) o una selección de conexiones; en paralelo con concurrencia configurable o en modo «canario» (primero un equipo y, si acaba bien, el resto), con parada opcional al primer error.
  - **Previsualización antes de lanzar**: se muestran los comandos que se enviarán a cada equipo, con los secretos ocultos, junto a un panel de estado por equipo (paso en curso, salida, resultado) y cancelación individual o total.
  - **Credenciales de la tirada a elegir**: por defecto las de cada conexión, o bien una credencial maestra, una entrada de KeePass o un usuario y contraseña introducidos al momento (que no se guardan en ningún sitio).
  - **Parámetros `${ask:…}`** en los comandos: al ejecutar se piden los valores en un diálogo, para reutilizar la misma receta con distintos servicios.
  - **Exportar e importar como Markdown**: cada script se puede guardar como un documento legible que sirve a la vez de runbook y de script ejecutable.
  - El fichero de scripts nunca guarda contraseñas, y la salida mostrada oculta cualquier secreto enviado.
- **Eliminar varias conexiones a la vez**: con una selección múltiple en la barra lateral, «Eliminar» borra ahora todas las seleccionadas bajo una única confirmación (antes solo borraba una).

### Corregido

- **Probar una conexión ya no congela la ventana** mientras dura la prueba; desbloquear KeePass y exportar o importar copias cifradas tampoco.
- **La conexión con Google Drive** (copias de seguridad) ya no falla de forma intermitente: la autorización sobrevive a las conexiones automáticas que abren los navegadores modernos.
- **Las descargas SFTP grandes limitan la memoria** que pueden llegar a usar cuando el servidor responde fuera de orden.
- **Un programa que conecta al proxy SOCKS de un túnel dinámico y no envía nada** ya no bloquea el terminal de esa sesión: el saludo se atiende aparte y con tiempo límite.
- **Notas de conexión**: los enlaces con parámetros (`?a=1&b=2`) ya no se rompen al mostrarse, y marcar casillas de tareas funciona bien aunque la nota contenga listas de ejemplo dentro de bloques de código.
- **La previsualización de variables** marca como ocultos (`••••`) únicamente los secretos con nombre válido, igual que hace la sustitución real al conectar.

## [1.43.0] - 2026-07-04

### Seguridad

- **Descarga de carpetas a prueba de servidores maliciosos**: al descargar una carpeta por SFTP/FTP, los nombres de fichero que envía el servidor se validan antes de escribir en disco, de modo que un servidor comprometido ya no puede colocar ficheros fuera de la carpeta de destino elegida.
- **Escrituras atómicas del fichero de claves de host conocidas** y de los datos de sincronización, copias de seguridad y capturas de pantalla de sesión: un cierre inesperado a mitad de guardado ya no puede truncarlos ni corromperlos.
- **La contraseña de conexión RDP en macOS** se codifica correctamente al abrir el cliente, evitando URLs rotas con usuarios que contienen barra, espacios u otros caracteres especiales.

### Corregido

- **Cancelar o pausar la transferencia de una carpeta** ahora surte efecto de verdad: antes la interfaz mostraba «Cancelando…» pero la transferencia seguía hasta el final.
- **Conexiones a través de saltos (jump host) con direcciones IPv6**: se admiten las formas `[dirección]:puerto` y la dirección IPv6 sin puerto, que antes se interpretaban mal.
- **Al salir por la bandeja del sistema** se cierran también los visores VNC y los clientes Telnet externos, que antes podían quedar abiertos.
- **La aplicación arranca aunque el archivo de carpetas guardadas esté dañado**: se recupera con una lista vacía en lugar de quedar bloqueada al inicio.
- **La línea de comandos (`rustty -c`)** resuelve las contraseñas que usan variables o credenciales maestras, igual que ya hacía la interfaz gráfica.

## [1.42.0] - 2026-07-03

### Seguridad

- **La contraseña de RDP ya no viaja por la línea de comandos** en Linux: se entrega al cliente (`xfreerdp`/`rdesktop`) a través de la entrada estándar, de modo que deja de ser visible para otros usuarios del equipo con herramientas como `ps`.
- **Verificación del certificado del servidor RDP**: el cliente pasa a confiar-en-el-primer-uso (recuerda el certificado y avisa si cambia) en lugar de aceptar cualquier certificado sin comprobarlo, igual que ya hacía Rustty con las claves de host SSH.
- **Limpieza de credenciales al eliminar una conexión**: al borrar un perfil (también en los borrados en lote de carpetas o workspaces) se eliminan sus contraseñas y frases de paso del almacén de credenciales del sistema, que antes quedaban huérfanas.

### Cambiado

- **Guardado a prueba de cortes** de las conexiones, las credenciales y las notas: los ficheros se escriben de forma atómica y con permisos restringidos, así que un cierre inesperado a mitad de guardado ya no puede dejar el fichero vacío o corrupto.

## [1.41.0] - 2026-07-01

### Añadido

- **Autocompletado por historial en el editor de comandos**: al escribir en el editor multilínea (`Ctrl+Shift+E`), se abre un desplegable con los comandos anteriores que encajan con lo tecleado —primero los que empiezan igual y luego los que lo contienen—. Se navega con las flechas y se acepta con `Tab` o `Intro`; `Ctrl+Espacio` lo abre a demanda y `Esc` lo cierra.
- **Densidad de interfaz «Espaciosa»**: nuevo nivel en Preferencias → Apariencia que aumenta el interlineado y el espaciado de la barra lateral, las pestañas y los diálogos para facilitar la lectura, sin cambiar el tamaño del terminal.
- **Pestañas de sesión accesibles**: las pestañas anuncian su rol y su estado de selección a los lectores de pantalla, y sus botones (SFTP, túneles y cerrar) llevan etiquetas descriptivas.

### Cambiado

- **Iconos vectoriales en el chrome**: los botones de las pestañas (SFTP, túneles y cerrar) y las tarjetas de servicio de copia de seguridad pasan de glifos y emojis a iconos SVG monocromo, coherentes en trazo y tamaño con el resto de la interfaz.

### Interno

- **Traducciones de densidad completadas** en francés y portugués, que hasta ahora recurrían al idioma de reserva en ese ajuste.

## [1.40.0] - 2026-06-30

### Añadido

- **Barra de estado compacta por prioridad**: en ventanas estrechas, la barra inferior pliega el directorio remoto, el tamaño del terminal, la latencia y el indicador `REC` tras un botón que abre un pequeño panel con esos datos, conservando siempre el estado de conexión y el host. Vuelve a expandirse sola al recuperar ancho.
- **Tiradores de redimensionado accesibles por teclado**: la barra lateral, el divisor del panel SFTP, el de sus registros y los separadores de los paneles divididos se pueden enfocar con el tabulador y ajustar con las flechas (mantén `Shift` para pasos grandes); la tecla `Inicio` restablece el tamaño, igual que el doble clic. Incluyen etiquetas para lectores de pantalla.
- **Atajo «Limpiar línea del prompt»**: nueva acción configurable en Preferencias → Atajos que vacía de un tirón la línea de edición del shell (SSH o consola local). Sin combinación por defecto para no pisar `Ctrl+U`, que usan programas como `vim` o `less`.
- **Avisos para lectores de pantalla**: las notificaciones (conexiones, transferencias y sincronización) se anuncian mediante una región `aria-live`, y los errores se comunican de inmediato.

### Corregido

- **Textos sin traducir en Preferencias → Atajos**: las acciones «Paleta de comandos» y «Modo zen / pantalla completa» mostraban su clave interna en lugar del nombre traducido. Añadidas en los cinco idiomas.

### Interno

- **Contraste de temas en integración continua**: el verificador de contraste WCAG AA de los temas se ejecuta ahora en CI en modo estricto, bloqueando cualquier regresión de legibilidad en los 12 temas base y la biblioteca precargada.

## [1.39.0] - 2026-06-29

### Añadido

- **Arrastrar ficheros a la consola local**: al soltar uno o varios ficheros o carpetas del sistema sobre una consola local, sus rutas se insertan en el prompt entrecomilladas correctamente (espacios y caracteres especiales incluidos) y separadas por espacios, listas para completar el comando. No se ejecuta nada: solo se escribe la línea para que la revises y pulses Intro.

### Corregido

- **Foco al pegar en el terminal**: tras confirmar el pegado de un texto largo, el foco vuelve automáticamente al terminal, así se puede pulsar Intro sin tener que volver a hacer clic en él.

## [1.38.0] - 2026-06-29

### Añadido

- **Bloque de accesibilidad** en Preferencias → Apariencia que agrupa los ajustes de legibilidad y movimiento.
- **Contraste de la interfaz** (Normal / Alto / Máximo): refuerza el contraste del texto, los bordes, el foco y la selección en toda la aplicación sin obligar a cambiar de tema.
- **Reducir movimiento**: desactiva animaciones, transiciones largas y efectos decorativos aunque el sistema operativo no lo anuncie. La campana visual del terminal pasa a un realce estable, sin parpadeo.
- **Foco visible reforzado**: aumenta el grosor y el contraste del anillo de foco en la navegación por teclado.
- **Contraste mínimo del terminal** (Sin ajuste / AA / AAA): adapta los colores ANSI poco legibles para que el texto alcance un contraste mínimo con su fondo.
- **Cursor del terminal más visible**: tinta de alto contraste en cualquier estilo de cursor y caret más grueso en el estilo «barra».
- **Navegación por teclado** completa en menús contextuales, barra lateral y pestañas: foco al abrir un menú, recorrido con flechas/Inicio/Fin, cierre con Tab/Escape y apertura del menú contextual con Shift+F10.

### Cambiado

- **Modo daltónico ampliado** más allá de los puntos de estado: los avisos emergentes añaden un icono por severidad y las barras de transferencia SFTP marcan el estado final con una trama distinta, además del color.
- **Foco no oculto tras scroll**: al tabular, el elemento enfocado se desplaza a la vista con un margen para no quedar pegado al borde ni medio oculto.

## [1.37.0] - 2026-06-24

### Añadido

- **Conexiones VNC**: nuevo tipo de conexión que abre el escritorio remoto en el visor VNC del sistema (TigerVNC/`vncviewer` en Linux, Pantalla compartida en macOS, visor instalado o `vnc://` en Windows). Igual que RDP, Rustty lanza el cliente externo y vigila la sesión, cerrando la pestaña cuando termina.
- **Conexiones Telnet**: nuevo tipo de conexión que lanza el cliente `telnet` del sistema dentro de un emulador de terminal. Pensado para equipos de red y dispositivos antiguos; se avisa con claridad si falta el cliente o el terminal.
- **Selector de carpeta como árbol navegable**: al elegir la carpeta de una conexión, en lugar de un desplegable plano interminable ahora hay un árbol que se despliega y se filtra por nombre, mucho más cómodo con muchas carpetas.
- **Verificación de contraste de temas** (`npm run check:contrast`): herramienta interna que comprueba el contraste WCAG AA de los temas de la interfaz.

### Cambiado

- **Divisores del terminal**: doble clic en el divisor entre paneles divididos reparte el espacio a partes iguales, igual que ya hacían la barra lateral y el panel SFTP.

### Corregido

- **Contraste de los temas empaquetados**: se ajustan los colores de texto de los temas precargados que no alcanzaban el contraste mínimo AA, para que el texto se lea con claridad sobre su fondo.

## [1.36.0] - 2026-06-23

### Añadido

- **Pestaña «Seguridad» en Preferencias**: una sección dedicada que reúne las opciones sensibles bajo un principio claro: Rustty nunca bloquea una acción, siempre ofrece opciones y deja que tú elijas. Incluye el nuevo ajuste de pegado de contraseña con broadcast y recoge, ya existentes, la confirmación de pegados peligrosos, el guardado de pantalla para restaurar, la gestión de `known_hosts` y la retención de logs de sesión.
- **Renombrar con F2**: pulsa F2 para renombrar el archivo seleccionado en el panel SFTP, o la conexión seleccionada en la barra lateral. El renombrado de conexión también está disponible desde su menú contextual.

### Cambiado

- **Pegado de contraseña con broadcast activo**: al pegar la contraseña (Ctrl+P) con el modo broadcast replicando la entrada en varias panes, ya no se impide la acción. Una preferencia decide el comportamiento: difundir a todas las panes (por defecto), pegar solo en la pane activa o preguntar en cada pegado.
- **Selección con doble clic en el terminal**: ahora corta en los separadores de campo habituales (`:` `@` `/` `=` `.` `|`) para aislar trozos en salidas densas como las de `grep` o los logs. Los guiones siguen unidos (SHAs, kebab-case).

### Corregido

- Los diálogos de renombrar y eliminar carpeta mostraban la clave de traducción en crudo (`sidebar.rename_folder`…) por un prefijo i18n incorrecto.

## [1.35.0] - 2026-06-23

### Seguridad

- **Política de seguridad de contenido (CSP) explícita**: la ventana de la aplicación restringe ahora de forma estricta qué recursos puede cargar y a qué destinos puede conectarse, permitiendo solo lo imprescindible. Es un refuerzo interno frente a contenido no confiable, sin cambios visibles en el uso.
- **Escritura de archivos más robusta**: las exportaciones y los archivos temporales se escriben de forma atómica y no pueden seguir un enlace simbólico preparado, evitando archivos a medias o sobrescrituras inesperadas. Los nombres de los temporales se sanean para que no puedan salirse de su carpeta.

## [1.34.0] - 2026-06-20

### Cambiado

- **Mantenimiento de dependencias**: el importador de Ásbrú deja de usar `serde_yaml` (archivado) y pasa a `serde_yaml_ng`, su continuación mantenida con el mismo formato YAML. Sin cambios de uso.
- **Calidad del código reforzada**: se incorporan comprobación de tipos del frontend (`// @ts-check` + JSDoc, `npm run typecheck`), un linter (`eslint`, `npm run lint`) y un paso `clippy::pedantic` informativo en la integración continua. Cambios internos, sin efecto visible en la app.

### Corregido

- **Sitio web — instrucciones de instalación**: la sección de instalación de la portada y la página de descargas ya ofrecen **winget** en Windows y el **instalador automático** (`install.sh`) en macOS, además de Linux. La documentación de instalación se actualiza en consecuencia.

## [1.33.0] - 2026-06-18

### Añadido

- **Carpeta inicial de la consola local configurable**: nueva opción en **Preferencias → Terminal** para elegir en qué carpeta se abren las consolas locales nuevas. Vacío sigue usando tu carpeta personal; si la ruta indicada no existe, se usa la carpeta personal como respaldo.

### Seguridad

- **Blindaje del seguimiento de carpeta (OSC 7)**: cuando el panel SFTP sigue al terminal, los cambios de carpeta que llegan **durante la salida de un comando** se ignoran. Así, mostrar un fichero manipulado (p. ej. `cat` de contenido no confiable) ya no puede redirigir de forma silenciosa el panel de archivos a una ruta arbitraria; solo se aceptan los cambios en la zona del prompt.

## [1.32.0] - 2026-06-18

### Cambiado

- **Terminal más fluido con salidas enormes**: el caudal de datos del terminal (sesiones SSH y consola local) viaja ahora por un **canal binario** en lugar de serializarse como texto JSON. Un `cat` de un log grande, `journalctl -f` o cualquier salida sostenida consumen bastante menos CPU y memoria en la interfaz. El resto del protocolo (estado de conexión, errores, registro) no cambia.
- **Consola local más capaz**: en Windows se prioriza PowerShell moderno (`pwsh`) → Windows PowerShell → `cmd`; en todos los sistemas se anuncia color verdadero (`COLORTERM=truecolor`) y se fija un locale UTF-8 cuando el entorno no define ninguno, para que `readline` y las TUIs no caigan a ASCII.

### Corregido

- **Escritura con IME (chino/japonés/coreano y teclas muertas)**: ya no se duplica el Enter ni se corta la composición mientras se escribe con un método de entrada activo.
- **Consolas locales huérfanas**: si la apertura del PTY falla a medias se mata el proceso del shell, y al terminar el shell su sesión se retira del registro interno en vez de quedar acumulada.

## [1.31.0] - 2026-06-17

### Añadido

- **SFTP: progreso por archivo al transferir carpetas** (estilo FileZilla): al subir o descargar una carpeta con subcarpetas, la transferencia ya no muestra solo un progreso global. Ahora la fila indica **qué archivo o subcarpeta se está transfiriendo** en cada momento y un contador «(3/20)», con barra, velocidad y tiempo restante calculados sobre el total de la carpeta.

### Cambiado

- **Menús contextuales reordenados por uso**: el menú de clic derecho sobre una conexión se agrupa por bloques (conectar · editar y organizar · red y avanzado · orden · eliminar) y «Conectar con cambios…» queda junto al resto de acciones de conexión. En el menú de pestaña, las acciones rápidas (renombrar, anclar, duplicar) suben al principio y las de cierre se agrupan al final.

## [1.30.0] - 2026-06-17

### Añadido

- **Registro de diagnóstico técnico**: la aplicación escribe ahora un log de actividad propia (`rustty.log`) en el directorio de logs del sistema, con rotación acotada para que no crezca sin límite. Nivel de detalle mayor en las versiones de desarrollo y más conciso en las publicadas. **No** registra el contenido del terminal ni contraseñas; está pensado para diagnóstico.

### Cambiado

- **Mantenimiento de dependencias**: actualización de las librerías de Rust y de Node a sus últimas versiones compatibles.
- **Contrato interno de eventos unificado**: los nombres de los eventos entre el backend y la interfaz se centralizan en un único punto, reduciendo el riesgo de errores al evolucionar el código. Sin cambios visibles de uso.
- **Tests automáticos**: se incorpora una primera batería de pruebas (vitest) sobre módulos internos de la interfaz.

### Corregido

- El escape `$${...}` en snippets y comandos perdía un carácter `$`: ahora produce correctamente el literal `${...}` sin sustituir la variable.

## [1.29.0] - 2026-06-16

### Añadido

- **Biblioteca de snippets**: catálogo de comandos remotos con nombre, grupo y descripción en **Preferencias → Comandos**, insertables en el terminal activo. Cada snippet admite sustituciones `${host}`, `${user}`, `${port}`, `${var:nombre}` y `${ask:Etiqueta}` (las preguntas se piden al insertar), una opción **«Enviar Enter al final»** para ejecutarlo y otra de **confirmación** previa. Se sincronizan junto al resto de ajustes.
- **Comandos locales**: catálogo de acciones que se ejecutan en tu equipo — **ejecutar un comando** (con el shell del sistema), **abrir una URL** o **abrir un archivo o carpeta**— con confirmación opcional y las mismas sustituciones que los snippets. No se sincronizan, porque suelen depender de rutas locales.
- **Paleta de comandos global** (`Ctrl+Shift+P`): buscador difuso sobre perfiles (conectar), snippets (insertar), comandos locales (ejecutar) y acciones de la app (nueva conexión, nueva desde plantilla, consola local, preferencias). Navegación con flechas, `Enter` ejecuta y `Esc` cierra.
- **Plantillas de perfil**: al crear una conexión, un selector **«Plantilla»** rellena el formulario con valores por defecto (Linux SSH, SSH con clave, SSH con bastión, SSH heredado, RDP Windows, FTPS). Además puedes **marcar tus propios perfiles como plantilla** desde el menú contextual para reutilizarlos como base de nuevas conexiones.

## [1.28.1] - 2026-06-15

### Corregido

- **Salida masiva en terminal**: comandos muy verbosos como `cat` sobre logs de más de 1 MB ya no bloquean la interfaz. El terminal pasa a renderizarse por GPU (WebGL, con vuelta automática al modo DOM si no está disponible) y la salida SSH y de consola local se encola por sesión para drenarse hacia xterm en lotes acotados mediante su callback de escritura. La memoria pendiente está limitada: ante una ráfaga extrema se descarta lo más antiguo (avisándolo en pantalla) en lugar de dejar la WebView colgada. La consola local lee además en bloques mayores para emitir menos eventos hacia el frontend.
- **Nombres con «/» en el panel de ficheros**: crear o renombrar una carpeta o un archivo con «/» en el nombre (p. ej. `HOLA / MUNDO`) ya no genera por error una jerarquía de subcarpetas. El nombre se valida como un único componente y se avisa al usuario para que lo corrija.

## [1.28.0] - 2026-06-15

### Añadido

- **Selección granular de algoritmos legacy**: al activar **«Permitir cifrados / kex / MAC antiguos»** en las opciones avanzadas de un perfil SSH, se despliega una lista con casillas, agrupadas por categoría (**Cifrados**, **Intercambio de claves (KEX)**, **MAC** y **Claves de host**), para elegir exactamente qué algoritmos ofrecer en la negociación. El catálogo lo expone el backend (fuente única de verdad), de modo que lo que se muestra es lo que se negocia. Se añade además **`3des-cbc`** para servidores muy antiguos.

### Corregido

- **Conexión con servidores que solo aceptan MAC antiguas** (`hmac-sha1`): la opción legacy volvía a no ofrecer ningún MAC antiguo porque `russh` 0.61 dejó de incluir `hmac-sha1` en sus algoritmos por defecto. Ahora se ofrecen explícitamente `hmac-sha1` y `hmac-sha1-etm`, resolviendo el error *«No common Mac algorithm»*.
- **Doble clic en una conexión ya abierta**: ahora abre siempre una sesión nueva, en lugar de limitarse a activar la pestaña existente.
- **Hueco entre el terminal y la barra de estado** con la ventana sin maximizar: el terminal se alinea al fondo, de modo que el sobrante de fila parcial de xterm queda arriba y la última línea queda pegada al pie.

## [1.27.1] - 2026-06-11

### Añadido

- **Arrastrar ficheros del sistema al panel SFTP remoto**: ahora se pueden arrastrar archivos o carpetas desde el explorador del sistema operativo y soltarlos sobre el panel **Remoto** del SFTP para subirlos al directorio remoto actual. Soltarlos sobre el panel es el gesto explícito; si se sueltan fuera de un panel remoto conectado no ocurre nada. Reutiliza la cola de transferencias, los conflictos y la verificación de tamaño existentes.
- **Orden manual de carpetas**: con el orden de la barra lateral en «Manual», el menú contextual de una carpeta incluye **Mover arriba** / **Mover abajo** para reordenarla entre sus carpetas hermanas. Se suma al reordenado manual de conexiones, que ya existía en el menú contextual de cada máquina. El orden se guarda por contenedor y se sincroniza.

## [1.27.0] - 2026-06-11

### Añadido

- **Historial de comandos compartido entre pestañas** (opt-in): activable en Preferencias → Terminal. Cuando está activo, los comandos tecleados en cualquier sesión SSH o consola local se acumulan en un único historial compartido por todas las pestañas y reutilizable desde el editor multilínea (Ctrl+Shift+E), donde un botón despliega los comandos recientes para insertarlos. El historial se guarda en local y **no** se sincroniza en la nube.
- **Tamaño de la interfaz ajustable** desde Preferencias → Apariencia: control para escalar el rail, la barra lateral, las pestañas y los modales sin tocar el tamaño del terminal, además de los atajos `Ctrl+Alt` con `+` / `-` / `0`.

### Corregido

- **Exportar conexiones sin contraseñas**: el botón «Sin contraseñas» del diálogo de exportación no respondía por un error de ámbito en el modal de credenciales; ahora funciona y arregla también cualquier otra acción secundaria de esos diálogos.
- **Zoom de la interfaz**: el tamaño elegido se restablecía al 100 % cada vez que se guardaban las preferencias; ahora se conserva.

### Cambiado

- **Desplazamiento más fluido**: la rueda del ratón avanza de forma proporcional a su velocidad en el terminal (mayor sensibilidad de scroll) y en la lista de conexiones de la barra lateral, donde antes el scroll nativo se sentía lento y «atrancado».

## [1.26.1] - 2026-06-10

### Cambiado

- **Mantenimiento de dependencias Rust**: fusionados los PRs de Dependabot para `keepass` 0.13.8, `suppaftp` 8.0.4, `auto-launch` 0.6.0, `uuid` 1.23.3 y `russh` 0.61.2. La actualización de `suppaftp` corrige el estado interno de la conexión de datos FTP tras comandos rechazados por el servidor, y `russh` incorpora fixes de agente SSH y soporte de claves EC SEC1 con parámetros de dominio completos.

## [1.26.0] - 2026-06-10

### Añadido

- **Duplicar sesión con cambios**: nueva acción **Conectar con cambios…** en el menú contextual del perfil y **Duplicar con cambios…** en el de la pestaña (sesiones SSH). Un mini formulario prefijado con los valores del perfil permite cambiar usuario, puerto, carpeta inicial, bastion y autenticación (contraseña puntual, clave privada o agente SSH) solo para esa sesión: el perfil guardado no se modifica y nada se persiste en el keyring. Los cambios se reaplican al reconectar y la pestaña muestra el usuario alternativo.

### Corregido

- **Panel SFTP**: al cambiar la disposición (remoto a la izquierda/derecha) en Preferencias, las flechas de los botones de subir/descargar del divisor central no se invertían y apuntaban al lado equivocado.
- **Ventanas emergentes con fondo blanco**: las confirmaciones de eliminar conexión, borrar túnel guardado, restaurar copia de seguridad e instalar o abrir una actualización usaban diálogos nativos del sistema que ignoraban el tema de la app. Ahora usan los modales tematizados propios.

### Cambiado

- **Redimensionado del terminal más eficiente**: arrastrar la sidebar, el divisor SFTP o los splits ya no dispara una tormenta de avisos de tamaño al backend; el ajuste visual sigue siendo inmediato y el aviso se agrupa y deduplica por sesión. Además, cada pane observa su propio tamaño, por lo que el terminal se reajusta correctamente en cualquier cambio de layout.

## [1.25.1] - 2026-06-08

### Corregido

- **Usuarios adicionales**: el desplegable de origen de la contraseña no dejaba elegir **Credencial maestra** (volvía solo a «Propia del perfil»). Además, el usuario y su credencial se muestran ahora en la misma línea.
- **Sincronización**: dejaba una versión restaurable nueva en cada arranque aunque no hubiera cambios; ahora solo se archiva una versión cuando cambia el contenido real (los refrescos de marca de tiempo no cuentan).
- **Sincronización al iniciar**: si cambiabas de perfil o de workspace mientras sincronizaba, al terminar ya no revierte al que estaba activo al arrancar.

### Cambiado

- **Iconos de los menús contextuales** unificados a SVG, en lugar de la mezcla de emojis y glifos que se renderizaba distinto según el sistema operativo.

## [1.25.0] - 2026-06-08

### Añadido

- **Varios usuarios por conexión**: el formulario de conexión permite añadir identidades adicionales con el botón «Añadir otro usuario», cada una con su propia autenticación (contraseña, credencial maestra, clave SSH o agente). Al conectar se usa la principal; con clic derecho aparece **Conectar con otro usuario** para elegir una identidad alternativa. La sesión recuerda con qué usuario se conectó, de modo que **Ctrl+P** (pegar contraseña) pega la contraseña de ese usuario. Disponible en SSH, RDP y SFTP/FTP.
- **Conectar y restaurar pantalla anterior**: clic derecho sobre una conexión ofrece reconectar repintando lo que se vio en la última sesión (restauración **visual** del scrollback, no del proceso remoto). La captura se guarda en disco por perfil y puede desactivarse en **Preferencias → Terminal → Guardar pantalla para restaurar**. No se sincroniza.

## [1.24.1] - 2026-06-05

### Añadido

- **Actualización automática también en Linux (AppImage)**: las instalaciones AppImage ya pueden descargarse e instalar la nueva versión desde dentro de la app, igual que en Windows y macOS. El resto de formatos de Linux (deb/rpm/Flatpak/Arch) siguen actualizándose por el gestor de paquetes y muestran el aviso con la página de descargas.

## [1.24.0] - 2026-06-05

### Añadido

- **Actualización automática (Windows y macOS)**: Rustty puede descargar e instalar la nueva versión y reiniciarse desde dentro de la app, sin volver a ejecutar el instalador. Disponible en **Preferencias → Acerca de → Comprobar actualizaciones** (y al iniciar, si está activado). En Linux se mantiene el aviso que abre la página de descargas.

### Cambiado

- **Actualizar en Windows**: el instalador **`.msi`** queda recomendado para actualizar (hace la actualización in-place); el `.exe` (NSIS) sigue mostrando la página "Already Installed", donde "Uninstall before installing" es la opción segura y conserva tus datos. Documentado en la guía de instalación.
- Dependencias del importador de Ásbrú actualizadas (`md-5` 0.11, `blowfish` 0.10) con la migración del cifrado Blowfish-CBC a la API cipher 0.5.

## [1.23.1] - 2026-06-05

### Corregido

- **Sincronización en equipos recién instalados**: una instalación nueva marcaba su bundle de preferencias con la fecha actual al inicializarse, de modo que en el primer sync podía **ganar el merge** (last-write-wins) frente al remoto y **descartar los workspaces, carpetas y favoritos** sincronizados — e incluso pisarlos en el almacenamiento remoto. Los perfiles sí bajaban, pero quedaban colgando de "default". Ahora un equipo nuevo nunca gana ese merge en el primer sync y adopta correctamente la configuración remota.
- **Red de seguridad de workspaces**: si un perfil referencia un workspace que no existe en la lista local (p. ej. tras un sync incompleto), se reconstruye una entrada de respaldo para que la conexión no quede colgando de "default".

## [1.23.0] - 2026-06-04

### Añadido

- **Notas Markdown por conexión (runbooks)**: clic derecho sobre una conexión → "Añadir/Editar nota" abre un editor Markdown con previsualización en vivo, toolbar, título y tags. Cada nota se guarda como un archivo `.md` autocontenido (con frontmatter) en `notes/<id>.md`, se sincroniza (opt-in **Notas**, activo por defecto) y resuelve variables `${host}/${user}/…` en el preview. Las conexiones con nota muestran un badge `📝`, la búsqueda de la barra lateral indexa título/tags/contenido, y cada sesión SSH/SFTP tiene un **panel runbook** lateral con la nota renderizada y casillas de tarea interactivas que se guardan en el `.md`. Atajo `Ctrl+Shift+N`.

## [1.22.0] - 2026-06-04

### Añadido

- **Iniciar Rustty con el sistema**: nueva pestaña **Preferencias → Sistema** con las opciones "Iniciar Rustty con el sistema" y "Arrancar minimizado" (opt-in, desactivadas por defecto). Con "minimizado" la app arranca en la bandeja sin abrir la ventana, ideal para el quick launcher.
- **Editor multilínea de comandos** (`Ctrl+Shift+E`): hoja flotante para redactar comandos largos y enviarlos a la sesión activa (SSH o consola local). Guarda un borrador por perfil y lo restaura al reabrir. `Ctrl+Enter` inserta, `Esc` cierra conservando el borrador.
- **Sesión privada / efímera**: acción "Abrir en privado" en el menú contextual de un perfil. La sesión no deja rastro: no se guarda en recientes, no registra detalle en el centro de actividad, no guarda borrador y desactiva la grabación de sesión. La pestaña muestra un distintivo de sesión privada.
- **Aviso de proceso activo al cerrar una consola local**: si la consola está ejecutando un proceso (p. ej. `vim`, `top`, una compilación), Rustty pide confirmación antes de cerrar la pestaña; una consola inactiva se cierra sin preguntar.

### Cambiado

- **Preferencias → Estética** se integra dentro de **Preferencias → FTP/SFTP**: la opción "Disposición del panel SFTP" deja de tener pestaña propia.
- **`Ctrl+P` (pegar contraseña) endurecido**: solo se envía a una sesión SSH realmente conectada y queda bloqueado mientras el broadcast está activo, para no difundir el secreto a varias sesiones.
- **Zoom del terminal con `Ctrl+rueda` / `Ctrl±`**: ahora muestra un indicador con el tamaño en píxeles y el porcentaje respecto al tamaño por defecto, que se resalta al volver al 100 %.

### Corregido

- **Importar datos de otros programas**: el desplegable de origen no mostraba la opción de **Ásbrú Connection Manager** porque la lista quedaba oculta tras el modal; ahora se ve correctamente.
- **Abrir carpeta de logs de sesión**: corregido el error "Not allowed to open path" al pulsar "Abrir carpeta" en Preferencias → Copias de seguridad.

## [1.21.0] - 2026-06-03

### Añadido

- **Importador de Ásbrú Connection Manager**: el asistente de importación admite ahora ficheros `.yml` de **Ásbrú** además de los `.xml` de mRemoteNG. Reconstruye el árbol de carpetas, importa las conexiones SSH/RDP y, de forma opcional, descifra las contraseñas guardadas (Blowfish + KDF de OpenSSL, sin necesidad de introducir contraseña maestra). El parseo del YAML y el descifrado se hacen en el backend.
- **Barra de progreso en el importador**: al volcar las conexiones, el asistente muestra un porcentaje dinámico y un contador («N de M conexiones importadas»), útil sobre todo con catálogos grandes.

### Cambiado

- El botón de importación de terceros se reorganiza en su propia sección de **Preferencias → Copias de seguridad** y pasa a llamarse **Importar datos de otros programas…**, que abre el asistente con el selector de origen (mRemoteNG / Ásbrú).

### Corregido

- Los controles de ventana (minimizar / maximizar / cerrar) y el botón de pestañas desbordadas ya no se desplazan al abrir muchas pestañas: ahora solo la tira de pestañas hace scroll horizontal y los controles quedan fijos a la derecha.

## [1.20.0] - 2026-06-03

### Añadido

- **Importador desde mRemoteNG**: nuevo asistente por pasos en **Preferencias → Copias de seguridad → Importar desde mRemoteNG…** que lee un export `.xml`, reconstruye el árbol de carpetas y crea las conexiones (SSH y RDP) en un perfil-contenedor nuevo. Permite elegir qué importar (por protocolo y por nodo) y, opcionalmente, descifrar e importar las contraseñas guardadas con la contraseña maestra de mRemoteNG. Todo el proceso es local.
- **Transferencias SFTP simultáneas configurables**: nueva opción en **Preferencias → FTP/SFTP** para fijar el número de peticiones SFTP en paralelo por transferencia (por defecto 4, rango 1–64). Bajarla evita el error `Handle limit reached` en servidores con SFTP restringido como el Storage Box de Hetzner; subirla exprime más velocidad en redes con latencia alta.

### Cambiado

- **Buscador del panel SFTP plegable**: la caja de búsqueda de cada lado deja de estar siempre visible. Ahora se abre con un botón de lupa (icono SVG) en la toolbar y se pliega al volver a pulsarlo o con `Esc`.

## [1.19.2] - 2026-06-03

### Cambiado

- Se revierte el logotipo SVG del dashboard introducido en 1.18.0 (no se parecía a un cangrejo) y se vuelve al emoji 🦀.

## [1.19.1] - 2026-06-03

### Corregido

- Al crear o editar una conexión, pulsar **Intro** ahora **guarda** sin conectar (antes guardaba y conectaba). «Guardar y conectar» sigue disponible como botón explícito.

## [1.19.0] - 2026-06-03

### Añadido

- Las **variables de texto** (`${var:nombre}`) y las variables de entorno (`${env:VAR}`) se resuelven ahora también en los campos **host**, **usuario** y **bastion** de un perfil al conectar (además de en la contraseña). Permite, por ejemplo, completar un host con `servidor.${var:dominio}`.

### Cambiado

- **Rediseño de Preferencias → Credenciales**: cada fila muestra el nombre, el tipo y la descripción en una línea, con «Editar» y «Eliminar» siempre dentro del recuadro; la variable (`${master:…}` / `${var:…}`) ocupa su propia línea, se ve completa y **se copia al portapapeles al pulsarla**.
- La sección de credenciales se simplifica a **Maestras** y **Variables**; se retira la categoría «Secretos» de la interfaz.

## [1.18.0] - 2026-06-03

### Añadido

- **Conexiones fijadas en el dashboard**: los *tiles* anclados muestran ahora la franja de color de la carpeta del perfil y, en perfiles SSH, un botón secundario para abrir directamente el panel SFTP.
- **Preferencias → FTP/SFTP**: nueva sección que agrupa las opciones de transferencia de ficheros (política de conflictos y verificación de tamaño), antes repartidas en la pestaña Terminal.
- **Preferencias → Estética**: nueva sección para ajustar la disposición del panel de ficheros, con la opción de mostrar el panel **remoto a la izquierda o a la derecha**.

### Cambiado

- **Panel SFTP**: el botón de cerrar se ha movido a una cabecera superior que engloba los paneles local y remoto, en lugar de ir junto a «nueva carpeta» y «nuevo archivo» (donde se confundía con un botón de eliminar). Es neutro y solo se resalta en rojo al pasar el ratón.
- Los botones de **nueva carpeta** y **nuevo archivo** del panel SFTP usan ahora iconos propios (carpeta con «+» y documento con «+») en lugar de glifos.
- El logotipo del dashboard de bienvenida es ahora un **SVG propio** (un cangrejo monocromo que sigue el color del tema) en vez de un emoji.

## [1.17.2] - 2026-06-03

### Corregido

- En la búsqueda de la barra lateral, al pulsar un resultado el filtro se borraba en el primer clic y re-renderizaba la lista, lo que impedía el doble clic para conectar. Ahora, mientras interactúas con los resultados, el popover de búsqueda y el filtro se mantienen; se cierran y limpian al conectar o al hacer clic fuera de la lista.

## [1.17.1] - 2026-06-03

### Corregido

- El editor de credenciales maestras se mostraba al pie de la pantalla principal en lugar de superpuesto y centrado sobre Preferencias: a los modales de credenciales, gestor de `known_hosts` y preguntas `${ask:}` les faltaba el posicionamiento de overlay. Ahora aparecen centrados y por encima del resto de la interfaz.
- El icono de la pestaña **Credenciales** usaba un emoji a color; ahora es un glifo monocromo coherente con el resto de iconos de Preferencias (se atenúa y se resalta en azul al activarse como los demás).

## [1.17.0] - 2026-06-02

### Añadido

- **Credenciales maestras y motor de variables**: una contraseña o token reutilizable se define una sola vez en **Preferencias → Credenciales** y se referencia desde cualquier perfil como `${master:nombre}`. Al rotar su valor, todos los perfiles que la usan quedan actualizados sin tocarlos uno a uno. El valor se guarda exclusivamente en el keyring del sistema; el perfil solo guarda la referencia.
- **Origen de la contraseña por perfil**: el formulario de conexión incluye un selector «Contraseña propia / Credencial maestra / KeePass». Los perfiles KeePass existentes se migran de forma transparente.
- **Motor de sustitución `${...}`**: además de `${master:nombre}`, se resuelven variables internas (`${host}`, `${port}`, `${user}`, `${date}`…), de entorno (`${env:VAR}`), variables de texto (`${var:nombre}`), secretos (`${secret:nombre}`) y preguntas al conectar (`${ask:Etiqueta|op1|op2}`), que se piden una vez al abrir la sesión y no se persisten.
- **Editor de variables y secretos**: la sección Credenciales gestiona los tres tipos (maestras, variables de texto y secretos), con copia de la referencia y borrado seguro que avisa si algún perfil la usa.
- **Promover a credencial maestra**: acción en el menú contextual de un perfil que convierte su contraseña propia en una credencial maestra reutilizable.
- **Sincronización de credenciales**: los metadatos del catálogo viajan en la copia cifrada E2E; los valores de maestras y secretos solo si activas la opción de incluir secretos, igual que las contraseñas de perfil.

### Seguridad

- Los valores de credenciales maestras y secretos nunca se escriben en `profiles.json`, en exports sin cifrar ni en los logs de sesión; se resuelven en el backend en el momento de conectar y se redactan de forma defensiva en los mensajes de error de conexión.

## [1.16.0] - 2026-06-02

### Añadido

- **Wake On LAN en la bandeja del sistema**: submenú «Wake On LAN» que lista los perfiles con dirección MAC configurada y permite despertarlos directamente desde el tray, reutilizando el mismo flujo que el menú contextual.
- **Aviso al activar agent forwarding**: el formulario de conexión muestra una advertencia junto al toggle y pide confirmación al habilitarlo, recordando que un host comprometido podría usar tu agente SSH para saltar a otros equipos.
- **Gestor visual de `known_hosts`**: nuevo apartado en Preferencias → Copias de seguridad que lista las huellas registradas (host, puerto, algoritmo y huella SHA256) y permite eliminar entradas conflictivas con confirmación, sin tocar `~/.ssh/known_hosts` a mano.
- **Retención de logs de sesión**: bloque «Logs de sesión» en Preferencias con el número y tamaño de los registros, límites configurables por edad y tamaño, botón «Limpiar ahora», acceso rápido a la carpeta y aviso de contenido sensible.
- **Menú de overflow de pestañas**: cuando las pestañas no caben aparece un botón `⋯` que abre un buscador con todas las sesiones abiertas (nombre, host y estado), navegable por teclado; la pestaña activa se mantiene siempre visible.
- **Timeline del centro de actividad**: los eventos se agrupan por día (Hoy, Ayer, Esta semana y fechas anteriores) con cabeceras fijas, reduciendo el ruido cuando hay muchos elementos.
- **Búsqueda de ficheros en el panel SFTP**: caja de búsqueda por lado para filtrar el directorio actual y, opcionalmente, buscar de forma recursiva con cancelación y límites, independiente del autocompletado de rutas.
- **Importación ampliada de `~/.ssh/config`**: se resuelven directivas `Include`, `IdentityAgent`, keepalives (`ServerAliveInterval`) y reenvíos de puertos (`LocalForward`/`RemoteForward`/`DynamicForward`), se listan las directivas no soportadas y se muestra un resumen con los cambios (nuevos / a actualizar / sin cambios) antes de aplicar, actualizando perfiles existentes sin duplicar.

### Cambiado

- **Arranque sin parpadeo**: la ventana principal arranca oculta y se muestra tras restaurar su estado y completar el primer pintado, evitando el flash blanco/sin estilos al iniciar.
- Los toasts de transferencias, sincronización y errores se agrupan por categoría: un único toast por categoría con un contador «+N más» en lugar de una avalancha de notificaciones.

## [1.15.0] - 2026-06-02

### Añadido

- El directorio remoto de la barra inferior es ahora un **breadcrumb clicable**: pulsar un segmento lleva el panel SFTP a esa carpeta (lo abre si hace falta), el icono 📂 copia la ruta completa y `Ctrl/Cmd+clic` copia la ruta acumulada del segmento. Normaliza rutas POSIX, `~` y unidades de Windows.
- Workflow de integración continua (`ci.yml`) separado del release: valida cada pull request y push a `main` con `npm run build`, `cargo check`, `cargo test` y `cargo clippy` (de momento informativo), más comprobaciones de regresión en Windows y macOS. Cierra el hueco de los PR de dependencias que antes se fusionaban sin validación automática.

### Corregido

- El fondo del terminal usa esquinas rectas para cubrir el panel por completo: ya no asoma el color de la interfaz por las esquinas redondeadas.

### Mantenimiento

- Dependencias actualizadas: `keepass` 0.13.7, `uuid` 1.23.2, `socket2` 0.6.4, `rpassword` 7.5.4 y `vite` 8.0.16.

## [1.14.0] - 2026-06-02

### Añadido

- Acción global «Desconectar todo» como botón de emergencia en el rail y como atajo configurable: confirma con el número de sesiones y transferencias afectadas, cancela las transferencias SFTP en curso, cierra los túneles y desconecta todas las sesiones SSH, SFTP, RDP y consolas locales.
- Alias temporal de pestaña: renombrar una pestaña desde su menú contextual sin tocar el perfil. El alias vive solo en la sesión y se restablece al nombre del perfil al dejar el campo vacío.
- README en inglés (`README.en.md`) con enlaces de cambio de idioma desde y hacia el README en español.
- Política de seguridad (`SECURITY.md`) con el canal de reporte privado, las versiones soportadas y el modelo de seguridad del proyecto.
- Configuración de Dependabot (npm, Cargo y GitHub Actions) y plantillas de issues y pull request con checklist de pruebas y aviso de redacción de datos sensibles.

### Cambiado

- Los enlaces detectados en el terminal se validan antes de abrirse: solo se abren directamente los esquemas `http`, `https` y `mailto`; cualquier otro pide confirmación, evitando que la salida remota abra esquemas arbitrarios.
- El pegado en el terminal pide confirmación con previsualización cuando el texto es multilínea, muy largo o contiene caracteres de control. Es configurable de forma global y se puede desactivar por perfil.

### Corregido

- El fondo del terminal ahora cubre todo el panel: desaparecen las franjas del color de la interfaz que asomaban en los bordes y bajo la barra de estado.
- Se elimina el parpadeo de temas al arrancar: la interfaz aplica el tema guardado antes del primer pintado y se revela cuando los temas están listos.

## [1.13.0] - 2026-06-01

### Añadido

- Exportar el historial de una sesión a un fichero de texto desde el menú contextual de la pestaña. Vuelca todo el buffer del terminal (scrollback incluido) con los comandos introducidos y la salida del servidor en texto plano. La opción no aparece en sesiones RDP.
- Atajos `Ctrl/Cmd+1…9` para saltar directamente a una pestaña (el 9 va a la última). La pestaña activa se desplaza a la vista automáticamente cuando la barra de pestañas desborda en horizontal.

### Cambiado

- La traducción al alemán pasa a estar completa: antes solo cubría unas pocas secciones y el resto de la interfaz recurría al inglés.

## [1.12.5] - 2026-05-30

### Cambiado

- La carpeta raíz de cada perfil también admite un color desde su menú contextual. El tono se refleja en el árbol global, la cabecera de la sidebar y el selector de perfiles, y viaja con la sincronización de preferencias.

## [1.12.4] - 2026-05-30

### Cambiado

- Las carpetas y subcarpetas de perfiles dejan de usar el emoji del sistema. La sidebar renderiza un SVG propio de Rustty y el color elegido desde el menú contextual se aplica al icono, además de mantener la franja lateral discreta como apoyo visual. Los colores quedan aislados por workspace para que carpetas con la misma ruta no se afecten entre sí.

## [1.12.3] - 2026-05-30

### Corregido

- Los buscadores de conexiones del inicio y de la sidebar recorren ahora todos los workspaces cuando hay texto escrito. La sidebar muestra una lista plana de coincidencias globales durante la búsqueda y restaura el árbol anterior al limpiar el campo, evitando que perfiles existentes queden invisibles por la vista o el workspace activo. Preferencias → Apariencia incorpora el check "Buscar conexiones en todos los workspaces", activado por defecto, para limitar ambos buscadores al workspace activo cuando se desmarca.

## [1.12.2] - 2026-05-28

### Añadido

- Sidebar: nuevo toggle "📁 Carpetas primero" en el popover de filtros, habilitado por defecto. Las carpetas se pintan antes que las conexiones dentro de cada workspace y cada subcarpeta, manteniendo el orden interno (alfabético o manual). Persistido en `prefs.foldersFirst` y sincronizado.
- Buscador de la sidebar: `Esc` limpia el texto y la lista filtrada en el acto; un segundo `Esc` cierra el popover. Cerrar el popover de búsqueda por cualquier vía descarta el filtro para que la lista no quede "enganchada". El atajo es reasignable desde Preferencias → Atajos como `clear_sidebar_search`.
- Duplicar conexión también copia la contraseña y la passphrase guardadas en el keyring del perfil original al nuevo perfil. Antes solo se copiaban las referencias (KeePass, clave, auth_type) y había que volver a guardar el secreto a mano.

### Corregido

- Sidebar: al cerrarse una sesión SSH remotamente, la conexión deja de mostrarse en verde y con sombreado azul fuerte. Las sesiones con status `closed` ya no contribuyen al estado "abierta" ni a "pestaña activa" para fines de coloreado, así que la entrada vuelve al aspecto neutro inmediatamente.

## [1.12.1] - 2026-05-28

### Arreglado

- Bloqueo "Rustty no responde" al abrir SFTP dentro de una sesión SSH. Cada evento `sftp-log-*` reconstruía el centro de actividad completo y reescribía el historial en `localStorage`; ahora `renderActivityCenter` hace early-return si el overlay está oculto y `persistActivityHistory` tiene debounce de 250 ms para colapsar ráfagas.
- Bloqueo al escribir en el input de ruta del lado Local del panel SFTP. `local_list_dir` era síncrono y bloqueaba el hilo principal en directorios grandes (`node_modules`, `/usr/lib`); ahora corre en `spawn_blocking`.
- Autocompletado de rutas SFTP: seleccionar una entrada (clic o flecha + Enter) navega al directorio en el acto en lugar de exigir un Enter extra.
- Panel SFTP: la selección múltiple acepta también `Alt + Clic` además de `Ctrl/Cmd + Clic`.
- Hook OSC 7 (CWD): la línea de configuración ya no contamina el historial del shell remoto. En bash se borra con `history -d` aunque no haya `HISTCONTROL=ignorespace`; en zsh activa `HIST_IGNORE_SPACE` en la propia sesión SSH.

### Cambiado

- Sidebar: el sombreado azul intenso queda reservado para la conexión cuya pestaña está activa. Las demás conexiones abiertas muestran un indicador tenue (`is-open`) y los estados `connecting`, `reconnecting` y `error` se pintan en amarillo/rojo.

## [1.12.0] - 2026-05-27

### Añadido

- Panel SFTP: autocompletado de rutas en los inputs Local y Remoto. `Tab` completa al prefijo común; mientras se escribe aparece un desplegable con sugerencias navegable con flechas/`Enter`.
- Panel SFTP: botón "Nuevo archivo" en la barra de herramientas y en el menú contextual, junto a "Nueva carpeta". Nuevos comandos `sftp_create_file` y `local_create_file` (fallan si el archivo existe para no sobrescribir contenido).
- Icono de mostrar/ocultar contraseña del formulario de conexión reemplazado por un par ojo abierto / ojo tachado en SVG.

### Arreglado

- Panel SFTP: el botón ⇅ de la pestaña cierra ahora el panel aunque la sesión SSH ya no esté conectada.
- Panel SFTP: cuando la conexión SSH se cierra, el panel se cierra automáticamente en lugar de quedar huérfano.
- Panel SFTP: botón ✕ del toolbar reestilizado en rojo para que sea inmediatamente identificable como acción de cierre.

## [1.11.0] - 2026-05-27

### Añadido

- Selector avanzado de entradas KeePass: buscador con columnas (grupo · título · usuario · URL), sección de recientes persistida y filtrado por título/usuario/URL/grupo, en sustitución del `<select>` plano del formulario de conexión.
- Referencias KeePass por propiedad: el perfil puede usar `password`, `username`, `title`, `url` o `notes` de una entrada como valor; el valor se resuelve en el momento de conectar contra la base desbloqueada. Nuevo comando Tauri `keepass_get_property`.
- Formulario de conexión: el bloque Usuario/Contraseña ahora se muestra agrupado bajo el selector "Autenticación".

### Cambiado

- Actualizada la pila de dependencias Rust: `russh 0.50 → 0.61`, `russh-sftp 2 → 2.3`, `keepass 0.10 → 0.13`, `age 0.10 → 0.11`, `socket2 0.5 → 0.6`. La actualización de russh corrige el cuelgue de transferencias SFTP grandes al cruzar el límite de rekey de 1 GiB.

## [1.10.4] - 2026-05-27

### Añadido

- Zoom de la UI independiente del terminal con `Ctrl+Alt +/-/0` (`prefs.uiZoom`, escala el rail, sidebar y tab-bar sin tocar el buffer xterm).
- Toasts apilados: solo se muestran los últimos 3 y aparece un contador "+N más" que abre el centro de actividad para ver el histórico.
- Conexiones ancladas al dashboard (tiles grandes en el welcome screen, acción "Anclar / desanclar del dashboard" en el menú contextual).
- Centro de actividad agrupado por día (Hoy, Ayer, Esta semana, fecha absoluta) con headers sticky.
- Preview real de los temas en la galería: mini terminal con líneas de prompt, comando y salida pintadas con la paleta xterm del tema.
- Tarjetas de backend en Preferencias → Copias de seguridad con icono, estado y última sync relativa.
- Atajo `Ctrl+Shift+R` para reconectar la sesión activa.
- Orden de conexiones en la sidebar: alfabético (por defecto) y manual con flechas "Mover arriba / Mover abajo" en el menú contextual y persistencia por workspace + carpeta.
- Unificada la pestaña Autenticación dentro de General en el modal de conexión (tres pestañas en lugar de cuatro: General, Avanzado, Notas).
- SVG propio del logo en el footer del sitio (sustituye el emoji).

### Corregido

- Al renombrar workspace o carpeta ya no aparece el cuadro nativo "JavaScript - tauri://localhost"; se usa el modal interno temático.
- La franja blanca entre la sidebar y el terminal (scrollbar nativa de WebKit2GTK con tema claro del sistema) ahora respeta la paleta.
- El perfil activo en la sidebar se distingue con más claridad: franja izquierda más ancha con halo, fondo con más contraste y nombre en negrita.

### Cambiado

- El icono de Preferencias en el rail pasa a un engranaje claro (antes parecía un sol / toggle de tema).
- Eliminado el botón de Sincronización del rail (redundante con el dot inferior y la pestaña de Copias).
- El botón 🔍 de la sidebar abre el popover en modo compacto con solo el cuadro de búsqueda; el botón ≡ mantiene el popover completo.

## [1.10.3] - 2026-05-26

### Corregido

- Build del bundle Flatpak en CI: el manifest dejaba el `metainfo.xml` en `/app/share/metainfo/`, lo que hacía que `flatpak-builder 1.2.2` (Ubuntu 22.04) ejecutase `appstream-compose` automáticamente. Ese binario no está disponible en el sandbox `bwrap` de esa versión, así que el build fallaba. El metainfo se reincorporará cuando migremos a `org.flatpak.Builder` para Flathub-ready.

## [1.10.2] - 2026-05-26

### Añadido

- Paquete Flatpak (`Rustty-<ver>-x86_64.flatpak`) generado en CI sobre el binario ya compilado. Manifest mínimo en `packaging/flatpak/`. Pendiente de migrar a un build offline reproducible cuando se publique en Flathub.
- El botón de búsqueda de la sidebar abre el popover en modo compacto que solo muestra el campo de búsqueda; el botón ≡ sigue abriendo el popover completo con workspace y filtros.

### Cambiado

- La pestaña anclada de Inicio se compacta a su icono en cuanto hay otras pestañas abiertas y vuelve al tamaño normal al cerrar la última. Antes podía quedar un instante sin compactar al abrir la primera sesión.

### Eliminado

- El indicador global de sincronización junto a los controles de ventana (minimizar/maximizar/cerrar). El estado de sync sigue disponible en la parte inferior de la sidebar y en la pestaña Copias de seguridad.

## [1.10.1] - 2026-05-26

### Corregido

- Aviso real cuando cambia la host key del servidor: la detección anterior solo comparaba claves del mismo algoritmo, así que rotaciones de tipo `ssh-rsa` → `ssh-ed25519` se aprendían en silencio. Ahora `host_keys` mira todas las entradas del host y rechaza la conexión con un mensaje que incluye fingerprints previos y recibido.

### Cambiado

- El error de host key cambiada aparece como bloque rojo destacado en el terminal, overlay específico ("Host key cambiada") y toast persistente durante 12 s, en vez de un toast normal.
- Zoom del terminal con `Ctrl+Rueda`. Los atajos configurables (`Ctrl+=`, `Ctrl+-`, `Ctrl+0`) admiten también la variante `Ctrl+Shift+=` para que "Ctrl++" funcione en teclados US/ES sin reconfigurar.

## [1.10.0] - 2026-05-26

### Añadido

- Ligaduras tipográficas opcionales en el terminal (toggle en Preferencias → Terminal). Requiere una fuente con soporte (FiraCode, JetBrains Mono, Cascadia Code…) y se aplica a sesiones nuevas.
- Perfiles de atajos predefinidos en Preferencias → Atajos: *Por defecto*, *Vim-like* (HJKL bajo `Ctrl+Alt`) y *Tmux-like* (combinaciones `Alt+letra` inspiradas en el prefix `C-b`). Aplicar uno sobreescribe el mapa actual con confirmación previa.
- Botón de búsqueda con icono de lupa en la cabecera de la sidebar, al lado del botón ≡. Abre el popover y enfoca el buscador (equivalente a `Ctrl+K`).

### Cambiado

- Confirmaciones de borrado destructivo con varios elementos (workspace o carpeta con perfiles dentro) piden teclear el nombre exacto antes de habilitar el botón rojo. Borrados de un solo elemento siguen siendo un clic.
- Los indicadores de arrastrar y soltar de la sidebar, las pestañas y el panel SFTP comparten ahora los mismos tokens de color, grosor y opacidad.
- Dependencias `@tauri-apps/*` y `tauri` actualizadas a la última 2.x compatible.

## [1.7.1] - 2026-05-15

### Corregido

- Los temas Rustty v2 precargados vuelven a aplicar sus tokens de interfaz y terminal al seleccionarlos desde Preferencias -> Apariencia, en lugar de caer visualmente al tema oscuro por defecto.
- La vista previa del terminal respeta el tema de interfaz seleccionado en vivo cuando el terminal está configurado como "Igual que la interfaz".

## [1.7.0] - 2026-05-13

### Añadido

- Idioma alemán en Preferencias, con fallback de traducciones a inglés antes de español.
- Reglas de ejemplo para el resaltado por regex del terminal: errores, warnings, info, éxito y debug.
- Ordenación por tipo, nombre, tamaño y fecha en las listas local y remota del panel SFTP.

### Cambiado

- El botón secundario del modal de conexión pasa de "Solo guardar" a "Guardar".
- Los selectores de temas de Apariencia se muestran como desplegables buscables por nombre.
- El panel de logs SFTP usa una fila redimensionable del layout y ocupa correctamente el alto disponible.

## [1.6.0] - 2026-05-13

### Añadido

- Vista compacta opcional para listas largas de conexiones en la sidebar.
- Indicadores de actividad no leída en pestañas SSH y consolas locales.

### Cambiado

- Selector de temas más compacto y escaneable para bibliotecas amplias.
- La biblioteca ampliada de temas queda publicada desde `public/themes/bundled-themes.json`; se eliminan las copias JSON individuales versionadas en `docs/themes/bundled/`.

## [1.5.1] - 2026-05-13

### Añadido

- La documentación web incluye una página dedicada al CLI SSH con listado de perfiles, conexión interactiva, ejecución remota, `--tty`, códigos de salida y limitaciones.

## [1.5.0] - 2026-05-13

### Añadido

- La CLI SSH puede ejecutar comandos remotos sin abrir la GUI: `rustty -c <perfil> --exec "cmd"`, `rustty -c <perfil> -- cmd` o el alias breve `rustty -c <perfil> "cmd"`. También acepta `--tty` para solicitar pseudo-terminal y devuelve el código de salida remoto al proceso local.

## [1.4.0] - 2026-05-12

### Añadido

- **CLI SSH inicial**: `rustty -l` / `--list` lista conexiones SSH guardadas, `rustty -l --json` emite JSON y `rustty -c <nombre|id|ip|host>` / `--connect` abre una sesión SSH directamente en la terminal sin lanzar la interfaz gráfica.
- El CLI reutiliza los perfiles guardados, keyring, `known_hosts`, ProxyJump, keepalive, agent forwarding y la opción de algoritmos legacy configurada por perfil. Si falta un secreto en el keyring, lo pide en terminal sin eco.
- **Búsqueda global de conexiones**: `Ctrl+K` funciona desde cualquier vista, incluso dentro de una sesión abierta, enfocando la búsqueda de la sidebar.
- Menús contextuales en los paneles local/remoto del explorador SFTP para crear carpetas, subir/descargar, renombrar, eliminar, refrescar y cambiar permisos.
- Comandos backend para cambiar permisos en entradas SFTP y locales.

### Cambiado

- Los logs del panel SFTP se muestran en pestañas separadas de **Transferencias** y **Actividad**, pegadas a la parte inferior del panel y redimensionables hacia arriba con altura persistente.
- El centro global de actividad usa un icono más descriptivo y conserva su historial en `localStorage` entre reinicios.

### Corregido

- Las transferencias SFTP grandes ya no se cortan alrededor de 1 GiB: el canal SFTP aumenta el timeout de petición y evita chocar con la renegociación de claves por defecto de `russh`.

## [1.3.0] - 2026-05-10

### Cambiado

- **Pipelining SFTP**: las descargas y subidas mantienen 16 peticiones SFTP en vuelo simultáneamente con chunks de 256 KiB (el máximo del cliente `russh-sftp`). Antes el bucle era serie con buffer de 64 KiB, lo que limitaba la velocidad real a `chunk / RTT` (~5 MB/s con 12-15 ms de latencia). Ahora la transferencia satura el ancho de banda real de la conexión en lugar del producto chunk × RTT.
- El camino FTP/FTPS sube el buffer de 64 KiB a 256 KiB.

## [1.2.0] - 2026-05-10

### Añadido

- **Etapas de conexión SFTP visibles**: el backend emite `sftp-log-{sessionId}` por cada fase (`connect`, `host_key`, `auth`, `channel`, `subsystem`, `ready`) igual que ya hacía SSH. El frontend preasigna el `sessionId` antes de invocar `sftp_connect` para no perder eventos tempranos y los pinta en el panel ACTIVIDAD del SFTP.
- **Log de operaciones SFTP**: el panel registra en ACTIVIDAD las operaciones `mkdir`, renombrar, eliminar y errores de listado (Local y Remoto), además del inicio/fin de cada transferencia.
- **Confirmación al cerrar pestaña**: `Ctrl+W`, la `✕` de la pestaña y la acción "Cerrar" del menú contextual avisan si la conexión sigue viva o hay transferencias SFTP en curso. Las acciones "Cerrar todas / otras / a la derecha" preguntan una sola vez con el conteo de sesiones afectadas.

### Cambiado

- El bloque TRANSFERENCIAS / ACTIVIDAD del panel SFTP deja de empezar oculto: aparece nada más abrir el panel con placeholders ("Sin transferencias todavía", "Sin actividad todavía") y se mantiene visible mientras el panel exista. `min-height` y `max-height` ajustados para que siempre quede sitio legible aunque haya una transferencia en curso.

### Corregido

- El meta de la fila de error/cancelado usaba el tamaño total del fichero y la velocidad media calculada con ese total, dando lecturas absurdas cuando solo se habían transferido unos pocos MB. Ahora usa los bytes realmente movidos y añade en el detalle `(transferido de total)`.

## [1.1.2] - 2026-05-09

### Corregido

- Las transferencias del panel SFTP/FTP/FTPS ahora esperan las respuestas del worker en `spawn_blocking`, evitando bloquear el runtime de Tauri y permitiendo que los eventos de progreso actualicen porcentaje, velocidad y ETA durante la copia.
- La fila de transferencia se fuerza a pintarse antes de lanzar la operación larga, de modo que aparece inmediatamente en **Transferencias** aunque el servidor tarde en enviar el primer bloque.

## [1.1.1] - 2026-05-09

### Corregido

- Las operaciones del panel de ficheros SFTP/FTP/FTPS dejan de bloquear la WebView mientras esperan al backend. Las transferencias largas ya no deberían disparar el aviso del sistema de "Rustty no responde" antes de empezar a mostrar progreso.

## [1.1.0] - 2026-05-09

### Añadido

- **Perfiles FTP y FTPS**: el formulario de conexión permite crear perfiles `ftp` y `ftps`, con contraseña/KeePass/keyring, puerto 21 por defecto y apertura directa del explorador de ficheros local/remoto.
- **Backend de transferencia unificado**: el gestor de ficheros abstrae SFTP, FTP y FTPS tras un `trait FileTransfer`. FTP plano y FTPS explícito usan `suppaftp`; FTPS se cifra con `rustls` y raíces `webpki-roots`.
- **Biblioteca ampliada de temas Rustty v2**: 221 temas precargados aparecen directamente en Preferencias -> Apariencia y se publican en `public/themes/bundled-themes.json`.

### Cambiado

- El panel SFTP pasa a ser el panel común de ficheros para SFTP/FTP/FTPS, reutilizando árbol local/remoto, drag & drop, cola de transferencias, conflictos, progreso y logs.
- La documentación de arquitectura, memoria y temas refleja los nuevos backends de transferencia y la biblioteca de temas incluida.

## [1.0.2] - 2026-05-08

### Corregido

- Rustty deja de inyectar el hook OSC 7 al abrir una sesión SSH. El seguimiento de `cwd` remoto queda desactivado por defecto y solo se activa al pulsar **CWD** en el panel SFTP, evitando que shells restringidos o CLIs remotas impriman el comando de integración como `Command not found`.

## [1.0.1] - 2026-05-08

### Añadido

- **Test de conexión desde el modal**: el formulario de crear/editar conexión incorpora el botón **Probar**, que valida SSH sin guardar el perfil y reutiliza las mismas etapas de diagnóstico (`resolución`, `host key`, `autenticación`, `SFTP`). En RDP comprueba la conectividad TCP/latencia al puerto configurado.
- **Centro de actividad global**: nuevo acceso **☷** en el rail con eventos de conexiones, SFTP, sincronización, toasts y comprobación de actualizaciones. Incluye filtros, limpieza y acciones contextuales como ver logs o reintentar.

### Cambiado

- El diagnóstico de conexión deja de aparecer como una píldora flotante en la parte superior del terminal. Ahora vive en la barra de estado inferior: el punto verde/rojo y el mensaje de la derecha abren el detalle del log.
- La sincronización de arranque pasa a ser idempotente: si el estado lógico local/remoto coincide, no reescribe el blob cifrado ni crea snapshot histórico.

### Corregido

- La barra lateral recuerda entre reinicios qué carpetas/workspaces estaban abiertos, en lugar de arrancar siempre con todo el árbol cerrado.
- La construcción del estado de sincronización deja de fabricar cambios usando timestamps del momento de arranque cuando no existen marcas reales.

## [1.0.0] - 2026-05-08

### Añadido

- **Versión estable 1.0.0**: primer corte estable del cliente con SSH/SFTP/RDP, sincronización E2E, workspaces, favoritos, túneles, temas, atajos y paquetes multiplataforma.
- **Logs visibles de conexión**: cada sesión SSH muestra etapas y errores (`resolución`, `conexión TCP`, `host key`, `autenticación`, `shell`) sin depender de la consola de desarrollo.
- **Bandeja del sistema / quick launcher**: icono de tray con favoritos, recientes, workspaces, consola local y acciones para abrir/ocultar la ventana.

### Cambiado

- El frontend preasigna el `session_id` antes de conectar por SSH para registrar listeners de diagnóstico desde el primer evento emitido por el backend.
- Las builds Linux incorporan dependencias DBus necesarias para el backend persistente de Secret Service usado por el keyring.

### Corregido

- En Linux, las passphrases y secretos de sincronización del keyring pasan a guardarse de forma persistente mediante Secret Service. Las entradas antiguas disponibles solo en la sesión se migran automáticamente al leerlas.

## [0.6.3] - 2026-05-07

### Añadido

- El panel SFTP de una conexión SSH ahora se puede redimensionar desde un tirador superior, recuerda su altura y permite volver al tamaño por defecto con doble clic.
- El lanzador RDP en Windows es más robusto: busca `mstsc.exe` en rutas del sistema, valida salidas tempranas y añade fallbacks mediante `cmd start /WAIT` y URL `rdp://`.

### Cambiado

- La autosincronización tras cambios locales espera ahora 1 minuto antes de arrancar, para evitar competir con reorganizaciones largas de perfiles y carpetas.
- `sync-version` deja de tocar el README; `package.json` sigue siendo la fuente única y la web resuelve la última versión desde GitHub.

### Corregido

- Al terminar una sincronización ya no se repliega el árbol de carpetas que el usuario tenía abierto en la sidebar.
- La sincronización deja de aplicar estado local de navegación de otro equipo como workspace activo o modo de vista de la sidebar.

## [0.6.2] - 2026-05-06

### Añadido

- Selección múltiple de conexiones en la sidebar con Ctrl/Cmd y rangos con Shift, con movimiento en lote mediante drag and drop.

### Cambiado

- La autosincronización agrupa cambios durante 5 segundos antes de arrancar, evitando sincronizaciones intermedias al renombrar, mover o borrar varias carpetas seguidas.
- Los exports de conexiones incluyen `foldersByWorkspace` para conservar la pertenencia de carpetas al importar.

### Corregido

- Las acciones de carpeta preservan el workspace real del nodo seleccionado y solo modifican perfiles/conexiones de ese workspace.
- Crear, renombrar, mover, borrar, importar y exportar carpetas evita mezclar subcarpetas con el mismo nombre en otros perfiles/workspaces.

## [0.6.1] - 2026-05-06

### Corregido

- Al editar una conexión, Rustty recupera del keyring la contraseña o passphrase guardada y rellena el campo correspondiente, de modo que el botón de ver contraseña muestra el valor almacenado.

## [0.6.0] - 2026-05-06

### Añadido

- **Sincronización opcional de contraseñas guardadas**: la pestaña **Copias de seguridad** permite incluir contraseñas y passphrases del keyring en el `SyncState`. Viajan como items `secret:*` dentro del blob cifrado E2E con `age` y se restauran en el keyring local de otros equipos.
- **Exports con secretos bajo confirmación**: los exports JSON de conexiones, carpetas y workspaces preguntan antes de incluir contraseñas/passphrases. Al importar un JSON con `secrets`, Rustty pregunta si debe guardarlos en el keyring local.
- **Backups cifrados con secretos opcionales**: el export `.rustty-sync.bin` también pregunta si debe incluir credenciales guardadas.
- **Wake On LAN parcial por perfil**: campos MAC/broadcast/puerto, acción "Despertar equipo" desde el menú contextual y toasts con conectar/reintentar.
- **Validación de KeePass en el formulario**: el selector avisa si la base está bloqueada, si la entrada existe, qué usuario/título se usará y si contiene contraseña usable.

### Cambiado

- El formulario de conexión coloca **usuario y contraseña juntos** para reducir saltos visuales al crear perfiles SSH/RDP.
- Los checks de guardar contraseña/passphrase quedan marcados por defecto; el usuario puede desmarcarlos en cada caso.
- Los toasts de error genéricos incluyen la acción **Copiar error**; los casos específicos conservan acciones como "Ver log", "Reintentar" o "Conectar".
- SFTP gana cola visible, políticas de conflictos, logs de actividad, drag & drop local/remoto y verificación opcional de tamaño al terminar.
- Los atajos incorporan import/export, selección de pane, limpiar terminal y acciones configurables para abrir/cerrar SFTP, seguir CWD y alternar sudo.

## [0.4.5] - 2026-05-06

### Añadido

- **Túneles SSH globales**: nuevo acceso rápido `⇄` en el rail para crear, arrancar, detener y borrar túneles guardados sin tener que abrir primero el panel de túneles de una pestaña concreta. Si ya existe una sesión SSH activa del perfil, se reutiliza; si no, Rustty abre la conexión y arranca el túnel tras conectar.
- **Sincronización visual sidebar ↔ pestaña activa**: al cambiar de pestaña, la barra lateral selecciona automáticamente la conexión asociada, abre su carpeta y cambia al workspace correspondiente cuando hace falta.

### Cambiado

- **Acciones SFTP integradas con el tema**: crear carpeta, renombrar y borrar usan ahora el modal propio de Rustty en lugar de `prompt`/`confirm` nativos.
- **RDP en "Guardar y conectar"**: las conexiones RDP usan el flujo RDP real y reutilizan la contraseña escrita en el formulario aunque no se guarde en el keyring.

### Corregido

- **RDP externo**: en Windows se elimina el fichero `.rdp` temporal al cerrar o fallar la sesión, y en Linux el fallback `rdesktop` usa ahora argumentos compatibles con `rdesktop` en vez de opciones de FreeRDP.

## [0.4.2] – 2026-05-05

### Corregido

- **Credenciales bajo demanda**: los diálogos de contraseña y passphrase para SSH, RDP y SFTP usan ahora un modal propio integrado con el tema, eliminando el emergente nativo con título `JavaScript - tauri://localhost`.
- **Barra de estado de sesión**: al cerrar una pestaña se limpian el destino, la latencia y el indicador de estado si no queda una sesión SSH activa.

## [0.4.1] – 2026-05-05

### Corregido

- **Cierre de ventana en controles CSD**: el botón de cerrar ya no puede quedarse bloqueado esperando al guardado del estado de ventana. Ahora usa un timeout corto y un cierre backend de respaldo que limpia sesiones SSH, SFTP, shell local y RDP antes de salir.

## [0.4.0] – 2026-05-05

### Añadido

- **Túneles SSH con redirección de puertos** sobre sesiones activas: locales (`-L`), remotos (`-R`) y dinámicos / SOCKS (`-D`). Incluye panel por sesión con estado, tráfico y cierre individual, botón `⇄` en pestañas SSH, acción contextual "Nuevo túnel…" en perfiles, persistencia por perfil y autoconexión opcional.
- **Formato de temas v2**: los temas personalizados usan `formatVersion: 2` con tokens separados para UI y terminal. Se añadió exportación de plantilla desde Preferencias → Apariencia y documentación en `web/docs/Temas.md`.
- **Botón de ver / ocultar contraseña** en el modal de crear o editar conexión.
- **Portapapeles nativo de Tauri** para copiar/pegar texto del terminal, evitando limitaciones del WebView al pegar con clic derecho contenido copiado fuera de Rustty.

### Cambiado

- El modal de conexión ahora es **redimensionable** y recuerda su tamaño, pensado para rutas KeePass largas o formularios con muchas opciones.
- Los temas personalizados antiguos se sustituyen por el formato v2 sin capa de compatibilidad.

### Corregido

- **Restauración de tamaño y posición de ventana** al arrancar: el estado guardado por `tauri-plugin-window-state` se aplica explícitamente al abrir la ventana principal.
- **Pegar con botón derecho** funciona también con texto copiado desde fuera de Rustty.

## [0.3.0] – 2026-05-03

### Añadido

- **Barra lateral vertical de iconos** (`#rail`): franja izquierda fija de 44 px con dos secciones — arriba 📁 Perfiles, ★ Favoritos, ⇅ Sincronización y ⚙ Preferencias; abajo $_ Consola local y ＋ Nueva conexión. El icono activo refleja `prefs.sidebarViewMode`.
- **Drag & drop en la sidebar**: las conexiones y carpetas se pueden arrastrar entre carpetas, hacia la cabecera de un workspace o a la zona vacía (raíz). Bloquea destinos inválidos (carpeta dentro de sí misma o de un descendiente) y persiste en `profile.group` / `prefs.userFoldersByWorkspace`. Feedback visual con resaltado del `folder-header` y borde azul en la raíz.
- **Colores por carpeta**: paleta de 8 colores predefinidos + "Quitar color" en el menú contextual de la carpeta. Persistido en `prefs.folderColors[path]`, pintado como franja izquierda de 3 px en el `folder-header` (`--folder-tint`) y sincronizado como parte del bundle de prefs.
- **Exportar conexiones de una carpeta**: nueva opción "Exportar conexiones…" en el menú contextual de carpeta. Vuelca a JSON los perfiles de la carpeta y sus subcarpetas, sin contraseñas en claro.
- **Exportar conexiones de un workspace**: misma acción desde el menú contextual del nodo de workspace en la vista "Todos los perfiles".
- **Reconexión automática SSH**: campo `auto_reconnect` por perfil (0 – 20 reintentos). El backend reintenta con backoff exponencial (2s, 4s, 8s, …, 60s máx) y emite `ssh-reconnecting-{id}` con el número de intento. Se interrumpe si el usuario pulsa Disconnect durante el backoff.
- **Grabación de sesión**: toggle `session_log` por perfil. Vuelca toda la salida del shell SSH a `<data_dir>/session_logs/<perfil>-<timestamp>.log` (o a `session_log_dir` si se indica).

### Cambiado

- **Cabecera de la sidebar simplificada**: los botones ⚙, $_ y ＋ se mueven al rail vertical. La cabecera queda con logo + ≡ (popover de filtros y switcher de workspaces).
- **Icono "Filtrar / cambiar de perfil"**: ahora tiene el mismo tamaño que el resto de iconos del header (26×26).
- **Popover ≡ anclado bajo el botón**: antes se abría con `right: 8px`, fuera de eje respecto al trigger; ahora se posiciona dinámicamente bajo el botón con flip horizontal/vertical si no cabe en el viewport.

### Corregido

- **Detección de host key cambiada**: ya estaba cubierta por la verificación TOFU + `known_hosts` real introducida en versiones anteriores. Marcado como completado en `tareas.md`.

## [0.2.7] – 2026-05-02

### Añadido

- **Conexiones favoritas**: cada conexión puede marcarse como favorita con el botón estrella (☆/★) o desde el menú contextual, y se sincronizan en la nube con el resto de preferencias.
- **Vistas de la sidebar**: nuevo selector con los modos *Workspace actual*, *Todos los perfiles* (árbol agrupado por workspace) y *Favoritos*. Al cambiar de modo, la cabecera muestra el contexto activo en una barra fina.
- **Menú contextual sobre el nodo de un workspace** (en la vista *Todos los perfiles*): renombrar y eliminar el workspace sin tener que activarlo antes.

### Cambiado

- **Cabecera de la sidebar unificada**: el switcher de workspaces se sustituye por un único botón **≡** que abre un popover compacto con la vista activa, el switcher de workspaces y la búsqueda. La cabecera ya no ocupa dos filas.
- **Carpetas manuales por workspace**: cada workspace mantiene su propio conjunto de carpetas, en lugar de compartir una lista global. Las carpetas existentes se migran automáticamente al workspace activo en el primer arranque tras la actualización.
- **Sincronización en la nube**: el bundle de preferencias incluye ahora `userFoldersByWorkspace`, `workspaces`, `activeWorkspaceId`, `favorites` y `sidebarViewMode` para que el modo de vista, el workspace activo, las favoritas y el árbol por workspace viajen entre equipos.

## [0.2.6] – 2026-05-02

### Añadido

- **Perfiles-contenedor (workspaces)**: cada conexión guarda su `workspace_id`. El sidebar incluye un selector con las acciones Nuevo / Renombrar / Eliminar; la lista de perfiles, el dashboard y la búsqueda se filtran por el workspace activo, y el formulario de conexión muestra un selector de workspace cuando hay más de uno. Los workspaces viajan con la sincronización en la nube como parte del bundle de preferencias.

### Cambiado

- **Panel SFTP**: el panel remoto pasa a la izquierda y el local a la derecha; las flechas centrales se reordenan para apuntar visualmente al destino.
- **Formulario de conexión**: eliminado el checkbox "Seguir CWD del terminal en el panel SFTP" — el toggle está disponible en el propio panel SFTP mediante el botón "CWD".
- **Pantalla principal**: eliminadas las sombras de la barra de búsqueda y de las tarjetas para una apariencia más plana.

### Corregido

- **Doble clic en la topbar**: ya no se maximiza y restaura en cascada. Se delega completamente en el comportamiento nativo de `data-tauri-drag-region`, que ahora maximiza/restaura una sola vez.

### Traducciones

- Añadidas las cadenas del switcher de workspaces en español, inglés, francés y portugués.
- Completadas en francés y portugués las cadenas `search_placeholder` y `search_no_results` de la sidebar, que caían al fallback en español.

## [0.2.5] – 2026-05-02

### Añadido

- **Opciones avanzadas por perfil SSH**: keep-alive configurable, agent forwarding, X11 forwarding y opción para permitir cifrados / kex / MAC legacy (aes-cbc, dh-sha1, hmac-sha1, ssh-rsa) al conectar con servidores antiguos.
- **Panel SFTP con vista dividida local / remoto**, con toolbars independientes (path, ↑ up, ⌂ home, ⟳ refresh, ＋ mkdir), botones centrales de subir / descargar y transferencia recursiva de carpetas en ambos sentidos.
- **Búsqueda dentro del buffer del terminal** (Ctrl+F) con barra flotante, next/prev y toggle case-sensitive sobre `@xterm/addon-search`.
- **Búsqueda rápida en la lista de perfiles** desde la cabecera de la sidebar, filtrando por nombre, host, usuario y grupo.
- **Restauración de copias de seguridad** desde la pestaña Sincronización: desplegable con los snapshots disponibles en Carpeta local / NAS, WebDAV y Google Drive, descifrado y aplicación local con la misma rutina que `importFromFile`.

### Cambiado

- **Auto-sync sin temporizador**: la sincronización en la nube se dispara al iniciar y al detectar cambios locales (debounce 1.2 s); se elimina el intervalo periódico y la opción "Auto-sync Sí/No" de la UI.
- Mensajes de Preferencias actualizados para reflejar la nueva lógica de sincronización y de copias históricas.

### Seguridad

- Las opciones de algoritmos legacy y de forwarding son **opt-in por perfil** con avisos explícitos en la UI.
- El identificador de snapshot se valida contra el directorio histórico para evitar lecturas fuera de él (Local y WebDAV).

## [0.2.4] – 2026-05-01

- Preparación de release y ajustes menores antes del corte.

## [0.2.3] – 2026-05-01

- Mejoras de seguridad y de sincronización en la nube.

## [0.2.2] – 2026-04-29

- Rediseño de la pantalla principal y corrección de bugs.

## [0.2.0] – [0.2.1] – 2026-04-27

- Catálogo completo de 11 temas base (Catppuccin Mocha / Latte, Dracula, Nord, xterm clásico, VS Code Dark+, Tango, Solarized Dark / Light, Gruvbox Dark, Tokyo Night, Monokai).
- Editor de atajos en Preferencias y atajos globales configurables.
- Duplicar conexiones y duplicar sesiones activas desde el menú contextual.
- Drag handle para redimensionar la sidebar.

## [0.1.5] – [0.1.9] – 2026-04-26 / 2026-04-27

- Sincronización en la nube v1: Google Drive, iCloud Drive, Carpeta local / NAS y WebDAV con cifrado E2E (`age`).
- Empaquetado para Arch Linux (`pacman .pkg.tar.zst`) además de AppImage, `.deb` y `.rpm`.
- Toggle de la barra lateral con persistencia.

## [0.1.0] – [0.1.4] – 2026-04-19 / 2026-04-25

- Primer scaffolding Tauri 2 + Vite + Vanilla JS + Xterm.js 6.
- Gestor SSH interactivo, shell local con PTY y gestor RDP externo.
- Perfiles en JSON, credenciales en keyring del SO y soporte de KeePass.
- Migración del backend SSH/SFTP a `russh` + `russh-sftp` puro Rust.
- Modo portable real en Windows.
