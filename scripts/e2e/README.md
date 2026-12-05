# Pruebas de la aplicación

`npm run e2e:smoke` abre el binario debug con `tauri-driver` y WebKitWebDriver,
un directorio de datos temporal y un HOME de prueba. Comprueba la consola local,
la recuperación inicial desde una nube cifrada local, la conservación de
preferencias y nombres, el botón de sincronización lateral (configuración
guardada, progreso, cancelación y reintento), los permisos del IPC y una transferencia SFTP contra
un `sshd` efímero. No utiliza cuentas de nube ni secretos reales.

También crea una carpeta y mueve dos conexiones desde la interfaz: comprueba
que llegan al backend cifrado, que el mensaje y el historial cuentan los
cambios enviados y que repetir la sincronización indica que todo está al día.

La pestaña de sincronización se prueba además ante un keyring del SO que
rechaza las escrituras y una cuenta de Drive cuyo token ha desaparecido: el
aviso nombra al keyring (no al backend) con el detalle técnico, el estado de la
cuenta lo dice y «Desconectar» avisa aunque no quede nada que desconectar. Se
simula en el renderer, sin tocar el keyring ni ninguna cuenta.

La sección de atajos recorre Preferencias con eventos de teclado en el WebView,
captura combinaciones ya asignadas sin ejecutarlas, cancela con Escape, cambia y
restablece atajos, confirma/cancela presets y abre el formulario de conexión con
una combinación personalizada. Comprueba el foco y los datos persistidos; no
simula la distribución física del teclado ni los atajos reservados por el SO.

La sección de protocolos del terminal (`terminal-protocols.mjs`) hace que una
consola local emita con `printf` un título (OSC 0) y un progreso (OSC 9;4) y
comprueba el tooltip y la barra de la pestaña; después activa la solo lectura
desde el menú de la pestaña, comprueba que el editor de comandos no envía nada
y que el «Desbloquear» del aviso devuelve la entrada. El portapapeles (OSC 52)
no se prueba: tocaría el portapapeles real del escritorio.

La sección de diálogos (`dialogs.mjs`) comprueba el controlador común: el foco
entra al abrir Nueva conexión y vuelve a quien la abrió al cerrar, el fondo
queda inerte (salvo los tiradores de la ventana), Escape en el selector de
carpeta no cierra el formulario ni borra lo escrito, Tab y Shift+Tab dan la
vuelta en los extremos, Ctrl+W y Ctrl+, no actúan detrás de un modal (el zoom
de la interfaz sí), Escape en known_hosts no cierra Preferencias, la sección
RDP de Preferencias se alcanza con las flechas desde FTP/SFTP, reúne todas las
opciones del escritorio remoto y, con la ventana externa, desactiva las que
solo usa el cliente integrado, y una confirmación destructiva es `alertdialog` con el foco en «Cancelar». Como
WebKitWebDriver no mueve el foco con eventos sintéticos, solo prueba lo que el
controlador hace de forma explícita.

La sección de marcos y tooltips (`frames.mjs`) arrastra la cabecera de
Preferencias y su esquina con eventos de puntero sintéticos: comprueba que se
mueve, que redimensionar deja quieto el borde opuesto, que el marco se recuerda
al reabrir y que el doble clic en la cabecera lo devuelve a fábrica; estrecha,
la barra de secciones se queda en iconos con tooltip. Después pasa el puntero
por un icono del rail y por un botón con `title`: sale la burbuja propia
(`#app-tooltip`), el atributo `title` se retira mientras dura (sin el nativo
doble en Windows y macOS), `el.title` sigue leyendo y escribiendo y al salir el
atributo vuelve con su último valor.

La sección de perfiles (`workspaces.mjs`) crea dos perfiles con una conexión
cada uno y busca desde la barra lateral con los tres alcances (perfil actual,
uno concreto y todos): comprueba qué sale, que el alcance se guarda junto al
booleano antiguo y que el selector del inicio lo refleja, y que elegir en la
lista del desplegable no cierra la búsqueda. Después baja el perfil activo con
el botón del menú y lo sube con Alt+↑, y mira el orden guardado.

La sección de la consola local (`local-status.mjs`) abre una consola desde el
inicio y comprueba la barra inferior: usuario@equipo y tamaño, sin latencia,
túneles ni ruta; en Linux, encender el monitor trae CPU y memoria de este
equipo, y el icono del monitor enseña su tooltip.

La sección de teclado (`keyboard.mjs`) recorre los controles accesibles: el
desplegable de Idioma de Preferencias es un combobox que se abre con ↓, elige
con Enter, busca tecleando y cuyo Escape cierra la lista sin cerrar
Preferencias; la preferencia «Usar los desplegables del sistema» deshace y
rehace el control en vivo; en el menú contextual de una conexión las flechas
recorren solo el primer nivel, → entra en el submenú («Túneles»), Escape y ←
vuelven al padre y un segundo Escape cierra el menú; y en la barra de pestañas
→, Inicio y Fin mueven el foco con tabindex itinerante y cada pestaña describe
su estado en palabras para el lector de pantalla.

