// @ts-check
/**
 * Marcas de tiempo por línea sobre un terminal xterm: ancla al buffer las
 * marcas que decide el núcleo puro (`line-stamps.js`) y pinta su hora en el
 * margen derecho. Todo cuelga de eventos de xterm; el camino de la salida
 * (`enqueueTerminalOutput` y su drenaje) no se toca.
 *
 * **Qué hora lleva una línea.** La del salto de línea que la **cierra**: el
 * momento en que quedó escrita entera. Es lo que casa con un log —en un
 * `tail -f` cada línea llega con su `\n`— y con el prompt: la línea de un
 * comando lleva la hora en que se pulsó Intro. La línea que aún se está
 * escribiendo no tiene marca hasta que se cierra. Una línea larga partida en
 * varias filas lleva la marca en la primera, que es la que sobrevive a un
 * cambio de ancho.
 *
 * **Coste.** Con el conmutador apagado no hay ni un manejador registrado. Con
 * él encendido, cada salto de línea cuesta leer el reloj y una resta (medido:
 * 60–80 ns por línea); el resto (marcador, hora) ocurre como mucho una vez por
 * intervalo. Las etiquetas solo existen para las marcas que están a la vista:
 * las de un terminal de 50 filas son 50 nodos como mucho, por largo que sea el
 * scrollback.
 *
 * **Salida masiva.** Un `cat` de un log grande expulsa las marcas del
 * scrollback más deprisa de lo que nacen. Para que sus líneas no se queden sin
 * hora, la de la última marca expulsada por arriba se conserva (el «suelo» de
 * `line-stamps.js`) y la heredan. xterm no dice por qué retira un marcador,
 * así que se anota cuándo la marca más antigua ha subido al scrollback: desde
 * ahí solo puede irse por arriba. Una marca borrada en pantalla (Ctrl+L) no
 * deja su hora a lo que había antes.
 *
 * Solo el buffer normal: en la pantalla alternativa (vim, htop, less) no hay
 * líneas que fechar. Los panes de tmux en modo control quedan fuera en esta
 * primera versión (no se les engancha).
 */
import { formatClock } from "../datetime.js";
import { createLineStamps } from "./line-stamps.js";

/** Ancho de la etiqueta en celdas: `HH:MM:SS`. */
export const LINE_STAMP_CELLS = 8;

/** Clase de la etiqueta (estilos en `styles.css`, junto a los del terminal). */
export const LINE_STAMP_CLASS = "term-line-stamp";

/** Cuánta tinta del tema del terminal lleva la etiqueta (el resto, transparente). */
const LINE_STAMP_INK_PERCENT = 55;

/**
 * @typedef {import("@xterm/xterm").Terminal} Terminal
 * @typedef {import("@xterm/xterm").IMarker} IMarker
 * @typedef {import("@xterm/xterm").IDecoration} IDecoration
 * @typedef {import("@xterm/xterm").IDisposable} IDisposable
 * @typedef {import("./line-stamps.js").LineStamp} LineStamp
 */

/**
 * @param {Terminal} terminal
 * @param {object} [opts]
 * @param {() => number} [opts.now] Reloj en ms (inyectable en los tests).
 * @param {number} [opts.intervalMs]
 * @param {number} [opts.maxMarks]
 */
