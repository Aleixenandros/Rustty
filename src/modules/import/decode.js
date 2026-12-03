// @ts-check
/**
 * De bytes a texto para los ficheros de importación.
 *
 * `read_text_file` solo entrega UTF-8 sin bytes nulos, y los ficheros de otros
 * programas no siempre lo son: un `.reg` de `regedit` es UTF-16LE con BOM, y
 * `MobaXterm.ini` o un CSV de Excel suelen ir en Windows-1252. Por eso el
 * asistente los pide en crudo (`read_file_base64`, con el mismo tope de tamaño)
 * y la codificación se decide aquí, sin DOM ni backend.
 */

import { ImportError } from "./limits.js";

/**
 * Windows-1252 solo se aparta de Latin-1 en 0x80–0x9F. Se decodifica a mano:
 * `TextDecoder("windows-1252")` depende de que el runtime traiga ICU completo.
 */
const CP1252_HIGH = [
  0x20ac, 0x0081, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021,
  0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008d, 0x017d, 0x008f,
  0x0090, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014,
  0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x009d, 0x017e, 0x0178,
];

/** Trozo con que se construyen las cadenas largas (límite de argumentos de `apply`). */
const CHUNK = 8192;

/**
 * Bytes de una cadena base64. Lanza `ImportError("binary")` si no es base64.
 * @param {string} b64
 * @returns {Uint8Array}
 */
export function base64ToBytes(b64) {
  let binary;
  try {
    binary = atob(b64);
  } catch {
    throw new ImportError("binary");
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function decodeCp1252(bytes) {
  let out = "";
  for (let start = 0; start < bytes.length; start += CHUNK) {
    const end = Math.min(start + CHUNK, bytes.length);
    const codes = new Array(end - start);
    for (let i = start; i < end; i++) {
      const b = bytes[i];
      codes[i - start] = b >= 0x80 && b <= 0x9f ? CP1252_HIGH[b - 0x80] : b;
    }
    out += String.fromCharCode.apply(null, codes);
  }
  return out;
}

/**
 * Texto de unos bytes sin marca de codificación: UTF-8 si lo son de verdad y,
 * si no, Windows-1252 (que nunca falla). Sirve también para los valores
 * `%XX` de PuTTY y WinSCP y para las contraseñas en base64 de FileZilla.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function decodeBytes(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return decodeCp1252(bytes);
  }
}

/**
 * @param {Uint8Array} bytes
 * @returns {"le"|"be"|null}
 */
function utf16Kind(bytes) {
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return "le";
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return "be";
  }
  // Sin BOM: un texto ASCII en UTF-16 alterna byte y cero.
  if (bytes.length >= 4 && bytes.length % 2 === 0) {
    if (bytes[0] !== 0 && bytes[1] === 0 && bytes[2] !== 0 && bytes[3] === 0) return "le";
    if (bytes[0] === 0 && bytes[1] !== 0 && bytes[2] === 0 && bytes[3] !== 0) return "be";
  }
  return null;
}

/**
 * @param {Uint8Array} bytes
 * @returns {Uint8Array}
 */
function swapPairs(bytes) {
  const out = new Uint8Array(bytes.length - (bytes.length % 2));
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    out[i] = bytes[i + 1];
    out[i + 1] = bytes[i];
  }
  return out;
}

/**
 * Texto de un fichero de importación: UTF-16 (con BOM, o reconocible sin él),
 * UTF-8 (con o sin BOM) o Windows-1252. El BOM no forma parte del resultado.
 * Si tras decodificar quedan caracteres nulos, no era texto: `ImportError("binary")`.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function decodeImportBytes(bytes) {
  const kind = utf16Kind(bytes);
  let text;
  if (kind) {
    text = new TextDecoder("utf-16le").decode(kind === "le" ? bytes : swapPairs(bytes));
  } else {
    text = decodeBytes(bytes);
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (text.includes("\u0000")) throw new ImportError("binary");
  return text;
}

/**
 * Deshace la codificación `%XX` de PuTTY y WinSCP: los bytes resultantes se
 * leen como UTF-8 (WinSCP los marca con `%EF%BB%BF` delante) o Windows-1252.
 * Un `%` que no va seguido de dos dígitos hexadecimales se deja tal cual.
 * @param {unknown} raw
 * @returns {string}
 */
export function percentDecode(raw) {
  const text = String(raw ?? "");
  if (!text.includes("%")) return text;
  /** @type {number[]} */
  const bytes = [];
  let mixed = false;
  for (let i = 0; i < text.length;) {
    const code = text.codePointAt(i) ?? 0;
    if (code === 0x25 && /^[0-9a-fA-F]{2}$/.test(text.slice(i + 1, i + 3))) {
      bytes.push(parseInt(text.slice(i + 1, i + 3), 16));
      i += 3;
    } else if (code < 0x80) {
      bytes.push(code);
      i += 1;
    } else {
      // Carácter no ASCII sin codificar: se conserva pasándolo a UTF-8.
      const char = String.fromCodePoint(code);
      for (const b of new TextEncoder().encode(char)) bytes.push(b);
      mixed = true;
      i += char.length;
    }
  }
  const buffer = Uint8Array.from(bytes);
  let out = mixed ? new TextDecoder().decode(buffer) : decodeBytes(buffer);
  if (out.charCodeAt(0) === 0xfeff) out = out.slice(1);
  return out.split("\u0000").join("");
}
