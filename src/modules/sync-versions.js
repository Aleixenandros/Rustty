// @ts-check
/**
 * «Versiones de la sincronización»: las copias que el backend guarda antes de
 * cada subida, comparadas con lo que hay ahora y restauradas enteras o por
 * partes. Núcleo puro: fechas, comparación por secciones y recorte del estado
 * a lo elegido. Aplicarlo es cosa de `applySnapshotState` (`sync.js`).
 *
 * Contrato con `applyMergedState`: lo creado después de la copia no figura en
 * ella y por tanto no se toca; solo se borra lo que la copia trae como borrado.
 */

/** Secciones en el orden en que se enseñan. `secret` va siempre al final. */
export const VERSION_SECTIONS = Object.freeze([
  "profile", "prefs", "theme", "shortcut", "snippet", "note", "script", "cred", "secret",
]);

/** Preferencias que nunca se aplican desde otra copia (navegación local). */
const IGNORED_PREFS = new Set(["activeWorkspaceId", "sidebarViewMode"]);

/**
 * `unknown`: el llavero no dejó leer la contraseña de ahora para compararla.
 * @typedef {{ key: string, name: string, change: "added"|"changed"|"deleted"|"unknown" }} VersionEntry
 * @typedef {{ kind: string, entries: VersionEntry[], added: number, changed: number, deleted: number, unknown: number }} VersionSection
 */

/**
 * Instante de una copia en ms, o `null`. Manda la fecha del nombre del
 * fichero (UTC): la de modificación cambia al rotar la passphrase.
 * @param {{ label?: string, modified?: string | null }} entry
 */
export function versionTime(entry) {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d) UTC$/.exec(entry?.label || "");
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  const ms = Date.parse(entry?.modified || "");
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Sección a la que pertenece una clave del estado, o `""` si es interna.
 * @param {string} key
 */
function sectionOf(key) {
  const prefix = key.split(":", 1)[0];
  if (prefix === "pref") return "prefs";
  return VERSION_SECTIONS.includes(prefix) ? prefix : "";
}

/**
 * Copia comparable: claves ordenadas y sin la fecha de edición.
 * @param {any} value
 * @param {boolean} [top] `true` en la raíz, la única que lleva fecha propia.
 * @returns {any}
 */
function comparable(value, top = true) {
  if (Array.isArray(value)) return value.map((v) => comparable(v, false));
  if (value && typeof value === "object") {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const k of Object.keys(value).sort()) {
      if (top && (k === "updated_at" || k === "updatedAt")) continue;
      out[k] = comparable(value[k], false);
    }
    return out;
  }
  return value;
}

/**
 * ¿Mismo contenido, sin contar la fecha de edición?
 * @param {any} a
 * @param {any} b
 */
function same(a, b) {
  return JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));
}

/**
 * ¿Vence el item a un borrado de la misma clave? Regla de `SyncState::merge`.
 * @param {any} item
 * @param {string | undefined} tombTs
 */
function itemWins(item, tombTs) {
  if (tombTs === undefined) return true;
  const tomb = Date.parse(tombTs);
  return !Number.isFinite(tomb) || Date.parse(item?.updated_at) > tomb;
}

/**
 * Preferencias de un estado, vengan por clave o en el bloque antiguo.
 * @param {any} state
 */
function prefValues(state) {
  /** @type {Record<string, any>} */
  const out = { ...(state?.items?.["prefs:bundle"]?.data || {}) };
  for (const [key, item] of Object.entries(state?.items || {})) {
    if (key.startsWith("pref:")) out[key.slice(5)] = item?.data?.value;
  }
  for (const key of IGNORED_PREFS) delete out[key];
  return out;
}

/**
 * Nombre con el que se enseña un elemento; su id si no tiene otro.
 * @param {string} key
 * @param {any} item
 * @param {((key: string) => string) | undefined} names
 */
function entryName(key, item, names) {
  const data = item?.data || {};
  const id = key.slice(key.indexOf(":") + 1);
  return String(data.name || data.title || names?.(key) || id);
}

/**
 * Clave del llavero de un item `secret:`.
 * @param {string} key
 * @param {any} item
 */
function keyringKey(key, item) {
  return String(item?.data?.key || key.slice("secret:".length));
}

/**
 * De quién es una clave del llavero: el elemento del estado y, si es de un
 * usuario adicional de la conexión, su id. `null` si no se reconoce.
 * @param {string} key `password:<perfil>[:<usuario>]`, `master:<id>`…
 * @returns {{ type: string, owner: string, userId: string } | null}
 */
export function secretOwner(key) {
  const [type, id, userId = ""] = key.split(":");
  if (!id) return null;
  if (type === "password" || type === "passphrase") return { type, owner: `profile:${id}`, userId };
  if (type === "master" || type === "secret") return { type, owner: `cred:${id}`, userId: "" };
  return null;
}

/**
 * ¿Queda alguien que use esa contraseña, aquí o en la copia? El estado remoto
 * conserva las de conexiones borradas hace tiempo: sin este filtro saldrían
 * como «vuelve» en todas las versiones.
 * @param {string} key
 * @param {any[]} states
 */
