# Atajos de teclado

Todos los atajos son **configurables** desde **Preferencias → Atajos**. Pulsa **Editar** sobre cualquier acción para asignarle una nueva combinación, o **Desactivar** para quitarla.

![Editor de atajos en Preferencias](img/atajos.png)

## Globales

| Atajo          | Acción                                              |
|----------------|-----------------------------------------------------|
| `Ctrl+Shift+N` | Nueva conexión                                      |
| `Ctrl+Shift+T` | Nueva consola local                                 |
| `Ctrl+W`       | Cerrar pestaña activa                               |
| `Ctrl+Tab`     | Pestaña siguiente                                   |
| `Ctrl+Shift+Tab` | Pestaña anterior                                  |
| `Ctrl+1`…`Ctrl+9` | Saltar a la pestaña N (`Ctrl+9` salta a la última) |
| `Ctrl+K`       | Buscar conexiones desde cualquier vista             |
| `Ctrl+Shift+P` | Abrir la paleta de comandos                         |
| `Ctrl+,`       | Abrir preferencias                                  |
| `F11`          | Activar / desactivar modo zen                       |
| _(sin asignar)_ | Desconectar todo: cierra sesiones, clientes externos, túneles y cancela transferencias |

«Desconectar todo» también está disponible como botón de emergencia en el rail lateral. No trae combinación por defecto para no pisar otros atajos; asígnale una desde **Preferencias → Atajos** si quieres lanzarla con el teclado.

## Terminal

| Atajo          | Acción                                              |
|----------------|-----------------------------------------------------|
| `Ctrl+Alt+C`   | Copiar selección del terminal                       |
| `Ctrl+Alt+V`   | Pegar en el terminal                                |
| `Ctrl+P`       | Pegar la contraseña del usuario con el que se conectó la sesión |
| `Ctrl+Shift+E` | Abrir el editor multilínea de comandos              |
| `Ctrl+Shift+M` | Abrir el editor de notas de la conexión activa      |
| `Ctrl+Shift+F` | Abrir / cerrar el panel SFTP o FTP de la sesión activa |
| `Ctrl+F`       | Buscar dentro del buffer del terminal               |
| `Ctrl++`       | Aumentar tamaño de fuente                           |
| `Ctrl+-`       | Disminuir tamaño de fuente                          |
| `Ctrl+0`       | Restablecer tamaño de fuente                        |
| `Ctrl+Rueda`   | Zoom del terminal con la rueda del ratón            |
| `Ctrl+Alt++`   | Aumentar tamaño de la UI (rail, sidebar, tabs)      |
| `Ctrl+Alt+-`   | Disminuir tamaño de la UI                           |
| `Ctrl+Alt+0`   | Restablecer tamaño de la UI                         |
| `Ctrl+Shift+R` | Reconectar la sesión activa                         |
| `Alt+↑`        | Ir al bloque de comando anterior (OSC 133)          |
| `Alt+↓`        | Ir al bloque de comando siguiente (OSC 133)         |
| _(sin asignar)_ | Limpiar la línea del prompt en SSH y consola local |

La navegación por bloques funciona cuando el shell remoto emite los marcadores
semánticos **OSC 133**. Rustty ancla cada prompt al scrollback y salta entre
ellos sin perder su posición aunque se poden líneas antiguas. Si no hay un
bloque al que ir —o estás dentro de una aplicación de pantalla completa—,
Rustty no consume `Alt+↑/↓`: las teclas llegan al servidor con normalidad. Las
dos combinaciones se pueden cambiar o desactivar como cualquier otro atajo.

En la **consola local** los bloques también funcionan sin configurar nada en
tu shell: la opción **Integración de shell en la consola local** de
**Preferencias → Terminal** (apagada por defecto) hace que bash, zsh, fish y
PowerShell emitan las marcas OSC 133 y OSC 7 en las consolas nuevas. Rustty
arranca el shell con un fichero de inicio propio que se carga junto al tuyo,
así que tus `.bashrc`, `.zshenv`, `.zshrc`, `config.fish` y tu `$PROFILE`
quedan intactos y el tema que dibuje tu prompt se respeta; el resto de shells
arrancan como siempre. Con ella activada, la consola local gana también la
carpeta actual en la barra inferior y el aviso de fin de comando largo.

