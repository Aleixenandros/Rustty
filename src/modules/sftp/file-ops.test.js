import { describe, expect, it } from "vitest";
import {
  EXISTS_MARKER, NO_TOOL_MARKER, archiveName, extractFolderName, fileOpAvailability, freeName,
  fileOpErrorText, followCommand, hashListText, hashMatches, isExtractable,
} from "./file-ops.js";

const file = (name) => ({ name, isDir: false });
const dir = (name) => ({ name, isDir: true });
const H = "a1".repeat(32);

describe("file-ops", () => {
  it("reconoce lo que se puede extraer y propone su carpeta", () => {
    for (const name of ["a.tar.gz", "a.TGZ", "a.zip", "a.tar.zst", "a.tar"]) expect(isExtractable(name)).toBe(true);
    for (const name of ["a.gz", "a.rar", ".zip", ".tar.gz", "zip"]) expect(isExtractable(name)).toBe(false);
    expect(extractFolderName("web.v2.tar.gz")).toBe("web.v2");
    expect(extractFolderName("Copia.ZIP")).toBe("Copia");
  });

  it("propone el nombre del comprimido", () => {
    expect(archiveName(["logs"], "/var")).toBe("logs.tar.gz");
    expect(archiveName([".config"], "/home/ana")).toBe("config.tar.gz");
    expect(archiveName(["a", "b"], "/var/www/")).toBe("www.tar.gz");
    expect(archiveName(["a", "b"], "/")).toBe("archivo.tar.gz");
  });

  it("propone un nombre que no esté cogido", () => {
    expect(freeName("web", ["otra"])).toBe("web");
    expect(freeName("a.txt", ["a.txt", "a.txt-2"])).toBe("a.txt-3");
    expect(freeName("logs.tar.gz", ["logs.tar.gz"], ".tar.gz")).toBe("logs-2.tar.gz");
  });

  it("ofrece cada acción solo donde tiene sentido", () => {
    expect(fileOpAvailability([])).toEqual({ hash: false, follow: false, compress: false, extract: false, owner: false });
    expect(fileOpAvailability([file("a.zip")])).toEqual({ hash: true, follow: true, compress: true, extract: true, owner: true });
    expect(fileOpAvailability([file("a.zip"), dir("b")])).toEqual({ hash: false, follow: false, compress: true, extract: false, owner: true });
    expect(fileOpAvailability([dir("b.zip")]).extract).toBe(false);
  });

  it("cita las rutas al seguir un log y descarta las de control", () => {
    expect(followCommand(["/var/log/syslog"])).toBe(" tail -n 200 -F /var/log/syslog\r");
    expect(followCommand(["/a b/it's"], { elevated: true })).toBe(" sudo tail -n 200 -F '/a b/it'\\''s'\r");
    expect(followCommand(["/x\rrm -rf ~"])).toBeNull();
    expect(followCommand(["-f"])).toBeNull();
    expect(followCommand([])).toBeNull();
  });

  it("traduce los fallos conocidos y deja pasar los del servidor", () => {
    const t = (key, params) => `${key}${params ? JSON.stringify(params) : ""}`;
    expect(fileOpErrorText(EXISTS_MARKER, t)).toBe("sftp.fileop_exists");
    expect(fileOpErrorText(`${NO_TOOL_MARKER}unzip`, t)).toBe('sftp.fileop_no_tool{"tool":"unzip"}');
    expect(fileOpErrorText("tar: disco lleno", t)).toBe("tar: disco lleno");
  });

  it("copia en formato sha256sum y compara con lo pegado", () => {
    expect(hashListText([{ name: "a", hash: H }, { name: "b", hash: null }])).toBe(`${H}  a`);
    expect(hashMatches(`${H.toUpperCase()}  otro.iso`, H)).toBe(true);
    expect(hashMatches("b2".repeat(32), H)).toBe(false);
    expect(hashMatches("abc", H)).toBeNull();
    expect(hashMatches(H, null)).toBeNull();
  });
});
