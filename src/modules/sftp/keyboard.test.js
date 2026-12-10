// @ts-check
import { describe, expect, it } from "vitest";
import {
  TYPE_AHEAD_TIMEOUT_MS,
  childNameToward,
  foldName,
  listKeyAction,
  moveCursorIndex,
  scrollTopToReveal,
  selectionSummary,
  typeAheadActive,
  typeAheadFind,
  typeAheadPush,
} from "./keyboard.js";

const fold = (/** @type {string[]} */ names) => names.map(foldName);

describe("typeAheadPush / typeAheadActive", () => {
  it("las teclas seguidas se acumulan y una pausa empieza de nuevo", () => {
    let st = typeAheadPush(null, "b", 1000);
    expect(st.buffer).toBe("b");
    st = typeAheadPush(st, "a", 1300);
    expect(st.buffer).toBe("ba");
    st = typeAheadPush(st, "c", 1300 + TYPE_AHEAD_TIMEOUT_MS + 1);
    expect(st.buffer).toBe("c");
  });

  it("el prefijo está vivo solo dentro del plazo", () => {
    const st = typeAheadPush(null, "x", 5000);
    expect(typeAheadActive(st, 5000 + TYPE_AHEAD_TIMEOUT_MS)).toBe(true);
    expect(typeAheadActive(st, 5001 + TYPE_AHEAD_TIMEOUT_MS)).toBe(false);
    expect(typeAheadActive(null, 0)).toBe(false);
  });
});

describe("typeAheadFind", () => {
  const names = fold(["Documentos", "backup", "bin", "Build", "core.log", ".bashrc", "Música"]);

  it("una letra lleva a la primera que empieza por ella, sin distinguir mayúsculas", () => {
    expect(typeAheadFind(names, "b", -1)).toEqual({ index: 1, match: "prefix" });
    expect(typeAheadFind(names, "D", -1)).toEqual({ index: 0, match: "prefix" });
  });

  it("la misma letra otra vez va a la siguiente y da la vuelta al final", () => {
    expect(typeAheadFind(names, "b", 1).index).toBe(2);
    expect(typeAheadFind(names, "b", 2).index).toBe(3);
    expect(typeAheadFind(names, "b", 3).index).toBe(1);
  });

  it("un prefijo más largo se queda en el cursor si todavía encaja", () => {
    expect(typeAheadFind(names, "ba", 1).index).toBe(1);
    expect(typeAheadFind(names, "bu", 1).index).toBe(3);
  });

  it("la letra repetida recorre las que empiezan por ella si ninguna empieza por la repetición", () => {
    expect(typeAheadFind(names, "bb", 1).index).toBe(2);
    expect(typeAheadFind(names, "bbb", 2).index).toBe(3);
  });

  it("no distingue acentos", () => {
    expect(typeAheadFind(names, "mu", -1).index).toBe(6);
    expect(typeAheadFind(names, "mú", -1).index).toBe(6);
  });

  it("un oculto se encuentra sin teclear su punto, y también tecleándolo", () => {
    expect(typeAheadFind(names, "bas", -1)).toEqual({ index: 5, match: "prefix" });
    expect(typeAheadFind(names, ".b", -1)).toEqual({ index: 5, match: "prefix" });
  });

  it("con dos letras o más, si nada empieza así, vale en cualquier parte del nombre", () => {
    expect(typeAheadFind(names, "log", -1)).toEqual({ index: 4, match: "contains" });
    expect(typeAheadFind(names, "x", -1)).toEqual({ index: -1, match: null });
    expect(typeAheadFind(names, "zz", -1)).toEqual({ index: -1, match: null });
  });

  it("un listado vacío o un prefijo vacío no llevan a ninguna parte", () => {
    expect(typeAheadFind([], "a", -1).index).toBe(-1);
    expect(typeAheadFind(names, "", 0).index).toBe(-1);
  });
});

