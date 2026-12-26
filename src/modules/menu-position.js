// @ts-check

/**
 * Posicionamiento de menús flotantes dentro del viewport.
 *
 * Los menús contextuales son elementos del DOM: dentro de la WebView no pueden
 * sobresalir de la ventana del SO, así que la única salida en ventanas pequeñas
 * es clampar la posición y, si ni siquiera caben, acotarlos con scroll interno.
 */

/** Margen mínimo entre el menú y el borde de la ventana, en px. */
export const MENU_VIEWPORT_MARGIN = 6;

/**
 * Clampa la esquina superior izquierda de un menú para que quede íntegro
 * dentro del viewport, con un margen de respeto en los cuatro bordes.
 *
 * Si el menú es más grande que el viewport, prioriza el borde superior
 * izquierdo (nunca devuelve valores por debajo del margen): el contenido
 * restante queda alcanzable con el scroll interno del menú.
 *
 * @param {number} x Coordenada solicitada (clic).
 * @param {number} y Coordenada solicitada (clic).
 * @param {number} menuWidth Ancho medido del menú.
 * @param {number} menuHeight Alto medido del menú.
 * @param {number} viewportWidth Ancho del viewport.
 * @param {number} viewportHeight Alto del viewport.
 * @param {number} [margin] Margen de respeto (por defecto `MENU_VIEWPORT_MARGIN`).
 * @returns {{ left: number, top: number }}
 */
export function clampMenuPosition(
  x,
  y,
  menuWidth,
  menuHeight,
  viewportWidth,
  viewportHeight,
  margin = MENU_VIEWPORT_MARGIN
) {
  return {
    left: Math.max(margin, Math.min(x, viewportWidth - menuWidth - margin)),
    top: Math.max(margin, Math.min(y, viewportHeight - menuHeight - margin)),
  };
}

/**
 * ¿Necesita el menú acotarse con scroll interno para caber en el viewport?
 *
 * @param {number} menuHeight Alto natural medido del menú.
 * @param {number} viewportHeight Alto del viewport.
 * @param {number} [margin] Margen de respeto por borde.
 * @returns {boolean}
 */
export function menuNeedsScroll(menuHeight, viewportHeight, margin = MENU_VIEWPORT_MARGIN) {
  return menuHeight > viewportHeight - margin * 2;
}

/**
 * Coloca un panel que cuelga de un botón: debajo si cabe; si no, encima si ahí
 * cabe entero; y si no cabe en ningún lado, en el que tenga más hueco, con un
 * alto máximo para que se desplace por dentro. Nunca se sale de la ventana ni
 * tapa el botón que lo abre.
 *
 * @param {{ left: number, right: number, top: number, bottom: number }} trigger Caja del botón.
 * @param {{ width: number, height: number }} size Tamaño natural del panel.
 * @param {{ width: number, height: number }} viewport Tamaño de la ventana.
 * @param {number} [margin] Separación con el botón y con los bordes.
 * @returns {{ left: number, top: number, maxHeight: number }}
 */
export function placeAnchoredPanel(trigger, size, viewport, margin = MENU_VIEWPORT_MARGIN) {
  const below = viewport.height - trigger.bottom - margin * 2;
  const above = trigger.top - margin * 2;
  const useBelow = size.height <= below || (size.height > above && below >= above);
  const maxHeight = Math.max(0, useBelow ? below : above);
  const top = useBelow
    ? trigger.bottom + margin
    : trigger.top - margin - Math.min(size.height, maxHeight);
  // Alineado al borde izquierdo del botón o, si se sale, al derecho.
  const left = trigger.left + size.width > viewport.width - margin
    ? trigger.right - size.width
    : trigger.left;
  return { left: Math.max(margin, left), top, maxHeight };
}
