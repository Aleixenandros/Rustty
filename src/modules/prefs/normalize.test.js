// @ts-check
import { describe, it, expect } from "vitest";
import { normalizePrefs } from "./normalize.js";

const deps = {
  defaultHighlightRules: () => [{ pattern: "error", color: "red" }],
  supportedLangs: ["es", "en"],
  detectLanguage: () => "es",
};

describe("normalizePrefs", () => {
  it("crea el workspace default y corrige el activo inválido", () => {
    const p = normalizePrefs({ workspaces: [], activeWorkspaceId: "zz" }, null, deps);
    expect(p.workspaces).toEqual([{ id: "default", name: "Default" }]);
    expect(p.activeWorkspaceId).toBe("default");
  });

  it("migra las carpetas legacy al workspace activo, una sola vez", () => {
    const stored = { userFolders: ["Prod", " ", "Lab"] };
    const p = normalizePrefs(
      { workspaces: [{ id: "w1", name: "Uno" }], activeWorkspaceId: "w1" },
      stored,
      deps
    );
    expect(p.userFoldersByWorkspace.w1).toEqual(["Prod", "Lab"]);
    expect(p.userFolders).toEqual([]);
    // Si el destino ya existe, la migración NO pisa.
    const p2 = normalizePrefs(
      {
        workspaces: [{ id: "w1", name: "Uno" }],
        activeWorkspaceId: "w1",
        userFoldersByWorkspace: { w1: ["Mías"] },
      },
      stored,
      deps
    );
    expect(p2.userFoldersByWorkspace.w1).toEqual(["Mías"]);
  });

  it("sanea las preferencias del salto activo sin fechar el bundle", () => {
    const p = normalizePrefs(
      { workspaces: [{ id: "default", name: "Default" }], activeJumpProfileId: 7, routePill: "x", jumpIdleSecs: 0 },
      null,
      deps
    );
    expect(p.activeJumpProfileId).toBeNull();
    expect(p.routePill).toBe("auto");
    expect(p.jumpIdleSecs).toBe(5);
    expect(p._prefsUpdatedAt).toBeUndefined();
  });

  it("todo workspace tiene su array de carpetas", () => {
    const p = normalizePrefs(
      { workspaces: [{ id: "a" }, { id: "b" }], activeWorkspaceId: "a" },
      null,
      deps
    );
    expect(p.userFoldersByWorkspace.a).toEqual([]);
    expect(p.userFoldersByWorkspace.b).toEqual([]);
  });

  it("sanea listas, modos y booleanos", () => {
    const p = normalizePrefs(
      { favorites: "no", sidebarViewMode: "zzz", sidebarCompact: 1, searchAllWorkspaces: false, searchGroupedResults: false },
      null,
      deps
    );
    expect(p.favorites).toEqual([]);
    expect(p.sidebarViewMode).toBe("current");
    expect(p.sidebarCompact).toBe(true);
    // Encendida de serie: quien viene de una versión anterior no la tiene guardada.
    expect(p.sidebarProfileRoot).toBe(true);
    expect(normalizePrefs({ sidebarProfileRoot: false }, null, deps).sidebarProfileRoot).toBe(false);
    expect(p.railThemeToggle).toBe(true);
    expect(normalizePrefs({ railThemeToggle: false }, null, deps).railThemeToggle).toBe(false);
    expect(p.searchAllWorkspaces).toBe(false);
    expect(p.searchScope).toBe("current");
    expect(p.searchGroupedResults).toBe(false);
    expect(p.foldersFirst).toBe(true);
    // Sin valor guardado (o basura), la agrupación queda activada por defecto.
    expect(normalizePrefs({}, null, deps).searchGroupedResults).toBe(true);
  });

  it("el alcance de búsqueda manda y mantiene el booleano antiguo al día", () => {
    expect(normalizePrefs({ searchScope: "ws:t" }, null, deps).searchAllWorkspaces).toBe(false);
    expect(normalizePrefs({ searchScope: "all", searchAllWorkspaces: false }, null, deps).searchAllWorkspaces).toBe(true);
    expect(normalizePrefs({ searchScope: null, searchAllWorkspaces: true }, null, deps).searchScope).toBe("all");
    expect(normalizePrefs({}, null, deps).searchScope).toBe("all");
  });

  it("la barra inferior de la consola local va encendida salvo apagada a mano", () => {
    expect(normalizePrefs({}, null, deps).localShellStatusBar).toBe(true);
    expect(normalizePrefs({ localShellStatusBar: "x" }, null, deps).localShellStatusBar).toBe(true);
    expect(normalizePrefs({ localShellStatusBar: true }, null, deps).localShellStatusBar).toBe(true);
    const off = normalizePrefs({ localShellStatusBar: false }, null, deps);
    expect(off.localShellStatusBar).toBe(false);
    expect(off._prefsUpdatedAt).toBeUndefined();
  });

  it("siembra las reglas de highlight solo cuando toca", () => {
    // Sin array → defaults.
    const p1 = normalizePrefs({}, null, deps);
    expect(p1.highlightRules).toHaveLength(1);
    // Usuario que las vació a propósito (ya sembradas antes) → se respeta.
    const p2 = normalizePrefs(
      { highlightRules: [] },
      { _highlightRulesSeeded: true },
      deps
    );
    expect(p2.highlightRules).toEqual([]);
    // Store antiguo sin marca de siembra y vacías → se siembran.
    const p3 = normalizePrefs({ highlightRules: [] }, {}, deps);
    expect(p3.highlightRules).toHaveLength(1);
    expect(p3._highlightRulesSeeded).toBe(true);
  });

  it("idioma inválido cae al detectado y jamás toca _prefsUpdatedAt", () => {
    const p = normalizePrefs({ lang: "xx" }, null, deps);
    expect(p.lang).toBe("es");
    expect(p._prefsUpdatedAt).toBeUndefined();
  });

  it("respeta el orden histórico de migraciones (colores entre workspaces y carpetas)", () => {
    /** @type {string[]} */
    const orden = [];
    normalizePrefs({}, null, {
      ...deps,
      migrateFolderColors: () => orden.push("colores"),
      normalizeWorkspaceColors: () => orden.push("ws-colores"),
    });
    expect(orden).toEqual(["colores", "ws-colores"]);
  });
});
