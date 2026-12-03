// @ts-check
/**
 * Importación de conexiones desde un CSV con cabecera.
 *
 * El separador (`,`, `;` o tabulador) se detecta en la cabecera; las celdas
 * admiten comillas dobles con `""` escapado y saltos de línea dentro de las
 * comillas. Las columnas se reconocen por nombre, sin distinguir mayúsculas,
 * acentos ni separadores (`Host Name`, `host_name` y `hostname` son la misma), y
 * en varios idiomas. Solo la del host es obligatoria.
 */

import { ImportError, MAX_IMPORT_NODES, createItemCounter } from "./limits.js";
import { baseName, createTreeBuilder, lookupTable, parsePort, splitFolderPath, splitHostPort } from "./tree.js";

/**
 * Nombres de cabecera que se aceptan para cada campo, ya normalizados.
 * @type {Readonly<Record<string, readonly string[]>>}
 */
const COLUMN_ALIASES = Object.freeze({
  name: ["name", "nombre", "title", "titulo", "label", "displayname", "alias", "session", "sesion", "connection", "conexion", "nom", "nome"],
  host: ["host", "hostname", "address", "ip", "ipaddress", "server", "servidor", "direccion", "fqdn", "computer", "equipo", "hote", "adresse", "endereco", "rechner"],
  port: ["port", "puerto", "porta", "portnumber"],
  username: ["user", "username", "usuario", "login", "userid", "utilisateur", "benutzer", "benutzername", "utilizador"],
  protocol: ["protocol", "protocolo", "protocole", "protokoll", "type", "tipo", "connectiontype", "proto", "scheme"],
  folder: ["folder", "group", "carpeta", "grupo", "path", "category", "categoria", "dossier", "groupe", "ordner", "gruppe", "pasta"],
  notes: ["notes", "note", "notas", "description", "descripcion", "comment", "comments", "comentario", "comentarios", "descricao", "beschreibung", "notizen"],
  password: ["password", "pass", "pwd", "contrasena", "clave", "secret", "motdepasse", "senha", "passwort", "kennwort"],
  domain: ["domain", "dominio", "domaine", "domane"],
});

/** Valor de la columna de protocolo → etiqueta del modelo común. */
const PROTOCOL_LABELS = lookupTable({
  ssh: "SSH", ssh1: "SSH", ssh2: "SSH", scp: "SCP", sftp: "SFTP",
  rdp: "RDP", mstsc: "RDP", vnc: "VNC", telnet: "Telnet",
  ftp: "FTP", ftps: "FTPS", ftpes: "FTPS",
});

/**
 * Nombre de cabecera sin mayúsculas, acentos, espacios ni signos.
 * @param {string} header
 * @returns {string}
 */
function normalizeHeader(header) {
  return header.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Separador más usado en la primera línea, fuera de comillas.
 * @param {string} text
 * @returns {string}
 */
function detectDelimiter(text) {
  /** @type {Record<string, number>} */
  const seen = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  let content = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      quoted = !quoted;
      content = true;
    } else if (quoted) {
      continue;
    } else if (ch === "\n" || ch === "\r") {
      // Las líneas en blanco del principio no son la cabecera.
      if (content) break;
    } else {
      if (ch in seen) seen[ch]++;
      if (ch !== " ") content = true;
    }
  }
  let best = ",";
  for (const candidate of [";", "\t"]) {
    if (seen[candidate] > seen[best]) best = candidate;
  }
  return best;
}

/**
 * Filas de un CSV. Las líneas en blanco se saltan. Lanza `csv_quote` si unas
 * comillas quedan sin cerrar, `too_many` si hay más filas que conexiones
 * admite una importación y `too_big` si el total de celdas se dispara.
 * @param {string} source
 * @param {{ maxRows?: number }} [limits]
 * @returns {{ rows: string[][], delimiter: string }}
 */
