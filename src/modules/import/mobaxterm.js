// @ts-check
/**
 * Importación de las sesiones de MobaXterm: un `.mxtsessions` exportado o el
 * `MobaXterm.ini` de la edición portable.
 *
 * Las sesiones están en `[Bookmarks]` (raíz) y `[Bookmarks_N]` (una sección por
 * carpeta, con su ruta en `SubRep=`, separada por `\`). Cada sesión es una
 * línea `nombre=#icono#tipo%host%puerto%usuario%…#…`, con los campos separados
 * por `%` y los caracteres reservados escritos como `__DIEZE__`, `__PTVIRG__`…
 *
 * Las contraseñas no viajan en las sesiones: MobaXterm las guarda aparte y
 * cifradas con la contraseña maestra o con la cuenta de Windows.
 */

import { ImportError } from "./limits.js";
import { iterIni } from "./ini.js";
import { createTreeBuilder, lookupTable, splitDomainUser, splitFolderPath } from "./tree.js";

/** Tipo de sesión de MobaXterm → etiqueta. */
const SESSION_TYPES = lookupTable({
  0: "SSH", 1: "Telnet", 2: "Rsh", 3: "XDMCP", 4: "RDP", 5: "VNC", 6: "FTP", 7: "SFTP",
  8: "Serial", 9: "File", 10: "Shell", 11: "Browser", 12: "Mosh", 13: "S3", 14: "WSL",
});

/** Posición de los campos de una sesión (tras el tipo, que es el 0). */
const FIELD = Object.freeze({ host: 1, port: 2, user: 3, sshCommand: 7, sshGateway: 8, sshKey: 14 });
/** Campos que se leen de la sesión: no hace falta trocear el resto. */
const FIELD_COUNT = FIELD.sshKey + 2;

/** @type {ReadonlyArray<[string, string]>} */
const ESCAPES = [
  ["__DIEZE__", "#"], ["__PTVIRG__", ";"], ["__DBLQUO__", '"'], ["__PIPE__", "|"], ["__PERCENT__", "%"],
];

/**
 * Deshace los escapes de MobaXterm.
 * @param {unknown} raw
 * @returns {string}
 */
function unescapeMoba(raw) {
  let text = String(raw ?? "");
  if (!text.includes("__")) return text;
  for (const [token, char] of ESCAPES) text = text.split(token).join(char);
  return text;
}

/**
 * Campos de una sesión (`#icono#tipo%host%…`), o `null` si la línea no lo es.
 * @param {string} value
 * @returns {string[]|null}
 */
function sessionFields(value) {
  if (value[0] !== "#") return null;
  const blocks = value.split("#", 3);
  if (blocks.length < 3) return null;
  const fields = blocks[2].split("%", FIELD_COUNT);
  return /^[0-9]+$/.test(fields[0]) ? fields : null;
}

/**
 * Importa un `.mxtsessions` o un `MobaXterm.ini`.
 * @param {import("./tree.js").ImportFile[]} files
 * @returns {import("./tree.js").ImportResult}
 */
export function parseMobaxterm(files) {
  const builder = createTreeBuilder("mobaxterm", "MobaXterm");
  let recognized = false;
  let inBookmarks = false;
  let inPasswords = false;
  /** @type {string[]} */
  let folder = [];

  for (const event of iterIni(files[0]?.text ?? "")) {
    if ("section" in event) {
      inBookmarks = /^Bookmarks(?:_[0-9]+)?$/i.test(event.section);
      inPasswords = /^Passwords$/i.test(event.section);
      if (inBookmarks) recognized = true;
      folder = [];
      continue;
    }
    if (inPasswords) {
      builder.locked();
      continue;
    }
    if (!inBookmarks) continue;
    if (event.key === "SubRep") {
      folder = splitFolderPath(unescapeMoba(event.value));
      // La carpeta existe aunque no tenga sesiones.
      if (folder.length) builder.folder(folder);
      continue;
    }
    const fields = sessionFields(event.value);
    if (!fields) continue;

    const name = unescapeMoba(event.key);
    const protocol = SESSION_TYPES[fields[0]] ?? `MobaXterm ${fields[0]}`;
    const user = unescapeMoba(fields[FIELD.user]);
    // Solo en RDP `DOMINIO\usuario` es dominio y usuario: en SSH puede ser el
    // nombre de la cuenta tal cual (equipos unidos a un directorio).
    const account = protocol === "RDP" ? splitDomainUser(user) : { domain: "", user };
    const added = builder.connection(folder, {
      name,
      protocol,
      host: unescapeMoba(fields[FIELD.host]),
      port: fields[FIELD.port],
      username: account.user,
      domain: account.domain,
    });
    if (!added || protocol !== "SSH") continue;
    if (fields[FIELD.sshGateway]) builder.issue("jump", name, unescapeMoba(fields[FIELD.sshGateway]));
    if (fields[FIELD.sshKey]) builder.issue("key_file", name, unescapeMoba(fields[FIELD.sshKey]));
    if (fields[FIELD.sshCommand]) builder.issue("command", name);
  }
  if (!recognized) throw new ImportError("not_mobaxterm");
  return builder.result();
}
