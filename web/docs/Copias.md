# Copias de seguridad y sincronización

Rustty agrupa las copias en **Preferencias → Copias de seguridad**. Desde ahí puedes sincronizar entre equipos, exportar un backup cifrado o mover datos locales en JSON.

![Preferencias → Copias de seguridad, con los proveedores de sincronización](img/sincronizacion.png)

## Qué se sincroniza

- Perfiles de conexión.
- Carpetas manuales de la barra lateral, incluidas las carpetas vacías.
- Preferencias generales.
- Temas personalizados.
- Atajos configurados por el usuario.
- **Notas de conexión** en Markdown (opt-in **Notas**, activo por defecto).
- Snippets remotos creados en **Preferencias → Comandos**.
- **Scripts** del panel de Scripts (opt-in **Scripts y recetas**, activo por defecto).
- El catálogo de **credenciales maestras y variables** (metadatos: nombre y tipo). Las variables de texto incluyen su valor; las maestras no.
- Contraseñas y passphrases guardadas y los **valores de las credenciales maestras**, solo si activas el check **Contraseñas guardadas (cifradas E2E)**.

Las bases KeePass desbloqueadas, rutas locales como `keepassPath` o `keepassKeyfile` y los **comandos locales** de Preferencias → Comandos no se sincronizan. Los comandos locales pueden depender de rutas, programas o URLs propias de un equipo. El historial de **Ejecuciones recientes** de los scripts tampoco viaja: es propio de cada equipo.

## Cifrado

La sincronización usa un fichero `rustty-sync.bin` cifrado localmente con `age` y una passphrase maestra. Google Drive, WebDAV, iCloud Drive o la carpeta compartida solo reciben ese blob cifrado.

Si pierdes la passphrase, Rustty no puede descifrar el backup remoto.

El campo de passphrase muestra un **medidor de fortaleza** mientras escribes y un botón **Generar passphrase** crea una fuerte y pronunciable (todo en local, sin red). Con **Cambiar passphrase…** un asistente re-cifra el estado del servidor —y, si quieres, también las copias históricas— con la nueva; los demás equipos mostrarán un aviso claro de «passphrase incorrecta» hasta que la actualices en sus Preferencias.

Cuando activas la sincronización de contraseñas guardadas, Rustty lee del keyring local las claves `password:<profile_id>` y `passphrase:<profile_id>` —y, con el mismo opt-in, los valores de las credenciales maestras (`master:<id>`)—, los incluye en ese blob cifrado y los restaura en el keyring del otro equipo. Google Drive o WebDAV nunca reciben esos valores en claro.

## Sincronización automática

La sincronización comprueba el estado **al iniciar la app** y se dispara **cada vez que detecta un cambio local relevante**, con un debounce de 1 minuto para agrupar ráfagas. Esto da margen para renombrar, mover o borrar varias carpetas antes de que Rustty empiece a sincronizar.

Desde la v1.51.0 existe además la **sincronización periódica**: un selector en Preferencias → Copias de seguridad para buscar cambios de otros equipos cada 1, 5, 15, 30 o 60 minutos mientras la app está abierta. Viene **desactivada por defecto** y el intervalo lo eliges tú. Si una pasada (periódica o la del arranque) no trae ningún cambio, no reescribe nada y **no toca la interfaz**: ni redibuja la barra lateral ni interrumpe lo que estés haciendo.

Si pulsas **Sincronizar ahora**, Rustty cancela cualquier autosync pendiente y ejecuta la sincronización al momento. El botón de flecha circular junto al estado, al pie de la barra lateral izquierda, permite hacerlo sin abrir Preferencias y usa la configuración guardada. Se desactiva mientras sincroniza o si la sincronización no está habilitada. Pulsar el texto del estado sigue abriendo **Copias de seguridad** para configurar la nube.

El pie indica arriba el destino (por ejemplo, «Google Drive») y debajo el estado con la hora de la última sincronización: «Sincronizado · hoy, 0:29», «ayer, 18:02» o la fecha si es más antigua. A la izquierda, una nube cambia según el estado: con flechas en azul mientras sincroniza (late con un halo y el botón muestra una rueda), con una marca en verde al quedar al día, con una exclamación en rojo si falla, y tachada si no hay conexión o la sincronización está desactivada. Al terminar, la nube nueva entra con un destello de su color. Al pasar el ratón por encima del estado se ve la fecha completa. Con «Reducir movimiento» (Preferencias → Apariencia), la nube no late ni destella y la rueda se queda quieta; sin «Pulsos en los indicadores», la nube deja de latir.

