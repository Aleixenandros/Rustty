// @ts-check
/**
 * Marcas de tiempo por línea del terminal: política y consulta, sin xterm.
 *
 * El terminal puede recibir cientos de miles de saltos de línea por segundo
 * (un `cat` de un log grande), así que no hay una marca por línea. Reglas:
 *
 *  - Como mucho **una marca cada `intervalMs`**. Las líneas que se cierran
 *    dentro de ese intervalo no llevan marca propia: heredan la anterior
 *    (llegaron «a la vez» a efectos humanos).
 *  - **Tope de marcas vivas** (`maxMarks`): al pasarlo se descartan las más
 *    antiguas. No es un tope de memoria —una marca son dos números— sino de
 *    trabajo: cada marca se ancla con un `Marker` de xterm, y xterm avisa a
 *    todos sus marcadores cada vez que el scrollback lleno expulsa una línea.
 *    Con N marcas vivas, una salida masiva paga N avisos por línea hasta que
 *    ella misma las expulsa (medido: ~12 ns por marca y línea).
 *  - La hora de una línea es la de **la marca más cercana por encima**
 *    (búsqueda binaria): la suya si la tiene, la heredada si no.
 *  - Una salida masiva expulsa las marcas del scrollback más deprisa de lo que
 *    nacen, así que la marca de la que heredan casi todas las líneas del buffer
 *    ya no existe. Por eso se guarda **el suelo**: la hora de la última marca
 *    que salió por arriba. Todo lo que queda por encima de la primera marca
 *    viva se escribió después de ella y hereda su hora.
 *
 * Aquí una marca es `{ time, anchor }`, y del ancla solo se lee `line`: el
 * índice **vivo** de la línea en el buffer (xterm lo va restando según el
 * scrollback expulsa líneas, y lo deja en -1 al retirar el marcador). Por eso
 * no se guarda ningún número de línea: se consulta siempre el del ancla. Las
 * marcas se mantienen ordenadas por línea; quien las ancla debe avisar con
 * `remove()` cuando xterm retira un marcador.
 */

/** Intervalo mínimo entre dos marcas (ms). */
export const LINE_STAMP_INTERVAL_MS = 250;

/** Marcas vivas como mucho por terminal. */
export const LINE_STAMP_MAX_MARKS = 2000;

/**
 * Ancla de una marca: en la app, un `IMarker` de xterm.
 * @typedef {{ readonly line: number }} LineAnchor
 */

/** @typedef {{ time: number, anchor: LineAnchor }} LineStamp */

/**
 * @param {{ intervalMs?: number, maxMarks?: number }} [opts]
 */
export function createLineStamps({
  intervalMs = LINE_STAMP_INTERVAL_MS,
  maxMarks = LINE_STAMP_MAX_MARKS,
} = {}) {
  const interval = Math.max(0, Number(intervalMs) || 0);
  const cap = Math.max(1, Math.floor(Number(maxMarks) || 1));
  /** Ordenadas por `anchor.line` ascendente (y, por tanto, por antigüedad). */
  /** @type {LineStamp[]} */
  const marks = [];
  let lastTime = -Infinity;
  /** Hora de la última marca expulsada por arriba; `null` si no se sabe. */
  /** @type {number|null} */
  let floor = null;

  /**
   * Índice de la primera marca cuya línea es mayor que `line`.
   * @param {number} line
   */
  function upperBound(line) {
    let lo = 0;
    let hi = marks.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (marks[mid].anchor.line <= line) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  return {
    /** Marcas vivas. */
    get size() {
      return marks.length;
    },

    /**
     * ¿Toca marca nueva? Es lo único que se evalúa por salto de línea, así
     * que es una resta. Un reloj que retrocede (ajuste de hora) no deja el
     * terminal sin marcas hasta que vuelva a alcanzar la última.
     * @param {number} now
     */
    due(now) {
      return now - lastTime >= interval || now < lastTime;
    },

    /**
     * Añade la marca de `anchor`. Devuelve las que salen por ello, para que
     * quien las ancló libere sus marcadores:
     *  - las que estaban en esa línea o por debajo: el cursor ha vuelto a
     *    subir y lo que marcaban se está reescribiendo (un progreso de varias
     *    líneas que se repinta), así que su hora ya no vale;
     *  - las más antiguas, si se supera el tope.
     * @param {LineAnchor} anchor
     * @param {number} now
     * @returns {LineStamp[]}
     */
    add(anchor, now) {
      /** @type {LineStamp[]} */
      const out = [];
      const line = anchor.line;
      while (marks.length && marks[marks.length - 1].anchor.line >= line) {
        out.push(/** @type {LineStamp} */ (marks.pop()));
      }
      marks.push({ time: now, anchor });
      lastTime = now;
      while (marks.length > cap) {
        out.push(/** @type {LineStamp} */ (marks.shift()));
        // Sus líneas siguen en el buffer y ya nadie las sigue: lo que quede
        // por encima de la primera marca viva se queda sin hora, que es mejor
        // que heredar una que ya no es la suya.
        floor = null;
      }
      return out;
    },

    /**
     * Retira la marca de un ancla que xterm ha dado de baja. Lo normal es que
     * sea la más antigua (la línea salió del scrollback), así que se busca
     * desde el principio.
     *
     * `scrolledOff` dice que la línea salió del buffer **por arriba** (y no
     * que se borró en pantalla). Si además era la más antigua, su hora pasa a
     * ser el suelo: la de las líneas que quedan por encima de la siguiente.
     * @param {LineAnchor} anchor
     * @param {boolean} [scrolledOff]
     * @returns {LineStamp|null}
     */
    remove(anchor, scrolledOff = false) {
      for (let i = 0; i < marks.length; i++) {
        if (marks[i].anchor !== anchor) continue;
        const stamp = marks.splice(i, 1)[0];
        if (i === 0 && scrolledOff) floor = stamp.time;
        return stamp;
      }
      return null;
    },

    /**
     * Marca que da la hora a la línea `line`: la más cercana por encima (o la
     * suya). `null` si la línea es anterior a todas las marcas vivas.
     * @param {number} line
     * @returns {LineStamp|null}
     */
    at(line) {
      const i = upperBound(line);
      if (i === 0) return null;
      const stamp = marks[i - 1];
      return stamp.anchor.line < 0 ? null : stamp;
    },

    /**
     * Hora de la línea `line`: la de su marca o la que hereda —de la marca más
     * cercana por encima o, si ya no queda ninguna, del suelo—. `null` si no
     * se sabe.
     * @param {number} line
     * @returns {number|null}
     */
    timeAt(line) {
      if (!(line >= 0)) return null;
      const i = upperBound(line);
      if (i === 0) return floor;
      const stamp = marks[i - 1];
      return stamp.anchor.line < 0 ? null : stamp.time;
    },

    /**
     * Marcas propias de las líneas `first`…`last` (ambas incluidas), en orden.
     * @param {number} first
     * @param {number} last
     * @returns {LineStamp[]}
     */
    between(first, last) {
      /** @type {LineStamp[]} */
      const out = [];
      for (let i = first > 0 ? upperBound(first - 1) : 0; i < marks.length; i++) {
        const line = marks[i].anchor.line;
        if (line > last) break;
        if (line >= first) out.push(marks[i]);
      }
      return out;
    },

    /** La marca más antigua, o `null`. */
    first() {
      return marks.length ? marks[0] : null;
    },

    /**
     * Vacía el registro y devuelve lo que había, para liberar sus anclas.
     * @returns {LineStamp[]}
     */
    clear() {
      lastTime = -Infinity;
      floor = null;
      return marks.splice(0, marks.length);
    },
  };
}
