import { describe, it, expect } from "vitest";
import {
  DEFAULT_ENVIRONMENTS, ENVIRONMENT_COLORS, MAX_ENVIRONMENTS, MAX_ENVIRONMENT_NAME,
  addEnvironment, duplicatedRowKeys, environmentRows, environmentUsage, makeEnvironmentId,
  moveProfileEnvironments, normalizeEnvironments, resolveEnvironment, resolveEnvironmentRows,
  suggestEnvironmentColor,
} from "./environments.js";

const NOW = "2026-12-25T10:00:00.000Z";
const defaults = () => normalizeEnvironments(undefined);
/** @param {Partial<import("./environments.js").EnvironmentRow>} over */
const newRow = (over) => ({
  key: "new-1", id: null, name: "", previousName: "", color: "blue", critical: false, removed: false, moveTo: "", ...over,
});

describe("normalizeEnvironments", () => {
  it("sin lista guardada devuelve una copia de los tres de serie", () => {
    const list = normalizeEnvironments(undefined);
    expect(list).toEqual(DEFAULT_ENVIRONMENTS);
    expect(list[0]).not.toBe(DEFAULT_ENVIRONMENTS[0]);
    expect(normalizeEnvironments(null)).toHaveLength(3);
  });

  it("respeta una lista vacía: es una elección", () => {
    expect(normalizeEnvironments([])).toEqual([]);
  });

  it("descarta lo roto y lo repetido, y sanea color y casilla", () => {
    expect(normalizeEnvironments([
      { id: " QA ", name: "  QA  ", color: "#ff0000", critical: "sí" },
      { id: "qa", name: "Otra" }, { id: "", name: "x" }, { id: "y", name: " " }, null, 3,
    ])).toEqual([{ id: "qa", name: "QA", color: "blue", critical: false }]);
  });

  it("limita la cantidad y el largo del nombre sin partir caracteres", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `e${i}`, name: "𝒜".repeat(20), color: "red" }));
    const list = normalizeEnvironments(many);
    expect(list).toHaveLength(MAX_ENVIRONMENTS);
    expect([...list[0].name]).toHaveLength(MAX_ENVIRONMENT_NAME);
  });
});

describe("resolveEnvironment", () => {
  it("encuentra por id sin distinguir mayúsculas", () => {
    expect(resolveEnvironment(defaults(), "PROD")?.name).toBe("PROD");
    expect(resolveEnvironment(defaults(), null)).toBeNull();
    expect(resolveEnvironment(defaults(), "  ")).toBeNull();
  });

  it("uno que no está en la lista se ve en gris y no cuenta como producción", () => {
    expect(resolveEnvironment(defaults(), "uat")).toEqual({ id: "uat", name: "UAT", color: "gray", critical: false, unknown: true });
    expect(resolveEnvironment([], "prod")).toMatchObject({ critical: false, unknown: true });
  });
});

describe("addEnvironment", () => {
  it("añade al final con un id sacado del nombre y no toca la lista de partida", () => {
    const list = defaults();
    const res = addEnvironment(list, { name: " Pré prod ", color: "peach", critical: true });
    if ("error" in res) throw new Error(res.error);
    expect(res.env).toEqual({ id: "pre-prod", name: "Pré prod", color: "peach", critical: true });
    expect(res.list).toHaveLength(4);
    expect(list).toHaveLength(3);
  });

  it("rechaza vacío, repetido (sin distinguir mayúsculas) y lleno", () => {
    expect(addEnvironment(defaults(), { name: "  " })).toEqual({ error: "empty" });
    expect(addEnvironment(defaults(), { name: "prod" })).toEqual({ error: "duplicate" });
    const full = Array.from({ length: MAX_ENVIRONMENTS }, (_, i) => ({ id: `e${i}`, name: `E${i}`, color: "red", critical: false }));
    expect(addEnvironment(full, { name: "otro" })).toEqual({ error: "full" });
  });

  it("un id ocupado por un entorno renombrado no se reutiliza", () => {
    const renamed = defaults().map((e) => (e.id === "prod" ? { ...e, name: "LIVE" } : e));
    const res = addEnvironment(renamed, { name: "PROD" });
    expect("env" in res && res.env.id).toBe("prod-2");
  });

  it("un nombre sin letras latinas también recibe id", () => {
    expect(makeEnvironmentId("正式", [])).toBe("env");
    expect(makeEnvironmentId("測試", ["env"])).toBe("env-2");
  });

  it("propone un color libre", () => {
    expect(suggestEnvironmentColor(defaults())).toBe("peach");
    expect(suggestEnvironmentColor(ENVIRONMENT_COLORS.map((color) => ({ color })))).toBe("blue");
  });
});