El resultado distingue los cambios **enviados** a la nube de los **recibidos** en este equipo. El historial registra ambos. Si no queda nada pendiente —por ejemplo, porque la sincronización automática ya envió los cambios—, el mensaje indica **Todo al día**.

Al abrir Rustty, si ya tienes una sincronización configurada, la app hace una comprobación silenciosa de arranque. Si el estado lógico local y remoto ya coincide, no reescribe el blob cifrado ni crea un snapshot histórico nuevo. Cuando termina correctamente, el estado muestra **Sincronizado** y conserva la última fecha real de sincronización. Durante esa pasada inicial, un **indicador discreto** en la esquina inferior muestra «Sincronizando…» y después «Al día» (desactivable en Preferencias).

Al **cerrar la app** con cambios aún pendientes de subir, Rustty hace una sincronización final rápida (máximo 3 segundos) para que no se pierdan hasta el próximo arranque. Se controla con el toggle **Sincronizar al salir** (activado por defecto).

Los cortes de red no generan errores rojos: los fallos de conectividad se muestran como estado **Sin conexión** y la app reintenta sola al cabo de un minuto. Los errores pasajeros del servidor (throttling, 5xx) se reintentan automáticamente con esperas crecientes dentro de la misma pasada. Si el reloj de tu equipo difiere mucho del servidor, Rustty lo avisa (un reloj adelantado ya no «gana» los conflictos indefinidamente).

## Primera sincronización con vista previa

Para conectar otro equipo, elige el mismo proveedor y cuenta, introduce la **misma frase de cifrado** y pulsa **Sincronizar ahora**. Conectar la cuenta de Google autoriza el acceso; la transferencia ocurre al sincronizar.

Si la nube **ya contiene datos** y el equipo nuevo todavía no tiene conexiones, espacios ni otros datos propios, la opción principal es **Recuperar en este equipo**. Descarga las conexiones y la configuración de la nube, incluidos los nombres de los espacios, el tema y el pegado. Los ajustes locales ceden a la nube aunque los hayas cambiado más recientemente. Después, los cambios se sincronizan entre equipos. También puedes elegir **Combinar y sincronizar** si quieres conservar ajustes locales más recientes.

Si ya hay datos propios, Rustty muestra **Combinar con la nube**, con las diferencias por categoría. La combinación utiliza las fechas de modificación para resolver coincidencias y borrados; las preferencias se resuelven ajuste por ajuste, así que si cambias el tema en un equipo y el tamaño de letra en otro se conservan los dos cambios. Puedes cancelar antes de que se suba o aplique nada. Si no se puede leer la nube para preparar esta vista, la sincronización se detiene y muestra el error.

Si la nube está vacía o el estado es idéntico, no hace falta elegir.

## Actividad de sincronización

La pestaña Copias de seguridad incluye un registro con las últimas pasadas que trajeron cambios: qué se aplicó y **desde qué equipo**. Puedes dar un nombre legible a cada equipo («Portátil del trabajo») en **Nombre de este equipo**; los demás lo verán en su registro en lugar del identificador.

## Historial y conflictos

Antes de sobrescribir el blob remoto, Rustty guarda una copia histórica cifrada. Se conservan **30 snapshots por defecto**, y el número se puede ajustar en **Copias históricas**.

La poda automática del histórico está disponible para **Carpeta local/NAS**, **WebDAV** y **Google Drive**. En conflictos, Rustty usa resolución last-write-wins por elemento, con tombstones para borrados.

Los **registros de borrado** (lo que impide que un elemento eliminado «resucite» desde otro equipo) caducan a los 90 días por defecto; el plazo se elige en Preferencias, con la opción **Conservar siempre** para quien tenga equipos que pasan meses apagados.

En WebDAV, si dos equipos suben cambios a la vez, la escritura es condicional: el choque se detecta, se vuelve a fusionar y se sube el resultado combinado en vez de pisar el push ajeno. En Google Drive, antes de subir Rustty comprueba si otro equipo ha escrito el fichero desde que lo leyó; si es así, vuelve a leer, fusiona y sube el resultado. Si dos equipos estrenan la sincronización en el mismo momento y crean dos archivos, Rustty los detecta, fusiona su contenido y deja uno solo.

Cuando configuras la sincronización en un **equipo recién instalado**, su configuración local (workspaces, carpetas, favoritos) aún no tiene cambios propios, así que el primer sync **adopta la del equipo que ya tenía datos** en lugar de sobrescribirla. A partir de ahí, las ediciones que hagas en cualquier equipo se propagan por fecha de modificación.

