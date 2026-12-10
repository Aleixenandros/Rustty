// @ts-check
/**
 * Núcleo **puro** del manejo por teclado del listado del panel de archivos.
 *
 * Hasta ahora el listado solo respondía a Supr y F2: no había cursor, las
 * flechas no hacían nada y, sobre todo, pulsar una letra no llevaba a los
 * ficheros que empiezan por ella, que es lo primero que se espera de un
 * explorador de archivos. Aquí vive la parte que se puede probar sin DOM:
 *
 * - `typeAheadPush` / `typeAheadFind` — «saltar al escribir»: las teclas que
 *   llegan seguidas se acumulan en un prefijo y el cursor va a la primera
 *   entrada que empieza así; la misma letra repetida recorre las que empiezan
 *   por ella.
 * - `listKeyAction` — qué significa cada tecla dentro del listado.
 * - `moveCursorIndex`, `scrollTopToReveal` — la aritmética del cursor, también
 *   con el listado virtualizado (donde la fila de destino puede no existir).
 * - `childNameToward` — al subir de carpeta, en cuál de las hijas estaba el
 *   usuario, para dejarle el cursor encima.
 * - `selectionSummary` — el recuento y el tamaño de lo seleccionado.
 */
import { foldSearchText } from "../connection-search.js";

/** Pausa a partir de la cual una tecla empieza un prefijo nuevo. */
export const TYPE_AHEAD_TIMEOUT_MS = 1000;

/**
 * @typedef {{ buffer: string, at: number }} TypeAheadState
 */

/**
 * Suma una tecla al prefijo de «saltar al escribir». Pasado el plazo desde la
 * anterior, el prefijo vuelve a empezar con esta tecla.
 *
 * @param {TypeAheadState|null|undefined} state
 * @param {string} char
 * @param {number} now Marca de tiempo en milisegundos.
 * @param {number} [timeout]
 * @returns {TypeAheadState}
 */
export function typeAheadPush(state, char, now, timeout = TYPE_AHEAD_TIMEOUT_MS) {
  const fresh = !state || !state.buffer || now - state.at > timeout;
  return { buffer: (fresh ? "" : state.buffer) + char, at: now };
}

/**
 * Si el prefijo sigue vivo: dentro del plazo, un espacio es parte del nombre
 * («Mis documentos») y no la tecla de marcar la fila.
 *
 * @param {TypeAheadState|null|undefined} state
 * @param {number} now
 * @param {number} [timeout]
 * @returns {boolean}
 */
export function typeAheadActive(state, now, timeout = TYPE_AHEAD_TIMEOUT_MS) {
  return Boolean(state?.buffer) && now - /** @type {TypeAheadState} */ (state).at <= timeout;
}

/** Nombre preparado para comparar: minúsculas y sin acentos. */
export const foldName = foldSearchText;

/**
 * Busca, dando la vuelta al final, la primera posición desde `start` que
 * cumple `test`. -1 si ninguna.
 *
 * @param {number} total
 * @param {number} start
 * @param {(i: number) => boolean} test
 * @returns {number}
 */
function findFrom(total, start, test) {
  for (let k = 0; k < total; k++) {
    const i = (((start + k) % total) + total) % total;
    if (test(i)) return i;
  }
  return -1;
}

/**
 * A qué fila lleva el prefijo tecleado.
 *
 * - Una sola letra busca **a partir de la fila siguiente** al cursor: pulsarla
 *   otra vez pasado el plazo va a la próxima que empieza por ella.
 * - Un prefijo más largo busca **desde la fila del cursor**: si «b» llevó a
 *   «backup» y luego se teclea «a», el cursor se queda en «backup».
 * - La misma letra repetida («bbb») sin ninguna entrada que empiece así recorre
 *   las que empiezan por esa letra, como en los exploradores de archivos.
 * - Si nada empieza por el prefijo, vale también tras el punto de un fichero
 *   oculto («ba» encuentra «.bashrc») y, con dos letras o más, en cualquier
 *   parte del nombre.
 *
 * @param {string[]} folded Nombres del listado ya pasados por `foldName`, en
 *   el orden en que se ven.
 * @param {string} buffer Prefijo tecleado.
 * @param {number} current Índice del cursor, o -1 si no hay.
 * @returns {{ index: number, match: "prefix"|"contains"|null }}
 */
