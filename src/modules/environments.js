// @ts-check

/**
 * Entornos de las conexiones (PROD, STAGE, DEV y los que añada el usuario).
 *
 * Núcleo puro (sin DOM, sin `prefs` global): modelo, saneo, altas y la
 * resolución del editor de Preferencias. `main.js` pinta y guarda.
 *
 * El perfil guarda solo el **id** (`profile.environment`); el texto, el color y
 * si se trata como producción viven en `prefs.environments`, que es una clave
 * de `SYNCED_PREF_KEYS`. Las mismas reglas que `clusters.js`:
 *  - Leer NUNCA reescribe. Sin edición del usuario la clave es `undefined` (los
 *    tres de serie) y no viaja, así que un equipo nuevo no pisa la lista de la
 *    nube.
 *  - Un id que no está en la lista (borrado en otro equipo, o la lista aún sin
 *    sincronizar) se enseña en gris con su id, y no se poda del perfil.
 */

/**
 * @typedef {object} Environment
 * @property {string} id
 * @property {string} name Texto de la insignia, tal cual lo escribe el usuario.
 * @property {string} color Un acento del tema (`ENVIRONMENT_COLORS`).
 * @property {boolean} critical «Tratar como producción»: franja de aviso y solo lectura opcional.
 *
 * @typedef {object} EnvironmentRow Fila del editor de Preferencias.
 * @property {string} key Identifica la fila mientras el editor está abierto.
 * @property {string|null} id `null` en una fila recién añadida.
 * @property {string} name
 * @property {string} previousName Nombre guardado; vacío en una fila nueva.
 * @property {string} color
 * @property {boolean} critical
 * @property {boolean} removed Borrada, a falta de guardar.
 * @property {string} moveTo `key` de la fila que recibe sus conexiones; vacío = sin entorno.
 */

/** Acentos del tema que puede llevar un entorno: siguen al tema activo. */
export const ENVIRONMENT_COLORS = /** @type {const} */ ([
  "red", "peach", "yellow", "green", "teal", "blue", "mauve", "pink",
]);
/** Color de un entorno que no está en la lista. */
export const UNKNOWN_ENVIRONMENT_COLOR = "gray";
export const MAX_ENVIRONMENTS = 24;
/** Tope del nombre: la insignia comparte sitio con el nombre de la conexión. */
export const MAX_ENVIRONMENT_NAME = 12;

/** @type {ReadonlyArray<Readonly<Environment>>} */
export const DEFAULT_ENVIRONMENTS = Object.freeze([
  Object.freeze({ id: "prod", name: "PROD", color: "red", critical: true }),
  Object.freeze({ id: "stage", name: "STAGE", color: "yellow", critical: false }),
  Object.freeze({ id: "dev", name: "DEV", color: "green", critical: false }),
]);

/** @param {unknown} value */
function normalizeId(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

/** @param {unknown} value */
export function normalizeEnvironmentName(value) {
  if (typeof value !== "string") return "";
  return [...value.replace(/\s+/g, " ").trim()].slice(0, MAX_ENVIRONMENT_NAME).join("").trim();
}

/** @param {unknown} value */
function normalizeColor(value) {
  return ENVIRONMENT_COLORS.includes(/** @type {any} */ (value)) ? String(value) : "blue";
}

/**
 * Copia saneada de la lista guardada. Lo que no es una lista (nunca editada)
 * son los tres de serie; una lista vacía es una elección y se respeta.
 * @param {unknown} raw
 * @returns {Environment[]}
 */
export function normalizeEnvironments(raw) {
  if (!Array.isArray(raw)) return DEFAULT_ENVIRONMENTS.map((env) => ({ ...env }));
  /** @type {Environment[]} */
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const id = normalizeId(item?.id);
    const name = normalizeEnvironmentName(item?.name);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name, color: normalizeColor(item.color), critical: item.critical === true });
    if (out.length >= MAX_ENVIRONMENTS) break;
  }
  return out;
}

/**
 * El entorno de un perfil, listo para pintar; `null` si no tiene.
 * @param {ReadonlyArray<Environment>} list
 * @param {unknown} value `profile.environment`
 * @returns {(Environment & { unknown?: boolean }) | null}
 */
export function resolveEnvironment(list, value) {
  const id = normalizeId(value);
  if (!id) return null;
  const found = list.find((env) => env.id === id);
  if (found) return found;
  return {
    id, name: normalizeEnvironmentName(id.toUpperCase()), color: UNKNOWN_ENVIRONMENT_COLOR, critical: false, unknown: true,
  };
}

/** @param {string} name */
function nameKey(name) {
  return normalizeEnvironmentName(name).toLocaleLowerCase();
}