export function parseCsvRows(source, limits = {}) {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  // La cabecera no cuenta como conexión.
  const maxRows = limits.maxRows ?? MAX_IMPORT_NODES + 1;
  const delimiter = detectDelimiter(text);
  const countCell = createItemCounter();
  const length = text.length;
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let cell = "";
  let wasQuoted = false;
  let inQuotes = false;
  let quoteRow = 0;
  let i = 0;

  const endCell = () => {
    countCell();
    row.push(wasQuoted ? cell : cell.trim());
    cell = "";
    wasQuoted = false;
  };
  const endRow = () => {
    endCell();
    if (row.length > 1 || row[0] !== "") {
      if (rows.length >= maxRows) throw new ImportError("too_many", MAX_IMPORT_NODES);
      rows.push(row);
    }
    row = [];
  };

  while (i < length) {
    const ch = text[i];
    if (inQuotes) {
      const close = text.indexOf('"', i);
      if (close < 0) break;
      cell += text.slice(i, close);
      if (text[close + 1] === '"') {
        cell += '"';
        i = close + 2;
      } else {
        inQuotes = false;
        i = close + 1;
      }
    } else if (ch === '"' && !wasQuoted && cell.trim() === "") {
      // Comillas de apertura (se tolera espacio delante: `a, "b"`).
      cell = "";
      wasQuoted = true;
      inQuotes = true;
      quoteRow = rows.length + 1;
      i++;
    } else if (ch === delimiter) {
      endCell();
      i++;
    } else if (ch === "\n" || ch === "\r") {
      endRow();
      i += ch === "\r" && text[i + 1] === "\n" ? 2 : 1;
    } else {
      // Texto corrido. Unas comillas a media celda son un carácter más; se
      // para en ellas solo para que la rama de arriba decida si abren celda.
      let end = i + 1;
      while (end < length) {
        const next = text[end];
        if (next === delimiter || next === "\n" || next === "\r" || next === '"') break;
        end++;
      }
      cell += text.slice(i, end);
      i = end;
    }
  }
  if (inQuotes) throw new ImportError("csv_quote", quoteRow);
  if (cell !== "" || wasQuoted || row.length) endRow();
  return { rows, delimiter };
}

/**
 * Columna de la cabecera para cada campo conocido, y las que sobran.
 * @param {string[]} header
 * @returns {{ columns: Record<string, number[]>, unknown: string[] }}
 */
function mapHeader(header) {
  /** @type {Record<string, number[]>} */
  const columns = {};
  /** @type {string[]} */
  const unknown = [];
  header.forEach((title, index) => {
    const key = normalizeHeader(title);
    const field = Object.keys(COLUMN_ALIASES).find((name) => COLUMN_ALIASES[name].includes(key));
    if (field) (columns[field] ||= []).push(index);
    else if (title.trim()) unknown.push(title);
  });
  return { columns, unknown };
}

/**
 * Importa un CSV de conexiones.
 * @param {import("./tree.js").ImportFile[]} files
 * @returns {import("./tree.js").ImportResult}
 */
export function parseCsv(files) {
  const file = files[0];
  const { rows } = parseCsvRows(file?.text ?? "");
  const header = rows[0];
  if (!header) throw new ImportError("csv_no_host");
  const { columns, unknown } = mapHeader(header);
  if (!columns.host) throw new ImportError("csv_no_host");

  const builder = createTreeBuilder("csv", baseName(file.name) || "CSV");
  for (const title of unknown) builder.issue("column", title);

  /**
   * Primer valor no vacío de las columnas de un campo.
   * @param {string[]} cells
   * @param {string} field
   * @returns {string}
   */
  const pick = (cells, field) => {
    for (const index of columns[field] || []) {
      if (cells[index]) return cells[index];
    }
    return "";
  };

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const name = pick(cells, "name");
    const typed = pick(cells, "protocol");
    const protocol = typed ? (PROTOCOL_LABELS[typed.toLowerCase()] ?? typed) : "SSH";
    const rawPort = pick(cells, "port");
    // Sin columna de puerto se admite `host:puerto` en la del host.
    const target = rawPort ? { host: pick(cells, "host"), port: null } : splitHostPort(pick(cells, "host"));
    const port = rawPort ? parsePort(rawPort) : target.port;
    const label = name || target.host || `#${r + 1}`;
    if (rawPort && port === null && target.host) builder.issue("port", label, rawPort);
    builder.connection(splitFolderPath(pick(cells, "folder")), {
      name: label,
      protocol,
      host: target.host,
      port,
      username: pick(cells, "username"),
      domain: pick(cells, "domain"),
      notes: pick(cells, "notes"),
      password: pick(cells, "password"),
    });
  }
  return builder.result();
}

/**
 * CSV de ejemplo para «Descargar plantilla»: la cabecera canónica y una fila
 * por tipo de conexión. Con BOM y CRLF, que es como lo abre bien Excel.
 * @returns {string}
 */
export function csvTemplate() {
  const rows = [
    ["name", "host", "port", "username", "protocol", "folder", "notes", "domain", "password"],
    ["web-01", "web-01.example.com", "22", "deploy", "ssh", "Production/Web", "Backups: daily, 03:00", "", ""],
    ["db-01", "192.0.2.10", "2222", "postgres", "ssh", "Production/DB", "", "", ""],
    ["win-admin", "win01.example.com", "3389", "Administrator", "rdp", "Office", "", "EXAMPLE", ""],
    ["files", "ftp.example.com", "21", "upload", "ftps", "Office", "", "", ""],
    ["switch-core", "192.0.2.254", "23", "admin", "telnet", "Network", "", "", ""],
    ["kiosk", "192.0.2.40", "5900", "", "vnc", "Office", "", "", ""],
  ];
  /** @param {string} cell */
  const quote = (cell) => (/[",;\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
  return `\uFEFF${rows.map((row) => row.map(quote).join(",")).join("\r\n")}\r\n`;
}
