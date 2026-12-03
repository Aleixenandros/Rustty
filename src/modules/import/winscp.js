// @ts-check
/**
 * Importación de los sitios de WinSCP desde su `WinSCP.ini`.
 *
 * Cada sitio es una sección `[Sessions\nombre]`: el nombre va codificado con
 * `%XX` y las barras `/` separan carpetas. Los valores por defecto no se
 * escriben (un sitio SFTP en el puerto 22 no trae `FSProtocol` ni
 * `PortNumber`).
 *
 * La contraseña guardada va **ofuscada, no cifrada**: un XOR con una constante
 * y el usuario y el host delante, a modo de comprobación. `winscpPassword` lo
 * deshace. Con contraseña maestra (`UseMasterPassword=1`) WinSCP las cifra de
 * verdad con AES y aquí no se pueden recuperar.
 */

import { ImportError, MAX_IMPORT_NODES } from "./limits.js";
import { decodeBytes, percentDecode } from "./decode.js";
import { iterIni } from "./ini.js";
import { createTreeBuilder, lookupTable } from "./tree.js";

/** Claves de un sitio que interesan (en minúsculas). */
const WANTED = new Set([
  "hostname", "portnumber", "username", "password", "fsprotocol", "ftps", "note",
  "publickeyfile", "proxymethod", "proxyhost", "proxyport", "tunnel", "tunnelhostname",
  "isworkspace",
]);

/** `FSProtocol` → etiqueta. 1 (SFTP con SCP de reserva) es el valor por defecto. */
const FS_PROTOCOLS = lookupTable({ 0: "SCP", 1: "SFTP", 2: "SFTP", 5: "FTP", 6: "WebDAV", 7: "S3" });

/** `Ftps=1`: TLS implícito (puerto 990). 2 y 3 son las variantes explícitas. */
const FTPS_IMPLICIT = "1";
const FTPS_IMPLICIT_PORT = 990;

const MAGIC = 0xa3;
const FLAG = 0xff;
/** Versiones del formato tras la marca: longitud de un byte o de dos. */
const VERSION_SHORT = 0x00;
const VERSION_LONG = 0x02;

/**
 * Deshace la ofuscación de una contraseña de WinSCP. `key` es el usuario
 * seguido del host, tal como están en el sitio. Devuelve `null` si el valor no
 * tiene la forma esperada o no corresponde a esa clave (p. ej. porque está
 * cifrado con contraseña maestra).
 * @param {string} hex valor de `Password=` (dígitos hexadecimales)
 * @param {string} key usuario + host
 * @returns {string|null}
 */
export function winscpPassword(hex, key) {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  let pos = 0;
  /** Siguiente byte ya desofuscado, o -1 si se acaba el valor. */
  const next = () => {
    if (pos + 2 > hex.length) return -1;
    const byte = parseInt(hex.slice(pos, pos + 2), 16);
    pos += 2;
    return ~(byte ^ MAGIC) & 0xff;
  };

  const flag = next();
  let length = flag;
  if (flag === FLAG) {
    const version = next();
    if (version === VERSION_SHORT) length = next();
    else if (version === VERSION_LONG) length = (next() << 8) + next();
    else return null;
  }
  const skip = next();
  if (length < 0 || skip < 0) return null;
  pos += skip * 2;
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    const byte = next();
    if (byte < 0) return null;
    bytes[i] = byte;
  }
  const clear = decodeBytes(bytes);
  if (flag !== FLAG) return clear;
  // Con marca, el texto lleva delante la clave: si no coincide, no es para este sitio.
  return clear.startsWith(key) ? clear.slice(key.length) : null;
}

/**
 * @param {ReturnType<typeof createTreeBuilder>} builder
 * @param {string} rawName nombre de la sección, aún codificado
 * @param {Record<string, string>} values
 * @param {boolean} masterPassword
 */
function addSite(builder, rawName, values, masterPassword) {
  // Los espacios de trabajo guardan las pestañas abiertas, no sitios.
  if (values.isworkspace === "1") return;
  const parts = rawName.split("/").map((part) => percentDecode(part).trim()).filter(Boolean);
  const name = parts.pop() || "";
  if (!parts.length && name === "Default Settings") return;

  const fs = FS_PROTOCOLS[values.fsprotocol ?? "1"] ?? `FSProtocol ${values.fsprotocol}`;
  const ftps = fs === "FTP" && !!values.ftps && values.ftps !== "0";
  const implicit = ftps && values.ftps === FTPS_IMPLICIT;
  const host = percentDecode(values.hostname);
  const username = percentDecode(values.username);

  const password = values.password && !masterPassword ? winscpPassword(values.password, username + host) : null;

  const added = builder.connection(parts, {
    name,
    protocol: ftps ? "FTPS" : fs,
    host,
    port: values.portnumber || (implicit ? FTPS_IMPLICIT_PORT : null),
    username,
    notes: percentDecode(values.note),
    password,
  });
  if (!added) return;

  // Había contraseña y no se ha podido leer (cifrada, o de otro sitio).
  if (values.password && password === null) builder.locked();
  if (implicit) builder.issue("ftps_implicit", name);
  if (values.tunnel === "1") builder.issue("jump", name, percentDecode(values.tunnelhostname));
  if (values.proxymethod && values.proxymethod !== "0" && values.proxyhost) {
    const proxy = percentDecode(values.proxyhost);
    builder.issue("proxy", name, values.proxyport ? `${proxy}:${values.proxyport}` : proxy);
  }
  if (values.publickeyfile) builder.issue("key_file", name, percentDecode(values.publickeyfile));
}

/**
 * Importa un `WinSCP.ini`.
 * @param {import("./tree.js").ImportFile[]} files
 * @returns {import("./tree.js").ImportResult}
 */
export function parseWinscp(files) {
  const text = files[0]?.text ?? "";
  const builder = createTreeBuilder("winscp", "WinSCP");
  let recognized = false;
  let masterPassword = false;
  let inSecurity = false;
  /** @type {{ name: string, values: Record<string, string> }|null} */
  let site = null;
  /** Los sitios se traducen al final: `UseMasterPassword` puede venir después. */
  /** @type {Array<{ name: string, values: Record<string, string> }>} */
  const sites = [];

  for (const event of iterIni(text)) {
    if ("section" in event) {
      const section = event.section;
      const session = /^Sessions\\(.+)$/i.exec(section);
      inSecurity = /^Configuration\\Security$/i.test(section);
      if (/^(?:Sessions|Configuration)(?:\\|$)/i.test(section)) recognized = true;
      site = null;
      if (session) {
        // Un sitio declarado cuenta aunque luego no tenga host.
        site = { name: session[1], values: Object.create(null) };
        sites.push(site);
        if (sites.length > MAX_IMPORT_NODES) throw new ImportError("too_many", MAX_IMPORT_NODES);
      }
      continue;
    }
    if (inSecurity && event.key.toLowerCase() === "usemasterpassword") masterPassword = event.value === "1";
    if (!site) continue;
    const key = event.key.toLowerCase();
    if (WANTED.has(key)) site.values[key] = event.value;
  }
  if (!recognized) throw new ImportError("not_winscp");
  for (const entry of sites) addSite(builder, entry.name, entry.values, masterPassword);
  return builder.result();
}
