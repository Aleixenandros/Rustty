// @ts-check
/**
 * Acciones del panel de archivos que SFTP no sabe hacer y van por la conexión
 * SSH del terminal (`ssh_file_op`): SHA-256, comprimir, extraer y propietario.
 * Núcleo puro: qué acción se ofrece, nombres propuestos y cómo se cuenta un
 * fallo. La orden que se ejecuta la compone el backend (`remote_file_ops.rs`).
 */

import { hasControlChars, quotePosixPath } from "../shell-quote.js";

/** Espejo de `EXISTS_MARKER` en `src-tauri/src/remote_file_ops.rs`. */
export const EXISTS_MARKER = "file-op-exists:";
/** Espejo de `NO_TOOL_MARKER` en `src-tauri/src/remote_file_ops.rs`. */
export const NO_TOOL_MARKER = "file-op-no-tool:";

/** Extensiones que el backend sabe extraer, de la más larga a la más corta. */
const ARCHIVE_EXTENSIONS = [
  ".tar.bz2", ".tar.zst", ".tar.gz", ".tar.xz",
  ".tbz2", ".tzst", ".tgz", ".tbz", ".txz", ".tar", ".zip",
];

/**
 * Extensión de fichero comprimido de `name`, o `""`.
 * @param {string} name
 */
function archiveExtension(name) {
  const lower = String(name || "").toLowerCase();
  return ARCHIVE_EXTENSIONS.find((ext) => lower.endsWith(ext) && lower.length > ext.length) || "";
}

/**
 * ¿Se puede extraer este fichero?
 * @param {string} name
 */
export function isExtractable(name) {
  return archiveExtension(name) !== "";
}

/**
 * Carpeta que se propone al extraer: el nombre sin la extensión.
 * @param {string} name
 */
export function extractFolderName(name) {
  const ext = archiveExtension(name);
  return ext ? name.slice(0, -ext.length) : name;
}

/**
 * Nombre que se propone al comprimir: el de la única entrada, o el de la
 * carpeta que las contiene si son varias.
 * @param {string[]} names
 * @param {string} cwd
 */
export function archiveName(names, cwd) {
  const folder = String(cwd || "").split("/").filter(Boolean).pop() || "";
  const base = names.length === 1 ? names[0] : folder;
  // Un oculto (`.config`) daría un comprimido oculto: fuera el punto inicial.
  return `${base.replace(/^\.+/, "") || "archivo"}.tar.gz`;
}

/**
 * Qué acciones admite la selección (filas sin enlaces simbólicos).
 * @param {{ name: string, isDir: boolean }[]} rows
 */
export function fileOpAvailability(rows) {
  const files = rows.filter((r) => !r.isDir);
  return {
    hash: files.length > 0 && files.length === rows.length,
    follow: files.length > 0 && files.length === rows.length,
    compress: rows.length > 0,
    extract: rows.length === 1 && !rows[0].isDir && isExtractable(rows[0].name),
    owner: rows.length > 0,
  };
}

/**
 * Línea que sigue uno o varios ficheros en un terminal recién abierto, o `null`
 * si alguna ruta trae caracteres de control (se interpretarían como teclas).
 * @param {string[]} paths
 * @param {{ elevated?: boolean }} [opts]
 * @returns {string | null}
 */
export function followCommand(paths, { elevated = false } = {}) {
  if (!paths.length || paths.some((p) => !p.startsWith("/") || hasControlChars(p))) return null;
  return ` ${elevated ? "sudo " : ""}tail -n 200 -F ${paths.map(quotePosixPath).join(" ")}\r`;
}

/**
 * Motivo de un fallo, en el idioma de la interfaz cuando es uno conocido.
 * @param {unknown} err
 * @param {(key: string, params?: Record<string, unknown>) => string} t
 */
export function fileOpErrorText(err, t) {
  const text = String(err);
  if (text.startsWith(EXISTS_MARKER)) return t("sftp.fileop_exists");
  if (text.startsWith(NO_TOOL_MARKER)) {
    return t("sftp.fileop_no_tool", { tool: text.slice(NO_TOOL_MARKER.length) || "?" });
  }
  return text;
}

/**
 * Texto para copiar, con el formato de `sha256sum` (sirve para `sha256sum -c`).
 * @param {{ name: string, hash: string | null }[]} entries
 */
export function hashListText(entries) {
  return entries.filter((e) => e.hash).map((e) => `${e.hash}  ${e.name}`).join("\n");
}

/**
 * Compara lo que se pega (un hash suelto o la salida de `sha256sum`) con un
 * hash calculado: `null` si no hay ningún SHA-256 que comparar.
 * @param {string} pasted
 * @param {string | null} hash
 * @returns {boolean | null}
 */
export function hashMatches(pasted, hash) {
  const found = String(pasted || "").toLowerCase().match(/\b[0-9a-f]{64}\b/g);
  if (!found || !hash) return null;
  return found.includes(hash.toLowerCase());
}

/**
 * Primer nombre libre en la carpeta: `web`, `web-2`, `web-3`… El servidor se
 * niega a sobrescribir, así que proponer uno ocupado solo llevaría a un error.
 * @param {string} name
 * @param {Iterable<string>} taken
 * @param {string} [ext] Extensión que va detrás del número (`.tar.gz`).
 */
export function freeName(name, taken, ext = "") {
  const used = new Set(taken);
  const base = ext && name.endsWith(ext) ? name.slice(0, -ext.length) : name;
  const tail = name.slice(base.length);
  let candidate = name;
  for (let n = 2; used.has(candidate); n++) candidate = `${base}-${n}${tail}`;
  return candidate;
}
