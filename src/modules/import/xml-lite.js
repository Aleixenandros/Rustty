// @ts-check
/**
 * Lector XML mínimo y puro para los ficheros de importación (FileZilla,
 * RDCMan). No usa `DOMParser`: los módulos de importación se prueban sin DOM y
 * así el fichero —entrada hostil— no pasa por un analizador con más superficie
 * de la que hace falta.
 *
 * Entiende elementos, atributos, texto, las cinco entidades predefinidas, las
 * referencias numéricas, CDATA, comentarios y el prólogo. **Rechaza** cualquier
 * `<!DOCTYPE` o `<!ENTITY`: sin declaraciones no hay entidades propias que
 * expandir (ni «billion laughs» ni entidades externas). No valida espacios de
 * nombres ni esquemas; los nombres se comparan tal cual vienen.
 *
 * El recorrido es iterativo (un XML muy anidado no desborda la pila) y aun así
 * se acota: profundidad de etiquetas y número de elementos más atributos.
 */

import { ImportError, MAX_IMPORT_DEPTH, MAX_IMPORT_ITEMS, createItemCounter } from "./limits.js";

/**
 * @typedef {object} XmlElement
 * @property {string} name
 * @property {Readonly<Record<string, string>>} attrs
 * @property {XmlElement[]} children
 * @property {string} text texto y CDATA propios del elemento (no el de sus hijos)
 */

/** @type {Readonly<Record<string, string>>} */
const NO_ATTRS = Object.freeze(Object.create(null));
/** @type {XmlElement[]} */
const NO_CHILDREN = /** @type {XmlElement[]} */ (/** @type {unknown} */ (Object.freeze([])));

