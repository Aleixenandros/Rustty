// @ts-check
// Estado de cada conexión en la barra lateral, deducido de sus sesiones.
//
// Una conexión puede tener varias pestañas a la vez (dos SSH al mismo equipo,
// una reconectando y otra bien): su fila enseña un único estado, el más grave.
// Aquí se calcula para todas de una sola pasada por las sesiones, de modo que
// poner al día la barra lateral cuando una sesión conecta o se cierra cueste
// lo que cuesta mirar las sesiones, no reconstruir el árbol entero.

/** Qué estado gana cuando una conexión tiene varias sesiones. */
export const SESSION_STATE_PRIORITY = /** @type {Record<string, number>} */ ({
  error: 4,
  reconnecting: 3,
  connecting: 2,
  connected: 1,
  closed: 0,
});

/**
 * @typedef {object} ProfileSidebarState
 * @property {boolean} isOpen  Tiene alguna sesión viva.
 * @property {boolean} isActiveTab  La pestaña que se está viendo es suya y está viva.
 * @property {string} dominantState  El estado más grave de sus sesiones vivas;
 *   "closed" si solo quedan pestañas desconectadas y "" si no hay ninguna.
 */

/** El estado de una conexión sin ninguna pestaña. No se modifica. */
export const CLOSED_PROFILE_STATE = /** @type {ProfileSidebarState} */ (Object.freeze({
  isOpen: false,
  isActiveTab: false,
  dominantState: "",
}));

/**
 * Una sesión «viva» mantiene la conexión con el servidor o lo está intentando.
 * Con `closed` el canal está muerto: la conexión no cuenta como abierta aunque
 * la pestaña siga ahí (su fila solo lleva la barra de «desconectada»).
 * @param {unknown} status
 * @returns {boolean}
 */
export function isLiveSessionStatus(status) {
  return status === "connected" || status === "connecting" || status === "reconnecting" || status === "error";
}

/**
 * Estado de todas las conexiones con alguna pestaña. Las que no aparecen están
 * cerradas (`profileStateFrom` devuelve `CLOSED_PROFILE_STATE`).
 * @param {Iterable<{ id?: string, profileId?: string | null, status?: string | null }>} sessions
 * @param {string | null | undefined} activeSessionId
 * @returns {Map<string, ProfileSidebarState>}
 */
export function indexProfileStates(sessions, activeSessionId) {
  /** @type {Map<string, ProfileSidebarState>} */
  const index = new Map();
  for (const s of sessions) {
    if (!s || !s.profileId) continue;
    const st = s.status || "closed";
    const live = isLiveSessionStatus(st);
    if (!live && st !== "closed") continue;
    let state = index.get(s.profileId);
    if (!state) {
      state = { isOpen: live, isActiveTab: false, dominantState: st };
      index.set(s.profileId, state);
    } else if ((SESSION_STATE_PRIORITY[st] ?? 0) > (SESSION_STATE_PRIORITY[state.dominantState] ?? 0)) {
      state.dominantState = st;
    }
    if (!live) continue;
    state.isOpen = true;
    if (activeSessionId != null && s.id === activeSessionId) state.isActiveTab = true;
  }
  return index;
}

/**
 * Estado de una conexión dentro de un índice.
 * @param {Map<string, ProfileSidebarState>} index
 * @param {string | null | undefined} profileId
 * @returns {ProfileSidebarState}
 */
export function profileStateFrom(index, profileId) {
  return (profileId && index.get(profileId)) || CLOSED_PROFILE_STATE;
}

/**
 * Las clases de estado que debe llevar una fila, y las que le sobran. Separado
 * del DOM para que la fila solo se toque si de verdad cambia algo.
 * @param {Iterable<string>} current  Clases que tiene ahora la fila.
 * @param {ProfileSidebarState} state
 * @returns {{ add: string[], remove: string[] }}
 */
export function stateClassChanges(current, state) {
  const wanted = state.dominantState ? `state-${state.dominantState}` : "";
  const add = [];
  const remove = [];
  let has = false;
  for (const cls of current) {
    if (!cls.startsWith("state-")) continue;
    if (cls === wanted) has = true;
    else remove.push(cls);
  }
  if (wanted && !has) add.push(wanted);
  return { add, remove };
}
