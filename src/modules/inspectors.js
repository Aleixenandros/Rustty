// @ts-check
// Inspectores del terminal: los paneles que se abren a la derecha de una
// sesión (bloques de comando, nota de la conexión y diagnóstico de la
// conexión). Comparten sitio, ancho y aspecto; aquí vive lo que se puede
// decidir sin DOM: qué se cierra al abrir uno, y cuánto puede medir el cajón.
//
// Antes cada uno tenía su geometría (uno flotaba con margen, otro iba pegado
// al borde, el tercero era un recuadro abajo) y, abiertos a la vez, se tapaban.

/** Los inspectores que existen, en el orden en que se cierran. */
export const INSPECTOR_KINDS = /** @type {const} */ (["blocks", "runbook", "connlog"]);

/** @typedef {typeof INSPECTOR_KINDS[number]} InspectorKind */

/** Ancho de serie del cajón, en píxeles CSS. */
export const INSPECTOR_WIDTH_DEFAULT = 400;
/** Por debajo de esto no cabe ni la cabecera con sus botones. */
export const INSPECTOR_WIDTH_MIN = 280;
/** Tope absoluto: más ancho ya no es un panel lateral. */
export const INSPECTOR_WIDTH_MAX = 960;
/** Parte del pane que el cajón puede ocupar como mucho (el resto es terminal). */
export const INSPECTOR_MAX_FRACTION = 0.7;
/** Paso de las flechas del teclado sobre el tirador. */
export const INSPECTOR_KEY_STEP = 24;

/**
 * Ancho válido más cercano a `px`. `paneWidth` (píxeles CSS del pane, ya
 * descontado el zoom) acota el máximo a su 70 %; sin él manda el tope absoluto.
 * Un pane más estrecho que el mínimo gana: el cajón nunca se sale de él.
 * @param {unknown} px
 * @param {number} [paneWidth]
 * @returns {number}
 */
export function clampInspectorWidth(px, paneWidth) {
  const wanted = Number(px);
  let max = INSPECTOR_WIDTH_MAX;
  if (Number.isFinite(paneWidth) && Number(paneWidth) > 0) {
    max = Math.min(max, Math.floor(Number(paneWidth) * INSPECTOR_MAX_FRACTION));
  }
  const min = Math.min(INSPECTOR_WIDTH_MIN, max);
  if (!Number.isFinite(wanted)) return Math.max(min, Math.min(max, INSPECTOR_WIDTH_DEFAULT));
  return Math.round(Math.max(min, Math.min(max, wanted)));
}

/**
 * Lee el ancho guardado (`localStorage`). Devuelve `null` si no hay nada
 * aprovechable, para que mande el valor de la hoja de estilos.
 * @param {string | null | undefined} raw
 * @returns {number | null}
 */
export function parseStoredInspectorWidth(raw) {
  if (raw == null || String(raw).trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return clampInspectorWidth(n);
}

/**
 * Ancho del cajón durante un arrastre del tirador de su borde izquierdo: el
 * cajón está pegado a la derecha del pane, así que mide lo que queda entre el
 * puntero y ese borde. Las coordenadas del puntero vienen en píxeles de la
 * ventana y el cajón está escalado por el zoom de la interfaz: se divide.
 * @param {{ paneRight: number, pointerX: number, zoom?: number, paneWidth?: number }} drag
 * @returns {number}
 */
export function inspectorWidthFromPointer({ paneRight, pointerX, zoom = 1, paneWidth }) {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const usable = Number.isFinite(paneWidth) ? Number(paneWidth) / z : undefined;
  return clampInspectorWidth((paneRight - pointerX) / z, usable);
}

/**
 * Ancho tras pulsar una tecla sobre el tirador (accesible sin ratón). La
 * flecha izquierda ensancha (el borde se mueve a la izquierda), la derecha
 * estrecha; Inicio y Fin van a los extremos. `null` si la tecla no es suya.
 * @param {number} current
 * @param {string} key
 * @param {number} [paneWidth]
 * @returns {number | null}
 */
export function inspectorWidthFromKey(current, key, paneWidth) {
  switch (key) {
    case "ArrowLeft": return clampInspectorWidth(current + INSPECTOR_KEY_STEP, paneWidth);
    case "ArrowRight": return clampInspectorWidth(current - INSPECTOR_KEY_STEP, paneWidth);
    case "Home": return clampInspectorWidth(INSPECTOR_WIDTH_MIN, paneWidth);
    case "End": return clampInspectorWidth(INSPECTOR_WIDTH_MAX, paneWidth);
    default: return null;
  }
}

/**
 * Qué inspectores hay que cerrar para abrir `opening`: todos los demás que
 * estén abiertos en esa sesión. Ocupan el mismo sitio, así que abrir uno es
 * cambiar de inspector, no apilar otro encima.
 * @param {Iterable<string>} open  Los abiertos ahora en la sesión.
 * @param {string} opening  El que se va a abrir.
 * @returns {InspectorKind[]}
 */
export function inspectorsToClose(open, opening) {
  const set = new Set(open);
  return INSPECTOR_KINDS.filter((kind) => kind !== opening && set.has(kind));
}
