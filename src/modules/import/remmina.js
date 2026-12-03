// @ts-check
/**
 * Importación de conexiones de Remmina: un fichero `.remmina` por conexión
 * (`~/.local/share/remmina/`), con formato INI y una sección `[remmina]`.
 *
 * `server` puede llevar el puerto (`host:2222`, `[::1]:22`) y `group` es la
 * carpeta, con `/` entre niveles. Las contraseñas no se importan: van cifradas
 * con un secreto de `remmina.pref` o delegadas en el llavero del sistema.
 */

import { ImportError } from "./limits.js";
import { iterIni } from "./ini.js";
import { baseName, createTreeBuilder, lookupTable, splitFolderPath, splitHostPort } from "./tree.js";

/** Claves de `[remmina]` que interesan. */
const WANTED = new Set([
  "name", "group", "server", "protocol", "username", "domain", "password", "notes_text",
  "ssh_tunnel_enabled", "ssh_tunnel_server", "ssh_proxycommand", "ssh_privatekey",
  "gateway_server", "proxy", "proxy_dest", "exec",
]);

/** `protocol` de Remmina → etiqueta. Lo que no esté aquí no tiene equivalente. */
const PROTOCOLS = lookupTable({ SSH: "SSH", SFTP: "SFTP", RDP: "RDP", VNC: "VNC" });

/** Escapes de los valores de un fichero de claves de GLib. */
const KEYFILE_ESCAPES = lookupTable({ n: "\n", t: "\t", r: "\r", s: " ", "\\": "\\" });

/** En VNC, un «puerto» menor que esto es un número de pantalla (`host:1` = 5901). */
const VNC_DISPLAY_LIMIT = 100;
const VNC_BASE_PORT = 5900;

/**
 * Valores de la sección `[remmina]`, o `null` si el fichero no la tiene.
 * @param {string} text
 * @returns {Record<string, string>|null}
 */
function remminaValues(text) {
  /** @type {Record<string, string>|null} */
  let values = null;
  let inside = false;
  for (const event of iterIni(text)) {
    if ("section" in event) {
      inside = event.section.toLowerCase() === "remmina";
      if (inside && !values) values = Object.create(null);
    } else if (inside && values && WANTED.has(event.key)) {
      values[event.key] = event.value;
    }
  }
  return values;
}

/**
 * Importa uno o varios ficheros `.remmina`.
 * @param {import("./tree.js").ImportFile[]} files
 * @returns {import("./tree.js").ImportResult}
 */
export function parseRemmina(files) {
  const builder = createTreeBuilder("remmina", "Remmina");
  let recognized = 0;
  for (const file of files) {
    const values = remminaValues(file.text);
    if (!values) {
      builder.issue("file", file.name);
      continue;
    }
    recognized++;
    const typed = (values.protocol || "").toUpperCase();
    const protocol = PROTOCOLS[typed] ?? (values.protocol || "?");
    const target = splitHostPort(values.server);
    let port = target.port;
    if (protocol === "VNC" && port !== null && port < VNC_DISPLAY_LIMIT) port += VNC_BASE_PORT;
    const name = values.name || baseName(file.name) || target.host;
    // Las notas se guardan en una línea, con los saltos escritos como `\n`.
    const notes = (values.notes_text || "").replace(/\\([ntrs\\])/g, (_match, code) => KEYFILE_ESCAPES[code]);
    const added = builder.connection(splitFolderPath(values.group), {
      name,
      protocol,
      host: target.host,
      port,
      username: values.username,
      domain: protocol === "RDP" ? values.domain : "",
      notes,
    });
    if (!added) continue;
    // «.» es la marca de «la contraseña está en el llavero».
    if (values.password && values.password !== ".") builder.locked();
    if (values.ssh_tunnel_enabled === "1") builder.issue("jump", name, values.ssh_tunnel_server || "");
    if (values.gateway_server) builder.issue("jump", name, values.gateway_server);
    if (values.ssh_proxycommand) builder.issue("proxy", name, values.ssh_proxycommand);
    else if (values.proxy_dest || values.proxy) builder.issue("proxy", name, values.proxy_dest || values.proxy);
    if (values.ssh_privatekey) builder.issue("key_file", name, values.ssh_privatekey);
    if (values.exec) builder.issue("command", name);
  }
  if (!recognized) throw new ImportError("not_remmina");
  return builder.result();
}