/**
 * Id legible y sin repetir a partir del nombre. Sale del nombre a propósito:
 * dos equipos que creen «QA» por separado acaban con el mismo entorno.
 * @param {string} name
 * @param {Iterable<string>} taken
 */
export function makeEnvironmentId(name, taken) {
  const used = new Set(taken);
  const base = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "env";
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  return id;
}

/**
 * Alta directa (el «+» del formulario de conexión).
 * @param {ReadonlyArray<Environment>} list
 * @param {{ name: string, color?: string, critical?: boolean }} input
 * @returns {{ list: Environment[], env: Environment } | { error: "empty" | "duplicate" | "full" }}
 */
export function addEnvironment(list, input) {
  const name = normalizeEnvironmentName(input.name);
  if (!name) return { error: "empty" };
  if (list.some((env) => nameKey(env.name) === nameKey(name))) return { error: "duplicate" };
  if (list.length >= MAX_ENVIRONMENTS) return { error: "full" };
  const env = {
    id: makeEnvironmentId(name, list.map((e) => e.id)),
    name, color: normalizeColor(input.color), critical: input.critical === true,
  };
  return { list: [...list.map((e) => ({ ...e })), env], env };
}

/**
 * Primer color que no usa nadie, para no proponer siempre el mismo.
 * @param {ReadonlyArray<{ color: string }>} list
 */
export function suggestEnvironmentColor(list) {
  const used = new Set(list.map((env) => env.color));
  return ENVIRONMENT_COLORS.find((color) => !used.has(color)) ?? "blue";
}

/**
 * Filas del editor a partir de la lista guardada.
 * @param {ReadonlyArray<Environment>} list
 * @returns {EnvironmentRow[]}
 */
export function environmentRows(list) {
  return list.map((env) => ({
    key: env.id, id: env.id, name: env.name, previousName: env.name,
    color: env.color, critical: env.critical, removed: false, moveTo: "",
  }));
}

/**
 * Claves de las filas cuyo nombre repite el de otra.
 * @param {ReadonlyArray<EnvironmentRow>} rows
 * @returns {Set<string>}
 */
export function duplicatedRowKeys(rows) {
  /** @type {Map<string, string[]>} */
  const byName = new Map();
  for (const row of rows) {
    const name = row.removed ? "" : nameKey(row.name);
    if (!name) continue;
    byName.set(name, [...(byName.get(name) ?? []), row.key]);
  }
  return new Set([...byName.values()].filter((keys) => keys.length > 1).flat());
}

/**
 * Lo que hay que guardar: la lista y a qué entorno pasa cada uno de los
 * borrados. Dejar en blanco un entorno que ya existía no lo borra (conserva su
 * nombre): borrar es la papelera, que avisa de las conexiones que lo usan. Una
 * fila nueva sin nombre se descarta.
 * @param {ReadonlyArray<EnvironmentRow>} rows
 * @returns {{ list: Environment[], moves: Record<string, string | null> }}
 */
export function resolveEnvironmentRows(rows) {
  /** @type {Map<string, string>} */
  const idByKey = new Map();
  // Los ids de lo borrado siguen ocupados: si «QA» se borra y se crea otra
  // «QA» de una vez, las conexiones de la vieja no caen en la nueva sin querer.
  const taken = new Set(rows.flatMap((row) => (row.id ? [row.id] : [])));
  /** @type {Environment[]} */
  const list = [];
  for (const row of rows) {
    if (row.removed) continue;
    const name = normalizeEnvironmentName(row.name) || row.previousName;
    if (!name) continue;
    const id = row.id ?? makeEnvironmentId(name, taken);
    taken.add(id);
    idByKey.set(row.key, id);
    list.push({ id, name, color: normalizeColor(row.color), critical: row.critical === true });
  }
  /** @type {Record<string, string | null>} */
  const moves = {};
  for (const row of rows) {
    if (row.removed && row.id) moves[row.id] = idByKey.get(row.moveTo) ?? null;
  }
  return { list, moves };
}

/**
 * Cuántas conexiones usan un entorno.
 * @param {ReadonlyArray<{ environment?: string | null }>} profiles
 * @param {string} id
 */
export function environmentUsage(profiles, id) {
  return profiles.filter((p) => normalizeId(p?.environment) === id).length;
}

/**
 * Copias, ya fechadas, de los perfiles cuyo entorno se ha borrado.
 * @template {{ environment?: string | null }} P
 * @param {ReadonlyArray<P>} profiles
 * @param {Record<string, string | null>} moves
 * @param {string} now
 * @returns {Array<P & { updated_at: string }>}
 */
export function moveProfileEnvironments(profiles, moves, now) {
  return profiles
    .filter((p) => Object.prototype.hasOwnProperty.call(moves, normalizeId(p?.environment)))
    .map((p) => ({ ...p, environment: moves[normalizeId(p.environment)], updated_at: now }));
}
