// @ts-check

/**
 * Clusters guardados de conexiones: grupos con nombre de perfiles que se abren
 * juntos en una vista dividida, con la difusión del teclado opcionalmente
 * encendida.
 *
 * Núcleo puro (sin DOM, sin `prefs` global): modelo, saneo, edición y plan de
 * apertura. `main.js` pone la barra lateral, el diálogo y la apertura real.
 *
 * Persistencia: la lista vive en `prefs.connectionClusters`, que es una clave
 * de `SYNCED_PREF_KEYS` y viaja como `pref:connectionClusters` (LWW por clave).
 * Dos reglas que este módulo respeta para no romper la sincronización:
 *  - Leer NUNCA reescribe: `normalizeClusters` devuelve una copia saneada y la
 *    clave se queda como esté (incluso `undefined` en un equipo nuevo: fijarle
 *    un `[]` por defecto cambiaría su huella y, con la fecha del bundle, podría
 *    ganar a los clusters de otro equipo).
 *  - Un perfil que no existe en este equipo (borrado, o aún sin sincronizar) se
 *    ignora al abrir y al pintar, pero no se poda del cluster: puede llegar en
 *    la siguiente sincronización o volver de la papelera.
 */

/** Tope de clusters guardados. */
export const MAX_CLUSTERS = 50;
/** Tope de conexiones de un cluster (la rejilla de 24 ya es de 5×5). */
export const MAX_CLUSTER_MEMBERS = 24;
/** Tope del nombre, en caracteres. */
export const MAX_CLUSTER_NAME = 80;
/** Disposiciones de la vista dividida que admite un cluster. */
export const CLUSTER_LAYOUTS = /** @type {const} */ (["grid", "columns", "rows"]);
/** Disposición por defecto: la rejilla. */
export const DEFAULT_CLUSTER_LAYOUT = "grid";

/**
 * @typedef {object} Cluster
 * @property {string} id
 * @property {string} name
 * @property {string[]} members Ids de perfil, en el orden en que se abren.
 * @property {boolean} broadcast Encender la difusión del teclado al abrirlo.
 * @property {"grid"|"columns"|"rows"} layout
 */

/**
 * @param {unknown} value
 * @returns {string}
 */
function cleanName(value) {
  if (typeof value !== "string") return "";
  // Sin saltos ni controles: el nombre se pinta en una fila de la barra.
  return value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_CLUSTER_NAME);
}

/**
 * @param {unknown} value
 * @returns {"grid"|"columns"|"rows"}
 */
export function normalizeClusterLayout(value) {
  return CLUSTER_LAYOUTS.includes(/** @type {any} */ (value))
    ? /** @type {"grid"|"columns"|"rows"} */ (value)
    : DEFAULT_CLUSTER_LAYOUT;
}

/**
 * Ids de perfil únicos, no vacíos y en su orden, con el tope de miembros.
 * @param {unknown} value
 * @returns {string[]}
 */
export function normalizeMemberIds(value) {
  if (!Array.isArray(value)) return [];
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const id of value) {
    if (typeof id !== "string") continue;
    const clean = id.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_CLUSTER_MEMBERS) break;
  }
  return out;
}

/**
 * Sanea un cluster leído (local o de otro equipo). Sin id o sin nombre no es
 * un cluster: `null`.
 * @param {unknown} raw
 * @returns {Cluster | null}
 */
export function normalizeCluster(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = /** @type {Record<string, unknown>} */ (raw);
  const id = typeof r.id === "string" ? r.id.trim() : "";
  const name = cleanName(r.name);
  if (!id || !name) return null;
  return {
    id,
    name,
    members: normalizeMemberIds(r.members),
    broadcast: r.broadcast === true,
    layout: normalizeClusterLayout(r.layout),
  };
}

/**
 * Lista saneada (copia): sin entradas inválidas ni ids repetidos (gana la
 * primera) y con el tope de clusters. No toca el valor de entrada.
 * @param {unknown} raw
 * @returns {Cluster[]}
 */
export function normalizeClusters(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {Cluster[]} */
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const c = normalizeCluster(item);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
    if (out.length >= MAX_CLUSTERS) break;
  }
  return out;
}

/**
 * Por qué no se puede guardar un borrador de cluster (`null` = se puede).
 * @param {{ name?: unknown, members?: unknown }} draft
 * @returns {"name"|"members"|"too_many"|null}
 */
export function validateClusterDraft(draft) {
  if (!cleanName(draft?.name)) return "name";
  const raw = Array.isArray(draft?.members) ? draft.members : [];
  const unique = new Set(raw.filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim()));
  if (unique.size === 0) return "members";
  if (unique.size > MAX_CLUSTER_MEMBERS) return "too_many";
  return null;
}

