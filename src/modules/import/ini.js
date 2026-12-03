// @ts-check
/**
 * Lectura perezosa de ficheros de líneas e INI para los importadores.
 *
 * No se construye el fichero entero en memoria: un INI hostil de 16 MiB puede
 * traer millones de claves y de líneas vacías. Cada importador recorre los
 * eventos y se queda solo con lo que necesita, descontando de su presupuesto.
 */

/**
 * Líneas de un texto (`\n`, `\r\n` o `\r`), sin el salto.
 * @param {string} text
 * @yields {string}
 * @returns {Generator<string, void, void>}
 */
export function* iterLines(text) {
  const length = text.length;
  let start = 0;
  while (start <= length) {
    let end = start;
    while (end < length) {
      const code = text.charCodeAt(end);
      if (code === 10 || code === 13) break;
      end++;
    }
    yield text.slice(start, end);
    if (end >= length) return;
    start = text.charCodeAt(end) === 13 && text.charCodeAt(end + 1) === 10 ? end + 2 : end + 1;
  }
}

/**
 * @typedef {{ section: string } | { key: string, value: string }} IniEvent
 */

/**
 * Eventos de un INI: `{ section }` al abrir `[sección]` y `{ key, value }` por
 * cada `clave=valor`. Las líneas vacías y los comentarios (`;`, `#`) se saltan,
 * y una línea sin `=` también: no es una clave.
 * @param {string} text
 * @yields {IniEvent}
 * @returns {Generator<IniEvent, void, void>}
 */
export function* iterIni(text) {
  for (const raw of iterLines(text)) {
    const line = raw.trim();
    if (!line || line[0] === ";" || line[0] === "#") continue;
    if (line[0] === "[") {
      const close = line.lastIndexOf("]");
      if (close > 0) {
        yield { section: line.slice(1, close).trim() };
        continue;
      }
    }
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    yield { key: line.slice(0, eq).trim(), value: line.slice(eq + 1).trim() };
  }
}
