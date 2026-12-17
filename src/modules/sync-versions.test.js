import { describe, expect, it } from "vitest";
import { compareVersion, pickFromVersion, versionTime } from "./sync-versions.js";

const T1 = "2026-12-01T10:00:00Z";
const T2 = "2026-12-02T10:00:00Z";
const item = (data, updated_at = T1) => ({ data, updated_at, device_id: "a" });
const summary = (sections) => Object.fromEntries(
  sections.map((s) => [s.kind, s.entries.map((e) => `${e.change}:${e.name}`)]),
);

describe("versionTime", () => {
  it("lee la fecha UTC del nombre antes que la de modificación", () => {
    expect(versionTime({ label: "2026-12-17 10:06:05 UTC", modified: T1 })).toBe(Date.UTC(2026, 11, 17, 10, 6, 5));
    expect(versionTime({ label: "otro", modified: T1 })).toBe(Date.parse(T1));
    expect(versionTime({ label: "otro", modified: null })).toBeNull();
  });
});

describe("compareVersion", () => {
  it("dice qué vuelve, qué cambia y qué se borra", () => {
    const version = {
      items: {
        "profile:1": item({ name: "web", host: "a", updated_at: T1 }),
        "profile:2": item({ name: "db", host: "viejo" }),
        "profile:3": item({ name: "igual", updated_at: T1 }),
      },
      tombstones: { "profile:4": T1, "profile:5": T1 },
    };
    const current = {
      items: {
        "profile:2": item({ name: "db", host: "nuevo" }, T2),
        "profile:3": item({ name: "igual", updated_at: T2 }, T2),
        "profile:4": item({ name: "recreada" }, T2),
        "profile:9": item({ name: "posterior a la copia" }, T2),
      },
    };
    expect(summary(compareVersion(version, current))).toEqual({
      profile: ["added:web", "changed:db", "deleted:recreada"],
    });
  });

  it("un borrado más nuevo que el item manda, y al revés", () => {
    const current = { items: { "theme:a": item({ name: "A" }), "theme:b": item({ name: "B" }) } };
    const version = {
      items: { "theme:a": item({ name: "A" }, T1), "theme:b": item({ name: "B" }, T2) },
      tombstones: { "theme:a": T2, "theme:b": T1 },
    };
    expect(summary(compareVersion(version, current))).toEqual({ theme: ["deleted:A"] });
  });

  it("compara las preferencias por clave, también contra el bloque antiguo", () => {
    const current = {
      items: {
        "prefs:bundle": item({ fontSize: 14, theme: "dark", activeWorkspaceId: "x" }),
        "pref:fontSize": item({ value: 14 }),
        "pref:theme": item({ value: "dark" }),
      },
    };
    const old = { items: { "prefs:bundle": item({ fontSize: 18, theme: "dark", activeWorkspaceId: "y" }) } };
    expect(summary(compareVersion(old, current))).toEqual({ prefs: ["changed:fontSize"] });
    const keyed = { items: { ...old.items, "pref:fontSize": item({ value: 14 }) } };
    expect(compareVersion(keyed, current)).toEqual([]);
  });

  it("nombra lo que no lleva nombre y deja las contraseñas al final", () => {
    const version = {
      items: {
        "secret:password:1": item({ key: "password:1", secret: "s" }),
        "note:1": item({ content: "hola" }),
        "device:a": item({ keyed_prefs: true }),
      },
    };
    const sections = compareVersion(version, { items: {} }, { nameOf: (k) => (k === "note:1" ? "web" : "") });
    expect(sections.map((s) => s.kind)).toEqual(["note", "secret"]);
    expect(sections[0].entries[0].name).toBe("web");
    expect(JSON.stringify(sections)).not.toContain('"s"');
  });

  it("una copia igual a lo actual no tiene diferencias", () => {
    const state = { items: { "profile:1": item({ name: "a" }), "prefs:bundle": item({ x: 1 }) }, tombstones: { "note:7": T1 } };
    expect(compareVersion(state, structuredClone(state))).toEqual([]);
  });
});

describe("pickFromVersion", () => {
  const version = {
    version: 1,
    items: {
      "profile:1": item({ name: "a" }), "profile:2": item({ name: "b" }),
      "prefs:bundle": item({}), "pref:theme": item({ value: "dark" }),
      "secret:x": item({ key: "x", secret: "s" }), "device:a": item({ keyed_prefs: true }),
    },
    tombstones: { "profile:3": T1, "theme:t": T1 },
  };

  it("deja solo lo elegido y lo interno, sin tocar el original", () => {
    const picked = pickFromVersion(version, { sections: ["profile"], profileKeys: ["profile:2"] });
    expect(Object.keys(picked.items)).toEqual(["profile:2", "device:a"]);
    expect(picked.tombstones).toEqual({});
    expect(picked.version).toBe(1);
    expect(Object.keys(version.items)).toHaveLength(6);
  });

  it("sin lista de conexiones entran todas, con sus borrados", () => {
    const picked = pickFromVersion(version, { sections: ["profile", "prefs"] });
    expect(Object.keys(picked.items)).toEqual(["profile:1", "profile:2", "prefs:bundle", "pref:theme", "device:a"]);
    expect(picked.tombstones).toEqual({ "profile:3": T1 });
  });
});
