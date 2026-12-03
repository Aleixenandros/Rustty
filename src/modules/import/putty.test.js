import { describe, expect, it } from "vitest";
import { ImportError, MAX_IMPORT_NODES } from "./limits.js";
import { decodeImportBytes } from "./decode.js";
import { flattenConnections } from "./tree.js";
import { parsePutty } from "./putty.js";

// Código del `ImportError` que lanza `fn`, o el propio error si es otra cosa.
const codeOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return err instanceof ImportError ? err.code : err;
  }
  return null;
};

// Un `.reg` tal como lo escribe regedit: UTF-16LE con BOM y CRLF.
const regBytes = (text) => {
  const crlf = text.replace(/\r?\n/g, "\r\n");
  const out = [0xff, 0xfe];
  for (let i = 0; i < crlf.length; i++) out.push(crlf.charCodeAt(i) & 0xff, crlf.charCodeAt(i) >> 8);
  return Uint8Array.from(out);
};

const KEY = "HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions";

// Recorte de un export real: cada sesión trae unos doscientos valores; aquí van
// los que se leen y una muestra de los que se ignoran.
const PUTTY_REG = `Windows Registry Editor Version 5.00

[${KEY}]

[${KEY}\\Default%20Settings]
"Present"=dword:00000001
"HostName"=""
"LogFileName"="putty.log"
"Protocol"="ssh"
"PortNumber"=dword:00000016
"TerminalType"="xterm"
"Colour0"="187,187,187"

[${KEY}\\web%20server]
"Present"=dword:00000001
"HostName"="web.example.com"
"LogFileName"="putty.log"
"LogType"=dword:00000000
"Protocol"="ssh"
"PortNumber"=dword:00000016
"CloseOnExit"=dword:00000001
"UserName"="deploy"
"ProxyMethod"=dword:00000000
"ProxyHost"="proxy"
"ProxyPort"=dword:00000050
"RemoteCommand"=""
"PublicKeyFile"=""
"PortForwardings"=""
"Font"="Consolas"
"Wordness0"="0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0"

[${KEY}\\db%20%28producci%F3n%29]
"HostName"="postgres@10.0.0.12"
"Protocol"="ssh"
"PortNumber"=dword:000008ae
"UserName"=""
"ProxyMethod"=dword:00000003
"ProxyHost"="proxy.example.com"
"ProxyPort"=dword:00000c38
"PublicKeyFile"="C:\\\\Users\\\\ana\\\\claves\\\\db.ppk"
"PortForwardings"="L5432=localhost:5432,D1080"
"RemoteCommand"="sudo -i"

[${KEY}\\interno]
"HostName"="10.9.0.4"
"Protocol"="ssh"
"PortNumber"=dword:00000016
"UserName"="root"
"ProxyMethod"=dword:00000006
"ProxyHost"="bastion.example.com"
"ProxyPort"=dword:00000016

[${KEY}\\router]
"HostName"="192.168.1.1"
"Protocol"="telnet"
"PortNumber"=dword:00000017
"UserName"=""

[${KEY}\\consola%20serie]
"HostName"=""
"Protocol"="serial"
"PortNumber"=dword:00000016
"SerialLine"="COM3"
"SerialSpeed"=dword:0001c200

[${KEY}\\unix%20viejo]
"HostName"="vax.example.com"
"Protocol"="rlogin"
"PortNumber"=dword:00000201

[${KEY}\\sin%20host]
"HostName"=""
"Protocol"="ssh"
"PortNumber"=dword:00000016

[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\SshHostKeys]
"ssh-ed25519@22:web.example.com"="0x1234,0x5678"
`;

