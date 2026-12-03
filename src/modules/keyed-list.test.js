import { describe, it, expect } from "vitest";
import { syncKeyedChildren, setText, setAttr } from "./keyed-list.js";

/** Contenedor y nodos de mentira con lo justo que usa `syncKeyedChildren`. */
function fakeParent() {
  /** @type {any[]} */
  const kids = [];
  const parent = {
    kids,
    get firstElementChild() { return kids[0] || null; },
    insertBefore(el, ref) {
      const from = kids.indexOf(el);
      if (from !== -1) kids.splice(from, 1);
      const at = ref ? kids.indexOf(ref) : -1;
      if (at === -1) kids.push(el); else kids.splice(at, 0, el);
      el.parentNode = parent;
      return el;
    },
  };
  return parent;
}

let serial = 0;
/**
 * Nodo de mentira: sabe quién es su hermano siguiente y cómo retirarse.
 * @param {any} parent
 * @param {string | number} [key]
 */
function fakeNode(parent, key) {
  const el = {
    id: ++serial,
    dataset: /** @type {Record<string, string>} */ ({}),
    parentNode: null,
    text: "",
    get nextElementSibling() {
      const i = parent.kids.indexOf(el);
      return i === -1 ? null : parent.kids[i + 1] || null;
    },
    remove() {
      const i = parent.kids.indexOf(el);
      if (i !== -1) parent.kids.splice(i, 1);
      el.parentNode = null;
    },
  };
  if (key !== undefined) el.dataset.key = String(key);
  return el;
}

/**
 * Sincroniza una lista de procesos de mentira (clave = pid).
 * @param {any} parent
 * @param {{ pid: number, cmd: string }[]} items
 */
function sync(parent, items) {
  return syncKeyedChildren(parent, items, {
    key: (it) => it.pid,
    create: () => fakeNode(parent),
    update: (el, it) => { el.text = it.cmd; },
  });
}

const view = (parent) => parent.kids.map((k) => `${k.dataset.key}:${k.text}`);

describe("syncKeyedChildren", () => {
  it("crea los nodos la primera vez, en orden", () => {
    const parent = fakeParent();
    const stats = sync(parent, [{ pid: 1, cmd: "init" }, { pid: 7, cmd: "sshd" }]);
    expect(view(parent)).toEqual(["1:init", "7:sshd"]);
    expect(stats).toEqual({ created: 2, reused: 0, removed: 0, moved: 0 });
  });

  it("reutiliza los mismos nodos cuando solo cambian los datos", () => {
    const parent = fakeParent();
    sync(parent, [{ pid: 1, cmd: "init" }, { pid: 7, cmd: "sshd" }]);
    const before = parent.kids.slice();
    const stats = sync(parent, [{ pid: 1, cmd: "init" }, { pid: 7, cmd: "sshd -D" }]);
    expect(parent.kids[0]).toBe(before[0]);
    expect(parent.kids[1]).toBe(before[1]);
    expect(view(parent)).toEqual(["1:init", "7:sshd -D"]);
    expect(stats).toEqual({ created: 0, reused: 2, removed: 0, moved: 0 });
  });

  it("reordena moviendo nodos, sin recrearlos", () => {
    const parent = fakeParent();
    sync(parent, [{ pid: 1, cmd: "a" }, { pid: 2, cmd: "b" }, { pid: 3, cmd: "c" }]);
    const byKey = Object.fromEntries(parent.kids.map((k) => [k.dataset.key, k]));
    const stats = sync(parent, [{ pid: 3, cmd: "c" }, { pid: 1, cmd: "a" }, { pid: 2, cmd: "b" }]);
    expect(view(parent)).toEqual(["3:c", "1:a", "2:b"]);
    expect(parent.kids[0]).toBe(byKey["3"]);
    expect(parent.kids[1]).toBe(byKey["1"]);
    expect(stats.created).toBe(0);
    expect(stats.removed).toBe(0);
    // Basta con adelantar el 3: el 1 y el 2 ya quedan en su sitio.
    expect(stats.moved).toBe(1);
  });

  it("retira los que ya no están y añade los nuevos donde tocan", () => {
    const parent = fakeParent();
    sync(parent, [{ pid: 1, cmd: "a" }, { pid: 2, cmd: "b" }, { pid: 3, cmd: "c" }]);
    const kept = parent.kids[2];
    const stats = sync(parent, [{ pid: 9, cmd: "z" }, { pid: 3, cmd: "c" }]);
    expect(view(parent)).toEqual(["9:z", "3:c"]);
    expect(parent.kids[1]).toBe(kept);
    expect(stats).toEqual({ created: 1, reused: 1, removed: 2, moved: 1 });
  });

  it("vacía la lista y retira los hijos sin clave (el aviso de «sin resultados»)", () => {
    const parent = fakeParent();
    sync(parent, [{ pid: 1, cmd: "a" }]);
    const notice = fakeNode(parent);
    parent.insertBefore(notice, null);
    expect(sync(parent, []).removed).toBe(2);
    expect(parent.kids).toEqual([]);

    // Y al revés: con el aviso puesto, llegan filas y el aviso se va.
    parent.insertBefore(fakeNode(parent), null);
    sync(parent, [{ pid: 4, cmd: "d" }]);
    expect(view(parent)).toEqual(["4:d"]);
  });

  it("con claves repetidas no pinta de menos", () => {
    const parent = fakeParent();
    sync(parent, [{ pid: 5, cmd: "a" }, { pid: 5, cmd: "b" }]);
    expect(view(parent)).toEqual(["5:a", "5:b"]);
    // La siguiente pasada tampoco pierde ni duplica nada.
    sync(parent, [{ pid: 5, cmd: "a" }, { pid: 5, cmd: "b" }, { pid: 6, cmd: "c" }]);
    expect(view(parent)).toEqual(["5:a", "5:b", "6:c"]);
  });

  it("aguanta una lista grande invertida", () => {
    const parent = fakeParent();
    const items = Array.from({ length: 300 }, (_, i) => ({ pid: i, cmd: `p${i}` }));
    sync(parent, items);
    const stats = sync(parent, items.slice().reverse());
    expect(view(parent)[0]).toBe("299:p299");
    expect(view(parent)[299]).toBe("0:p0");
    expect(stats.created).toBe(0);
    expect(stats.removed).toBe(0);
  });
});

describe("setText / setAttr", () => {
  it("no tocan el nodo si el valor no cambió", () => {
    let writes = 0;
    const el = {
      _t: "12%",
      get textContent() { return this._t; },
      set textContent(v) { writes++; this._t = v; },
      _a: /** @type {Record<string, string>} */ ({ d: "M0 0" }),
      getAttribute(n) { return this._a[n] ?? null; },
      setAttribute(n, v) { writes++; this._a[n] = v; },
    };
    setText(el, "12%");
    setAttr(el, "d", "M0 0");
    expect(writes).toBe(0);
    setText(el, "13%");
    setAttr(el, "d", "M0 1");
    expect(writes).toBe(2);
    expect(el.textContent).toBe("13%");
    expect(el.getAttribute("d")).toBe("M0 1");
  });

  it("toleran un nodo ausente", () => {
    expect(() => setText(null, "x")).not.toThrow();
    expect(() => setAttr(undefined, "a", "b")).not.toThrow();
  });
});
