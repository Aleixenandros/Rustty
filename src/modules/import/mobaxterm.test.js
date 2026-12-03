import { describe, expect, it } from "vitest";
import { ImportError, MAX_IMPORT_DEPTH, MAX_IMPORT_NODES } from "./limits.js";
import { flattenConnections } from "./tree.js";
import { parseMobaxterm } from "./mobaxterm.js";

// Código del `ImportError` que lanza `fn`, o el propio error si es otra cosa.
const codeOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return err instanceof ImportError ? err.code : err;
  }
  return null;
};

// Cola de una sesión tal como la escribe MobaXterm: ajustes del terminal,
// modo de arranque, comentario y color de pestaña.
const TERM = "#MobaFont%10%0%0%-1%15%236,236,236%30,30,30%180,180,192%0%-1%0%%xterm%-1%-1%_Std_Colors_0_%80%24%0%1%-1%<none>%%0%1%-1#0# #-1";

// SSH: tipo%host%puerto%usuario%%X11%compresión%comando%pasarela%puerto%usuario%…%clave%…
const ssh = (host, port, user, { command = "", gateway = "", key = "" } = {}) =>
  `#109#0%${host}%${port}%${user}%%-1%-1%${command}%${gateway}%22%%0%0%0%${key}%%-1%0%0%0%%1080%%0%0%1${TERM}`;

const MXTSESSIONS = `[Bookmarks]
SubRep=
ImgNum=42
web01=${ssh("web01.example.com", 22, "deploy")}
caja __DIEZE__1 __PTVIRG__ prueba=${ssh("10.0.0.7", 2222, "")}

[Bookmarks_1]
SubRep=Clientes\\ACME
ImgNum=41
interno=${ssh("10.9.0.4", 22, "root", { command: "tmux attach", gateway: "bastion.acme.example", key: "_ProfileDir_\\.ssh\\id_ed25519" })}
escritorio=#91#4%rdp.acme.example%3389%ACME\\ana%0%0%0%0%-1%0%0%-1%%%22%%-1%0%0%-1%0%0%-1%0%0%0${TERM}
conmutador=#98#1%192.168.10.2%23%%%2%%22%%0%0%%1080%${TERM}
ficheros=#130#6%ftp.acme.example%21%subidas%-1%0%0%0%%21%%%0%0%%${TERM}
sftp=#140#7%sftp.acme.example%2022%subidas%-1%0%0%0%%21%%%0%0%%${TERM}

[Bookmarks_2]
SubRep=Clientes\\ACME\\Laboratorio
ImgNum=41
pantalla=#128#5%10.20.0.9%5901%%-1%0%%%22%%%0%0%-1%0%%%0%${TERM}
consola serie=#131#8%2%100960%3%0%0%1%2%COM3${TERM}
portal=#125#11%https://intranet.acme.example%-1%0%0%${TERM}

[Bookmarks_3]
SubRep=Vacía
ImgNum=41

[Passwords]
deploy@web01.example.com=_@9jajOXKC5wnI0J4r2pd3qQ==
ssh22:root@10.9.0.4=_@x9Hk2LmQ0P==

[SSH_Hostkeys]
ssh-ed25519@22:web01.example.com=0x1234
`;