En **fish** hace falta la versión 3 o posterior. En **PowerShell**, si tu
directiva de ejecución (`Get-ExecutionPolicy`) no permite cargar el fichero, la
consola abre igual, sin marcas y sin error; y el momento en que arranca un
comando se detecta con PSReadLine, así que sin él los bloques empiezan en el
prompt en vez de en la salida.

### Panel de bloques de comando

Desde la paleta de comandos (**Panel de bloques de comando**) o con un atajo
propio (sin combinación de fábrica) se abre un panel lateral que lista los
bloques de la sesión: cada fila muestra el comando y su estado de salida, se
puede **colapsar o expandir** la salida (por bloque o en lote), **filtrar** por
texto y **saltar** al punto exacto del terminal con un clic, además de copiar el
comando o la salida de cada bloque.

El panel se abre a la derecha de la sesión activa, en el mismo cajón que la nota
de la conexión y el diagnóstico: abrir uno cierra el otro, y los tres comparten
ancho (se cambia arrastrando el borde izquierdo del cajón).

Si el shell no emite OSC 133, el panel **infiere los bloques con una regex de
prompt** y lo señala con un distintivo «regex». La expresión se puede ajustar
por perfil en la pestaña **Avanzado** del formulario de conexión (útil para
prompts poco comunes o PowerShell remoto); vacía, se usa un patrón que cubre los
prompts clásicos `usuario@host:~$` y los minimalistas `❯`.

«Limpiar la línea del prompt» vacía de un tirón lo que tengas escrito en la línea de edición del shell (envía `Ctrl+A` + `Ctrl+K`, así borra toda la línea sin importar dónde esté el cursor). No trae combinación por defecto a propósito: `Ctrl+U` —el atajo nativo del shell para borrar hasta el inicio— lo usan también programas de pantalla completa como `vim` o `less`, así que Rustty te deja elegir tú la tecla desde **Preferencias → Atajos**. Recuerda que `Ctrl+U`, `Ctrl+K` y `Ctrl+W` siguen funcionando de forma nativa dentro del shell.

### Autocompletado en el editor de comandos

Dentro del editor multilínea (`Ctrl+Shift+E`), al escribir aparece un desplegable con los comandos previos del historial que coinciden con la línea actual (primero los que empiezan igual, luego los que la contienen). Navega con **↑/↓**, acepta con **Tab** o **Intro** —sustituye solo la línea actual— y ciérralo con **Escape**; **Ctrl+Espacio** lo abre a demanda. Requiere tener activado el historial de comandos compartido entre pestañas.

La búsqueda en el buffer abre una barra flotante con next/prev y un toggle de **case-sensitive**. Resalta todas las coincidencias sobre `@xterm/addon-search`.

El pegado en el terminal (`Ctrl+Alt+V`) pide confirmación con una previsualización cuando el texto es **multilínea**, **muy largo** o trae **caracteres de control**. Se configura en **Preferencias → Terminal** y puede desactivarse por perfil desde sus opciones avanzadas.

La paleta (`Ctrl+Shift+P`, o su botón en la barra de pestañas) busca acciones, perfiles, snippets, comandos locales, **scripts** y **notas de conexión**, e incluye acciones contextuales según lo que tengas delante: abrir/cerrar el panel SFTP, la nota de la conexión activa, los túneles SSH o la comprobación de salud. Además aprende de tu uso: sin texto escrito, lo reciente y frecuente aparece primero; en cuanto escribes, manda la coincidencia del texto. `Ctrl+K` se mantiene reservado para buscar conexiones en la sidebar.

`Ctrl+P` pega la contraseña del perfil de la sesión activa. Si el **modo broadcast** está replicando la entrada en varias panes, el comportamiento lo decide **Preferencias → Seguridad**: difundir la contraseña a todas las panes (por defecto), pegarla solo en la pane activa o preguntar en cada pegado. Rustty nunca bloquea el pegado.

## Presets predefinidos

Desde **Preferencias → Atajos** puedes aplicar de golpe un preset entero al mapa de atajos:

- **Por defecto**: limpia overrides y deja cada acción con su atajo por omisión.
- **Vim-like**: navegación entre paneles y pestañas con `Ctrl+Alt+H/J/K/L`; nueva conexión `Ctrl+Alt+N`, nueva consola `Ctrl+Alt+T`, cerrar pestaña `Ctrl+Alt+Q`, buscar en terminal `Ctrl+Alt+F`.
- **Tmux-like**: aproxima la convención del prefix `C-b` con combinaciones `Alt+letra` sin chord — `Alt+N`/`Alt+P` para pestañas, `Alt+O` / `Alt+Shift+O` para paneles, `Alt+C` para nueva consola, `Alt+X` para cerrar pestaña, `Alt+/` para buscar.

Al aplicar un preset Rustty pide confirmación y sustituye el mapa actual; los atajos sustituidos siguen siendo editables individualmente después.

## Sidebar

La cabecera de la barra lateral tiene dos iconos junto al logo:

- **🔍 Lupa** — abre un popover compacto con solo el cuadro de búsqueda; filtra los perfiles por nombre, host, usuario, grupo y también por el título, las etiquetas o el contenido de su nota, y oculta las carpetas vacías mientras escribes.
- **≡ Filtros** — abre el popover completo con switcher de workspace, modos de vista (workspace actual / todos / favoritos), toggles de vista compacta y carpetas primero, y el mismo buscador.

`Ctrl+K` enfoca la búsqueda de forma global y se comporta exactamente como pulsar el icono 🔍: funciona desde inicio, desde una sesión o desde un split activo. Si estás dentro de una sesión, Rustty abre la barra lateral si hace falta y te deja buscar por nombre, IP/host, usuario o grupo sin volver al dashboard.

Con una conexión seleccionada, **F2** la renombra al vuelo (lo mismo está disponible desde su menú contextual con **Renombrar conexión**). En el panel SFTP, **F2** renombra el archivo o carpeta seleccionados. F2 es contextual y no aparece en la lista de atajos configurables.

En el panel SFTP, **Ctrl+L** convierte las migas de la ruta en un campo de texto editable con autocompletado, como en un explorador de ficheros; `Esc` devuelve las migas. También es contextual y no configurable.

Con el foco en un listado del panel SFTP, teclear el principio de un nombre lleva el cursor a él, y las flechas, `Intro` (abrir), `Retroceso` (subir), `Alt+←`/`Alt+→` (historial), `Ctrl+A`, `Espacio`, `F5` y la tecla Menú funcionan como en un explorador de archivos; el atajo de buscar en el terminal (`Ctrl+F`) abre ahí el filtro del panel. Son teclas fijas: la chuleta (`Ctrl+Shift+H`) las enseña en «Panel de archivos». Detalle en la página de SFTP, «Manejo con el teclado».

Dentro del buscador, `Esc` limpia el texto y restablece la lista; un segundo `Esc` cierra el popover. Cerrar el popover por cualquier otra vía (clic fuera, volver a pulsar la lupa…) también descarta el filtro para que la lista no se quede "enganchada". La combinación es reasignable desde **Preferencias → Atajos** como `clear_sidebar_search`.

## Captura de nuevos atajos

El capturador detecta cualquier combinación de **Ctrl / Alt / Shift / Meta** más una tecla final, y normaliza el código de tecla independientemente del layout del teclado (ES / EN / FR). En macOS, `Ctrl` se muestra como `Cmd` en la interfaz pero internamente sigue siendo la misma combinación.

Si un atajo entra en conflicto con otro ya asignado, Rustty te avisa con un toast pero deja que decidas: puedes mantener el conflicto (uno de los dos no funcionará) o elegir una combinación distinta.

Mientras se captura una combinación, su acción habitual no se ejecuta. **Escape** cancela la captura y devuelve el foco al botón **Editar**. Los cambios se guardan al asignar, desactivar o restablecer el atajo; con la sincronización de atajos habilitada también llegan a los demás equipos. **Restablecer** elimina la combinación personalizada en todos ellos y recupera la de fábrica.

Dentro de **Preferencias**, las secciones laterales forman una lista de
pestañas accesible: **↑/↓** o **←/→** cambian de sección, e **Inicio/Fin** saltan
a los extremos. El foco y los estados `aria-selected` acompañan siempre a la
sección visible.

## Exportar / importar

Los atajos viven dentro de las preferencias en `localStorage` (`rustty-prefs`). También pueden viajar en **Preferencias → Copias de seguridad**: como parte del backup cifrado, de la sincronización en la nube o del export/import JSON local.
