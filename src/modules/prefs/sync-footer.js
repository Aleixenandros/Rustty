// @ts-check
/**
 * Lo que dice el pie de sincronización de la barra lateral, separado del DOM
 * para poder probarlo. Sigue el pie de NoteKat: arriba el destino («Google
 * Drive»), debajo el estado con la fecha corta («Sincronizado · hoy, 0:29») y
 * a la izquierda un icono de nube distinto por estado.
 */

/** Estados que pinta el pie (los mismos que `setSyncStatus`). */
export const SYNC_FOOTER_STATES = /** @type {const} */ (["idle", "busy", "success", "error", "offline"]);

/**
 * Símbolo del sprite (`#ci-cloud*` de `index.html`) para cada estado.
 * @param {string} state
 * @param {boolean} enabled
 * @returns {string}
 */
export function syncFooterIcon(state, enabled) {
  if (!enabled) return "ci-cloud-off";
  switch (state) {
    case "busy": return "ci-cloud-sync";
    case "success": return "ci-cloud-check";
    case "error": return "ci-cloud-alert";
    case "offline": return "ci-cloud-off";
    default: return "ci-cloud";
  }
}

/**
 * Fecha corta de la última sincronización: «hoy, 0:29», «ayer, 18:02» o
 * «3 dic, 18:02» (con el año si no es el actual). La hora va siempre en 24 h,
 * como en NoteKat. `null` si la fecha no se puede leer.
 * @param {string|number|Date|null|undefined} value
 * @param {(key: string, params?: Record<string, unknown>) => string} t
 * @param {{ now?: number, locale?: string, timeZone?: string }} [opts]
 * @returns {string|null}
 */
export function formatSyncWhen(value, t, { now = Date.now(), locale = undefined, timeZone = undefined } = {}) {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const time = new Intl.DateTimeFormat(locale, {
    hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone,
  }).format(date);
  const day = (/** @type {Date} */ d) => new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone,
  }).format(d);
  const today = new Date(now);
  if (day(date) === day(today)) return t("prefs_sync.footer_today", { time });
  if (day(date) === day(new Date(now - 86_400_000))) return t("prefs_sync.footer_yesterday", { time });
  const sameYear = new Intl.DateTimeFormat("en-CA", { year: "numeric", timeZone }).format(date)
    === new Intl.DateTimeFormat("en-CA", { year: "numeric", timeZone }).format(today);
  const dateText = new Intl.DateTimeFormat(locale, {
    day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone,
  }).format(date);
  return `${dateText}, ${time}`;
}

/**
 * Textos e icono del pie.
 * @param {{
 *   enabled: boolean,
 *   state: string,
 *   textKey: string,
 *   backendLabel: string,
 *   lastSyncAt?: string|number|null,
 *   t: (key: string, params?: Record<string, unknown>) => string,
 *   now?: number,
 *   locale?: string,
 *   timeZone?: string,
 * }} input
 * @returns {{ icon: string, state: string, title: string, detail: string, tooltip: string, error: boolean }}
 */
export function syncFooterView({ enabled, state, textKey, backendLabel, lastSyncAt = null, t, now, locale, timeZone }) {
  const when = formatSyncWhen(lastSyncAt, t, { now, locale, timeZone });
  const fullWhen = (() => {
    if (!lastSyncAt) return null;
    const d = new Date(lastSyncAt);
    return Number.isFinite(d.getTime())
      ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(d)
      : null;
  })();
  if (!enabled) {
    return {
      icon: syncFooterIcon(state, false),
      state: "idle",
      title: t("prefs_sync.footer_local_only"),
      detail: t("prefs_sync.status_disabled"),
      tooltip: t("prefs_sync.title"),
      error: false,
    };
  }
  const known = SYNC_FOOTER_STATES.includes(/** @type {any} */ (state)) ? state : "idle";
  let detail;
  if (known === "busy") detail = t("prefs_sync.status_busy");
  else if (known === "error" || known === "offline") detail = t(textKey);
  else if (when) detail = t("prefs_sync.footer_synced_at", { when });
  else detail = t("prefs_sync.last_never");
  return {
    icon: syncFooterIcon(known, true),
    state: known,
    title: backendLabel,
    detail,
    tooltip: fullWhen ? t("prefs_sync.footer_last_tooltip", { when: fullWhen }) : t("prefs_sync.last_never"),
    error: known === "error",
  };
}
