// @ts-check
/**
 * Modelo de nodo común a todos los orígenes del asistente de importación y las
 * utilidades puras que lo construyen y lo recorren.
 *
 * Cada parser (`putty.js`, `winscp.js`…) traduce su formato a este árbol y el
 * asistente (`main.js`) solo conoce el árbol: `flattenConnections` para la lista
 * de conexiones con su carpeta, `supportedProtocols` para los filtros del paso 2
 * y `summarizeIssues` para enseñar lo que no se pudo traducir.
 */

import { ImportError, MAX_IMPORT_ITEMS, createBudget } from "./limits.js";

/**
 * @typedef {object} ImportNode
 * @property {string} uid
 * @property {string} name
 * @property {"Connection"|"Container"} type
 * @property {string} protocol etiqueta del origen (`SSH`, `SFTP`, `Serial`…)
 * @property {string|null} connType `connection_type` de Rustty, o `null` si no hay equivalente
 * @property {string|null} host
 * @property {number|null} port
 * @property {string|null} username
 * @property {string|null} domain
 * @property {string|null} notes
 * @property {string|null} [encPassword] contraseña cifrada por el origen (mRemoteNG, Ásbrú)
 * @property {string|null} [password] contraseña ya recuperada; solo vive en memoria
 * @property {ImportNode[]} children
 */

/**
 * Lo que un parser no pudo traducir. `code` lo traduce el asistente; `name` es
 * la sesión (o columna, o fichero) afectada y `detail` el dato concreto.
 * @typedef {{ code: string, name: string, detail: string }} ImportIssue
 */

/**
 * @typedef {object} ImportMeta
 * @property {string} source
 * @property {string} name nombre propuesto para el perfil-contenedor
 * @property {boolean} needsMasterPassword
 * @property {boolean} hasPasswords hay contraseñas que se pueden importar
 * @property {number} lockedPasswords contraseñas guardadas que no se pueden recuperar
 * @property {Record<string, string>} protocolMap etiqueta del origen → tipo de Rustty
 */

/**
 * @typedef {{ meta: ImportMeta, tree: ImportNode[], issues: ImportIssue[] }} ImportResult
 * @typedef {{ name: string, text: string }} ImportFile
 */

/**
 * @typedef {object} ConnectionFields
 * @property {string} [name]
 * @property {string} protocol
 * @property {string} host
 * @property {number|string|null} [port]
 * @property {string|null} [username]
 * @property {string|null} [domain]
 * @property {string|null} [notes]
 * @property {string|null} [password]
 */

/**
 * Tabla de consulta sin prototipo. Las claves con las que se consulta salen del
 * fichero importado: en un objeto corriente, `tabla["constructor"]` o
 * `tabla["__proto__"]` devuelven lo heredado de `Object`, y un protocolo con ese
 * nombre pasaría por conocido.
 * @template T
 * @param {Record<string, T>} entries
 * @returns {Readonly<Record<string, T>>}
 */
export function lookupTable(entries) {
  return Object.freeze(Object.assign(Object.create(null), entries));
}

/**
 * Etiqueta de protocolo → `connection_type` de Rustty. SFTP y SCP van a `ssh`:
 * en Rustty el panel de archivos es parte de la conexión SSH, no un tipo aparte
 * (el selector de «Nueva conexión» no lo ofrece).
 */
export const PROTOCOL_TYPES = lookupTable({
  SSH: "ssh",
  SFTP: "ssh",
  SCP: "ssh",
  RDP: "rdp",
  VNC: "vnc",
  Telnet: "telnet",
  FTP: "ftp",
  FTPS: "ftps",
});

const DEFAULT_PORTS = lookupTable({ ssh: 22, rdp: 3389, vnc: 5900, telnet: 23, ftp: 21, ftps: 21 });

/** Tipos cuya contraseña guardada usa Rustty al conectar. */
const PASSWORD_TYPES = new Set(["ssh", "rdp", "ftp", "ftps"]);

