# Monitor de recursos

Cada sesión SSH puede mostrar, en vivo, cómo va el servidor remoto: uso de CPU, memoria, disco, red y los procesos que más consumen. Rustty lo dibuja él mismo a partir de la información que lee por la **propia conexión SSH**, así que **no hace falta instalar nada en el servidor**: funciona contra cualquier servidor Linux al que ya te conectes.

Es opcional y se enciende por sesión. Nada sale de tu equipo ni del servidor: no hay agentes, cuentas ni telemetría.

## Encenderlo

En una sesión SSH conectada, la barra inferior (junto a la latencia) muestra dos botones:

- **Botón del monitor** (icono de gráfica): enciende o apaga el muestreo de esa sesión. Al activarlo, aparecen en la barra los indicadores compactos **CPU**, **RAM** y **Disco**, que se refrescan solos. Pasa el ratón por encima para ver el detalle (memoria usada/total, punto de montaje y espacio del disco).
- **Botón del panel** (icono de recuadro): abre el panel ampliado con gráficas.

Si prefieres que el monitor se encienda automáticamente al conectar, puedes dejarlo activado por defecto (ver «Preferencias»).

### En la consola local

La consola local también tiene barra inferior: usuario y equipo, la carpeta actual (si la integración de shell está activa), el tamaño del terminal y, **en Linux**, el mismo monitor, que en este caso mide **tu propio equipo**. Se enciende igual, con el botón de la gráfica, y abre el mismo panel ampliado. Por prudencia, en la consola local el panel **no** ofrece «Terminar proceso». En Windows y macOS la barra aparece sin el monitor.

Si no quieres la barra en la consola local, desactívala en **Preferencias → Terminal → «Mostrar la barra inferior en la consola local»**.

## El panel ampliado

El panel se **acopla a la sesión partiendo la pantalla**, sin taparte el terminal. Con su botón de orientación puedes ponerlo **debajo del terminal (horizontal)** o **a un lado (vertical)**, según te venga mejor. Puedes **redimensionarlo** arrastrando su borde, y el tamaño se recuerda.

![Panel del monitor de recursos bajo el terminal](img/monitor.png)

El contenido se reparte según el ancho que tenga el panel: cuando es ancho (lo normal debajo del terminal), el resumen queda a la izquierda y la tabla de procesos a la derecha, con el buscador y las cabeceras siempre a la vista; cuando es estrecho, todo va en una sola columna. Las cifras y las gráficas se actualizan en su sitio con cada muestra, así que puedes seleccionar texto o dejar el ratón sobre una fila sin que se te mueva.

Muestra:

- **CPU**: porcentaje de uso y su evolución reciente, y una **columna por cada
  core** del servidor (pasa el ratón por encima para ver el porcentaje exacto).
- **Memoria**: usada respecto al total.
- **Red**: velocidad de bajada y subida, con su evolución.
- **Disco**: una barra por cada sistema de ficheros montado.
- **Tiempo encendido** del servidor.
- **Procesos**: los que más CPU consumen, con su %CPU y %MEM.

### Terminar un proceso

Cada fila de la tabla de procesos tiene un botón para **terminar ese proceso en
el servidor** (aparece al pasar el ratón por la fila). Rustty pide **confirmación
siempre** antes de enviar la señal (SIGTERM, la petición educada de terminar) y
te avisa con el mensaje del servidor si no se pudo — por ejemplo, si el proceso
es de otro usuario y no tienes permiso. Si el proceso ignora la señal, seguirá
apareciendo en la siguiente muestra.

### Exportar una instantánea

El botón de exportar de la cabecera del panel guarda en un **archivo JSON** la
última muestra completa (CPU, memoria, discos, red, procesos) y la historia
reciente de las gráficas. Útil para adjuntar a un informe o comparar el estado
del servidor en dos momentos. El archivo se guarda donde tú elijas y no
contiene credenciales ni datos de la app.

## Cómo lo obtiene

Rustty abre un canal breve sobre la conexión SSH que ya tienes autenticada (sin volver a pedir contraseña ni segundo factor) y lee las interfaces estándar del sistema (`/proc`, `df`, `ps`). Con eso calcula el uso de CPU y las velocidades de red comparando dos muestras consecutivas, y pinta las gráficas.

El **intervalo de muestreo** es configurable. Un intervalo más corto actualiza más a menudo a cambio de algo más de tráfico; uno más largo es más liviano.

## Límites

- **Solo Linux** de momento. En servidores que no exponen `/proc` (algunos BSD/macOS) los indicadores pueden aparecer como «n/d»; el soporte de más sistemas llegará más adelante.
- Salvo por «Terminar un proceso» —que siempre pide confirmación—, el monitor es una **lectura**: observa el servidor, no lo cambia.

## Preferencias

El monitor es **opt-in**: viene desactivado y solo se muestrea cuando lo enciendes. El estado se recuerda por sesión y sobrevive a las reconexiones automáticas.

En **Preferencias → Monitor** puedes ajustar:

- **Activar automáticamente al conectar**: enciende el monitor en cada sesión nueva sin tener que pulsar el botón. Si lo dejas desactivado, lo enciendes a mano por sesión.
- **Tasa de refresco**: cada cuánto se toma una muestra, desde **Tiempo real (1 s)** hasta cada 10 segundos. Un intervalo más corto actualiza más a menudo a cambio de algo más de tráfico.
- **Orientación del panel por defecto**: si el panel ampliado se abre **debajo** del terminal (horizontal) o **a un lado** (vertical). Dentro del panel puedes cambiarla en cualquier momento con su botón de orientación.
- **Avisar al superar un umbral**: con el monitor encendido, muestra un aviso cuando la **CPU**, la **memoria** o un **disco** del servidor superan el porcentaje que elijas (cada métrica tiene su propio umbral, o «Sin alerta»). Cada métrica avisa **una vez por episodio**: no se repite mientras siga alta, y se rearma cuando baja. Funciona también con la sesión en segundo plano — para eso está.
