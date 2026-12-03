// @ts-check
/**
 * Importación de sesiones de PuTTY y KiTTY.
 *
 * Dos formatos, que se reconocen por el contenido:
 *
 * - **Export del registro** (`.reg`): `regedit` → exportar
 *   `HKEY_CURRENT_USER\Software\SimonTatham\PuTTY\Sessions` (o la clave de
 *   KiTTY, `…\9bis.com\KiTTY\Sessions`). Cada sesión es una subclave con el
 *   nombre codificado con `%XX` y valores `"HostName"="…"`,
 *   `"PortNumber"=dword:00000016`…
 * - **Sesiones sueltas de KiTTY portable**: un fichero por sesión (el nombre del
 *   fichero es el de la sesión) con líneas `Clave\Valor\`.
 *
 * Una sesión de PuTTY guarda unos doscientos valores (colores, teclado…): solo
 * se retienen los que se traducen o de los que hay que avisar.
 */

import { ImportError } from "./limits.js";
import { percentDecode } from "./decode.js";
import { iterLines } from "./ini.js";
import { createTreeBuilder, lookupTable, splitFolderPath, splitUserHost } from "./tree.js";

/** Valores de una sesión que interesan (en minúsculas: el registro no distingue). */
const WANTED = new Set([
  "hostname", "portnumber", "protocol", "username", "proxymethod", "proxyhost", "proxyport",
  "portforwardings", "publickeyfile", "remotecommand", "folder", "password",
]);

/** Protocolo de PuTTY → etiqueta del modelo común. */
const PROTOCOL_LABELS = lookupTable({
  ssh: "SSH", telnet: "Telnet", rlogin: "Rlogin", raw: "Raw", serial: "Serial",
  supdup: "SUPDUP", adb: "ADB", cygterm: "Cygterm",
});

/** Sesión plantilla de PuTTY: no es una conexión. */
const DEFAULT_SESSION = "Default Settings";

/** `ProxyMethod` desde el que el «proxy» es un salto por SSH (PuTTY 0.77+). */
const PROXY_SSH_FIRST = 6;

/**
 * Lee una cadena de `.reg` a partir de su comilla de apertura. Devuelve lo
 * leído y si se cerró en este tramo (una cadena puede seguir en otra línea).
 * @param {string} text texto tras la comilla de apertura
 * @returns {{ value: string, closed: boolean }}
 */
function readRegString(text) {
  let value = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length) value += text[++i];
    else if (ch === '"') return { value, closed: true };
    else value += ch;
  }
  return { value, closed: false };
}

/**
 * Sesiones de un export del registro: nombre codificado y valores de interés.
 * @param {string} text
 * @yields {{ name: string, values: Record<string, string> }}
 * @returns {Generator<{ name: string, values: Record<string, string> }, void, void>}
 */
function* regSessions(text) {
  /** @type {{ name: string, values: Record<string, string> }|null} */
  let session = null;
  /** Cadena de varias líneas a medio leer: clave y texto acumulado. */
  /** @type {{ key: string, value: string }|null} */
  let open = null;

  for (const line of iterLines(text)) {
    if (open) {
      const rest = readRegString(line);
      open.value += `\n${rest.value}`;
      if (rest.closed) {
        if (session && WANTED.has(open.key)) session.values[open.key] = open.value;
        open = null;
      }
      continue;
    }
    if (line[0] === "[") {
      if (session) yield session;
      const close = line.lastIndexOf("]");
      // Solo las claves de PuTTY y KiTTY: el registro de WinSCP también tiene
      // una rama `Sessions`, con otros valores (`FSProtocol`), y se leería mal.
      // `[-clave]` es una orden de borrado, no una sesión.
      const match = /^[^-].*\\(?:PuTTY|KiTTY)\\Sessions\\([^\\]+)$/i.exec(close > 0 ? line.slice(1, close) : "");
      session = match ? { name: match[1], values: Object.create(null) } : null;
      continue;
    }
    if (line[0] !== '"') continue;
    const entry = /^"((?:[^"\\]|\\.)*)"\s*=\s*(.*)$/.exec(line);
    if (!entry) continue;
    const key = entry[1].toLowerCase();
    const raw = entry[2];
    if (raw[0] === '"') {
      // Se lee aunque la clave no interese: si la cadena sigue en otras
      // líneas, hay que saber dónde acaba.
      const read = readRegString(raw.slice(1));
      if (!read.closed) open = { key, value: read.value };
      else if (session && WANTED.has(key)) session.values[key] = read.value;
    } else if (session && WANTED.has(key)) {
      const dword = /^dword:([0-9a-fA-F]{1,8})$/.exec(raw.trim());
      if (dword) session.values[key] = String(parseInt(dword[1], 16));
    }
  }
  if (session) yield session;
}

