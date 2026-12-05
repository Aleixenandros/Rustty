import { describe, it, expect } from "vitest";
import {
  MAX_CLUSTERS,
  MAX_CLUSTER_MEMBERS,
  MAX_CLUSTER_NAME,
  addCluster,
  availableMemberCount,
  broadcastTargets,
  mergeEditedMembers,
  normalizeCluster,
  normalizeClusterLayout,
  normalizeClusters,
  normalizeMemberIds,
  planClusterOpen,
  removeCluster,
  updateCluster,
  validateClusterDraft,
} from "./clusters.js";

const ids = (n, prefix = "p") => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
const profiles = (...list) => list.map((id) => ({ id }));
let seq = 0;
const makeId = () => `c${++seq}`;

describe("normalizeCluster", () => {
  it("sanea nombre, miembros, difusión y disposición", () => {
    expect(normalizeCluster({
      id: " c1 ", name: "  Web\n  front ", members: ["a", "a", "", 3, " b "], broadcast: "yes", layout: "diagonal",
    })).toEqual({ id: "c1", name: "Web front", members: ["a", "b"], broadcast: false, layout: "grid" });
  });

  it("sin id o sin nombre no es un cluster", () => {
    expect(normalizeCluster({ name: "x", members: [] })).toBeNull();
    expect(normalizeCluster({ id: "c1", name: "   " })).toBeNull();
    expect(normalizeCluster(null)).toBeNull();
    expect(normalizeCluster([])).toBeNull();
    expect(normalizeCluster("c1")).toBeNull();
  });

  it("acota el nombre y los miembros", () => {
    const c = normalizeCluster({ id: "c", name: "n".repeat(500), members: ids(100) });
    expect(c?.name).toHaveLength(MAX_CLUSTER_NAME);
    expect(c?.members).toHaveLength(MAX_CLUSTER_MEMBERS);
  });

  it("conserva difusión y disposición válidas", () => {
    expect(normalizeCluster({ id: "c", name: "n", broadcast: true, layout: "rows" }))
      .toMatchObject({ broadcast: true, layout: "rows" });
    expect(normalizeClusterLayout("columns")).toBe("columns");
    expect(normalizeClusterLayout(undefined)).toBe("grid");
  });
});

describe("normalizeClusters", () => {
  it("un valor que no es lista (equipo nuevo: undefined) es lista vacía", () => {
    expect(normalizeClusters(undefined)).toEqual([]);
    expect(normalizeClusters({})).toEqual([]);
  });

  it("descarta inválidos y repetidos (gana el primero) sin tocar la entrada", () => {
    const raw = [{ id: "a", name: "A" }, { id: "a", name: "A2" }, { foo: 1 }, { id: "b", name: "B", members: ["x"] }];
    const frozen = JSON.stringify(raw);
    const out = normalizeClusters(raw);
    expect(out.map((c) => c.name)).toEqual(["A", "B"]);
    expect(JSON.stringify(raw)).toBe(frozen);
  });

  it("aplica el tope de clusters", () => {
    const raw = ids(MAX_CLUSTERS + 5, "c").map((id) => ({ id, name: id }));
    expect(normalizeClusters(raw)).toHaveLength(MAX_CLUSTERS);
  });
});

describe("validateClusterDraft", () => {
  it("pide nombre y al menos una conexión", () => {
    expect(validateClusterDraft({ name: " ", members: ["a"] })).toBe("name");
    expect(validateClusterDraft({ name: "x", members: [] })).toBe("members");
    expect(validateClusterDraft({ name: "x", members: ["", "  "] })).toBe("members");
    expect(validateClusterDraft({ name: "x", members: ["a"] })).toBeNull();
  });

  it("rechaza pasar del tope en vez de podar en silencio", () => {
    expect(validateClusterDraft({ name: "x", members: ids(MAX_CLUSTER_MEMBERS + 1) })).toBe("too_many");
    expect(validateClusterDraft({ name: "x", members: ids(MAX_CLUSTER_MEMBERS) })).toBeNull();
  });
});

