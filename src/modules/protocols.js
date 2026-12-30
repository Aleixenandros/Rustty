// @ts-check
/**
 * Codificación visual de cada protocolo, desde una sola tabla.
 *
 * Antes el color, el glifo y la etiqueta vivían repartidos: la sidebar teñía
 * SSH/FTP/FTPS/RDP y dejaba VNC y Telnet en azul, como SSH; la insignia solo
 * tenía estilos para SSH y RDP; los perfiles `sftp` importados salían como
 * SSH en la sidebar; FTP era teal en la sidebar y verde en
 * favoritos; y los glifos tipográficos (▣ ▢ T> ↕ ⇅ >_) dependían de la fuente.
 *
 * Cada protocolo tiene aquí su etiqueta (siempre visible: el color nunca va
 * solo), un icono del sprite `#ctx-icons` y un tono de la paleta. La hoja
 * traduce la clase `proto-<tipo>` a `--proto-color`, y la consumen el icono de
 * la sidebar, la insignia, los chips del dashboard y los resultados.
 */

/**
 * @typedef {object} ProtocolMeta
 * @property {string} label Etiqueta corta, en mayúsculas (no se traduce).
 * @property {string} icon Id del símbolo en el sprite `#ctx-icons`.
 * @property {string} tone Token de color de la paleta (sin `--`).
 */

/** @type {Readonly<Record<string, Readonly<ProtocolMeta>>>} */
export const PROTOCOL_META = Object.freeze({
  ssh:    Object.freeze({ label: "SSH",    icon: "ci-terminal",     tone: "steel" }),
  sftp:   Object.freeze({ label: "SFTP",   icon: "ci-folder",       tone: "teal" }),
  ftp:    Object.freeze({ label: "FTP",    icon: "ci-proto-ftp",    tone: "teal" }),
  ftps:   Object.freeze({ label: "FTPS",   icon: "ci-proto-ftps",   tone: "teal" }),
  rdp:    Object.freeze({ label: "RDP",    icon: "ci-monitor",      tone: "peach" }),
  vnc:    Object.freeze({ label: "VNC",    icon: "ci-proto-vnc",    tone: "mauve" }),
  telnet: Object.freeze({ label: "TELNET", icon: "ci-proto-telnet", tone: "yellow" }),
});

/** Tipos conocidos, en el orden en que se presentan. */
export const PROTOCOL_TYPES = Object.freeze(Object.keys(PROTOCOL_META));

/**
 * Normaliza el tipo de conexión de un perfil: lo ausente o desconocido es SSH,
 * que es lo que la app asume desde siempre para perfiles sin `connection_type`.
 * @param {unknown} type
 * @returns {string}
 */
export function normalizeProtocol(type) {
  const key = typeof type === "string" ? type.trim().toLowerCase() : "";
  return Object.prototype.hasOwnProperty.call(PROTOCOL_META, key) ? key : "ssh";
}

/**
 * Metadatos del protocolo con su clase CSS (`proto-<tipo>`).
 * @param {unknown} type
 * @returns {ProtocolMeta & { type: string, className: string }}
 */
export function protocolMeta(type) {
  const key = normalizeProtocol(type);
  return { type: key, className: `proto-${key}`, ...PROTOCOL_META[key] };
}

/**
 * Icono SVG del protocolo, tomado del sprite. Decorativo: la etiqueta va al lado
 * o en el `title`/`aria-label` de quien lo contiene.
 * @param {unknown} type
 * @param {string} [extraClass]
 * @returns {string}
 */
export function protocolIconSvg(type, extraClass = "") {
  const { icon } = protocolMeta(type);
  const cls = ["ctx-icon-svg", "proto-icon", extraClass].filter(Boolean).join(" ");
  return `<svg class="${cls}" aria-hidden="true"><use href="#${icon}"/></svg>`;
}
