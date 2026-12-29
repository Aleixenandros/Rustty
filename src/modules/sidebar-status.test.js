import { describe, it, expect } from "vitest";
import {
  CLOSED_PROFILE_STATE,
  indexProfileStates,
  isLiveSessionStatus,
  profileStateFrom,
  stateClassChanges,
} from "./sidebar-status.js";

describe("isLiveSessionStatus", () => {
  it("cuenta como viva la sesión conectada, conectando, reconectando o con error", () => {
    for (const st of ["connected", "connecting", "reconnecting", "error"]) {
      expect(isLiveSessionStatus(st)).toBe(true);
    }
  });

  it("una sesión cerrada o sin estado no está viva", () => {
    expect(isLiveSessionStatus("closed")).toBe(false);
    expect(isLiveSessionStatus(undefined)).toBe(false);
    expect(isLiveSessionStatus("")).toBe(false);
  });
});

describe("indexProfileStates", () => {
  it("sin sesiones no hay nada abierto", () => {
    const index = indexProfileStates([], null);
    expect(index.size).toBe(0);
    expect(profileStateFrom(index, "p1")).toBe(CLOSED_PROFILE_STATE);
  });

  it("marca abierta la conexión con una sesión viva", () => {
    const index = indexProfileStates([{ id: "s1", profileId: "p1", status: "connected" }], null);
    expect(profileStateFrom(index, "p1")).toEqual({ isOpen: true, isActiveTab: false, dominantState: "connected" });
    expect(profileStateFrom(index, "p2")).toBe(CLOSED_PROFILE_STATE);
  });

  it("con varias sesiones gana el estado más grave", () => {
    const index = indexProfileStates([
      { id: "s1", profileId: "p1", status: "connected" },
      { id: "s2", profileId: "p1", status: "reconnecting" },
      { id: "s3", profileId: "p1", status: "connecting" },
    ], null);
    expect(profileStateFrom(index, "p1").dominantState).toBe("reconnecting");

    const withError = indexProfileStates([
      { id: "s1", profileId: "p1", status: "error" },
      { id: "s2", profileId: "p1", status: "reconnecting" },
    ], null);
    expect(profileStateFrom(withError, "p1").dominantState).toBe("error");
  });

  it("el orden de las sesiones no cambia el resultado", () => {
    const a = indexProfileStates([
      { id: "s1", profileId: "p1", status: "error" },
      { id: "s2", profileId: "p1", status: "connected" },
    ], "s2");
    const b = indexProfileStates([
      { id: "s2", profileId: "p1", status: "connected" },
      { id: "s1", profileId: "p1", status: "error" },
    ], "s2");
    expect(profileStateFrom(a, "p1")).toEqual(profileStateFrom(b, "p1"));
    expect(profileStateFrom(a, "p1")).toEqual({ isOpen: true, isActiveTab: true, dominantState: "error" });
  });

  it("una sesión cerrada no abre la conexión aunque su pestaña siga ahí, pero la marca como desconectada", () => {
    const index = indexProfileStates([{ id: "s1", profileId: "p1", status: "closed" }], "s1");
    expect(profileStateFrom(index, "p1")).toEqual({ isOpen: false, isActiveTab: false, dominantState: "closed" });
  });

  it("una pestaña desconectada no tapa a otra viva de la misma conexión, en cualquier orden", () => {
    const dead = { id: "s1", profileId: "p1", status: "closed" };
    const alive = { id: "s2", profileId: "p1", status: "connected" };
    for (const list of [[dead, alive], [alive, dead]]) {
      expect(profileStateFrom(indexProfileStates(list, "s2"), "p1"))
        .toEqual({ isOpen: true, isActiveTab: true, dominantState: "connected" });
    }
  });

  it("la pestaña activa solo cuenta si su sesión está viva", () => {
    const index = indexProfileStates([
      { id: "s1", profileId: "p1", status: "closed" },
      { id: "s2", profileId: "p1", status: "connected" },
    ], "s1");
    // La conexión está abierta por s2, pero la pestaña que se ve (s1) está muerta.
    expect(profileStateFrom(index, "p1")).toEqual({ isOpen: true, isActiveTab: false, dominantState: "connected" });
  });

  it("solo la conexión de la pestaña activa queda como activa", () => {
    const index = indexProfileStates([
      { id: "s1", profileId: "p1", status: "connected" },
      { id: "s2", profileId: "p2", status: "connected" },
    ], "s2");
    expect(profileStateFrom(index, "p1").isActiveTab).toBe(false);
    expect(profileStateFrom(index, "p2").isActiveTab).toBe(true);
  });

  it("ignora las sesiones sin conexión (consola local, conexión rápida)", () => {
    const index = indexProfileStates([
      { id: "s1", profileId: null, status: "connected" },
      { id: "s2", status: "connected" },
      { id: "s3", profileId: "", status: "connected" },
    ], "s1");
    expect(index.size).toBe(0);
  });

  it("acepta el iterador de un Map, como el de las sesiones", () => {
    const sessions = new Map([
      ["s1", { id: "s1", profileId: "p1", status: "connecting" }],
      ["s2", { id: "s2", profileId: "p2", status: "connected" }],
    ]);
    const index = indexProfileStates(sessions.values(), "s1");
    expect([...index.keys()]).toEqual(["p1", "p2"]);
    expect(profileStateFrom(index, "p1")).toEqual({ isOpen: true, isActiveTab: true, dominantState: "connecting" });
  });

  it("un estado desconocido no cuenta como vivo", () => {
    const index = indexProfileStates([{ id: "s1", profileId: "p1", status: "raro" }], null);
    expect(index.size).toBe(0);
  });
});

describe("profileStateFrom", () => {
  it("devuelve el estado cerrado si no hay id", () => {
    const index = indexProfileStates([{ id: "s1", profileId: "p1", status: "connected" }], null);
    expect(profileStateFrom(index, null)).toBe(CLOSED_PROFILE_STATE);
    expect(profileStateFrom(index, undefined)).toBe(CLOSED_PROFILE_STATE);
  });

  it("el estado cerrado no se puede modificar por accidente", () => {
    expect(Object.isFrozen(CLOSED_PROFILE_STATE)).toBe(true);
  });
});

describe("stateClassChanges", () => {
  const open = (dominantState) => ({ isOpen: true, isActiveTab: false, dominantState });

  it("no toca nada si la fila ya tiene su clase", () => {
    expect(stateClassChanges(["conn-item", "state-connected"], open("connected"))).toEqual({ add: [], remove: [] });
  });

  it("cambia la clase cuando cambia el estado", () => {
    expect(stateClassChanges(["conn-item", "state-connecting", "selected"], open("connected")))
      .toEqual({ add: ["state-connected"], remove: ["state-connecting"] });
  });

  it("la quita al cerrarse la conexión", () => {
    expect(stateClassChanges(["conn-item", "state-error"], CLOSED_PROFILE_STATE))
      .toEqual({ add: [], remove: ["state-error"] });
  });

  it("la añade a una fila que no tenía ninguna", () => {
    expect(stateClassChanges(["conn-item"], open("reconnecting")))
      .toEqual({ add: ["state-reconnecting"], remove: [] });
  });

  it("limpia clases de estado repetidas que hubieran quedado", () => {
    expect(stateClassChanges(["state-error", "state-connected", "state-connecting"], open("connected")))
      .toEqual({ add: [], remove: ["state-error", "state-connecting"] });
  });
});
