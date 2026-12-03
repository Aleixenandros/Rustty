import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import es from "../i18n/es.json";
import { ImportError } from "./limits.js";
import { IMPORT_SOURCES, IMPORT_SOURCE_GROUPS } from "./sources.js";
import { IMPORT_ERROR_CODES, IMPORT_ISSUE_CODES, importErrorMessage, importIssueLines } from "./messages.js";

const here = dirname(fileURLToPath(import.meta.url));
const wizard = es.import_wizard;

// Texto del catálogo castellano para una clave `import_wizard.x`.
const textOf = (key) => wizard[key.replace(/^import_wizard\./, "")];

describe("importErrorMessage", () => {
  it("traduce los errores con código de los módulos puros", () => {
    expect(importErrorMessage(new ImportError("too_many", 20000), "CSV")).toEqual({
      key: "import_wizard.err_too_many",
      params: { detail: "20000", max: "20000", line: "20000", source: "CSV" },
    });
    expect(importErrorMessage(new ImportError("xml_doctype"), "FileZilla")?.key).toBe("import_wizard.err_xml_doctype");
    expect(importErrorMessage(new ImportError("csv_quote", 7), "CSV")?.params.line).toBe("7");
  });

  it("un «no es de este programa» sin clave propia usa la genérica con su nombre", () => {
    expect(importErrorMessage(new ImportError("not_putty"), "PuTTY / KiTTY")).toMatchObject({
      key: "import_wizard.err_not_source", params: { source: "PuTTY / KiTTY" },
    });
    expect(importErrorMessage(new ImportError("not_mremoteng"), "mRemoteNG")?.key).toBe("import_wizard.err_not_mremoteng");
  });

  it("entiende el «código|detalle» del backend de Ásbrú", () => {
    expect(importErrorMessage("too_deep|64", "Ásbrú")).toMatchObject({ key: "import_wizard.err_too_deep", params: { max: "64" } });
    expect(importErrorMessage("yaml|línea 3: mal | sangrado", "Ásbrú")?.params.detail).toBe("línea 3: mal | sangrado");
    expect(importErrorMessage("not_asbru", "Ásbrú")?.key).toBe("import_wizard.err_not_asbru");
    // También si el rechazo llega estructurado, con el código en `message`.
    expect(importErrorMessage({ kind: "other", message: "yaml_bomb" }, "Ásbrú")?.key).toBe("import_wizard.err_yaml_bomb");
  });

  it("lo que no conoce no lo traduce: se enseña tal cual", () => {
    expect(importErrorMessage("el fichero supera el límite de 16 MiB de esta operación", "CSV")).toBeNull();
    expect(importErrorMessage(new Error("otra cosa"), "CSV")).toBeNull();
    expect(importErrorMessage({ kind: "io", message: "x" }, "CSV")).toBeNull();
    expect(importErrorMessage(null, "CSV")).toBeNull();
    // Un código que coincide con algo heredado de Object tampoco es conocido.
    expect(importErrorMessage("constructor", "CSV")).toBeNull();
    expect(importErrorMessage(new ImportError("__proto__"), "CSV")).toBeNull();
    // El backend no usa la clave genérica: un `not_x` suyo sin clave se enseña tal cual.
    expect(importErrorMessage("not_otro", "CSV")).toBeNull();
  });

  it("todas las claves de error existen en el catálogo", () => {
    for (const code of IMPORT_ERROR_CODES) {
      const message = importErrorMessage(new ImportError(code, 1), "X");
      expect(textOf(message?.key ?? ""), code).toEqual(expect.any(String));
    }
    expect(wizard.err_not_source).toContain("{source}");
    expect(wizard.err_csv_quote).toContain("{line}");
    expect(wizard.err_too_many).toContain("{max}");
  });

  it("todo código que lanzan los módulos tiene mensaje", () => {
    const thrown = new Set();
    for (const file of readdirSync(here)) {
      if (!file.endsWith(".js") || file.endsWith(".test.js")) continue;
      const source = readFileSync(resolve(here, file), "utf8");
      for (const match of source.matchAll(/new ImportError\("([a-z_]+)"/g)) thrown.add(match[1]);
    }
    expect(thrown.size).toBeGreaterThan(8);
    for (const code of thrown) {
      expect(importErrorMessage(new ImportError(code), "X"), code).not.toBeNull();
    }
  });
});

describe("importIssueLines", () => {
  it("da una línea por tipo, con los primeros nombres y cuántos quedan", () => {
    const issues = [
      { code: "protocol", name: "a", detail: "Serial" },
      { code: "protocol", name: "b", detail: "Serial" },
      { code: "protocol", name: "c", detail: "Rlogin" },
      { code: "no_host", name: "d", detail: "" },
      { code: "jump", name: "e", detail: "bastion.example.com" },
    ];
    expect(importIssueLines(issues, 1)).toEqual([
      { key: "import_wizard.issue_no_host", params: { protocol: "" }, names: ["d"], more: 0, total: 1 },
      { key: "import_wizard.issue_protocol", params: { protocol: "Serial" }, names: ["a"], more: 1, total: 2 },
      { key: "import_wizard.issue_protocol", params: { protocol: "Rlogin" }, names: ["c"], more: 0, total: 1 },
      { key: "import_wizard.issue_jump", params: { protocol: "" }, names: ["e (bastion.example.com)"], more: 0, total: 1 },
    ]);
    expect(importIssueLines([])).toEqual([]);
  });

  it("un código desconocido se enseña como dato no válido, no revienta", () => {
    expect(importIssueLines([{ code: "constructor", name: "x", detail: "" }])[0].key).toBe("import_wizard.issue_invalid");
  });

  it("todas las claves de incidencia existen en el catálogo", () => {
    for (const code of IMPORT_ISSUE_CODES) {
      const [line] = importIssueLines([{ code, name: "x", detail: "y" }]);
      expect(textOf(line.key), code).toEqual(expect.any(String));
    }
    expect(wizard.issue_protocol).toContain("{protocol}");
  });

  it("todo código de incidencia que anotan los módulos tiene texto", () => {
    const noted = new Set();
    for (const file of readdirSync(here)) {
      if (!file.endsWith(".js") || file.endsWith(".test.js")) continue;
      const source = readFileSync(resolve(here, file), "utf8");
      for (const match of source.matchAll(/\bissue\("([a-z_]+)"/g)) noted.add(match[1]);
    }
    expect(noted.size).toBeGreaterThan(8);
    for (const code of noted) expect(IMPORT_ISSUE_CODES, code).toContain(code);
  });
});

describe("textos del asistente por origen", () => {
  it("cada origen tiene su línea de ayuda y cada grupo su título", () => {
    for (const source of IMPORT_SOURCES) expect(wizard[`help_${source.id}`], source.id).toEqual(expect.any(String));
    for (const group of IMPORT_SOURCE_GROUPS) expect(wizard[`group_${group}`], group).toEqual(expect.any(String));
  });
});
