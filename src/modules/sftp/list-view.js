// @ts-check
/**
 * Núcleo **puro** de la lista de ficheros del panel SFTP.
 *
 * Hasta ahora el panel recibía el listado completo, lo ordenaba y lo escupía en
 * un único `innerHTML` con cinco escuchadores por fila. Con un directorio de
 * decenas de miles de entradas eso son cientos de miles de nodos y
 * escuchadores: la WebView se congela y el panel deja de responder. Aquí vive
 * la aritmética que permite pintar **solo las filas visibles**, sin tocar el
 * DOM ni el estado de la app, para poder probarla de verdad.
 *
 * Tres piezas independientes:
 *
 * - `visibleRange` — qué tramo del listado cae dentro del viewport y cuánto
 *   relleno hay que dejar arriba y abajo para que la barra de scroll siga
 *   midiendo el listado entero.
 * - `filterEntries` — el filtro de la caja de búsqueda (subcadena o patrón con
 *   comodines, sin distinguir acentos), que antes se aplicaba marcando clases
 *   sobre filas ya pintadas (imposible cuando la fila no existe).
 * - `selectionAfter*` — las reglas de selección, que dejan de vivir en las
 *   clases del DOM para poder sobrevivir a que una fila se despinte al salir
 *   del viewport.
 */
import { foldSearchText } from "../connection-search.js";

/**
 * A partir de cuántas entradas se pinta virtualizado. Por debajo se pinta el
 * listado entero: es el caso de siempre (decenas de ficheros), no cuesta nada y
 * así el comportamiento conocido —incluido el scroll del navegador— no cambia.
 */
export const VIRTUAL_THRESHOLD = 200;

/** Filas de más que se pintan por encima y por debajo del viewport. */
export const OVERSCAN = 12;

/** Altura de fila supuesta cuando todavía no se ha podido medir una real. */
export const FALLBACK_ROW_HEIGHT = 28;

/**
 * @typedef {object} VisibleRange
 * @property {number} start Índice de la primera fila a pintar (incluido).
 * @property {number} end Índice de la última fila a pintar (excluido).
 * @property {number} padTop Píxeles de relleno por encima de la primera fila.
 * @property {number} padBottom Píxeles de relleno por debajo de la última.
 */

/**
 * Tramo de filas a pintar para un scroll dado.
 *
 * `padTop`/`padBottom` sustituyen a las filas que no se pintan, de modo que la
 * altura total del contenedor —y por tanto la barra de scroll— sea la misma que
 * si estuvieran todas. El overscan evita que un scroll rápido enseñe hueco.
 *
 * @param {object} opts
 * @param {number} opts.scrollTop Desplazamiento actual del contenedor.
 * @param {number} opts.viewportHeight Altura visible del contenedor.
 * @param {number} opts.rowHeight Altura de una fila, en píxeles.
 * @param {number} opts.total Entradas del listado.
 * @param {number} [opts.overscan]
 * @returns {VisibleRange}
 */
export function visibleRange({ scrollTop, viewportHeight, rowHeight, total, overscan = OVERSCAN }) {
  const count = Math.max(0, Math.trunc(total) || 0);
  if (count === 0) return { start: 0, end: 0, padTop: 0, padBottom: 0 };

  // Una altura de fila no positiva (panel oculto, medida imposible) haría una
  // división por cero y un rango absurdo: se pinta todo, que siempre es válido.
  const h = rowHeight > 0 ? rowHeight : 0;
  if (!h) return { start: 0, end: count, padTop: 0, padBottom: 0 };

  const top = Math.max(0, scrollTop || 0);
  const height = Math.max(0, viewportHeight || 0);
  const pad = Math.max(0, Math.trunc(overscan) || 0);

  const first = Math.max(0, Math.floor(top / h) - pad);
  const visible = Math.ceil(height / h) + pad * 2 + 1;
  const start = Math.min(first, count);
  const end = Math.min(count, start + visible);

  return {
    start,
    end,
    padTop: start * h,
    padBottom: (count - end) * h,
  };
}

/**
 * Comprobador de nombres para el filtro del panel, o `null` si el término está
 * vacío. Sin distinguir mayúsculas ni acentos («cancion» encuentra
 * «Canción.mp3»). Con `*` o `?` el término es un patrón de nombre completo,
 * como en un shell: `*.log` son los que acaban en «.log», `copia-??.tar` los de
 * dos caracteres en medio. Sin comodines, basta con que aparezca en cualquier
 * parte del nombre.
 *
 * @param {string} term
 * @returns {((name: unknown) => boolean)|null}
 */