Guardar la configuración del proveedor o cambiar un ajuste local no cuenta como una modificación de las preferencias sincronizadas. Si llegan ajustes de otro equipo mientras tienes Preferencias abierto, **Guardar** conserva los valores recibidos de los controles que no has tocado; solo aplica las ediciones que hayas hecho en el formulario.

## Restaurar una copia previa

Pulsa el **estado de la sincronización** en el pie de la barra lateral (o **Ver y restaurar…** en **Preferencias → Copias de seguridad**) para abrir las **versiones de la sincronización**, de la más reciente a la más antigua. Cada versión es lo que había guardado justo antes de una sincronización con cambios.

Al elegir una, Rustty la descarga, la descifra con tu passphrase y enseña **en qué se diferencia de lo que tienes ahora**: qué vuelve, qué cambia y qué se borra. Marca lo que quieras recuperar y pulsa **Restaurar lo marcado**:

- Las conexiones se eligen una a una; preferencias, temas, atajos, notas, scripts, snippets y credenciales, por apartado.
- De las contraseñas solo salen las que difieren de las guardadas en este equipo, por el nombre de su conexión y nunca con su valor. Aparecen sin marcar, porque las de ahora pueden ser más nuevas.
- Lo que has creado **después** de esa versión no se toca.

Lo restaurado cuenta como un cambio nuevo, así que llega a tus demás equipos en la siguiente sincronización.

Si prefieres que la tarjeta del pie abra las preferencias, cámbialo en **Preferencias → Copias de seguridad → Al pulsar el estado de la sincronización**.

## Proveedores disponibles

### Google Drive

Rustty abre el navegador para autorizar el acceso con Google. Usa el espacio privado `appDataFolder`, así que no necesita leer ni escribir tus ficheros visibles de Drive. El token de refresco se guarda en el keyring del sistema. Durante la autorización, Rustty espera la respuesta legítima de Google e ignora las conexiones de sondeo que abren algunos navegadores, así que el flujo no se corta a medias.

La app no pide Client ID ni Client secret al usuario. Esas credenciales vienen integradas en las builds oficiales.

Los snapshots históricos se guardan también en `appDataFolder` y se podan automáticamente según el límite configurado.

### iCloud Drive

En macOS, Rustty puede usar una carpeta dentro de iCloud Drive:

```text
~/Library/Mobile Documents/com~apple~CloudDocs/Rustty/
```

Rustty escribe el fichero cifrado ahí y macOS se encarga de sincronizarlo.

### Carpeta local / NAS

Útil para carpetas compartidas, NAS, Syncthing o clientes de nube instalados en el sistema. Elige una carpeta y Rustty guardará dentro `rustty-sync.bin`.

Puedes usar el botón **Abrir carpeta** desde Preferencias para diagnosticar qué se está escribiendo.

### WebDAV

Compatible con Nextcloud, ownCloud y servidores WebDAV genéricos. La contraseña WebDAV se guarda en el keyring del sistema. Rustty crea el directorio de histórico si lo necesita y poda snapshots antiguos según tu configuración.

## Eliminar los datos del servidor

El botón **Eliminar datos del servidor…** borra del proveedor el estado cifrado y todas las copias históricas, y limpia la caché local del equipo. Tus datos locales (perfiles, temas, notas…) no se tocan. Además, al **desactivar** la sincronización se limpia automáticamente la caché local del último merge.

## Backup cifrado manual

El botón **Exportar a fichero** crea un `.rustty-sync.bin` cifrado con la passphrase que indiques. **Importar fichero** lo descifra, lo fusiona con el estado local y aplica el resultado.

Este flujo no depende de ningún proveedor remoto.

Antes de exportar, Rustty pregunta si quieres incluir contraseñas/passphrases guardadas. Si aceptas, el backup lleva también los valores de las credenciales maestras y las contraseñas de los usuarios adicionales de cada conexión. En el backup cifrado es la opción recomendada para mover credenciales entre equipos. Los scripts entran siempre en el backup, salvo que hayas desmarcado **Scripts y recetas**.

## Export JSON local

Los exports JSON de todos los perfiles, carpetas o workspaces preguntan si quieres incluir contraseñas. Si aceptas, el archivo contiene una sección `secrets` legible por cualquiera que abra el JSON. Úsalo solo para migraciones controladas o guárdalo dentro de un contenedor cifrado.

El JSON conserva las carpetas por workspace (`foldersByWorkspace`) para que una importación no mezcle subcarpetas con el mismo nombre en perfiles/contenedores distintos.