describe("listKeyAction", () => {
  const k = (/** @type {string} */ key, extra = {}) => listKeyAction({ key, ...extra });

  it("las flechas y compañía mueven el cursor; Mayús extiende y Ctrl solo mueve", () => {
    expect(k("ArrowDown")).toEqual({ type: "move", to: "next", extend: false, keep: false });
    expect(k("ArrowUp", { shiftKey: true })).toEqual({ type: "move", to: "prev", extend: true, keep: false });
    expect(k("End", { ctrlKey: true })).toEqual({ type: "move", to: "last", extend: false, keep: true });
    expect(k("PageDown")?.type).toBe("move");
    expect(k("Home")).toMatchObject({ to: "first" });
  });

  it("Intro abre, Retroceso sube y Alt navega", () => {
    expect(k("Enter")).toEqual({ type: "open" });
    expect(k("Backspace")).toEqual({ type: "parent" });
    expect(k("ArrowUp", { altKey: true })).toEqual({ type: "parent" });
    expect(k("ArrowLeft", { altKey: true })).toEqual({ type: "history", dir: "back" });
    expect(k("ArrowRight", { altKey: true })).toEqual({ type: "history", dir: "forward" });
  });

  it("en un Mac, Cmd+↑ sube y Cmd+↓ abre, como en el Finder", () => {
    expect(k("ArrowUp", { metaKey: true })).toEqual({ type: "parent" });
    expect(k("ArrowDown", { metaKey: true })).toEqual({ type: "open" });
  });

  it("Ctrl+A selecciona todo, Esc deshace y F5 relee", () => {
    expect(k("a", { ctrlKey: true })).toEqual({ type: "selectAll" });
    expect(k("A", { metaKey: true })).toEqual({ type: "selectAll" });
    expect(k("Escape")).toEqual({ type: "escape" });
    expect(k("F5")).toEqual({ type: "refresh" });
  });

  it("la tecla Menú y Mayús+F10 abren el menú del clic derecho", () => {
    expect(k("ContextMenu")).toEqual({ type: "menu" });
    expect(k("F10", { shiftKey: true })).toEqual({ type: "menu" });
    expect(k("F10")).toBeNull();
  });

  it("el espacio marca la fila, salvo con un prefijo en curso", () => {
    expect(k(" ")).toEqual({ type: "toggle" });
    expect(k(" ", { ctrlKey: true })).toEqual({ type: "toggle" });
    expect(listKeyAction({ key: " " }, { typing: true })).toEqual({ type: "type", char: " " });
  });

  it("los caracteres imprimibles son «saltar al escribir», también con AltGr", () => {
    expect(k("b")).toEqual({ type: "type", char: "b" });
    expect(k("B", { shiftKey: true })).toEqual({ type: "type", char: "B" });
    expect(k("ñ")).toEqual({ type: "type", char: "ñ" });
    const altGr = { altKey: true, ctrlKey: true, getModifierState: (/** @type {string} */ m) => m === "AltGraph" };
    expect(k("@", altGr)).toEqual({ type: "type", char: "@" });
  });

  it("lo que no es del listado sigue su camino", () => {
    expect(k("b", { ctrlKey: true })).toBeNull();
    expect(k("b", { altKey: true })).toBeNull();
    expect(k("F2")).toBeNull();
    expect(k("Delete")).toBeNull();
    expect(k("Tab")).toBeNull();
    expect(k("Shift", { shiftKey: true })).toBeNull();
    expect(k("Enter", { ctrlKey: true })).toBeNull();
    expect(k("toString")).toBeNull();
    expect(listKeyAction({ key: "a", isComposing: true })).toBeNull();
  });
});

describe("moveCursorIndex", () => {
  it("sin cursor, cualquier movimiento empieza arriba salvo Fin", () => {
    expect(moveCursorIndex(-1, 5, "next")).toBe(0);
    expect(moveCursorIndex(-1, 5, "prev")).toBe(0);
    expect(moveCursorIndex(-1, 5, "last")).toBe(4);
  });

  it("no se sale por los bordes", () => {
    expect(moveCursorIndex(4, 5, "next")).toBe(4);
    expect(moveCursorIndex(0, 5, "prev")).toBe(0);
    expect(moveCursorIndex(2, 5, "pageNext", 10)).toBe(4);
    expect(moveCursorIndex(2, 5, "pagePrev", 10)).toBe(0);
    expect(moveCursorIndex(1, 50, "pageNext", 10)).toBe(11);
  });

  it("con el listado vacío no hay cursor", () => {
    expect(moveCursorIndex(3, 0, "next")).toBe(-1);
  });
});

describe("scrollTopToReveal", () => {
  const base = { rowHeight: 20, viewportHeight: 100, offset: 4 };

  it("una fila que ya se ve no mueve el scroll", () => {
    expect(scrollTopToReveal({ ...base, index: 2, scrollTop: 0 })).toBe(0);
  });

  it("por debajo se alinea abajo y por encima, arriba", () => {
    expect(scrollTopToReveal({ ...base, index: 10, scrollTop: 0 })).toBe(4 + 11 * 20 - 100);
    expect(scrollTopToReveal({ ...base, index: 1, scrollTop: 300 })).toBe(24);
  });

  it("sin altura de fila o sin índice deja el scroll como está", () => {
    expect(scrollTopToReveal({ ...base, rowHeight: 0, index: 10, scrollTop: 7 })).toBe(7);
    expect(scrollTopToReveal({ ...base, index: -1, scrollTop: 7 })).toBe(7);
  });
});

describe("childNameToward", () => {
  it("da la hija por la que se baja hacia la ruta anterior", () => {
    expect(childNameToward("/srv", "/srv/www/app")).toBe("www");
    expect(childNameToward("/", "/home")).toBe("home");
    expect(childNameToward("C:\\Users", "C:\\Users\\ana\\Desktop")).toBe("ana");
    expect(childNameToward("/srv/", "/srv//www")).toBe("www");
  });

  it("nada si no es una carpeta madre", () => {
    expect(childNameToward("/srv/www", "/srv")).toBeNull();
    expect(childNameToward("/srv", "/srv")).toBeNull();
    expect(childNameToward("/opt", "/srv/www")).toBeNull();
    expect(childNameToward("", "/srv")).toBeNull();
  });
});

describe("selectionSummary", () => {
  const rows = [
    { path: "/a", is_dir: true, size: 4096 },
    { path: "/b", size: 1000 },
    { path: "/c", size: 500 },
  ];

  it("cuenta el listado y suma solo los ficheros seleccionados", () => {
    expect(selectionSummary(rows, new Set(["/a", "/b"])))
      .toEqual({ total: 3, selected: 2, selectedBytes: 1000, selectedDirs: 1 });
  });

  it("lo seleccionado que ya no está en el listado no cuenta", () => {
    expect(selectionSummary(rows, new Set(["/zzz"]))).toEqual({ total: 3, selected: 0, selectedBytes: 0, selectedDirs: 0 });
    expect(selectionSummary(rows, new Set())).toMatchObject({ total: 3, selected: 0 });
  });
});