describe("addCluster / updateCluster / removeCluster", () => {
  it("añade al final con id nuevo y no muta la lista recibida", () => {
    const list = [{ id: "a", name: "A", members: ["p1"] }];
    const { list: next, cluster } = addCluster(list, { name: "Web", members: ["p2", "p3"], broadcast: true }, () => "nuevo");
    expect(cluster).toEqual({ id: "nuevo", name: "Web", members: ["p2", "p3"], broadcast: true, layout: "grid" });
    expect(next.map((c) => c.id)).toEqual(["a", "nuevo"]);
    expect(list).toHaveLength(1);
  });

  it("no añade un borrador inválido ni pasa del tope", () => {
    expect(addCluster([], { name: "", members: ["p1"] }, makeId).cluster).toBeNull();
    const full = ids(MAX_CLUSTERS, "c").map((id) => ({ id, name: id, members: ["p1"] }));
    const r = addCluster(full, { name: "otro", members: ["p1"] }, makeId);
    expect(r.cluster).toBeNull();
    expect(r.list).toHaveLength(MAX_CLUSTERS);
  });

  it("renombra y cambia opciones conservando lo demás", () => {
    const list = [{ id: "a", name: "A", members: ["p1", "p2"], layout: "rows" }];
    const r = updateCluster(list, "a", { name: "Nuevo", broadcast: true });
    expect(r.changed).toBe(true);
    expect(r.list[0]).toEqual({ id: "a", name: "Nuevo", members: ["p1", "p2"], broadcast: true, layout: "rows" });
  });

  it("un cambio sin efecto, vacío o de un id desconocido no cambia nada", () => {
    const list = [{ id: "a", name: "A", members: ["p1"] }];
    expect(updateCluster(list, "a", { name: "A" }).changed).toBe(false);
    expect(updateCluster(list, "a", { name: "  " }).changed).toBe(false);
    expect(updateCluster(list, "a", { members: [] }).changed).toBe(false);
    expect(updateCluster(list, "zz", { name: "B" }).changed).toBe(false);
    // El id no se puede cambiar por la puerta de atrás.
    expect(updateCluster(list, "a", { id: "b", name: "B" }).list[0].id).toBe("a");
  });

  it("borra por id", () => {
    const list = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
    const r = removeCluster(list, "a");
    expect(r.removed?.name).toBe("A");
    expect(r.list.map((c) => c.id)).toEqual(["b"]);
    expect(removeCluster(list, "zz").removed).toBeNull();
  });
});

describe("mergeEditedMembers", () => {
  it("conserva el orden previo, quita los desmarcados y añade los nuevos al final", () => {
    expect(mergeEditedMembers(["a", "b", "c"], ["c", "d", "a"], ["a", "b", "c", "d"]))
      .toEqual(["a", "c", "d"]);
  });

  it("no pierde los miembros cuyo perfil no existe aquí (no se podían ver)", () => {
    expect(mergeEditedMembers(["a", "fantasma", "b"], ["b"], ["a", "b"]))
      .toEqual(["fantasma", "b"]);
  });
});

describe("planClusterOpen", () => {
  it("abre solo los perfiles que existen, en el orden del cluster", () => {
    const cluster = normalizeCluster({ id: "c", name: "n", members: ["p3", "borrado", "p1"], broadcast: true, layout: "columns" });
    expect(planClusterOpen(cluster, profiles("p1", "p2", "p3"))).toEqual({
      profileIds: ["p3", "p1"], missing: 1, layout: "columns", broadcast: true,
    });
  });

  it("un cluster sin perfiles disponibles no rompe: plan vacío", () => {
    const cluster = normalizeCluster({ id: "c", name: "n", members: ["x", "y"] });
    const plan = planClusterOpen(cluster, []);
    expect(plan.profileIds).toEqual([]);
    expect(plan.missing).toBe(2);
    expect(plan.broadcast).toBe(false);
    expect(planClusterOpen(null, profiles("p1")).profileIds).toEqual([]);
    expect(availableMemberCount(/** @type {any} */ (cluster), profiles("y"))).toBe(1);
  });

  it("la difusión va apagada salvo que el cluster la pida", () => {
    expect(planClusterOpen(normalizeCluster({ id: "c", name: "n", members: ["p1"] }), profiles("p1")).broadcast).toBe(false);
  });
});

describe("broadcastTargets", () => {
  const view = ["s1", "s2", "s3", "s4"];
  it("sin exclusiones, toda la vista en su orden", () => {
    expect(broadcastTargets(view, "s2", () => false)).toEqual(view);
  });

  it("una sesión excluida no recibe lo de las demás", () => {
    const excluded = new Set(["s3"]);
    expect(broadcastTargets(view, "s1", (sid) => excluded.has(sid))).toEqual(["s1", "s2", "s4"]);
  });

  it("lo que se escribe en una excluida se queda en ella", () => {
    const excluded = new Set(["s3"]);
    expect(broadcastTargets(view, "s3", (sid) => excluded.has(sid))).toEqual(["s3"]);
  });

  it("un origen fuera de la vista solo se escribe a sí mismo", () => {
    expect(broadcastTargets(view, "otra", () => false)).toEqual(["otra"]);
  });

  it("normaliza ids repetidos o vacíos de los miembros", () => {
    expect(normalizeMemberIds(["a", " a", "", null, "b"])).toEqual(["a", "b"]);
  });
});