La sección de avisos (`toasts.mjs`) asigna en Preferencias una combinación a
«Ir al último aviso» (sin combinación de fábrica), provoca un aviso de error con
acción interceptando en la página la llamada al opener del sistema y comprueba
que el atajo lleva el foco a la acción —también con Preferencias abierto—, que
Escape y Tab fuera del aviso devuelven el foco sin cerrar el diálogo, que la
pila queda por encima de la barra de estado con el icono de severidad visible
y que el centro de actividad es un diálogo titulado con filtros conmutables que
Escape cierra devolviendo el foco. Sin red ni ventanas nativas.

Las capas del área del terminal (`terminal-layers.mjs`) se muestran a la vez
sobre una consola local —barra de disposición, panel de bloques, búsqueda,
aviso de reconexión y diagnóstico— en sus cinco combinaciones y se mide que
sus rectángulos no se solapen ni salgan del área; es una comprobación de la
hoja de estilos, sin conexiones. En el mismo fichero, los inspectores del
terminal (bloques, nota y diagnóstico) con el flujo real: los bloques se abren
desde la paleta y la nota desde el menú de la pestaña, se mide que ocupan el
mismo cajón dentro del pane de la sesión, que abrir uno cierra el otro, y que
el tirador cambia el ancho común con el teclado y lo recuerda.

El chasis adaptativo (`chassis.mjs`) estrecha el inicio y la barra de estado
con la ventana intacta —son contenedores de consulta, no dependen del ancho de
la ventana— y mide que las tarjetas pasan de tres columnas a dos y a una, y que
la barra cede primero el directorio y después las dimensiones. También apaga y
enciende «Pulsos en los indicadores» desde Preferencias y comprueba que el punto
«conectando» deja de latir sin que se toquen las demás animaciones.

El monitor de recursos (`metrics-panel.mjs`) comprueba además que entre
muestras se conservan los mismos nodos (trazos, barras y una fila por PID) y
que el panel pone el resumen junto a los procesos cuando es ancho y debajo
cuando es estrecho.

El asistente de importación (`import-wizard.mjs`) abre el paso 1 y comprueba
que el desplegable sale de la tabla de orígenes, que cada uno trae su ayuda y
que la plantilla solo se ofrece con CSV. El diálogo nativo de fichero no se
puede manejar y el `invoke` de Tauri es de solo lectura (no se deja simular),
así que el recorrido «elegir fichero → importar» queda fuera: en su lugar, los
lectores puros se ejecutan dentro del WebView por el mismo camino que usa el
asistente (base64 → bytes → texto → lector) con un `.reg` de PuTTY en UTF-16,
un `sitemanager.xml` en Windows-1252 y un CSV, que es donde WebKitGTK puede
diferir de Node.

Las marcas de tiempo y la transcripción (`transcript.mjs`) van sobre una consola
local: se encienden desde el menú de la pestaña, se mide que cada línea nueva
lleva su hora en el margen derecho del terminal sin salirse ni interceptar el
ratón, y «Exportar transcripción…» se recorre con su diálogo —la hora, las
reglas y el contador de datos ocultos— recogiendo el resultado con «Copiar»: las
líneas llevan su hora con milisegundos y una contraseña, un token Bearer y la
clave de una URL impresos a propósito salen ocultos. Usa el portapapeles del
sistema y lo restaura al terminar.

El árbol de conexiones (`tree.mjs`) se recorre con eventos de teclado: la
carpeta enfocada lleva el único tabindex 0 del árbol y su nombre como etiqueta,
→ la despliega, ↓ baja a su conexión (que pasa a ser la parada de Tab con sus
acciones), marcar favorito desde la fila repinta la lista sin perder el foco,
Shift+F10 abre el menú contextual sobre la fila y Escape devuelve el foco, ←
sube a la carpeta, Enter la pliega y teclear un nombre salta a esa conexión.
Crea dos perfiles de prueba (uno en una carpeta) y recarga la interfaz.

El panel de túneles se comprueba en claro, oscuro y una ventana de 800 px:
controles de cabecera juntos, contenido sin desbordar, minimizar/reabrir,
cerrar y confirmar/cancelar el borrado de un túnel guardado. Las capturas se
guardan en `E2E_ARTIFACT_DIR`; no se abren conexiones SSH para esta sección.

La selección rápida (`quick-select.mjs`) imprime una IP y un hash en una
consola local, la abre con Ctrl+Shift+Espacio y comprueba las etiquetas (sin
prefijos ambiguos), que una tecla ajena no llega al shell, que la letra copia,
que Escape y el propio atajo la cierran y que la mayúscula pega en el prompt.
Lee el portapapeles del sistema y deja al final lo que hubiera antes.

