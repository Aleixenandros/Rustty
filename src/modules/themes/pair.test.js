import { describe, expect, it } from "vitest";
import { DEFAULT_THEME_PAIR, normalizeThemePair, oppositeTheme, rememberTheme } from "./pair.js";

const all = () => true;

describe("pareja de temas del botón claro/oscuro", () => {
  it("sin nada guardado (o con basura) usa los temas de serie", () => {
    for (const raw of [null, undefined, "x", 3, {}, { light: 1, dark: "" }]) {
      expect(normalizeThemePair(raw)).toEqual(DEFAULT_THEME_PAIR);
    }
    expect(normalizeThemePair({ dark: "dracula" })).toEqual({ light: "light", dark: "dracula" });
  });

  it("alterna entre el último claro y el último oscuro usados", () => {
    let pair = normalizeThemePair(null);
    pair = rememberTheme(pair, "dracula", "dark");
    expect(oppositeTheme(pair, "dark", all)).toBe("light");
    pair = rememberTheme(pair, "solarized-light", "light");
    expect(oppositeTheme(pair, "light", all)).toBe("dracula");
    expect(oppositeTheme(pair, "dark", all)).toBe("solarized-light");
  });

  it("un tema que ya no existe deja paso al de serie", () => {
    const pair = { light: "mi-claro", dark: "mi-oscuro" };
    const exists = (id) => id === "light" || id === "dark";
    expect(oppositeTheme(pair, "dark", exists)).toBe("light");
    expect(oppositeTheme(pair, "light", exists)).toBe("dark");
  });

  it("un tema que cambia de tono no se queda en los dos lados", () => {
    const pair = rememberTheme({ light: "mio", dark: "dracula" }, "mio", "dark");
    expect(pair).toEqual({ light: "light", dark: "mio" });
  });

  it("no toca la pareja que recibe", () => {
    const pair = Object.freeze({ light: "light", dark: "dark" });
    rememberTheme(pair, "nord", "dark");
    expect(pair.dark).toBe("dark");
  });
});
