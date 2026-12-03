import { describe, expect, it } from "vitest";
import { ImportError } from "./limits.js";
import { base64ToBytes, decodeBytes, decodeImportBytes, percentDecode } from "./decode.js";

// Bytes UTF-16 de un texto, con o sin BOM.
const utf16 = (text, { bigEndian = false, bom = true } = {}) => {
  const out = [];
  const push = (unit) => (bigEndian ? out.push(unit >> 8, unit & 0xff) : out.push(unit & 0xff, unit >> 8));
  if (bom) push(0xfeff);
  for (let i = 0; i < text.length; i++) push(text.charCodeAt(i));
  return Uint8Array.from(out);
};

const utf8 = (text) => new TextEncoder().encode(text);

describe("decodeImportBytes", () => {
  const sample = "Windows Registry Editor Version 5.00\r\n\r\n[HKEY_CURRENT_USER\\Software]\r\n\"Nombre\"=\"café €\"\r\n";

  it("lee UTF-16LE con BOM, como exporta regedit", () => {
    expect(decodeImportBytes(utf16(sample))).toBe(sample);
  });

  it("lee UTF-16BE con BOM y UTF-16 sin BOM", () => {
    expect(decodeImportBytes(utf16(sample, { bigEndian: true }))).toBe(sample);
    expect(decodeImportBytes(utf16(sample, { bom: false }))).toBe(sample);
    expect(decodeImportBytes(utf16(sample, { bom: false, bigEndian: true }))).toBe(sample);
  });

  it("lee UTF-8 con y sin BOM, y no deja el BOM en el texto", () => {
    expect(decodeImportBytes(utf8(sample))).toBe(sample);
    expect(decodeImportBytes(Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8(sample)]))).toBe(sample);
  });

  it("cae a Windows-1252 cuando no es UTF-8 válido", () => {
    // «café €» tal como lo escribe un programa de Windows en un .ini.
    const bytes = Uint8Array.from([0x63, 0x61, 0x66, 0xe9, 0x20, 0x80, 0x0a]);
    expect(decodeImportBytes(bytes)).toBe("café €\n");
  });

  it("decodifica un fichero grande en Windows-1252 por trozos", () => {
    const bytes = new Uint8Array(20000).fill(0xf1); // ñ
    expect(decodeImportBytes(bytes)).toBe("ñ".repeat(20000));
  });

  it("rechaza lo que no es texto", () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    expect(() => decodeImportBytes(png)).toThrow(ImportError);
    try {
      decodeImportBytes(png);
    } catch (err) {
      expect(err.code).toBe("binary");
    }
  });

  it("un fichero vacío es texto vacío", () => {
    expect(decodeImportBytes(new Uint8Array(0))).toBe("");
  });
});

describe("base64ToBytes", () => {
  it("devuelve los bytes y falla con código si no es base64", () => {
    expect([...base64ToBytes("c2VjcmV0")]).toEqual([...utf8("secret")]);
    expect(decodeBytes(base64ToBytes("Y29udHJhc2XDsWE="))).toBe("contraseña");
    expect(() => base64ToBytes("***")).toThrow(ImportError);
  });
});

describe("percentDecode", () => {
  it("deshace la codificación de los nombres de sesión de PuTTY", () => {
    expect(percentDecode("web%20server")).toBe("web server");
    expect(percentDecode("Default%20Settings")).toBe("Default Settings");
    expect(percentDecode("100%25%2Aok%3F")).toBe("100%*ok?");
    expect(percentDecode("sin-codificar")).toBe("sin-codificar");
  });

  it("lee los bytes como UTF-8 o, si no lo son, como Windows-1252", () => {
    expect(percentDecode("caf%C3%A9")).toBe("café");
    expect(percentDecode("caf%E9")).toBe("café");
  });

  it("quita la marca UTF-8 que WinSCP pone delante", () => {
    expect(percentDecode("%EF%BB%BFSe%C3%B1or%20Servidor")).toBe("Señor Servidor");
  });

  it("deja tal cual un % que no codifica nada y no devuelve nulos", () => {
    expect(percentDecode("50%")).toBe("50%");
    expect(percentDecode("a%zzb")).toBe("a%zzb");
    expect(percentDecode("a%00b")).toBe("ab");
    expect(percentDecode("ñ%20ñ")).toBe("ñ ñ");
    expect(percentDecode(null)).toBe("");
  });
});
