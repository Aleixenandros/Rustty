import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROTOCOL_META, PROTOCOL_TYPES, normalizeProtocol, protocolIconSvg, protocolMeta } from "./protocols.js";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
const css = read("../styles.css");
const html = read("../../index.html");

describe("normalizeProtocol", () => {
  it("acepta los tipos conocidos, sin importar mayúsculas ni espacios", () => {
    for (const type of PROTOCOL_TYPES) {
      expect(normalizeProtocol(type)).toBe(type);
      expect(normalizeProtocol(` ${type.toUpperCase()} `)).toBe(type);
    }
  });

  it("lo ausente o desconocido es SSH (perfiles antiguos sin connection_type)", () => {
    expect(normalizeProtocol(undefined)).toBe("ssh");
    expect(normalizeProtocol(null)).toBe("ssh");
    expect(normalizeProtocol("")).toBe("ssh");
    expect(normalizeProtocol("gopher")).toBe("ssh");
    expect(normalizeProtocol("__proto__")).toBe("ssh");
    expect(normalizeProtocol("toString")).toBe("ssh");
  });
});

describe("protocolMeta", () => {
  it("devuelve la clase proto-<tipo> con etiqueta, icono y tono", () => {
    expect(protocolMeta("rdp")).toEqual({ type: "rdp", className: "proto-rdp", label: "RDP", icon: "ci-monitor", tone: "peach" });
    expect(protocolMeta(undefined).className).toBe("proto-ssh");
  });

  it("VNC y Telnet ya no se confunden con SSH", () => {
    const tones = new Set(["ssh", "vnc", "telnet", "rdp"].map((t) => protocolMeta(t).tone));
    expect(tones.size).toBe(4);
  });

  it("los perfiles sftp importados tienen su propia etiqueta", () => {
    expect(protocolMeta("SFTP")).toMatchObject({ type: "sftp", label: "SFTP" });
  });

  it("FTP y FTPS comparten tono pero no icono", () => {
    expect(protocolMeta("ftp").tone).toBe(protocolMeta("ftps").tone);
    expect(protocolMeta("ftp").icon).not.toBe(protocolMeta("ftps").icon);
  });

  it("no deja mutar la tabla", () => {
    expect(Object.isFrozen(PROTOCOL_META)).toBe(true);
    expect(Object.isFrozen(PROTOCOL_META.ssh)).toBe(true);
  });
});

describe("protocolIconSvg", () => {
  it("usa el símbolo del sprite y es decorativo", () => {
    const svg = protocolIconSvg("vnc", "extra");
    expect(svg).toContain('href="#ci-proto-vnc"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('class="ctx-icon-svg proto-icon extra"');
  });
});

describe("contrato con la hoja y el sprite", () => {
  it.each(PROTOCOL_TYPES)("%s tiene su clase con --proto-color y el tono de la tabla", (type) => {
    const { tone } = PROTOCOL_META[type];
    const re = new RegExp(`\\.proto-${type}\\b[^{]*\\{[^}]*--proto-color:\\s*var\\(--${tone}\\)`);
    expect(css).toMatch(re);
  });

  it.each(PROTOCOL_TYPES)("el icono de %s existe en el sprite", (type) => {
    expect(html).toContain(`<symbol id="${PROTOCOL_META[type].icon}"`);
  });

  it("no quedan los glifos tipográficos por protocolo en main.js", () => {
    const main = read("../main.js");
    expect(main).not.toMatch(/icon:\s*"(▣|▢|T>|↕|⇅|>_)"/);
  });
});