function secretInUse(key, states) {
  const ref = secretOwner(key);
  if (!ref) return true;
  return states.some((state) => {
    const owner = state?.items?.[ref.owner];
    if (!owner || !itemWins(owner, state?.tombstones?.[ref.owner])) return false;
    return !ref.userId || (owner.data?.extra_credentials || []).some((/** @type {any} */ c) => c.id === ref.userId);
  });
}

/**
 * Claves del llavero que hay que leer para comparar las contraseñas de una copia.
 * @param {any} version
 * @param {any} current
 * @returns {string[]}
 */
export function secretKeysToCompare(version, current) {
  return Object.entries(version?.items || {})
    .filter(([key, item]) => sectionOf(key) === "secret" && itemWins(item, version?.tombstones?.[key]))
    .map(([key, item]) => keyringKey(key, item))
    .filter((key) => secretInUse(key, [version, current]));
}

/**
 * Qué cambiaría al restaurar `version` sobre `current`, por secciones y con el
 * nombre de cada elemento. Solo salen las secciones con diferencias.
 * @param {any} version
 * @param {any} current
 * @param {object} [opts]
 * @param {(key: string) => string} [opts.nameOf] Nombre de lo que no lo lleva dentro (notas, atajos, contraseñas).
 * @param {Map<string, string | null>} [opts.secrets] Contraseñas de ahora por clave del llavero: `null` si no hay; sin entrada, si no se pudo leer.
 * @returns {VersionSection[]}
 */
export function compareVersion(version, current, { nameOf, secrets = new Map() } = {}) {
  /** @type {Map<string, VersionEntry[]>} */
  const found = new Map(VERSION_SECTIONS.map((kind) => [kind, []]));
  /** @type {(kind: string, key: string, item: any, change: VersionEntry["change"]) => void} */
  const add = (kind, key, item, change) => {
    found.get(kind)?.push({ key, name: entryName(key, item, nameOf), change });
  };
  const items = version?.items || {};
  const tombstones = version?.tombstones || {};
  for (const [key, item] of Object.entries(items)) {
    const kind = sectionOf(key);
    if (!kind || kind === "prefs" || !itemWins(item, tombstones[key])) continue;
    if (kind === "secret") {
      const ref = keyringKey(key, item);
      if (!item?.data?.secret || !secretInUse(ref, [version, current])) continue;
      const live = secrets.get(ref);
      if (live === undefined) add(kind, key, item, "unknown");
      else if (!live) add(kind, key, item, "added");
      else if (live !== item.data.secret) add(kind, key, item, "changed");
      continue;
    }
    const now = current?.items?.[key];
    if (!now) add(kind, key, item, "added");
    else if (!same(now.data, item.data)) add(kind, key, item, "changed");
  }
  for (const key of Object.keys(tombstones)) {
    const kind = sectionOf(key);
    const now = current?.items?.[key];
    if (!kind || kind === "prefs" || !now) continue;
    if (items[key] && itemWins(items[key], tombstones[key])) continue;
    add(kind, key, now, "deleted");
  }
  const before = prefValues(version);
  const live = prefValues(current);
  for (const pref of Object.keys(before)) {
    if (same(before[pref], live[pref])) continue;
    found.get("prefs")?.push({ key: `pref:${pref}`, name: pref, change: pref in live && live[pref] !== undefined ? "changed" : "added" });
  }
  const order = { added: 0, changed: 1, deleted: 2, unknown: 3 };
  return VERSION_SECTIONS.map((kind) => {
    const entries = (found.get(kind) || [])
      .sort((a, b) => order[a.change] - order[b.change] || a.name.localeCompare(b.name));
    /** @type {(change: string) => number} */
    const count = (change) => entries.filter((e) => e.change === change).length;
    return {
      kind, entries, added: count("added"), changed: count("changed"), deleted: count("deleted"), unknown: count("unknown"),
    };
  }).filter((section) => section.entries.length > 0);
}

/**
 * Recorta una copia a lo elegido. `sections` son las secciones marcadas;
 * `profileKeys` y `secretKeys`, si se dan, limitan las conexiones y las
 * contraseñas a esas claves. Lo interno
 * (`device:`) se conserva: `applyMergedState` lo necesita para saber si las
 * preferencias viajan por clave.
 * @param {any} version
 * @param {{ sections: Iterable<string>, profileKeys?: Iterable<string> | null, secretKeys?: Iterable<string> | null }} choice
 */
export function pickFromVersion(version, { sections, profileKeys = null, secretKeys = null }) {
  const kinds = new Set(sections);
  /** @type {Record<string, Set<string> | null>} */
  const only = {
    profile: profileKeys ? new Set(profileKeys) : null,
    secret: secretKeys ? new Set(secretKeys) : null,
  };
  /** @type {(key: string) => boolean} */
  const keep = (key) => {
    const kind = sectionOf(key);
    if (!kind) return true;
    if (!kinds.has(kind)) return false;
    return !only[kind] || !!only[kind]?.has(key);
  };
  /** @type {(map: Record<string, any> | undefined) => Record<string, any>} */
  const filter = (map) => Object.fromEntries(Object.entries(map || {}).filter(([key]) => keep(key)));
  return { ...version, items: filter(version?.items), tombstones: filter(version?.tombstones) };
}