/** Longitudes máximas de los campos de una conexión importada. */
const FIELD_MAX = Object.freeze({ name: 256, host: 255, username: 256, domain: 256, notes: 64 * 1024, folder: 128 });

/** Una etiqueta de protocolo es una palabra; lo que pase de aquí es relleno. */
const PROTOCOL_LABEL_MAX = 24;

/** Lo que se enseña de un nombre en la lista de incidencias. */
const ISSUE_NAME_MAX = 80;

/**
 * Puerto por defecto de un tipo de conexión de Rustty.
 * @param {string|null|undefined} connType
 * @returns {number}
 */
export function defaultPort(connType) {
  return DEFAULT_PORTS[connType || "ssh"] ?? 22;
}

/**
 * ¿Se guarda la contraseña de este tipo de conexión? VNC y Telnet se abren sin
 * credenciales guardadas: su contraseña importada no la leería nadie.
 * @param {string|null|undefined} connType
 * @returns {boolean}
 */
export function storesPassword(connType) {
  return PASSWORD_TYPES.has(connType || "");
}

/**
 * Puerto válido (1–65535) o `null`.
 * @param {unknown} raw
 * @returns {number|null}
 */
export function parsePort(raw) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!/^[0-9]{1,5}$/.test(text)) return null;
  const port = Number(text);
  return port >= 1 && port <= 65535 ? port : null;
}

/**
 * Trocea una ruta de carpetas (`a/b`, `a\b`) en sus niveles, sin vacíos.
 * @param {unknown} raw
 * @param {RegExp} [separator]
 * @returns {string[]}
 */
export function splitFolderPath(raw, separator = /[\\/]/) {
  return String(raw ?? "").split(separator).map(cleanLine).filter(Boolean);
}

/**
 * Separa `host:puerto` (y `[v6]:puerto`). Una IPv6 sin corchetes se deja entera.
 * @param {unknown} raw
 * @returns {{ host: string, port: number|null }}
 */
export function splitHostPort(raw) {
  const text = String(raw ?? "").trim();
  const bracket = /^\[([^\]]+)\](?::([0-9]+))?$/.exec(text);
  if (bracket) return { host: bracket[1], port: parsePort(bracket[2]) };
  const single = /^([^:]+):([0-9]+)$/.exec(text);
  if (single) return { host: single[1], port: parsePort(single[2]) };
  return { host: text, port: null };
}

/**
 * Separa `usuario@host`. Sin arroba, todo es host.
 * @param {unknown} raw
 * @returns {{ user: string, host: string }}
 */
export function splitUserHost(raw) {
  const text = String(raw ?? "").trim();
  const at = text.lastIndexOf("@");
  return at > 0 ? { user: text.slice(0, at), host: text.slice(at + 1) } : { user: "", host: text };
}

/**
 * Separa `DOMINIO\usuario` (cuentas de Windows). Sin barra, todo es usuario.
 * @param {unknown} raw
 * @returns {{ domain: string, user: string }}
 */
export function splitDomainUser(raw) {
  const text = String(raw ?? "").trim();
  const bar = text.indexOf("\\");
  return bar > 0 ? { domain: text.slice(0, bar), user: text.slice(bar + 1) } : { domain: "", user: text };
}

/**
 * Nombre de un fichero sin carpeta ni extensión.
 * @param {unknown} fileName
 * @returns {string}
 */
export function baseName(fileName) {
  const leaf = String(fileName ?? "").split(/[\\/]/).pop() || "";
  const dot = leaf.lastIndexOf(".");
  return dot > 0 ? leaf.slice(0, dot) : leaf;
}

/**
 * Deja un texto en una sola línea: los caracteres de control (saltos incluidos)
 * pasan a espacio. Un nombre con un salto de línea descuadra la barra lateral.
 * @param {unknown} raw
 * @returns {string}
 */
export function cleanLine(raw) {
  return String(raw ?? "").replace(/[\u0000-\u001F\u007F]+/g, " ").trim();
}

/**
 * Recorta un nombre para la lista de incidencias.
 * @param {unknown} raw
 * @returns {string}
 */