El salto activo (`jump.mjs`) se prueba por la interfaz sin servidores: crea
cuatro conexiones de prueba (SSH, SSH, RDP y FTP), elige en el formulario un
bastión entre las conexiones guardadas y comprueba que se manda como
`proxy_jump_profile_id`; enciende el salto activo desde el menú contextual,
mira la píldora de la barra lateral, el submenú «Conectar a través de» de cada
tipo, el aviso al borrar un bastión, el menú de la píldora, la ✕ que lo quita y
la paleta con el selector «Elegir conexión…» manejado por teclado. Deja
capturas en tema oscuro y claro en `E2E_ARTIFACT_DIR`. Las conexiones de verdad
por un salto las prueba la integración del backend.

Con `sshd` en la máquina, `jump-real.mjs` conecta de verdad por un salto (dos
servidores efímeros) y, de paso, comprueba que al conectar la fila de la barra
lateral cambia de estado sin que la lista se repinte: marca el nodo de la fila
y pone una trampa en el `innerHTML` de la lista que anota la pila de quien lo
escriba. Conectar desde un resultado de búsqueda limpia la búsqueda nada más
empezar (cambia la vista, y eso sí repinta), así que la fila se marca en el
mismo turno que el clic, justo después; un repintado por una sincronización que
termine en ese momento no cuenta como fallo.

La edición en lote (`bulk-edit.mjs`) crea tres conexiones SSH, las selecciona
con clic y Ctrl+clic, abre «Editar 3 conexiones…» desde el menú contextual y
comprueba que el modal nace con los campos desactivados y el foco dentro; marca
«Usuario», lo cambia, mira el resumen, aplica y comprueba en los perfiles que
solo cambió ese campo (y la fecha); después pulsa «Deshacer» en el aviso y
comprueba que los tres vuelven a estar como antes. Sin conexiones reales.

El pulido visual (`design.mjs`) se mide con estilos computados y geometría en
el WebView real, después de la edición en lote (necesita conexiones en la barra
lateral): las ayudas de formulario en gris y los avisos en amarillo, la botonera
de una conexión que aparece al pasar el puntero sin cambiar el ancho del nombre,
la línea de la pestaña activa y el filo de la barra de estado con el color de
un entorno PROD/STAGE, los bordes fundidos de la tira de pestañas cuando
desborda, los iconos SVG de Idioma, la consola local y el tema elegido, y que
«Tamaño del texto de la interfaz» llegue a la barra lateral, las pestañas y la
barra de estado. La sección de zoom comprueba además que la papelera, los
túneles y los scripts caben en la ventana a 140 %.

En el panel de archivos (`sftp-selection.mjs`), con teclado y ratón de verdad:
Ctrl+clic suma filas, Alt+clic no toca la selección, Mayús+clic selecciona un
tramo, Supr pide confirmar el borrado (y cancelar no borra) y el clic derecho
sobre una descarga abre su menú, cuyo «Mostrar en la carpeta de destino» marca
lo descargado en el lado local.

En Linux hacen falta `cargo build --locked` en `src-tauri/`, `npm ci`,
`tauri-driver` 2.1.0, WebKitWebDriver, `wmctrl` y un escritorio con gestor de
ventanas. `TAURI_DRIVER` permite indicar la ruta del controlador. Con Rustty
abierto, usar un bus aparte para que la instancia única no enfoque la app real:

```sh
dbus-run-session -- npm run e2e:smoke
```

Para un escritorio virtual independiente:

```sh
npm run e2e:headless
```

Este comando necesita además Xvfb, xauth, Openbox y D-Bus. Conserva logs y
capturas en `E2E_ARTIFACT_DIR`, o en una carpeta temporal si no se indica.
`openssh-server` habilita la sección SFTP; con `E2E_REQUIRE_SFTP=1` su ausencia
es un error en lugar de omitirla. Los diálogos nativos se detectan y cancelan;
elegir archivos dentro del selector sigue requiriendo validación manual.

Para iterar sobre el panel de archivos sin esperar al resto, `E2E_ONLY=sftp`
arranca la app y salta directamente a la sección SFTP (transferencias, espacio
libre y el listado largo de `sftp-scroll.mjs`): poco más de un minuto.

La sección de soltar ficheros sobre el terminal (`ssh-drop.mjs`, con `sshd`)
abre una sesión SSH de verdad, hace que el shell anuncie su carpeta (OSC 7) y
emite los eventos `tauri://drag-*` que Tauri entrega al soltar desde el
explorador (el arrastre nativo no se puede hacer desde WebDriver): comprueba el
resaltado, el diálogo con la carpeta, la subida por SFTP de un fichero y una
carpeta, y que las rutas remotas pegadas en el prompt completan un `cp -r` que
se ejecuta después; con la preferencia en «No hacer nada», no se resalta.
`E2E_ONLY=ssh-drop` salta directamente a ella.

El workflow **E2E Rustty** se lanza desde GitHub Actions → Run workflow. Ejecuta
la misma prueba bajo Xvfb/Openbox con SFTP obligatorio y publica logs y capturas
durante siete días, también cuando falla. Solo tiene permisos de lectura del
repositorio. No forma parte del proceso que compila y publica releases.
