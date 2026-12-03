// @ts-check
/**
 * Presupuesto de los ficheros de importación y su error con código.
 *
 * Un fichero de importación es **entrada hostil**: lo elige el usuario, pero lo
 * ha escrito otro programa (o alguien que quiere colgar la interfaz). La cuota
 * de tamaño (`FILE_READ_LIMITS.importer`) acota lo que se lee, no lo que cuesta
 * recorrerlo: el asistente pinta un nodo por conexión y varios recorridos son
 * recursivos. De ahí los tres topes; fuente única para el frontend, espejo de
 * `MAX_NODES` / `MAX_DEPTH` de `asbru.rs`.
 *
 * Al superar un tope **se falla** con un `ImportError`; nunca se poda en
 * silencio, porque el usuario creería haber importado todo.
 */

/** Conexiones y carpetas que puede declarar un fichero importado. */
export const MAX_IMPORT_NODES = 20000;

/** Niveles de carpetas (y de etiquetas XML anidadas) que se aceptan. */
export const MAX_IMPORT_DEPTH = 64;

/**
 * Piezas que se guardan de un fichero antes de traducirlas a conexiones:
 * elementos y atributos XML, claves de un INI, celdas de un CSV. Una conexión
 * real ocupa una veintena; el margen deja pasar cualquier fichero legítimo y
 * corta el que solo busca agotar la memoria.
 */
export const MAX_IMPORT_ITEMS = MAX_IMPORT_NODES * 32;

/**
 * Error de importación con un código estable que el asistente traduce (los
 * módulos puros no llaman a `t()`). Códigos: `too_many`, `too_deep`, `too_big`,
 * `binary`, `xml`, `xml_doctype`, `csv_no_host`, `csv_quote` y `not_<origen>`.
 */
export class ImportError extends Error {
  /**
   * @param {string} code
   * @param {string|number} [detail] dato para el mensaje (el tope superado, la línea…)
   */
  constructor(code, detail = "") {
    super(detail === "" ? code : `${code}|${detail}`);
    this.name = "ImportError";
    /** @type {string} */
    this.code = code;
    /** @type {string} */
    this.detail = String(detail);
  }
}

/**
 * Contador de nodos y comprobación de profundidad de un árbol importado.
 * @returns {{ take: () => string, depth: (levels: number) => void, count: () => number }}
 */
export function createBudget() {
  let used = 0;
  return {
    /** Reserva un nodo y devuelve su identificador (`iw-N`). */
    take() {
      if (used >= MAX_IMPORT_NODES) throw new ImportError("too_many", MAX_IMPORT_NODES);
      return `iw-${used++}`;
    },
    /**
     * Comprueba que un nodo con `levels` carpetas por encima cabe.
     * @param {number} levels
     */
    depth(levels) {
      if (levels > MAX_IMPORT_DEPTH) throw new ImportError("too_deep", MAX_IMPORT_DEPTH);
    },
    count: () => used,
  };
}

/**
 * Contador de piezas crudas (ver `MAX_IMPORT_ITEMS`).
 * @param {number} [max]
 * @returns {(n?: number) => void}
 */
export function createItemCounter(max = MAX_IMPORT_ITEMS) {
  let used = 0;
  return (n = 1) => {
    used += n;
    if (used > max) throw new ImportError("too_big", max);
  };
}