describe("parsePutty · export del registro", () => {
  // El camino real: bytes UTF-16LE → texto → parser.
  const result = parsePutty([{ name: "putty.reg", text: decodeImportBytes(regBytes(PUTTY_REG)) }]);
  const byName = Object.fromEntries(flattenConnections(result.tree).map((c) => [c.node.name, c.node]));

  it("trae las sesiones y se salta la plantilla «Default Settings»", () => {
    expect(Object.keys(byName)).toEqual(["web server", "db (producción)", "interno", "router", "unix viejo"]);
    expect(result.meta).toMatchObject({
      source: "putty", name: "PuTTY", needsMasterPassword: false, hasPasswords: false, lockedPasswords: 0,
      protocolMap: { SSH: "ssh", Telnet: "telnet" },
    });
  });

  it("lee host, puerto (dword hexadecimal), protocolo y usuario", () => {
    expect(byName["web server"]).toMatchObject({
      type: "Connection", protocol: "SSH", connType: "ssh", host: "web.example.com", port: 22, username: "deploy",
    });
    expect(byName.router).toMatchObject({ protocol: "Telnet", connType: "telnet", host: "192.168.1.1", port: 23, username: "" });
  });

  it("separa usuario@host y decodifica el nombre en la página de códigos de Windows", () => {
    expect(byName["db (producción)"]).toMatchObject({ host: "10.0.0.12", port: 2222, username: "postgres" });
  });

  it("deja desactivado lo que no tiene equivalente", () => {
    expect(byName["unix viejo"]).toMatchObject({ protocol: "Rlogin", connType: null, host: "vax.example.com", port: 513 });
  });

  it("anota lo que no pudo traducir", () => {
    expect(result.issues).toEqual([
      { code: "proxy", name: "db (producción)", detail: "proxy.example.com:3128" },
      { code: "tunnel", name: "db (producción)", detail: "L5432=localhost:5432,D1080" },
      { code: "key_file", name: "db (producción)", detail: "C:\\Users\\ana\\claves\\db.ppk" },
      { code: "command", name: "db (producción)", detail: "" },
      // ProxyMethod 6 es «conectar por otro servidor SSH»: un salto.
      { code: "jump", name: "interno", detail: "bastion.example.com:22" },
      { code: "protocol", name: "consola serie", detail: "Serial" },
      { code: "protocol", name: "unix viejo", detail: "Rlogin" },
      { code: "no_host", name: "sin host", detail: "" },
    ]);
  });

  it("no avisa del proxy de una sesión que lo tiene desactivado", () => {
    expect(result.issues.some((i) => i.name === "web server")).toBe(false);
  });
});

describe("parsePutty · variantes", () => {
  it("admite el formato REGEDIT4 y la clave de KiTTY, con su carpeta", () => {
    const text = `REGEDIT4

[HKEY_CURRENT_USER\\Software\\9bis.com\\KiTTY\\Sessions\\nas]
"HostName"="nas.local"
"Protocol"="ssh"
"PortNumber"=dword:00000016
"UserName"="admin"
"Folder"="Casa\\\\Almacenamiento"
"Password"="aBcD1234cifrada"

[HKEY_CURRENT_USER\\Software\\9bis.com\\KiTTY\\Sessions\\suelta]
"HostName"="suelta.local"
"Folder"="Default"
`;
    const result = parsePutty([{ name: "kitty.reg", text }]);
    expect(flattenConnections(result.tree).map((c) => [c.folder, c.node.name, c.node.host])).toEqual([
      ["Casa/Almacenamiento", "nas", "nas.local"],
      ["", "suelta", "suelta.local"],
    ]);
    // Sin `Protocol`, SSH. La contraseña de KiTTY no se puede recuperar.
    expect(result.tree[1]).toMatchObject({ protocol: "SSH", port: null });
    expect(result.meta.lockedPasswords).toBe(1);
    expect(result.meta.hasPasswords).toBe(false);
  });

  it("lee una cadena partida en varias líneas sin perder las siguientes", () => {
    const text = `Windows Registry Editor Version 5.00

[${KEY}\\multi]
"Answerback"="línea uno
línea \\"dos\\"
fin"
"HostName"="multi.example.com"
"PortNumber"=dword:00000016
`;
    const result = parsePutty([{ name: "p.reg", text }]);
    expect(result.tree[0]).toMatchObject({ name: "multi", host: "multi.example.com", port: 22 });
  });

  it("ignora valores binarios con continuación y claves borradas", () => {
    const text = `Windows Registry Editor Version 5.00

[-${KEY}\\borrada]

[${KEY}\\bin]
"Blob"=hex:01,02,03,\\
  04,05
"HostName"="bin.example.com"
`;
    const result = parsePutty([{ name: "p.reg", text }]);
    expect(flattenConnections(result.tree).map((c) => c.node.host)).toEqual(["bin.example.com"]);
    expect(result.issues).toEqual([]);
  });
});