/** @type {Readonly<Record<string, string>>} */
const PREDEFINED = Object.freeze({ lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" });

const NAME = /[^\s<>/=!?"'&]+/y;
const ATTRIBUTE = /\s+([^\s<>/=!?"'&]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
const SPACES = /\s*/y;

/**
 * @param {string} why
 * @returns {never}
 */
function fail(why) {
  throw new ImportError("xml", why);
}

/**
 * ¿Es un carácter que XML 1.0 admite?
 * @param {number} code
 * @returns {boolean}
 */
function isXmlChar(code) {
  return code === 0x9 || code === 0xa || code === 0xd
    || (code >= 0x20 && code <= 0xd7ff)
    || (code >= 0xe000 && code <= 0xfffd)
    || (code >= 0x10000 && code <= 0x10ffff);
}

/**
 * Sustituye las referencias `&…;` de un tramo de texto o de un atributo. Una
 * entidad con nombre que no sea de las cinco predefinidas no está declarada (no
 * se admiten declaraciones): el documento está mal formado.
 * @param {string} raw
 * @returns {string}
 */
function decodeEntities(raw) {
  if (!raw.includes("&")) return raw;
  return raw.replace(/&([^;&]*)(;?)/g, (_match, body, semicolon) => {
    if (!semicolon) fail("entity");
    if (Object.hasOwn(PREDEFINED, body)) return PREDEFINED[body];
    const numeric = /^#(?:x([0-9a-fA-F]{1,6})|([0-9]{1,7}))$/.exec(body);
    if (!numeric) fail("entity");
    const code = numeric[1] ? parseInt(numeric[1], 16) : parseInt(numeric[2], 10);
    if (!isXmlChar(code)) fail("entity");
    return String.fromCodePoint(code);
  });
}

/**
 * Analiza un documento XML y devuelve su elemento raíz.
 * @param {string} source
 * @param {{ maxDepth?: number, maxItems?: number }} [limits]
 * @returns {XmlElement}
 */
export function parseXml(source, limits = {}) {
  const maxDepth = limits.maxDepth ?? MAX_IMPORT_DEPTH;
  const count = createItemCounter(limits.maxItems ?? MAX_IMPORT_ITEMS);
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const length = text.length;
  /** @type {XmlElement[]} */
  const stack = [];
  /** @type {XmlElement|null} */
  let root = null;
  let pos = 0;

  /** @param {string} chunk */
  const addText = (chunk) => {
    const top = stack[stack.length - 1];
    if (top) top.text += chunk;
    else if (chunk.trim()) fail("text outside root");
  };

  while (pos < length) {
    const lt = text.indexOf("<", pos);
    if (lt !== pos) {
      addText(decodeEntities(lt < 0 ? text.slice(pos) : text.slice(pos, lt)));
      if (lt < 0) break;
      pos = lt;
    }

    if (text.startsWith("<!--", pos)) {
      const end = text.indexOf("-->", pos + 4);
      if (end < 0) fail("comment");
      pos = end + 3;
      continue;
    }
    if (text.startsWith("<![CDATA[", pos)) {
      const end = text.indexOf("]]>", pos + 9);
      if (end < 0 || stack.length === 0) fail("cdata");
      addText(text.slice(pos + 9, end));
      pos = end + 3;
      continue;
    }
    if (text.startsWith("<?", pos)) {
      const end = text.indexOf("?>", pos + 2);
      if (end < 0) fail("prolog");
      pos = end + 2;
      continue;
    }
    if (text.startsWith("<!", pos)) {
      // DOCTYPE, ENTITY, ELEMENT, ATTLIST…: ninguna declaración se admite.
      throw new ImportError("xml_doctype");
    }
    if (text.startsWith("</", pos)) {
      const end = text.indexOf(">", pos + 2);
      if (end < 0) fail("close tag");
      const top = stack.pop();
      if (!top || top.name !== text.slice(pos + 2, end).trim()) fail("close tag");
      pos = end + 1;
      continue;
    }

    NAME.lastIndex = pos + 1;
    const name = NAME.exec(text);
    if (!name) fail("tag");
    pos = NAME.lastIndex;
    if (stack.length >= maxDepth) throw new ImportError("too_deep", maxDepth);
    count();
    /** @type {XmlElement} */
    const element = { name: name[0], attrs: NO_ATTRS, children: NO_CHILDREN, text: "" };
    for (;;) {
      ATTRIBUTE.lastIndex = pos;
      const attr = ATTRIBUTE.exec(text);
      if (!attr) break;
      count();
      /** @type {Record<string, string>} */
      const attrs = element.attrs === NO_ATTRS ? (element.attrs = Object.create(null)) : element.attrs;
      if (attr[1] in attrs) fail("duplicate attribute");
      attrs[attr[1]] = decodeEntities(attr[2] ?? attr[3] ?? "");
      pos = ATTRIBUTE.lastIndex;
    }
    SPACES.lastIndex = pos;
    SPACES.exec(text);
    pos = SPACES.lastIndex;

    const parent = stack[stack.length - 1];
    if (parent) {
      if (parent.children === NO_CHILDREN) parent.children = [];
      parent.children.push(element);
    } else if (root) {
      fail("second root");
    } else {
      root = element;
    }

    if (text.startsWith("/>", pos)) {
      pos += 2;
    } else if (text[pos] === ">") {
      pos += 1;
      stack.push(element);
    } else {
      fail("tag");
    }
  }

  if (stack.length) fail("unclosed tag");
  if (!root) fail("empty");
  return root;
}

/**
 * Hijos directos con ese nombre.
 * @param {XmlElement} element
 * @param {string} name
 * @returns {XmlElement[]}
 */
export function xmlChildren(element, name) {
  return element.children.filter((child) => child.name === name);
}

/**
 * Primer hijo directo con ese nombre, o `null`.
 * @param {XmlElement|null|undefined} element
 * @param {string} name
 * @returns {XmlElement|null}
 */
export function xmlChild(element, name) {
  return element?.children.find((child) => child.name === name) ?? null;
}

/**
 * Texto (sin espacios alrededor) del primer hijo directo con ese nombre; vacío
 * si no existe.
 * @param {XmlElement|null|undefined} element
 * @param {string} name
 * @returns {string}
 */
export function xmlChildText(element, name) {
  return xmlChild(element, name)?.text.trim() ?? "";
}