/**
 * Valores de interés de una sesión suelta de KiTTY (`Clave\Valor\`), o `null`
 * si el fichero no tiene esa forma.
 * @param {string} text
 * @returns {Record<string, string>|null}
 */
function kittyValues(text) {
  /** @type {Record<string, string>} */
  const values = Object.create(null);
  let recognized = false;
  for (const line of iterLines(text)) {
    const entry = /^([A-Za-z0-9_]+)\\(.*)\\$/.exec(line);
    if (!entry) continue;
    const key = entry[1].toLowerCase();
    if (key === "hostname" || key === "protocol" || key === "portnumber") recognized = true;
    if (WANTED.has(key)) values[key] = percentDecode(entry[2]);
  }
  return recognized ? values : null;
}

/**
 * Traduce una sesión al modelo común y anota lo que se queda fuera.
 * @param {ReturnType<typeof createTreeBuilder>} builder
 * @param {string} name
 * @param {Record<string, string>} values
 */
function addSession(builder, name, values) {
  if (name === DEFAULT_SESSION) return;
  const typed = (values.protocol || "ssh").toLowerCase();
  const protocol = PROTOCOL_LABELS[typed] ?? typed;
  const target = splitUserHost(values.hostname);
  // KiTTY guarda la carpeta de la sesión; «Default» es su raíz.
  const folder = values.folder && values.folder !== "Default" ? splitFolderPath(values.folder) : [];
  const added = builder.connection(folder, {
    name,
    protocol,
    host: target.host,
    port: values.portnumber,
    username: values.username || target.user,
  });
  if (!added) return;

  const method = Number(values.proxymethod || 0);
  if (method > 0 && values.proxyhost) {
    const where = values.proxyport ? `${values.proxyhost}:${values.proxyport}` : values.proxyhost;
    builder.issue(method >= PROXY_SSH_FIRST ? "jump" : "proxy", name, where);
  }
  if (values.portforwardings) builder.issue("tunnel", name, values.portforwardings);
  if (values.publickeyfile) builder.issue("key_file", name, values.publickeyfile);
  if (values.remotecommand) builder.issue("command", name);
  // La contraseña que guarda KiTTY va cifrada con una clave propia del equipo.
  if (values.password) builder.locked();
}

/**
 * Importa uno o varios ficheros de PuTTY/KiTTY.
 * @param {import("./tree.js").ImportFile[]} files
 * @returns {import("./tree.js").ImportResult}
 */
export function parsePutty(files) {
  const builder = createTreeBuilder("putty", "PuTTY");
  let recognized = 0;
  for (const file of files) {
    if (/^\s*(?:Windows Registry Editor|REGEDIT)/i.test(file.text.slice(0, 256))) {
      let sessions = 0;
      for (const session of regSessions(file.text)) {
        sessions++;
        addSession(builder, percentDecode(session.name), session.values);
      }
      if (sessions) recognized++;
      else builder.issue("file", file.name);
      continue;
    }
    const values = kittyValues(file.text);
    if (values) {
      recognized++;
      addSession(builder, percentDecode(String(file.name).split(/[\\/]/).pop()), values);
    } else {
      builder.issue("file", file.name);
    }
  }
  if (!recognized) throw new ImportError("not_putty");
  return builder.result();
}