function clip(raw) {
  const text = cleanLine(raw);
  return text.length > ISSUE_NAME_MAX ? `${text.slice(0, ISSUE_NAME_MAX)}…` : text;
}

/**
 * Constructor del árbol de un origen. Las carpetas se crean por ruta (dos
 * hermanas con el mismo nombre se funden, como hará Rustty al guardarlas) y
 * cada nodo descuenta del presupuesto.
 * @param {string} source
 * @param {string} name nombre propuesto para el perfil-contenedor
 */
export function createTreeBuilder(source, name) {
  const budget = createBudget();
  /** @type {ImportNode[]} */
  const tree = [];
  /** @type {ImportIssue[]} */
  const issues = [];
  /** @type {Map<ImportNode[], Map<string, ImportNode>>} */
  const byLevel = new Map();
  /** @type {Record<string, string>} */
  const protocolMap = Object.create(null);
  let locked = 0;
  let passwords = 0;
  let workspaceName = name;

  /**
   * @param {string} code
   * @param {unknown} who
   * @param {unknown} [detail]
   */
  const issue = (code, who, detail = "") => {
    if (issues.length >= MAX_IMPORT_ITEMS) throw new ImportError("too_big", MAX_IMPORT_ITEMS);
    issues.push({ code, name: clip(who), detail: clip(detail) });
  };

  /**
   * Nivel del árbol para una ruta de carpetas, creando las que falten.
   * @param {string[]} parts
   * @returns {ImportNode[]}
   */
  const level = (parts) => {
    budget.depth(parts.length);
    let nodes = tree;
    for (const part of parts) {
      let names = byLevel.get(nodes);
      if (!names) byLevel.set(nodes, (names = new Map()));
      let container = names.get(part);
      if (!container) {
        container = {
          uid: budget.take(), name: part, type: "Container", protocol: "", connType: null,
          host: null, port: null, username: null, domain: null, notes: null, children: [],
        };
        nodes.push(container);
        names.set(part, container);
      }
      nodes = container.children;
    }
    return nodes;
  };

  /** @param {string[]} parts */
  const partsFit = (parts) => parts.every((part) => part.length <= FIELD_MAX.folder);

  return {
    /**
     * Declara una carpeta (aunque quede vacía).
     * @param {string[]} parts
     */
    folder(parts) {
      if (partsFit(parts)) level(parts);
      else issue("invalid", parts.join("/"));
    },

    /**
     * Añade una conexión bajo una ruta de carpetas y dice si queda importable.
     * Sin host, o con campos desmesurados, no entra en el árbol: queda anotada
     * y descuenta igual del presupuesto (una sesión declarada es una sesión,
     * tenga o no datos). Con un protocolo sin equivalente sí entra, para que el
     * paso 2 la enseñe desactivada.
     * @param {string[]} parts
     * @param {ConnectionFields} conn
     * @returns {boolean}
     */
    connection(parts, conn) {
      const host = String(conn.host ?? "").trim();
      const label = cleanLine(conn.name) || host;
      const protocol = cleanLine(conn.protocol).slice(0, PROTOCOL_LABEL_MAX) || "?";
      const connType = PROTOCOL_TYPES[protocol] ?? null;
      const username = cleanLine(conn.username);
      const domain = cleanLine(conn.domain);
      const notes = String(conn.notes ?? "").trim();
      if (!host) {
        budget.take();
        if (connType) issue("no_host", label || "?");
        else issue("protocol", label || "?", protocol);
        return false;
      }
      const badHost = host.length > FIELD_MAX.host || /[\s\u0000-\u001F\u007F]/.test(host);
      if (badHost || label.length > FIELD_MAX.name || username.length > FIELD_MAX.username
          || domain.length > FIELD_MAX.domain || notes.length > FIELD_MAX.notes || !partsFit(parts)) {
        budget.take();
        issue("invalid", label);
        return false;
      }
      const nodes = level(parts);
      if (connType) protocolMap[protocol] = connType;
      else issue("protocol", label, protocol);
      const password = connType && storesPassword(connType) && conn.password ? String(conn.password) : null;
      if (password) passwords++;
      nodes.push({
        uid: budget.take(), name: label, type: "Connection", protocol, connType,
        host, port: parsePort(conn.port), username, domain: domain || null, notes: notes || null,
        password, children: [],
      });
      return connType !== null;
    },

    issue,

    /**
     * Cuenta contraseñas guardadas en el origen que no se pueden recuperar.
     * @param {number} [n]
     */
    locked(n = 1) {
      locked += n;
    },

    /** @param {string} value */
    rename(value) {
      const clean = cleanLine(value);
      if (clean && clean.length <= FIELD_MAX.name) workspaceName = clean;
    },

    /** @returns {ImportResult} */
    result() {
      return {
        meta: {
          source, name: workspaceName, needsMasterPassword: false,
          hasPasswords: passwords > 0, lockedPasswords: locked, protocolMap,
        },
        tree,
        issues,
      };
    },
  };
}

