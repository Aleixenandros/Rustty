// @ts-check
/**
 * Pareja de temas del botón claro/oscuro de la barra de iconos.
 *
 * El botón no alterna entre los dos temas de serie, sino entre el último tema
 * claro y el último oscuro que ha usado cada uno: quien trabaja con Dracula y
 * Solarized Light no quiere acabar en «Oscuro» y «Claro» por pulsarlo. La
 * pareja es de este equipo (sale de lo que se ha ido usando en él); el tema
 * elegido sí se sincroniza, como al cambiarlo en Preferencias.
 *
 * Núcleo puro (sin DOM ni almacenamiento): `main.js` lee y guarda la pareja y
 * mide el tono con `tone.js`.
 */

/**
 * @typedef {"light"|"dark"} Tone
 * @typedef {{ light: string, dark: string }} ThemePair
 */

/** Temas de cada tono mientras no se haya usado otro. */
export const DEFAULT_THEME_PAIR = /** @type {const} */ ({ light: "light", dark: "dark" });

/**
 * Pareja legible a partir de lo guardado (o de nada).
 * @param {unknown} raw
 * @returns {ThemePair}
 */
export function normalizeThemePair(raw) {
  const saved = /** @type {Record<string, unknown>} */ (raw && typeof raw === "object" ? raw : {});
  const pick = (/** @type {Tone} */ tone) => {
    const id = saved[tone];
    return typeof id === "string" && id ? id : DEFAULT_THEME_PAIR[tone];
  };
  return { light: pick("light"), dark: pick("dark") };
}

/**
 * Anota el tema en uso como el último de su tono. Si estaba anotado en el otro
 * (un tema personalizado que se reimporta con los colores cambiados), ese lado
 * vuelve al de serie: dos lados iguales dejarían el botón sin efecto.
 * @param {ThemePair} pair
 * @param {string} themeId Id efectivo (nunca `system`).
 * @param {Tone} tone Tono medido del tema.
 * @returns {ThemePair}
 */
export function rememberTheme(pair, themeId, tone) {
  const other = tone === "light" ? "dark" : "light";
  const next = { ...pair, [tone]: themeId };
  if (next[other] === themeId) next[other] = DEFAULT_THEME_PAIR[other];
  return next;
}

/**
 * Tema al que lleva el botón: el último del tono contrario o, si ya no existe
 * (un personalizado borrado), el de serie.
 * @param {ThemePair} pair
 * @param {unknown} tone Tono actual.
 * @param {(id: string) => boolean} exists
 * @returns {string}
 */
export function oppositeTheme(pair, tone, exists) {
  const target = tone === "light" ? "dark" : "light";
  return exists(pair[target]) ? pair[target] : DEFAULT_THEME_PAIR[target];
}