export function typeAheadFind(folded, buffer, current) {
  const total = Array.isArray(folded) ? folded.length : 0;
  const needle = foldName(buffer);
  if (!total || !needle) return { index: -1, match: null };
  const from = Math.max(0, current);
  const single = [...needle].length === 1;
  const start = single ? (current < 0 ? 0 : current + 1) : from;

  const prefix = (/** @type {string} */ p) => findFrom(total, start, (i) => folded[i].startsWith(p));
  let index = prefix(needle);
  if (index < 0) {
    const first = [...needle][0];
    const repeated = !single && [...needle].every((ch) => ch === first);
    if (repeated) index = findFrom(total, current < 0 ? 0 : current + 1, (i) => folded[i].startsWith(first));
  }
  if (index < 0) {
    index = findFrom(total, start, (i) => folded[i].startsWith(".") && folded[i].slice(1).startsWith(needle));
  }
  if (index >= 0) return { index, match: "prefix" };
  if (!single) {
    index = findFrom(total, from, (i) => folded[i].includes(needle));
    if (index >= 0) return { index, match: "contains" };
  }
  return { index: -1, match: null };
}

/**
 * @typedef {"next"|"prev"|"first"|"last"|"pageNext"|"pagePrev"} MoveTarget
 * @typedef {{ type: "move", to: MoveTarget, extend: boolean, keep: boolean }
 *   | { type: "open" } | { type: "parent" }
 *   | { type: "history", dir: "back"|"forward" }
 *   | { type: "selectAll" } | { type: "escape" } | { type: "toggle" }
 *   | { type: "refresh" } | { type: "menu" } | { type: "type", char: string }} ListKeyAction
 * @typedef {{ key: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean,
 *   shiftKey?: boolean, isComposing?: boolean,
 *   getModifierState?: (key: string) => boolean }} KeyLike
 */

/** @type {Record<string, MoveTarget>} */
const MOVES = {
  ArrowDown: "next",
  ArrowUp: "prev",
  Home: "first",
  End: "last",
  PageDown: "pageNext",
  PageUp: "pagePrev",
};

/**
 * Qué hace una tecla con el foco en el listado. `null` si no es suya: sigue
 * su camino (atajos de la app, F2, Supr…).
 *
 * - Flechas, Inicio/Fin y RePág/AvPág mueven el cursor y seleccionan esa fila;
 *   con Mayús seleccionan el tramo desde el ancla; con Ctrl (Cmd) mueven solo
 *   el cursor, sin tocar la selección.
 * - Intro (o Alt+↓, Cmd+↓ en un Mac) abre: entra en la carpeta o transfiere.
 * - Retroceso (o Alt+↑, Cmd+↑) sube a la carpeta madre; Alt+← / Alt+→ van por
 *   el historial.
 * - Ctrl+A selecciona todo; Espacio (sin prefijo en curso) marca o desmarca la
 *   fila del cursor; Esc deshace lo último (prefijo, filtro o selección); F5
 *   vuelve a leer la carpeta; la tecla Menú (o Mayús+F10) abre el menú del
 *   clic derecho sobre la fila del cursor.
 * - Cualquier otro carácter imprimible es «saltar al escribir». AltGr cuenta
 *   como carácter (la «@» o la «€» de un teclado español), no como Alt.
 *
 * @param {KeyLike} ev
 * @param {{ typing?: boolean }} [opts] `typing`: hay un prefijo vivo.
 * @returns {ListKeyAction|null}
 */
export function listKeyAction(ev, { typing = false } = {}) {
  if (!ev || ev.isComposing) return null;
  const key = String(ev.key || "");
  const altGraph = Boolean(ev.getModifierState?.("AltGraph"));
  const mod = Boolean(ev.ctrlKey || ev.metaKey) && !altGraph;
  const alt = Boolean(ev.altKey) && !altGraph;
  const shift = Boolean(ev.shiftKey);

  if (alt) {
    if (mod) return null;
    if (key === "ArrowUp") return { type: "parent" };
    if (key === "ArrowDown") return { type: "open" };
    if (key === "ArrowLeft") return { type: "history", dir: "back" };
    if (key === "ArrowRight") return { type: "history", dir: "forward" };
    return null;
  }
  if (ev.metaKey && !ev.ctrlKey && !shift) {
    // Finder: Cmd+↑ sube y Cmd+↓ abre.
    if (key === "ArrowUp") return { type: "parent" };
    if (key === "ArrowDown") return { type: "open" };
  }
  if (Object.prototype.hasOwnProperty.call(MOVES, key)) {
    return { type: "move", to: MOVES[key], extend: shift, keep: mod };
  }
  if (key === "Enter") return mod ? null : { type: "open" };
  if (key === "Backspace") return mod || shift ? null : { type: "parent" };
  if (key === "Escape") return mod || shift ? null : { type: "escape" };
  if (key === "F5") return mod || shift ? null : { type: "refresh" };
  if (key === "ContextMenu" && !mod) return { type: "menu" };
  if (key === "F10" && shift && !mod) return { type: "menu" };
  if (mod && !shift && key.toLowerCase() === "a") return { type: "selectAll" };
  if (key === " ") {
    if (typing && !mod) return { type: "type", char: " " };
    return { type: "toggle" };
  }
  if (mod) return null;
  if ([...key].length === 1 && key.trim()) return { type: "type", char: key };
  return null;
}