describe("editor de Preferencias", () => {
  it("sin tocar nada devuelve la misma lista y ningún traslado", () => {
    expect(resolveEnvironmentRows(environmentRows(defaults()))).toEqual({ list: defaults(), moves: {} });
  });

  it("renombrar y ordenar conservan el id", () => {
    const [prod, stage, dev] = environmentRows(defaults());
    const { list } = resolveEnvironmentRows([dev, { ...prod, name: "LIVE" }, stage]);
    expect(list.map((e) => [e.id, e.name])).toEqual([["dev", "DEV"], ["prod", "LIVE"], ["stage", "STAGE"]]);
  });

  it("dejar un nombre en blanco no borra el entorno; una fila nueva en blanco se descarta", () => {
    const rows = environmentRows(defaults());
    rows[1].name = "  ";
    const { list, moves } = resolveEnvironmentRows([...rows, newRow({})]);
    expect(list.map((e) => e.name)).toEqual(["PROD", "STAGE", "DEV"]);
    expect(moves).toEqual({});
  });

  it("al borrar, las conexiones pueden pasar a una fila recién creada", () => {
    const rows = environmentRows(defaults());
    Object.assign(rows[1], { removed: true, moveTo: "new-1" });
    const { list, moves } = resolveEnvironmentRows([...rows, newRow({ name: "PRE" })]);
    expect(list.map((e) => e.id)).toEqual(["prod", "dev", "pre"]);
    expect(moves).toEqual({ stage: "pre" });
  });

  it("si el destino también se borra o no existe, se quedan sin entorno", () => {
    const rows = environmentRows(defaults());
    Object.assign(rows[1], { removed: true, moveTo: "dev" });
    Object.assign(rows[2], { removed: true });
    expect(resolveEnvironmentRows(rows).moves).toEqual({ stage: null, dev: null });
  });

  it("borrar uno y crear otro con el mismo nombre no mezcla sus conexiones", () => {
    const rows = environmentRows(defaults());
    rows[2].removed = true;
    const { list, moves } = resolveEnvironmentRows([...rows, newRow({ name: "DEV" })]);
    expect(list.at(-1)?.id).toBe("dev-2");
    expect(moves).toEqual({ dev: null });
  });

  it("señala los nombres repetidos, sin contar lo borrado", () => {
    const rows = [...environmentRows(defaults()), newRow({ name: "dev" })];
    expect([...duplicatedRowKeys(rows)].sort()).toEqual(["dev", "new-1"]);
    rows[2].removed = true;
    expect(duplicatedRowKeys(rows).size).toBe(0);
  });
});

describe("conexiones", () => {
  const profiles = [{ id: "a", environment: "Stage" }, { id: "b", environment: "prod" }, { id: "c", environment: null }, { id: "d" }];

  it("cuenta el uso", () => {
    expect(environmentUsage(profiles, "stage")).toBe(1);
    expect(environmentUsage(profiles, "dev")).toBe(0);
  });

  it("solo devuelve, fechadas, las que cambian", () => {
    expect(moveProfileEnvironments(profiles, { stage: "pre" }, NOW)).toEqual([{ id: "a", environment: "pre", updated_at: NOW }]);
    expect(moveProfileEnvironments(profiles, {}, NOW)).toEqual([]);
    expect(profiles[0].environment).toBe("Stage");
  });
});
