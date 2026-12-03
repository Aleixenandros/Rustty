// @ts-check
/**
 * Qué texto corresponde a cada error y a cada incidencia de una importación.
 *
 * Los módulos puros no llaman a `t()`: fallan con un `ImportError` con código y
 * anotan incidencias con código. Aquí se decide la **clave de traducción** y sus
 * parámetros; el asistente (`main.js`) solo llama a `t(clave, parámetros)` y
 * pinta. Así la correspondencia entre códigos y claves se puede probar contra
 * los catálogos sin montar la interfaz.
 */

import { ImportError } from "./limits.js";
import { lookupTable, summarizeIssues } from "./tree.js";

/** Bloque de los catálogos donde viven las claves del asistente. */
const BLOCK = "import_wizard";

/** Código de error → clave. Incluye los que devuelve el backend de Ásbrú. */
const ERROR_KEYS = lookupTable({
  too_many: "err_too_many",
  too_deep: "err_too_deep",
  too_big: "err_too_big",
  binary: "err_binary",
  xml: "err_xml",
  xml_doctype: "err_xml_doctype",
  csv_no_host: "err_csv_no_host",
  csv_quote: "err_csv_quote",
  full_encryption: "err_full_encryption",
  not_mremoteng: "err_not_mremoteng",
  not_asbru: "err_not_asbru",
  read: "err_read",
  yaml: "err_yaml",
  yaml_bomb: "err_yaml_bomb",
});

/** Código de incidencia → clave. */
const ISSUE_KEYS = lookupTable({
  no_host: "issue_no_host",
  invalid: "issue_invalid",
  protocol: "issue_protocol",
  file: "issue_file",
  jump: "issue_jump",
  proxy: "issue_proxy",
  tunnel: "issue_tunnel",
  key_file: "issue_key_file",
  command: "issue_command",
  ftps_implicit: "issue_ftps_implicit",
  port: "issue_port",
  column: "issue_column",
});

/** Códigos de error y de incidencia con clave propia (para las pruebas). */
export const IMPORT_ERROR_CODES = Object.freeze(Object.keys(ERROR_KEYS));
export const IMPORT_ISSUE_CODES = Object.freeze(Object.keys(ISSUE_KEYS));

/**
 * @typedef {{ key: string, params: Record<string, string> }} ImportMessage
 */

/**
 * Código y detalle de un fallo de importación: el de un `ImportError`, o el de
 * la cadena `código|detalle` con la que responde el backend de Ásbrú (suelta o
 * en el `message` de un rechazo estructurado).
 * @param {unknown} err
 * @returns {{ code: string, detail: string }}
 */
function errorParts(err) {
  if (err instanceof ImportError) return { code: err.code, detail: err.detail };
  let text = "";
  if (typeof err === "string") {
    text = err;
  } else if (err && typeof err === "object") {
    const message = /** @type {{ message?: unknown }} */ (err).message;
    if (typeof message === "string") text = message;
  }
  const bar = text.indexOf("|");
  return bar < 0 ? { code: text, detail: "" } : { code: text.slice(0, bar), detail: text.slice(bar + 1) };
}

/**
 * Mensaje traducible de un fallo de importación, o `null` si no es uno de los
 * conocidos (un error de lectura del sistema, p. ej.) y hay que enseñarlo tal
 * cual. Un `not_<origen>` sin clave propia usa la genérica, con el nombre del
 * programa.
 * @param {unknown} err
 * @param {string} sourceLabel nombre del programa de origen
 * @returns {ImportMessage|null}
 */
export function importErrorMessage(err, sourceLabel) {
  const { code, detail } = errorParts(err);
  let key = ERROR_KEYS[code];
  if (!key && err instanceof ImportError && code.startsWith("not_")) key = "err_not_source";
  if (!key) return null;
  // Cada mensaje usa el detalle con el nombre que le toca: el tope, la línea…
  return { key: `${BLOCK}.${key}`, params: { detail, max: detail, line: detail, source: sourceLabel } };
}

/**
 * Líneas del resumen de lo que no se pudo traducir: una por tipo de incidencia
 * (y por protocolo, en las de protocolo), con los primeros nombres afectados y
 * cuántos quedan sin nombrar.
 * @param {import("./tree.js").ImportIssue[]} issues
 * @param {number} [maxNames]
 * @returns {Array<ImportMessage & { names: string[], more: number, total: number }>}
 */
export function importIssueLines(issues, maxNames = 6) {
  return summarizeIssues(issues, maxNames).map((group) => ({
    key: `${BLOCK}.${ISSUE_KEYS[group.code] ?? ISSUE_KEYS.invalid}`,
    params: { protocol: group.detail },
    names: group.names,
    more: group.total - group.names.length,
    total: group.total,
  }));
}