export function attachLineStamps(terminal, { now = Date.now, intervalMs, maxMarks } = {}) {
  const stamps = createLineStamps({ intervalMs, maxMarks });
  /** Etiquetas de las marcas a la vista. `key` evita repintar si nada cambió. */
  /** @type {Map<LineStamp, { decoration: IDecoration, key: string }>} */
  const shown = new Map();
  /** @type {IDisposable[]} */
  let subs = [];
  let enabled = false;
  /** Pantalla alternativa activa: ahí no se fecha nada. */
  let alt = false;
  /**
   * ¿Está ya en el scrollback la marca más antigua? Entonces, si xterm la
   * retira, es que su línea ha salido por arriba (no que se borró en
   * pantalla) y su hora pasa a ser la de lo que quede por encima de la
   * siguiente. Solo se comprueba mientras es falso: en una salida continua
   * deja de serlo en cuanto la marca sube una pantalla.
   */
  let headScrolled = false;

  /** @param {LineStamp} stamp */
  const markerOf = (stamp) => /** @type {IMarker} */ (stamp.anchor);

  /** Manejador de cada salto de línea: lo único que corre por línea. */
  function onLineFeed() {
    if (alt) return;
    if (!headScrolled) trackHead();
    const t = now();
    if (stamps.due(t)) mark(t);
  }

  /** Anota si la marca más antigua ha subido ya al scrollback. */
  function trackHead() {
    const line = stamps.first()?.anchor.line;
    headScrolled = line !== undefined && line >= 0 && line < terminal.buffer.normal.baseY;
  }

  /**
   * Fecha la línea que el salto acaba de cerrar (la de encima del cursor).
   * @param {number} t
   */
  function mark(t) {
    const buffer = terminal.buffer.normal;
    const cursor = buffer.baseY + buffer.cursorY;
    let line = cursor - 1;
    if (line < 0) return;
    // Una línea partida por el ancho se fecha en su primera fila.
    while (line > 0 && buffer.getLine(line)?.isWrapped) line--;
    const marker = terminal.registerMarker(line - cursor);
    if (!marker || marker.line < 0) return;
    // xterm retira el marcador cuando su línea sale del scrollback (o se
    // borra la pantalla): la marca se va con él.
    marker.onDispose(() => {
      const head = stamps.first()?.anchor === marker;
      const stamp = stamps.remove(marker, head && headScrolled);
      if (!stamp) return;
      hide(stamp);
      // La siguiente pasa a ser la más antigua (y puede irse en este mismo
      // recorte, antes del próximo salto de línea).
      if (head) trackHead();
    });
    for (const old of stamps.add(marker, t)) release(old);
    trackHead();
  }

  /** @param {LineStamp} stamp */
  function hide(stamp) {
    const entry = shown.get(stamp);
    if (!entry) return;
    shown.delete(stamp);
    entry.decoration.dispose();
  }

  /**
   * Suelta una marca que ya no está en el registro: su etiqueta y su marcador.
   * @param {LineStamp} stamp
   */
  function release(stamp) {
    hide(stamp);
    markerOf(stamp).dispose();
  }

  /** Suelta todas las marcas. */
  function dropAll() {
    for (const stamp of stamps.clear()) release(stamp);
    headScrolled = false;
  }

  /**
   * Deja con etiqueta justo las marcas de las filas visibles. Corre tras cada
   * repintado de xterm (también al desplazar): una búsqueda binaria y, como
   * mucho, tantas vueltas como filas tiene el terminal.
   */
  function refresh() {
    if (!enabled || alt) return;
    const top = terminal.buffer.normal.viewportY;
    const bottom = top + terminal.rows - 1;
    for (const stamp of shown.keys()) {
      const line = stamp.anchor.line;
      if (line < top || line > bottom) hide(stamp);
    }
    for (const stamp of stamps.between(top, bottom)) {
      if (!shown.has(stamp)) show(stamp);
    }
  }

  /** @param {LineStamp} stamp */
  function show(stamp) {
    const decoration = terminal.registerDecoration({
      marker: markerOf(stamp),
      anchor: "right",
      x: 0,
      width: LINE_STAMP_CELLS,
      height: 1,
    });
    if (!decoration) return;
    const entry = { decoration, key: "" };
    shown.set(stamp, entry);
    decoration.onRender((el) => paint(el, stamp, entry));
    // xterm también la retira por su cuenta (al reiniciarse el terminal).
    decoration.onDispose(() => {
      if (shown.get(stamp) === entry) shown.delete(stamp);
    });
  }

  /**
   * xterm llama aquí en cada repintado de las decoraciones: sale enseguida si
   * ni el ancho ni la fuente han cambiado desde la última vez.
   * @param {HTMLElement} el
   * @param {LineStamp} stamp
   * @param {{ key: string }} entry
   */
  function paint(el, stamp, entry) {
    const font = terminal.options.fontFamily || "";
    const size = terminal.options.fontSize || 0;
    const spacing = terminal.options.letterSpacing || 0;
    const ink = terminal.options.theme?.foreground || "";
    const key = `${terminal.cols}|${size}|${spacing}|${font}|${ink}`;
    const fresh = !el.classList.contains(LINE_STAMP_CLASS);
    if (entry.key === key && !fresh) return;
    entry.key = key;
    if (fresh) {
      el.classList.add(LINE_STAMP_CLASS);
      // Adorno: el lector de pantalla lee el terminal por su propia vía.
      el.setAttribute("aria-hidden", "true");
      el.textContent = formatClock(stamp.time);
    }
    el.style.fontFamily = font;
    el.style.fontSize = size ? `${size}px` : "";
    el.style.letterSpacing = spacing ? `${spacing}px` : "";
    // La tinta del tema del terminal, atenuada: se lee sobre su fondo aunque
    // el tema de la interfaz sea otro. Sin ella queda el color de la hoja.
    el.style.color = ink ? `color-mix(in srgb, ${ink} ${LINE_STAMP_INK_PERCENT}%, transparent)` : "";
    // Si el texto de la línea llega hasta la etiqueta, esta lleva fondo.
    el.classList.toggle("is-over-text", lineReachesStamp(stamp.anchor.line));
  }

  /**
   * ¿Hay texto (o fondo de color) en las celdas que ocupa la etiqueta?
   * @param {number} line
   */
  function lineReachesStamp(line) {
    const row = terminal.buffer.normal.getLine(line);
    if (!row) return false;
    const cols = terminal.cols;
    // Una celda más a la izquierda: un carácter ancho que empiece justo antes
    // asoma por debajo de la etiqueta.
    for (let x = Math.max(0, cols - LINE_STAMP_CELLS - 1); x < cols; x++) {
      const cell = row.getCell(x);
      if (!cell) continue;
      if (cell.getChars().trim() !== "" || !cell.isBgDefault() || cell.isInverse()) return true;
    }
    return false;
  }

  /** @param {{ readonly type: string }} buffer */
  function onBufferChange(buffer) {
    alt = buffer.type !== "normal";
    if (alt) return;
    // Un reinicio del terminal (RIS: `reset`, `tput reset`) estrena buffer sin
    // retirar los marcadores del anterior: se quedan con números de línea que
    // ya no significan nada y nadie los va a actualizar.
    const first = stamps.first();
    if (first && !terminal.markers.includes(markerOf(first))) dropAll();
  }

  /**
   * Enciende o apaga las marcas. Al apagar se retiran marcadores, etiquetas y
   * manejadores: el terminal queda como si nunca las hubiera tenido. Al
   * encender no se fecha nada hacia atrás.
   * @param {boolean} on
   */
  function setEnabled(on) {
    if (!!on === enabled) return;
    enabled = !!on;
    if (enabled) {
      alt = terminal.buffer.active.type !== "normal";
      subs = [
        terminal.onLineFeed(onLineFeed),
        terminal.onRender(refresh),
        terminal.buffer.onBufferChange(onBufferChange),
        // Al cambiar de tamaño, xterm puede devolver líneas del scrollback a
        // la pantalla: lo anotado sobre la marca más antigua ya no vale.
        terminal.onResize(() => {
          headScrolled = false;
        }),
      ];
    } else {
      for (const sub of subs) sub.dispose();
      subs = [];
      dropAll();
    }
  }

  return {
    /** ¿Se están fechando las líneas de este terminal? */
    get enabled() {
      return enabled;
    },

    setEnabled,

    /**
     * Hora (ms Unix) de la línea `line` del buffer normal: la de su marca o,
     * si no tiene, la de la más cercana por encima (aunque ya haya salido del
     * scrollback). `null` si no se sabe.
     * @param {number} line
     * @returns {number|null}
     */
    timeAt(line) {
      return stamps.timeAt(line);
    },

    /** Repasa qué etiquetas tocan a la vista (xterm lo pide tras cada repintado). */
    refresh,

    /** Marcas vivas y etiquetas creadas, para diagnóstico y tests. */
    stats() {
      return { marks: stamps.size, shown: shown.size };
    },

    /** Suelta todo; llamar antes de liberar el terminal. */
    dispose() {
      setEnabled(false);
    },
  };
}