/**
 * Aplana el árbol a la lista de conexiones con su ruta de carpeta (`a/b`). Un
 * nombre de carpeta con barras cuenta como varios niveles y los vacíos se
 * saltan: `group` es una ruta, y `a//b` o `/a` dejaban una carpeta sin nombre.
 * @param {ImportNode[]} tree
 * @returns {Array<{ node: ImportNode, folder: string }>}
 */
export function flattenConnections(tree) {
  /** @type {Array<{ node: ImportNode, folder: string }>} */
  const out = [];
  /**
   * @param {ImportNode[]} nodes
   * @param {string[]} path
   */
  const walk = (nodes, path) => {
    for (const node of nodes) {
      if (node.type === "Container") {
        walk(node.children, [...path, ...splitFolderPath(node.name, /\//)]);
      } else {
        out.push({ node, folder: path.join("/") });
      }
    }
  };
  walk(tree, []);
  return out;
}

/**
 * Protocolos presentes en el árbol que tienen equivalente en Rustty.
 * @param {ImportNode[]} tree
 * @returns {Set<string>}
 */
export function supportedProtocols(tree) {
  /** @type {Set<string>} */
  const set = new Set();
  for (const { node } of flattenConnections(tree)) {
    if (node.connType) set.add(node.protocol);
  }
  return set;
}

/**
 * Número de carpetas del árbol.
 * @param {ImportNode[]} tree
 * @returns {number}
 */
export function countContainers(tree) {
  let total = 0;
  for (const node of tree) {
    if (node.type === "Container") total += 1 + countContainers(node.children);
  }
  return total;
}

/** Orden en que se enseñan los grupos de incidencias. */
const ISSUE_ORDER = [
  "no_host", "invalid", "protocol", "file", "jump", "proxy", "tunnel",
  "key_file", "command", "ftps_implicit", "port", "column",
];

/**
 * Agrupa las incidencias por tipo para el resumen del asistente: de cada grupo,
 * los primeros `maxNames` nombres y el total. Las de protocolo se separan por
 * protocolo (`detail`); en el resto el detalle acompaña a cada nombre.
 * @param {ImportIssue[]} issues
 * @param {number} [maxNames]
 * @returns {Array<{ code: string, detail: string, names: string[], total: number }>}
 */
export function summarizeIssues(issues, maxNames = 6) {
  /** @type {Map<string, { code: string, detail: string, names: string[], total: number }>} */
  const groups = new Map();
  for (const item of issues) {
    const split = item.code === "protocol";
    const key = split ? `${item.code}\n${item.detail}` : item.code;
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { code: item.code, detail: split ? item.detail : "", names: [], total: 0 }));
    group.total++;
    if (group.names.length < maxNames) {
      group.names.push(!split && item.detail ? `${item.name} (${item.detail})` : item.name);
    }
  }
  /** @param {string} code */
  const rank = (code) => {
    const at = ISSUE_ORDER.indexOf(code);
    return at < 0 ? ISSUE_ORDER.length : at;
  };
  return [...groups.values()].sort((a, b) => rank(a.code) - rank(b.code));
}
