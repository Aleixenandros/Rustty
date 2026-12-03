// @ts-check
// Actualización de una lista de hijos por clave, sin vaciar el contenedor.
//
// Un panel que se repinta con cada muestra (el monitor de recursos, cada pocos
// segundos) no puede hacerlo con `innerHTML`: destruye los nodos que el usuario
// tiene debajo del ratón o seleccionados, reinicia sus `:hover` y sus
// transiciones, y obliga al navegador a recalcular el diseño entero. Aquí cada
// elemento se identifica por una clave: los que siguen se reutilizan (y solo se
// mueven si cambió su posición), los nuevos se crean y los que ya no están se
// retiran.
//
// No depende del DOM más que por cinco miembros del contenedor
// (`firstElementChild`, `insertBefore`) y de sus hijos (`nextElementSibling`,
// `remove`, `dataset`), así que se prueba con un contenedor de mentira.

/**
 * @template T
 * @typedef {object} KeyedListOptions
 * @property {(item: T, index: number) => string | number} key  Clave estable del elemento.
 * @property {(item: T, index: number) => any} create  Crea el nodo de un elemento nuevo (sin rellenar).
 * @property {(el: any, item: T, index: number) => void} update  Pone al día un nodo, nuevo o reutilizado.
 */

/**
 * Deja los hijos de `parent` en el orden de `items`, reutilizando los nodos
 * cuya clave ya estaba. Los hijos sin clave (un aviso «sin resultados», por
 * ejemplo) se retiran.
 *
 * Con dos elementos de la misma clave, el primero reutiliza el nodo y el
 * segundo estrena uno: nunca se pinta menos de lo que hay.
 *
 * @template T
 * @param {any} parent
 * @param {readonly T[]} items
 * @param {KeyedListOptions<T>} opts
 * @returns {{ created: number, reused: number, removed: number, moved: number }}
 *   Qué hizo, para pruebas y diagnóstico.
 */
export function syncKeyedChildren(parent, items, opts) {
  /** @type {Map<string, any>} */
  const existing = new Map();
  /** @type {any[]} */
  const stale = [];
  for (let el = parent.firstElementChild; el; el = el.nextElementSibling) {
    const k = el.dataset ? el.dataset.key : undefined;
    // Sin clave, o clave repetida de una pasada anterior: sobra.
    if (k == null || existing.has(k)) stale.push(el);
    else existing.set(k, el);
  }

  const stats = { created: 0, reused: 0, removed: 0, moved: 0 };
  let cursor = parent.firstElementChild;
  items.forEach((item, index) => {
    const k = String(opts.key(item, index));
    let el = existing.get(k);
    if (el) {
      existing.delete(k);
      stats.reused++;
    } else {
      el = opts.create(item, index);
      el.dataset.key = k;
      stats.created++;
    }
    opts.update(el, item, index);
    if (el === cursor) {
      cursor = cursor.nextElementSibling;
    } else {
      // Nuevo, o reutilizado fuera de sitio: va delante del cursor. Los nodos
      // que sobran quedan detrás y se retiran al final.
      if (el.parentNode === parent) stats.moved++;
      parent.insertBefore(el, cursor);
    }
  });

  for (const el of existing.values()) stale.push(el);
  for (const el of stale) {
    el.remove();
    stats.removed++;
  }
  return stats;
}

/**
 * Escribe un texto en un nodo solo si cambió: asignar `textContent` sustituye
 * el nodo de texto aunque el valor sea el mismo, y con él se va la selección
 * que el usuario tuviera hecha.
 * @param {any} el
 * @param {string} text
 */
export function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

/**
 * Pone un atributo solo si cambió (evita invalidar estilos sin motivo).
 * @param {any} el
 * @param {string} name
 * @param {string} value
 */
export function setAttr(el, name, value) {
  if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
}