export function nameMatcher(term) {
  const raw = String(term || "").trim();
  if (!raw) return null;
  const needle = foldSearchText(raw);
  if (/[*?]/.test(needle)) {
    const source = [...needle]
      .map((ch) => (ch === "*" ? ".*" : ch === "?" ? "." : ch.replace(/[.+^${}()|[\]\\]/g, "\\$&")))
      .join("");
    const re = new RegExp(`^${source}$`, "su");
    return (name) => re.test(foldSearchText(name));
  }
  return (name) => foldSearchText(name).includes(needle);
}

/**
 * Filtra el listado con `nameMatcher`. Un término vacío devuelve **el mismo
 * array** (no una copia): el filtro inactivo no debe costar una copia de
 * decenas de miles de elementos.
 *
 * @template {{ name?: string }} T
 * @param {T[]} entries
 * @param {string} term
 * @returns {T[]}
 */
export function filterEntries(entries, term) {
  const list = Array.isArray(entries) ? entries : [];
  const matches = nameMatcher(term);
  if (!matches) return list;
  return list.filter((e) => matches(e?.name || ""));
}

/**
 * Selección resultante de pulsar sobre una fila.
 *
 * `toggle` (Ctrl/Cmd/Alt) suma o resta esa fila; sin modificador la selección
 * pasa a ser solo esa fila. Devuelve un `Set` nuevo — el llamador decide si
 * repinta, y comparar identidades es más barato que comparar contenidos.
 *
 * @param {Set<string>} selected Claves seleccionadas ahora.
 * @param {string} key Clave de la fila pulsada.
 * @param {boolean} toggle
 * @returns {Set<string>}
 */
export function selectionAfterClick(selected, key, toggle) {
  if (!toggle) return new Set([key]);
  const next = new Set(selected);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

/**
 * Selección resultante de Mayús+clic: el tramo entre la fila de anclaje (la
 * última pulsada sin Mayús) y la pulsada, ambas incluidas, en el orden en que
 * se ven. Con `additive` (Ctrl además de Mayús) el tramo se suma a lo que
 * ya había; sin él, lo sustituye. Sin anclaje válido —primera pulsación, o el
 * anclaje ya no está en el listado— se comporta como un clic normal.
 *
 * @param {Set<string>} selected
 * @param {string[]} keys Claves del listado visible, en orden.
 * @param {string|null|undefined} anchor
 * @param {string} key Clave de la fila pulsada.
 * @param {boolean} additive
 * @returns {Set<string>}
 */
export function selectionAfterRangeClick(selected, keys, anchor, key, additive) {
  const to = keys.indexOf(key);
  const from = anchor == null ? -1 : keys.indexOf(anchor);
  if (to < 0) return selected;
  if (from < 0) return selectionAfterClick(selected, key, additive);
  const next = additive ? new Set(selected) : new Set();
  const [a, b] = from <= to ? [from, to] : [to, from];
  for (let i = a; i <= b; i++) next.add(keys[i]);
  return next;
}

/**
 * Qué hace un clic con los modificadores que lleva. Ctrl (Cmd en macOS) suma o
 * resta una fila y Mayús selecciona un tramo, como en un explorador de
 * archivos. Alt no es un modificador de selección: un clic con Alt (o AltGr)
 * no toca la selección (`ignore`).
 *
 * @param {{ ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean, shiftKey?: boolean,
 *   getModifierState?: (key: string) => boolean }} ev
 * @returns {{ toggle: boolean, range: boolean, ignore: boolean }}
 */
export function selectionModifiers(ev) {
  const ignore = Boolean(ev.altKey) || Boolean(ev.getModifierState?.("AltGraph"));
  return { toggle: Boolean(ev.ctrlKey || ev.metaKey), range: Boolean(ev.shiftKey), ignore };
}

/**
 * Selección resultante de una acción que necesita a la fila dentro (menú
 * contextual, arrastre): si ya estaba seleccionada se respeta la selección
 * múltiple; si no, pasa a ser la única.
 *
 * @param {Set<string>} selected
 * @param {string} key
 * @returns {Set<string>}
 */
export function selectionForRowAction(selected, key) {
  if (selected.has(key)) return selected;
  return new Set([key]);
}

/**
 * Poda de la selección tras cambiar el listado (navegar, refrescar, filtrar):
 * sobrevive lo que sigue existiendo. Sin esto, borrar un fichero seleccionado y
 * refrescar dejaría su clave dentro para siempre, y una operación posterior
 * actuaría sobre algo que ya no está.
 *
 * @param {Set<string>} selected
 * @param {Iterable<string>} keys Claves presentes en el listado nuevo.
 * @returns {Set<string>}
 */
export function pruneSelection(selected, keys) {
  const alive = keys instanceof Set ? keys : new Set(keys);
  const next = new Set();
  for (const key of selected) if (alive.has(key)) next.add(key);
  return next;
}
