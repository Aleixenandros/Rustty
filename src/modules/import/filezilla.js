// @ts-check
/**
 * Importación del gestor de sitios de FileZilla (`sitemanager.xml`, o el XML de
 * «Exportar…» con el gestor de sitios marcado).
 *
 * `<Servers>` contiene `<Folder>` anidados —su nombre es el texto propio de la
 * etiqueta— y `<Server>` con `Host`, `Port`, `Protocol`, `User`, `Pass` y
 * `Name`. La contraseña viene en base64 (`encoding="base64"`), que no es
 * cifrado, o en claro en versiones antiguas; con contraseña maestra va cifrada
 * (`encoding="crypt"`) y no se puede recuperar.
 */

import { ImportError } from "./limits.js";
import { base64ToBytes, decodeBytes } from "./decode.js";
import { createTreeBuilder, lookupTable, splitFolderPath } from "./tree.js";
import { parseXml, xmlChild, xmlChildText } from "./xml-lite.js";

/** `Protocol` de FileZilla → etiqueta. 0 y 6 son FTP (con o sin TLS oportunista). */
const PROTOCOLS = lookupTable({
  0: "FTP", 1: "SFTP", 2: "HTTP", 3: "FTPS", 4: "FTPS", 5: "HTTPS", 6: "FTP", 7: "S3",
  8: "Storj", 9: "WebDAV", 10: "Azure Blob", 11: "Azure File", 12: "Swift",
  13: "Google Cloud", 14: "Google Drive", 15: "Dropbox", 16: "OneDrive", 17: "B2", 18: "Box",
});

/** `Protocol=3`: FTPS implícito (puerto 990). El 4 es el explícito. */
const PROTOCOL_FTPS_IMPLICIT = "3";
const FTPS_IMPLICIT_PORT = 990;

/** `Logontype`: 0 anónimo, 5 fichero de clave. */
const LOGON_ANONYMOUS = "0";
const LOGON_KEY_FILE = "5";

/**
 * Contraseña de un `<Pass>`: sin valor si no hay o si va cifrada.
 * @param {import("./xml-lite.js").XmlElement|null} pass
 * @returns {{ value: string|null, locked: boolean }}
 */
function readPassword(pass) {
  if (!pass || !pass.text) return { value: null, locked: false };
  const encoding = pass.attrs.encoding;
  if (!encoding) return { value: pass.text, locked: false };
  if (encoding !== "base64") return { value: null, locked: true };
  try {
    const clear = decodeBytes(base64ToBytes(pass.text.trim()));
    return { value: clear.includes("\u0000") ? null : clear, locked: false };
  } catch {
    return { value: null, locked: true };
  }
}

/**
 * Importa un `sitemanager.xml`.
 * @param {import("./tree.js").ImportFile[]} files
 * @returns {import("./tree.js").ImportResult}
 */
export function parseFilezilla(files) {
  const root = parseXml(files[0]?.text ?? "");
  const servers = root.name === "FileZilla3" ? xmlChild(root, "Servers") : null;
  if (!servers) throw new ImportError("not_filezilla");
  const builder = createTreeBuilder("filezilla", "FileZilla");

  /**
   * @param {import("./xml-lite.js").XmlElement} server
   * @param {string[]} path
   */
  const addServer = (server, path) => {
    const typed = xmlChildText(server, "Protocol") || "0";
    const protocol = PROTOCOLS[typed] ?? `Protocol ${typed}`;
    const implicit = typed === PROTOCOL_FTPS_IMPLICIT;
    const logon = xmlChildText(server, "Logontype");
    // Hasta la 3.x el nombre era el texto de `<Server>`; después, `<Name>`.
    const name = xmlChildText(server, "Name") || server.text.trim();
    const password = readPassword(xmlChild(server, "Pass"));
    const added = builder.connection(path, {
      name,
      protocol,
      host: xmlChildText(server, "Host"),
      port: xmlChildText(server, "Port") || (implicit ? FTPS_IMPLICIT_PORT : null),
      username: xmlChildText(server, "User") || (logon === LOGON_ANONYMOUS ? "anonymous" : ""),
      notes: xmlChild(server, "Comments")?.text ?? "",
      password: password.value,
    });
    if (!added) return;
    if (password.locked) builder.locked();
    if (implicit) builder.issue("ftps_implicit", name);
    const keyFile = xmlChildText(server, "Keyfile");
    if (keyFile || logon === LOGON_KEY_FILE) builder.issue("key_file", name, keyFile);
  };

  /**
   * @param {import("./xml-lite.js").XmlElement} parent
   * @param {string[]} path
   */
  const walk = (parent, path) => {
    for (const child of parent.children) {
      if (child.name === "Folder") {
        const inner = [...path, ...splitFolderPath(child.text, /\//)];
        builder.folder(inner);
        walk(child, inner);
      } else if (child.name === "Server") {
        addServer(child, path);
      }
    }
  };

  walk(servers, []);
  return builder.result();
}
