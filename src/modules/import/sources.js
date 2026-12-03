// @ts-check
/**
 * Tabla de orígenes del asistente de importación: qué fichero pide cada uno,
 * si admite varios y con qué parser se lee. El asistente (`main.js`) recorre
 * esta tabla en vez de encadenar condiciones por origen.
 *
 * `parse: null` marca los dos orígenes que no son un módulo puro: mRemoteNG
 * (descifra con WebCrypto y lee con `DOMParser`) y Ásbrú (lo lee el backend).
 */

import { parseCsv } from "./csv.js";
import { parseFilezilla } from "./filezilla.js";
import { parseMobaxterm } from "./mobaxterm.js";
import { parsePutty } from "./putty.js";
import { parseRdcman } from "./rdcman.js";
import { parseRemmina } from "./remmina.js";
import { parseWinscp } from "./winscp.js";

/**
 * @typedef {"managers"|"terminals"|"transfer"|"generic"} ImportSourceGroup
 */

/**
 * @typedef {object} ImportSource
 * @property {string} id
 * @property {string} label nombre del programa; es un nombre propio, no se traduce
 * @property {string} hint fichero que se espera, para el desplegable
 * @property {ImportSourceGroup} group
 * @property {string[]} extensions filtro del diálogo; vacío = cualquier fichero
 * @property {boolean} multiple se compone de varios ficheros
 * @property {((files: import("./tree.js").ImportFile[]) => import("./tree.js").ImportResult)|null} parse
 */

/** Grupos del desplegable, en el orden en que se enseñan. */
/** @type {ReadonlyArray<ImportSourceGroup>} */
export const IMPORT_SOURCE_GROUPS = Object.freeze(["managers", "terminals", "transfer", "generic"]);

/** @type {ImportSource[]} */
const SOURCES = [
  { id: "mremoteng", label: "mRemoteNG", hint: ".xml", group: "managers", extensions: ["xml"], multiple: false, parse: null },
  { id: "asbru", label: "Ásbrú Connection Manager", hint: ".yml", group: "managers", extensions: ["yml", "yaml"], multiple: false, parse: null },
  { id: "mobaxterm", label: "MobaXterm", hint: ".mxtsessions, MobaXterm.ini", group: "managers", extensions: ["mxtsessions", "ini"], multiple: false, parse: parseMobaxterm },
  { id: "remmina", label: "Remmina", hint: ".remmina", group: "managers", extensions: ["remmina"], multiple: true, parse: parseRemmina },
  { id: "rdcman", label: "RDCMan", hint: ".rdg", group: "managers", extensions: ["rdg"], multiple: false, parse: parseRdcman },
  { id: "putty", label: "PuTTY / KiTTY", hint: ".reg", group: "terminals", extensions: ["reg"], multiple: false, parse: parsePutty },
  // Las sesiones de KiTTY portable son ficheros sin extensión: sin filtro.
  { id: "kitty", label: "KiTTY portable", hint: "Sessions", group: "terminals", extensions: [], multiple: true, parse: parsePutty },
  { id: "winscp", label: "WinSCP", hint: "WinSCP.ini", group: "transfer", extensions: ["ini"], multiple: false, parse: parseWinscp },
  { id: "filezilla", label: "FileZilla", hint: "sitemanager.xml", group: "transfer", extensions: ["xml"], multiple: false, parse: parseFilezilla },
  { id: "csv", label: "CSV", hint: ".csv", group: "generic", extensions: ["csv", "tsv", "txt"], multiple: false, parse: parseCsv },
];

/** @type {ReadonlyArray<Readonly<ImportSource>>} */
export const IMPORT_SOURCES = Object.freeze(SOURCES.map((source) => Object.freeze(source)));

/**
 * Origen con ese id; el primero de la tabla si no existe.
 * @param {unknown} id
 * @returns {Readonly<ImportSource>}
 */
export function importSource(id) {
  return IMPORT_SOURCES.find((source) => source.id === id) ?? IMPORT_SOURCES[0];
}

/**
 * Filtros del diálogo de fichero para un origen.
 * @param {Readonly<ImportSource>} source
 * @returns {Array<{ name: string, extensions: string[] }>}
 */
export function sourceFilters(source) {
  return source.extensions.length ? [{ name: source.label, extensions: [...source.extensions] }] : [];
}

/**
 * Texto de la opción del desplegable: programa y fichero que se espera.
 * @param {Readonly<ImportSource>} source
 * @returns {string}
 */
export function sourceOptionLabel(source) {
  return `${source.label} (${source.hint})`;
}