describe("parsePutty · sesiones sueltas de KiTTY portable", () => {
  const session = (lines) => `${lines.join("\r\n")}\r\n`;

  it("toma el nombre del fichero y los valores Clave\\Valor\\", () => {
    const result = parsePutty([
      {
        name: "C:\\KiTTY\\Sessions\\Servidor%20web",
        text: session([
          "Present\\1\\", "HostName\\web.example.com\\", "LogFileName\\putty.log\\", "Protocol\\ssh\\",
          "PortNumber\\2200\\", "UserName\\deploy\\", "Folder\\Clientes%5CACME\\", "ProxyMethod\\0\\",
          "PublicKeyFile\\C:%5CUsers%5Cana%5Cid.ppk\\",
        ]),
      },
      { name: "/mnt/usb/Sessions/router", text: session(["HostName\\192.168.1.1\\", "Protocol\\telnet\\", "PortNumber\\23\\"]) },
      { name: "notas.txt", text: "esto no es una sesión\n" },
    ]);
    expect(flattenConnections(result.tree).map((c) => [c.folder, c.node.name, c.node.connType, c.node.host, c.node.port, c.node.username])).toEqual([
      ["Clientes/ACME", "Servidor web", "ssh", "web.example.com", 2200, "deploy"],
      ["", "router", "telnet", "192.168.1.1", 23, ""],
    ]);
    expect(result.issues).toEqual([
      { code: "key_file", name: "Servidor web", detail: "C:\\Users\\ana\\id.ppk" },
      { code: "file", name: "notas.txt", detail: "" },
    ]);
  });
});

describe("parsePutty · rechazos", () => {
  it("no_putty si no hay nada reconocible", () => {
    expect(codeOf(() => parsePutty([{ name: "a.txt", text: "hola" }]))).toBe("not_putty");
    expect(codeOf(() => parsePutty([{ name: "a.reg", text: "" }]))).toBe("not_putty");
    expect(codeOf(() => parsePutty([]))).toBe("not_putty");
  });

  it("un .reg de otra clave no es de PuTTY, aunque tenga una rama Sessions", () => {
    const winscp = `Windows Registry Editor Version 5.00

[HKEY_CURRENT_USER\\Software\\Martin Prikryl\\WinSCP 2\\Sessions\\sitio]
"HostName"="ftp.example.com"
"FSProtocol"=dword:00000005
`;
    expect(codeOf(() => parsePutty([{ name: "winscp.reg", text: winscp }]))).toBe("not_putty");
  });

  it("falla con too_many en vez de podar un export desmesurado", () => {
    const sessions = [];
    for (let i = 0; i <= MAX_IMPORT_NODES; i++) sessions.push(`[${KEY}\\s${i}]\n"HostName"="h${i}"\n`);
    const text = `Windows Registry Editor Version 5.00\n\n${sessions.join("\n")}`;
    expect(codeOf(() => parsePutty([{ name: "p.reg", text }]))).toBe("too_many");
    // Y también si lo desmesurado son sesiones vacías.
    const empty = `REGEDIT4\n${Array.from({ length: MAX_IMPORT_NODES + 1 }, (_, i) => `[${KEY}\\v${i}]`).join("\n")}`;
    expect(codeOf(() => parsePutty([{ name: "p.reg", text: empty }]))).toBe("too_many");
  });
});