/**
 * Nueva posición del cursor. Sin cursor (-1), cualquier movimiento lo pone en
 * la primera fila, salvo «Fin», que va a la última. Con el listado vacío, -1.
 *
 * @param {number} current
 * @param {number} total
 * @param {MoveTarget} to
 * @param {number} [page] Filas que avanza RePág/AvPág.
 * @returns {number}
 */
export function moveCursorIndex(current, total, to, page = 10) {
  const count = Math.max(0, Math.trunc(total) || 0);
  if (!count) return -1;
  const last = count - 1;
  const step = Math.max(1, Math.trunc(page) || 1);
  if (to === "first") return 0;
  if (to === "last") return last;
  if (current < 0 || current > last) return 0;
  switch (to) {
    case "next": return Math.min(last, current + 1);
    case "prev": return Math.max(0, current - 1);
    case "pageNext": return Math.min(last, current + step);
    case "pagePrev": return Math.max(0, current - step);
    default: return current;
  }
}

/**
 * `scrollTop` que deja la fila `index` a la vista moviendo lo mínimo: si ya
 * se ve entera, el mismo; si queda por encima, alineada arriba; por debajo,
 * alineada abajo. Funciona aunque la fila no esté pintada (listado
 * virtualizado): todas miden `rowHeight`.
 *
 * @param {object} opts
 * @param {number} opts.index
 * @param {number} opts.rowHeight
 * @param {number} opts.scrollTop
 * @param {number} opts.viewportHeight
 * @param {number} [opts.offset] Relleno del contenedor antes de la primera fila.
 * @returns {number}
 */
export function scrollTopToReveal({ index, rowHeight, scrollTop, viewportHeight, offset = 0 }) {
  const h = rowHeight > 0 ? rowHeight : 0;
  const current = Math.max(0, scrollTop || 0);
  if (!h || index < 0) return current;
  const top = offset + index * h;
  const bottom = top + h;
  const height = Math.max(0, viewportHeight || 0);
  if (top < current) return Math.max(0, top);
  if (bottom > current + height) return Math.max(0, bottom - height);
  return current;
}

/**
 * Trozos de una ruta, aceptando «/» y «\» (el lado local puede ser Windows).
 * @param {string} path
 * @returns {string[]}
 */
function pathParts(path) {
  return String(path || "").split(/[\\/]+/).filter(Boolean);
}

/**
 * Nombre de la carpeta hija de `ancestor` por la que se llega a `descendant`:
 * de `/srv/www/app` a `/srv`, «www». `null` si `ancestor` no contiene a
 * `descendant` (o son la misma). Sirve para que, al subir, el cursor quede en
 * la carpeta de la que se viene, como en cualquier explorador.
 *
 * @param {string} ancestor
 * @param {string} descendant
 * @returns {string|null}
 */
export function childNameToward(ancestor, descendant) {
  if (!ancestor || !descendant) return null;
  const up = pathParts(ancestor);
  const down = pathParts(descendant);
  if (down.length <= up.length) return null;
  for (let i = 0; i < up.length; i++) {
    if (up[i] !== down[i]) return null;
  }
  return down[up.length];
}

/**
 * Recuento del listado y de lo seleccionado. El tamaño solo suma ficheros:
 * el de una carpeta no se conoce sin recorrerla.
 *
 * @param {{ path: string, is_dir?: boolean, size?: number }[]} rows
 * @param {Set<string>} selected
 * @returns {{ total: number, selected: number, selectedBytes: number, selectedDirs: number }}
 */
export function selectionSummary(rows, selected) {
  const list = Array.isArray(rows) ? rows : [];
  let count = 0;
  let bytes = 0;
  let dirs = 0;
  if (selected?.size) {
    for (const row of list) {
      if (!selected.has(row.path)) continue;
      count++;
      if (row.is_dir) dirs++;
      else bytes += Number(row.size) > 0 ? Number(row.size) : 0;
    }
  }
  return { total: list.length, selected: count, selectedBytes: bytes, selectedDirs: dirs };
}
