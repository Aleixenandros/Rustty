import { describe, it, expect } from "vitest";
import {
  INSPECTOR_KEY_STEP,
  INSPECTOR_WIDTH_DEFAULT,
  INSPECTOR_WIDTH_MAX,
  INSPECTOR_WIDTH_MIN,
  clampInspectorWidth,
  inspectorWidthFromKey,
  inspectorWidthFromPointer,
  inspectorsToClose,
  parseStoredInspectorWidth,
} from "./inspectors.js";

describe("clampInspectorWidth", () => {
  it("respeta un ancho dentro de los límites", () => {
    expect(clampInspectorWidth(420)).toBe(420);
    expect(clampInspectorWidth(420.6)).toBe(421);
  });

  it("acota al mínimo y al tope absoluto", () => {
    expect(clampInspectorWidth(10)).toBe(INSPECTOR_WIDTH_MIN);
    expect(clampInspectorWidth(5000)).toBe(INSPECTOR_WIDTH_MAX);
  });

  it("no deja pasar del 70 % del pane", () => {
    expect(clampInspectorWidth(800, 1000)).toBe(700);
    expect(clampInspectorWidth(500, 1000)).toBe(500);
  });

  it("en un pane estrecho gana el pane: el cajón no se sale", () => {
    // 70 % de 300 = 210, menos que el mínimo de 280.
    expect(clampInspectorWidth(400, 300)).toBe(210);
    expect(clampInspectorWidth(10, 300)).toBe(210);
  });

  it("con un valor que no es número devuelve el de serie", () => {
    expect(clampInspectorWidth("abc")).toBe(INSPECTOR_WIDTH_DEFAULT);
    expect(clampInspectorWidth(undefined)).toBe(INSPECTOR_WIDTH_DEFAULT);
    expect(clampInspectorWidth(NaN, 1000)).toBe(INSPECTOR_WIDTH_DEFAULT);
    expect(clampInspectorWidth(NaN, 400)).toBe(280);
  });

  it("ignora un ancho de pane que no sirve", () => {
    expect(clampInspectorWidth(500, 0)).toBe(500);
    expect(clampInspectorWidth(500, NaN)).toBe(500);
  });
});

describe("parseStoredInspectorWidth", () => {
  it("lee un número guardado y lo acota", () => {
    expect(parseStoredInspectorWidth("512")).toBe(512);
    expect(parseStoredInspectorWidth("99999")).toBe(INSPECTOR_WIDTH_MAX);
    expect(parseStoredInspectorWidth("40")).toBe(INSPECTOR_WIDTH_MIN);
  });

  it("devuelve null si no hay nada aprovechable", () => {
    expect(parseStoredInspectorWidth(null)).toBeNull();
    expect(parseStoredInspectorWidth(undefined)).toBeNull();
    expect(parseStoredInspectorWidth("")).toBeNull();
    expect(parseStoredInspectorWidth("  ")).toBeNull();
    expect(parseStoredInspectorWidth("ancho")).toBeNull();
    expect(parseStoredInspectorWidth("-20")).toBeNull();
    expect(parseStoredInspectorWidth("0")).toBeNull();
  });
});

describe("inspectorWidthFromPointer", () => {
  it("mide del puntero al borde derecho del pane", () => {
    expect(inspectorWidthFromPointer({ paneRight: 1200, pointerX: 800, paneWidth: 1000 })).toBe(400);
  });

  it("divide por el zoom de la interfaz", () => {
    // 600 px de ventana a zoom 1,5 son 400 px del cajón.
    expect(inspectorWidthFromPointer({ paneRight: 1200, pointerX: 600, zoom: 1.5, paneWidth: 1200 })).toBe(400);
    // …y el tope del 70 % también se mide en píxeles del cajón: 1200/1,5*0,7.
    expect(inspectorWidthFromPointer({ paneRight: 1200, pointerX: 0, zoom: 1.5, paneWidth: 1200 })).toBe(560);
  });

  it("acota aunque el puntero se salga del pane", () => {
    expect(inspectorWidthFromPointer({ paneRight: 1200, pointerX: 1300, paneWidth: 1000 })).toBe(INSPECTOR_WIDTH_MIN);
    expect(inspectorWidthFromPointer({ paneRight: 1200, pointerX: -500, paneWidth: 1000 })).toBe(700);
  });

  it("trata un zoom inválido como 1", () => {
    expect(inspectorWidthFromPointer({ paneRight: 1000, pointerX: 600, zoom: 0, paneWidth: 1000 })).toBe(400);
    expect(inspectorWidthFromPointer({ paneRight: 1000, pointerX: 600, zoom: NaN, paneWidth: 1000 })).toBe(400);
  });
});

describe("inspectorWidthFromKey", () => {
  it("la flecha izquierda ensancha y la derecha estrecha", () => {
    expect(inspectorWidthFromKey(400, "ArrowLeft", 1200)).toBe(400 + INSPECTOR_KEY_STEP);
    expect(inspectorWidthFromKey(400, "ArrowRight", 1200)).toBe(400 - INSPECTOR_KEY_STEP);
  });

  it("Inicio y Fin van a los extremos", () => {
    expect(inspectorWidthFromKey(400, "Home", 1200)).toBe(INSPECTOR_WIDTH_MIN);
    expect(inspectorWidthFromKey(400, "End", 1200)).toBe(840);
    expect(inspectorWidthFromKey(400, "End")).toBe(INSPECTOR_WIDTH_MAX);
  });

  it("no pasa de los límites", () => {
    expect(inspectorWidthFromKey(INSPECTOR_WIDTH_MIN, "ArrowRight", 1200)).toBe(INSPECTOR_WIDTH_MIN);
    expect(inspectorWidthFromKey(840, "ArrowLeft", 1200)).toBe(840);
  });

  it("devuelve null con una tecla que no es suya", () => {
    expect(inspectorWidthFromKey(400, "Enter", 1200)).toBeNull();
    expect(inspectorWidthFromKey(400, "a", 1200)).toBeNull();
  });
});

describe("inspectorsToClose", () => {
  it("al abrir uno se cierran los demás abiertos", () => {
    expect(inspectorsToClose(["runbook"], "blocks")).toEqual(["runbook"]);
    expect(inspectorsToClose(["blocks", "connlog"], "runbook")).toEqual(["blocks", "connlog"]);
  });

  it("no cierra el que se abre ni lo que ya estaba cerrado", () => {
    expect(inspectorsToClose(["blocks"], "blocks")).toEqual([]);
    expect(inspectorsToClose([], "connlog")).toEqual([]);
  });

  it("ignora nombres que no son inspectores", () => {
    expect(inspectorsToClose(["sftp", "tunnels", "runbook"], "connlog")).toEqual(["runbook"]);
  });
});