describe("parseMobaxterm", () => {
  const result = parseMobaxterm([{ name: "MobaXterm.mxtsessions", text: MXTSESSIONS.replace(/\n/g, "\r\n") }]);
  const flat = flattenConnections(result.tree);
  const byName = Object.fromEntries(flat.map((c) => [c.node.name, c.node]));

  it("trae las sesiones con la carpeta de su sección (SubRep)", () => {
    expect(flat.map((c) => [c.folder, c.node.name])).toEqual([
      ["", "web01"],
      ["", "caja #1 ; prueba"],
      ["Clientes/ACME", "interno"],
      ["Clientes/ACME", "escritorio"],
      ["Clientes/ACME", "conmutador"],
      ["Clientes/ACME", "ficheros"],
      ["Clientes/ACME", "sftp"],
      ["Clientes/ACME/Laboratorio", "pantalla"],
      // Lo que no tiene equivalente también se lista: el paso 2 lo enseña desactivado.
      ["Clientes/ACME/Laboratorio", "consola serie"],
      ["Clientes/ACME/Laboratorio", "portal"],
    ]);
    // Una carpeta sin sesiones también se crea.
    expect(result.tree.map((n) => n.name)).toContain("Vacía");
  });

  it("traduce el tipo numérico de la sesión", () => {
    expect(byName.web01).toMatchObject({ protocol: "SSH", connType: "ssh", host: "web01.example.com", port: 22, username: "deploy" });
    expect(byName["caja #1 ; prueba"]).toMatchObject({ connType: "ssh", host: "10.0.0.7", port: 2222, username: "" });
    expect(byName.conmutador).toMatchObject({ protocol: "Telnet", connType: "telnet", host: "192.168.10.2", port: 23 });
    expect(byName.ficheros).toMatchObject({ protocol: "FTP", connType: "ftp", host: "ftp.acme.example", port: 21, username: "subidas" });
    expect(byName.sftp).toMatchObject({ protocol: "SFTP", connType: "ssh", host: "sftp.acme.example", port: 2022 });
    expect(byName.pantalla).toMatchObject({ protocol: "VNC", connType: "vnc", host: "10.20.0.9", port: 5901 });
    expect(result.meta.protocolMap).toEqual({ SSH: "ssh", RDP: "rdp", Telnet: "telnet", FTP: "ftp", SFTP: "ssh", VNC: "vnc" });
  });

  it("separa dominio y usuario en RDP", () => {
    expect(byName.escritorio).toMatchObject({ protocol: "RDP", connType: "rdp", port: 3389, username: "ana", domain: "ACME" });
  });

  it("anota lo que no pudo traducir y cuenta las contraseñas que no viajan", () => {
    expect(result.issues).toEqual([
      { code: "jump", name: "interno", detail: "bastion.acme.example" },
      { code: "key_file", name: "interno", detail: "_ProfileDir_\\.ssh\\id_ed25519" },
      { code: "command", name: "interno", detail: "" },
      { code: "protocol", name: "consola serie", detail: "Serial" },
      { code: "protocol", name: "portal", detail: "Browser" },
    ]);
    expect(byName.portal).toMatchObject({ connType: null });
    expect(result.meta).toMatchObject({ source: "mobaxterm", name: "MobaXterm", hasPasswords: false, lockedPasswords: 2 });
  });
});

describe("parseMobaxterm · variantes y rechazos", () => {
  it("en SSH, DOMINIO\\usuario es el nombre de la cuenta", () => {
    const text = `[Bookmarks]\nSubRep=\nunido=${ssh("srv.corp.example", 22, "CORP\\ana")}\n`;
    expect(parseMobaxterm([{ name: "m.ini", text }]).tree[0]).toMatchObject({ username: "CORP\\ana", domain: null });
  });

  it("un tipo desconocido queda desactivado, no se toma por SSH", () => {
    const text = `[Bookmarks]\nnuevo=#1#99%host.example%1%u%${TERM}\n`;
    const result = parseMobaxterm([{ name: "m.ini", text }]);
    expect(result.tree[0]).toMatchObject({ protocol: "MobaXterm 99", connType: null });
  });

  it("ignora las líneas de una sección de marcadores que no son sesiones", () => {
    const text = "[Bookmarks]\nSubRep=\nImgNum=42\nbasura=no es una sesión\notra=#sin tipo\n";
    expect(parseMobaxterm([{ name: "m.ini", text }]).tree).toEqual([]);
  });

  it("not_mobaxterm si no hay sección de marcadores", () => {
    expect(codeOf(() => parseMobaxterm([{ name: "x.ini", text: "[Misc]\nclave=valor\n" }]))).toBe("not_mobaxterm");
    expect(codeOf(() => parseMobaxterm([{ name: "x.ini", text: "" }]))).toBe("not_mobaxterm");
    expect(codeOf(() => parseMobaxterm([]))).toBe("not_mobaxterm");
  });

  it("falla con too_deep y too_many en vez de podar", () => {
    const deep = Array.from({ length: MAX_IMPORT_DEPTH + 1 }, (_, i) => `c${i}`).join("\\");
    expect(codeOf(() => parseMobaxterm([{ name: "m.ini", text: `[Bookmarks_1]\nSubRep=${deep}\n` }]))).toBe("too_deep");
    const many = Array.from({ length: MAX_IMPORT_NODES + 1 }, (_, i) => `s${i}=#109#0%h${i}%22%u%`).join("\n");
    expect(codeOf(() => parseMobaxterm([{ name: "m.ini", text: `[Bookmarks]\n${many}\n` }]))).toBe("too_many");
  });

  it("una sesión enorme no se trocea entera", () => {
    // 2 MiB de campos tras los que se leen: basta con no colgarse ni fallar.
    const text = `[Bookmarks]\ngrande=#109#0%h.example%22%u%${"x%".repeat(1024 * 1024)}#cola\n`;
    expect(parseMobaxterm([{ name: "m.ini", text }]).tree[0]).toMatchObject({ host: "h.example", port: 22 });
  });
});
