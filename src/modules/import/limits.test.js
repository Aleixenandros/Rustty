import { describe, expect, it } from "vitest";
import {
  ImportError, MAX_IMPORT_DEPTH, MAX_IMPORT_ITEMS, MAX_IMPORT_NODES, createBudget, createItemCounter,
} from "./limits.js";

// Código del `ImportError` que lanza `fn`, o el propio error si es otra cosa.
const codeOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return err instanceof ImportError ? err.code : err;
  }
  return null;
};

describe("topes de importación", () => {
  it("conserva los valores acordados con el backend", () => {
    // Espejo de MAX_NODES / MAX_DEPTH de asbru.rs: no cambiar uno sin el otro.
    expect(MAX_IMPORT_NODES).toBe(20000);
    expect(MAX_IMPORT_DEPTH).toBe(64);
    expect(MAX_IMPORT_ITEMS).toBeGreaterThan(MAX_IMPORT_NODES);
  });
});

describe("ImportError", () => {
  it("lleva código y detalle, y el mensaje los junta como hace el backend", () => {
    const err = new ImportError("too_many", 20000);
    expect(err).toBeInstanceOf(Error);
    expect(err.code).toBe("too_many");
    expect(err.detail).toBe("20000");
    expect(err.message).toBe("too_many|20000");
    expect(new ImportError("xml").message).toBe("xml");
  });
});

describe("createBudget", () => {
  it("reparte identificadores hasta el tope y después falla", () => {
    const budget = createBudget();
    expect(budget.take()).toBe("iw-0");
    for (let i = 1; i < MAX_IMPORT_NODES; i++) budget.take();
    expect(budget.count()).toBe(MAX_IMPORT_NODES);
    const err = (() => { try { budget.take(); } catch (e) { return e; } return null; })();
    expect(err).toBeInstanceOf(ImportError);
    expect(err.code).toBe("too_many");
    expect(err.detail).toBe(String(MAX_IMPORT_NODES));
  });

  it("admite el nivel 64 y rechaza el 65", () => {
    const budget = createBudget();
    expect(() => budget.depth(MAX_IMPORT_DEPTH)).not.toThrow();
    expect(codeOf(() => budget.depth(MAX_IMPORT_DEPTH + 1))).toBe("too_deep");
  });
});

describe("createItemCounter", () => {
  it("falla al pasar del tope, no antes", () => {
    const count = createItemCounter(3);
    count();
    count(2);
    expect(codeOf(() => count())).toBe("too_big");
  });
});
