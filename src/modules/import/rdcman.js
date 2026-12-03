// @ts-check
/**
 * Importación de un fichero `.rdg` de Remote Desktop Connection Manager.
 *
 * `<RDCMan><file>` contiene `<group>` anidados y `<server>`; todo es RDP. El
 * nombre de cada nodo está en `<properties><name>` (en la versión 2.2, suelto
 * bajo el propio nodo): en un servidor es el host, y `<displayName>` el nombre
 * que se enseña. Usuario y dominio (`<logonCredentials>`), puerto
 * (`<connectionSettings>`) y pasarela (`<gatewaySettings>`) se **heredan** del
 * grupo salvo que el nodo los declare con `inherit="None"`.
 *
 * Las contraseñas van cifradas con DPAPI (la cuenta de Windows que las guardó)
 * y no se pueden recuperar; solo se traen las que la versión 2.2 dejaba en
 * claro (`storeAsClearText="True"`).
 */

import { ImportError } from "./limits.js";
import { createTreeBuilder, splitDomainUser, splitFolderPath } from "./tree.js";
import { parseXml, xmlChild, xmlChildText } from "./xml-lite.js";

/**
 * Ajustes que un nodo hereda de sus grupos.
 * @typedef {object} Inherited
 * @property {string} username
 * @property {string} domain
 * @property {string|null} password contraseña en claro, si la hay
 * @property {boolean} locked hay una contraseña cifrada que no se puede leer
 * @property {string} port
 * @property {string} gateway pasarela de Escritorio remoto activa, o vacío
 */

/**
 * Valor de una propiedad del nodo (`<properties><x>` o, en la 2.2, `<x>`).
 * @param {import("./xml-lite.js").XmlElement} node
 * @param {string} name
 * @returns {string}
 */
function property(node, name) {
  return xmlChildText(xmlChild(node, "properties"), name) || xmlChildText(node, name);
}

/**
 * Bloque de ajustes propio del nodo, o `null` si lo hereda.
 * @param {import("./xml-lite.js").XmlElement} node
 * @param {string} name
 * @returns {import("./xml-lite.js").XmlElement|null}
 */
function ownSettings(node, name) {
  const block = xmlChild(node, name);
  return block && block.attrs.inherit === "None" ? block : null;
}

/**
 * Perfiles de credenciales con nombre que guarda el fichero
 * (`<credentialsProfiles>`): un nodo puede citar uno por su nombre en vez de
 * traer usuario y dominio. Los perfiles globales de RDCMan no están en el
 * `.rdg`, así que esos no se pueden resolver.
 * @param {import("./xml-lite.js").XmlElement} file
 * @returns {Map<string, import("./xml-lite.js").XmlElement>}
 */
function credentialProfiles(file) {
  /** @type {Map<string, import("./xml-lite.js").XmlElement>} */
  const profiles = new Map();
  for (const profile of xmlChild(file, "credentialsProfiles")?.children ?? []) {
    if (profile.name !== "credentialsProfile") continue;
    const name = xmlChildText(profile, "profileName");
    if (name && !profiles.has(name)) profiles.set(name, profile);
  }
  return profiles;
}

/**
 * Ajustes vigentes en un nodo: los suyos donde los declara, los heredados
 * donde no.
 * @param {import("./xml-lite.js").XmlElement} node
 * @param {Inherited} parent
 * @param {Map<string, import("./xml-lite.js").XmlElement>} profiles
 * @returns {Inherited}
 */
function resolve(node, parent, profiles) {
  const next = { ...parent };
  const own = ownSettings(node, "logonCredentials");
  if (own) {
    // Sin usuario propio, el nodo cita un perfil de credenciales del fichero.
    const logon = xmlChildText(own, "userName") ? own : (profiles.get(xmlChildText(own, "profileName")) ?? own);
    const account = splitDomainUser(xmlChildText(logon, "userName"));
    const password = xmlChild(logon, "password");
    const clear = /^true$/i.test(password?.attrs.storeAsClearText ?? "");
    next.username = account.user;
    next.domain = xmlChildText(logon, "domain") || account.domain;
    next.password = clear && password ? password.text : null;
    next.locked = !clear && !!password?.text.trim();
  }
  const connection = ownSettings(node, "connectionSettings");
  if (connection) next.port = xmlChildText(connection, "port");
  const gateway = ownSettings(node, "gatewaySettings");
  if (gateway) {
    next.gateway = /^true$/i.test(xmlChildText(gateway, "enabled")) ? xmlChildText(gateway, "hostName") : "";
  }
  return next;
}

/**
 * Importa un `.rdg`.
 * @param {import("./tree.js").ImportFile[]} files
 * @returns {import("./tree.js").ImportResult}
 */
export function parseRdcman(files) {
  const root = parseXml(files[0]?.text ?? "");
  const file = root.name === "RDCMan" ? xmlChild(root, "file") : null;
  if (!file) throw new ImportError("not_rdcman");
  const builder = createTreeBuilder("rdcman", "RDCMan");
  builder.rename(property(file, "name"));
  const profiles = credentialProfiles(file);

  /**
   * @param {import("./xml-lite.js").XmlElement} parent
   * @param {string[]} path
   * @param {Inherited} inherited
   */
  const walk = (parent, path, inherited) => {
    for (const child of parent.children) {
      if (child.name === "group") {
        const inner = [...path, ...splitFolderPath(property(child, "name"), /\//)];
        builder.folder(inner);
        walk(child, inner, resolve(child, inherited, profiles));
      } else if (child.name === "server") {
        const settings = resolve(child, inherited, profiles);
        const host = property(child, "name");
        const name = property(child, "displayName") || host;
        const added = builder.connection(path, {
          name,
          protocol: "RDP",
          host,
          port: settings.port,
          username: settings.username,
          domain: settings.domain,
          notes: property(child, "comment"),
          password: settings.password,
        });
        if (!added) continue;
        if (settings.locked) builder.locked();
        if (settings.gateway) builder.issue("jump", name, settings.gateway);
      }
    }
  };

  walk(file, [], resolve(file, { username: "", domain: "", password: null, locked: false, port: "", gateway: "" }, profiles));
  return builder.result();
}