/**
 * Añade un cluster nuevo al final. Devuelve una lista nueva; si el borrador no
 * es válido o ya se llegó al tope, la lista sin cambios y `cluster: null`.
 * @param {unknown} list
 * @param {{ name?: unknown, members?: unknown, broadcast?: unknown, layout?: unknown }} draft
 * @param {() => string} makeId
 * @returns {{ list: Cluster[], cluster: Cluster | null }}
 */
export function addCluster(list, draft, makeId) {
  const current = normalizeClusters(list);
  if (validateClusterDraft(draft) || current.length >= MAX_CLUSTERS) return { list: current, cluster: null };
  const cluster = normalizeCluster({ ...draft, id: makeId() });
  if (!cluster || current.some((c) => c.id === cluster.id)) return { list: current, cluster: null };
  return { list: [...current, cluster], cluster };
}

/**
 * Cambia campos de un cluster existente. Lo que no venga en `patch` se queda;
 * un nombre vacío o una lista de miembros vacía no se aceptan (sin cambios).
 * @param {unknown} list
 * @param {string} id
 * @param {{ name?: unknown, members?: unknown, broadcast?: unknown, layout?: unknown }} patch
 * @returns {{ list: Cluster[], changed: boolean }}
 */
export function updateCluster(list, id, patch) {
  const current = normalizeClusters(list);
  const idx = current.findIndex((c) => c.id === id);
  if (idx < 0) return { list: current, changed: false };
  const before = current[idx];
  const merged = { ...before, ...patch, id: before.id };
  if (validateClusterDraft(merged)) return { list: current, changed: false };
  const next = normalizeCluster(merged);
  if (!next || JSON.stringify(next) === JSON.stringify(before)) return { list: current, changed: false };
  const out = [...current];
  out[idx] = next;
  return { list: out, changed: true };
}

/**
 * Quita un cluster por id.
 * @param {unknown} list
 * @param {string} id
 * @returns {{ list: Cluster[], removed: Cluster | null }}
 */
export function removeCluster(list, id) {
  const current = normalizeClusters(list);
  const removed = current.find((c) => c.id === id) || null;
  return { list: removed ? current.filter((c) => c.id !== id) : current, removed };
}

/**
 * Miembros que quedan tras editar la lista en el diálogo: los marcados, más
 * los que el diálogo no podía enseñar porque su perfil no existe en este
 * equipo (no se pierden por editar aquí). Conserva el orden de antes y añade
 * los nuevos al final, en el orden en que se marcaron.
 * @param {string[]} previous Miembros del cluster antes de editar.
 * @param {Iterable<string>} checked Ids marcados en el diálogo.
 * @param {Iterable<string>} existingIds Ids de perfil que existen aquí.
 * @returns {string[]}
 */
export function mergeEditedMembers(previous, checked, existingIds) {
  const exists = new Set(existingIds);
  const wanted = new Set(checked);
  /** @type {string[]} */
  const out = [];
  for (const id of previous || []) {
    if (!exists.has(id) || wanted.has(id)) out.push(id);
  }
  for (const id of wanted) if (!out.includes(id)) out.push(id);
  return normalizeMemberIds(out);
}

/**
 * Qué se abre al lanzar un cluster: sus perfiles que existen aquí, en su
 * orden, y cuántos se ignoran por no existir.
 * @param {Cluster | null | undefined} cluster
 * @param {ReadonlyArray<{ id: string }>} profiles
 * @returns {{ profileIds: string[], missing: number, layout: "grid"|"columns"|"rows", broadcast: boolean }}
 */
export function planClusterOpen(cluster, profiles) {
  const known = new Set((profiles || []).map((p) => p.id));
  const members = cluster ? normalizeMemberIds(cluster.members) : [];
  const profileIds = members.filter((id) => known.has(id));
  return {
    profileIds,
    missing: members.length - profileIds.length,
    layout: normalizeClusterLayout(cluster?.layout),
    broadcast: cluster?.broadcast === true,
  };
}

/**
 * Cuántos miembros de un cluster existen en este equipo.
 * @param {Cluster} cluster
 * @param {ReadonlyArray<{ id: string }>} profiles
 */
export function availableMemberCount(cluster, profiles) {
  return planClusterOpen(cluster, profiles).profileIds.length;
}

/**
 * Sesiones de la vista que reciben una entrada con la difusión encendida.
 *
 * Una sesión excluida no recibe lo que se escribe en las demás, y lo que se
 * escribe en ella se queda en ella: excluirla es sacarla del grupo en los dos
 * sentidos. Orden: el de la vista (el mismo que antes de existir la
 * exclusión).
 * @param {ReadonlyArray<string>} view Ids de sesión de la vista, en orden.
 * @param {string} sourceId Sesión en la que se escribió.
 * @param {(sessionId: string) => boolean} isExcluded
 * @returns {string[]}
 */
export function broadcastTargets(view, sourceId, isExcluded) {
  if (!view.includes(sourceId) || isExcluded(sourceId)) return [sourceId];
  return view.filter((sid) => sid === sourceId || !isExcluded(sid));
}
