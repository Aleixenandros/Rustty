import { describe, expect, it } from "vitest";
import { ImportError, MAX_IMPORT_DEPTH, MAX_IMPORT_NODES } from "./limits.js";
import { flattenConnections } from "./tree.js";
import { parseWinscp, winscpPassword } from "./winscp.js";

// Código del `ImportError` que lanza `fn`, o el propio error si es otra cosa.
const codeOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return err instanceof ImportError ? err.code : err;
  }
  return null;
};

// Ofusca como WinSCP (`EncryptPassword` de su `Security.cpp`), para fabricar
// valores de prueba además del vector conocido de abajo.
const obfuscate = (password, key, { padding = [0x11, 0x22, 0x33], long = false, legacy = false } = {}) => {
  const hex = (byte) => ((~byte ^ 0xa3) & 0xff).toString(16).toUpperCase().padStart(2, "0");
  const clear = [...new TextEncoder().encode(legacy ? password : key + password)];
  const head = legacy
    ? [clear.length]
    : long ? [0xff, 0x02, clear.length >> 8, clear.length & 0xff] : [0xff, 0x00, clear.length];
  return [...head, padding.length, ...padding, ...clear, 0x5a, 0x5b].map(hex).join("");
};

describe("winscpPassword", () => {
  it("descifra el vector público de la suite de Metasploit", () => {
    // rapid7/metasploit-framework, spec/lib/rex/parser/winscp_spec.rb
    const hex = "A35C7659654B2AB83C292F392E323D31392F392E2A392E723A392E3D3034332F2835323B723F33312F383A2F383A3B2F3B3B3B";
    expect(winscpPassword(hex, "username" + "server.feralhosting.com")).toBe("sdfsdfgsggg");
  });

  it("deshace lo que ofusca WinSCP, con acentos y sin distinguir mayúsculas en el hexadecimal", () => {
    const key = "deployweb01.example.com";
    expect(winscpPassword(obfuscate("S3creta!", key), key)).toBe("S3creta!");
    expect(winscpPassword(obfuscate("contraseña €", key), key)).toBe("contraseña €");
    expect(winscpPassword(obfuscate("abc", key).toLowerCase(), key)).toBe("abc");
    expect(winscpPassword(obfuscate("", key), key)).toBe("");
  });

  it("entiende la longitud de dos bytes de las contraseñas largas", () => {
    const key = "uh";
    const long = "x".repeat(300);
    expect(winscpPassword(obfuscate(long, key, { long: true }), key)).toBe(long);
  });

  it("entiende el formato antiguo sin marca (y sin clave delante)", () => {
    expect(winscpPassword(obfuscate("vieja", "", { legacy: true }), "cualquiera")).toBe("vieja");
  });

  it("devuelve null si la clave no coincide o el valor no tiene la forma esperada", () => {
    const key = "deployweb01.example.com";
    expect(winscpPassword(obfuscate("S3creta!", key), "otrousuario" + "otrohost")).toBeNull();
    for (const bad of ["", "ABC", "no es hexadecimal", "A3", "A35C", "A35C76", "A3A1"]) {
      expect(winscpPassword(bad, key), bad).toBeNull();
    }
    // Declara más longitud de la que trae.
    expect(winscpPassword(obfuscate("S3creta!", key).slice(0, 20), key)).toBeNull();
  });
});

const KEY_WEB = "deploy" + "web01.example.com";

const WINSCP_INI = `[Configuration]
ShowLocalDirectory=1
[Configuration\\Interface]
Language=es
RandomSeedFile=%25APPDATA%25%5Cwinscp.rnd
[Configuration\\Security]
UseMasterPassword=0
[Configuration\\CDCache]
deploy@web01.example.com=412F686F6D65
[Sessions\\Default%20Settings]
HostName=
PingType=0
[Sessions\\web01]
HostName=web01.example.com
UserName=deploy
Password=${obfuscate("S3creta!", KEY_WEB)}
LocalDirectory=C:%5CUsers%5Cana
RemoteDirectory=/var/www
Note=Servidor%20de%20producci%C3%B3n
[Sessions\\%EF%BB%BFClientes/ACME/sftp%20principal%20%E2%82%AC]
HostName=sftp.acme.example
PortNumber=2222
UserName=acme
FSProtocol=2
PublicKeyFile=C:%5CUsers%5Cana%5Cacme.ppk
Tunnel=1
TunnelHostName=jump.acme.example
ProxyMethod=3
ProxyHost=proxy.acme.example
ProxyPort=3128
[Sessions\\Clientes/ACME/copias]
HostName=backup.acme.example
FSProtocol=0
UserName=root
[Sessions\\Clientes/ftp%20p%C3%BAblico]
HostName=ftp.example.org
FSProtocol=5
UserName=anonymous
[Sessions\\Clientes/ftps%20expl%C3%ADcito]
HostName=ftps.example.org
PortNumber=2121
FSProtocol=5
Ftps=3
UserName=subidas
[Sessions\\Clientes/ftps%20impl%C3%ADcito]
HostName=old.example.org
FSProtocol=5
Ftps=1
UserName=subidas
[Sessions\\nube]
HostName=s3.amazonaws.com
FSProtocol=7
UserName=AKIAEXAMPLE
[Sessions\\dav]
HostName=dav.example.org
FSProtocol=6
[Sessions\\a%20medias]
UserName=nadie
[Sessions\\Mi%20espacio/0000]
HostName=web01.example.com
UserName=deploy
IsWorkspace=1
[SshHostKeys]
ssh-ed25519@22:web01.example.com=0x1234
`;

describe("parseWinscp", () => {
  const result = parseWinscp([{ name: "WinSCP.ini", text: WINSCP_INI.replace(/\n/g, "\r\n") }]);
  const flat = flattenConnections(result.tree);
  const byName = Object.fromEntries(flat.map((c) => [c.node.name, c]));

  it("trae los sitios con sus carpetas y se salta plantilla y espacios de trabajo", () => {
    expect(flat.map((c) => [c.folder, c.node.name])).toEqual([
      ["", "web01"],
      ["Clientes/ACME", "sftp principal €"],
      ["Clientes/ACME", "copias"],
      ["Clientes", "ftp público"],
      ["Clientes", "ftps explícito"],
      ["Clientes", "ftps implícito"],
      ["", "nube"],
      ["", "dav"],
    ]);
    expect(result.meta).toMatchObject({
      source: "winscp", name: "WinSCP", needsMasterPassword: false,
      protocolMap: { SFTP: "ssh", SCP: "ssh", FTP: "ftp", FTPS: "ftps" },
    });
  });

  it("aplica los valores por defecto que WinSCP no escribe (SFTP, puerto del protocolo)", () => {
    expect(byName.web01.node).toMatchObject({
      protocol: "SFTP", connType: "ssh", host: "web01.example.com", port: null, username: "deploy",
      notes: "Servidor de producción",
    });
    expect(byName["sftp principal €"].node).toMatchObject({ protocol: "SFTP", connType: "ssh", port: 2222, username: "acme" });
    expect(byName.copias.node).toMatchObject({ protocol: "SCP", connType: "ssh" });
  });

  it("distingue FTP, FTPS explícito e implícito", () => {
    expect(byName["ftp público"].node).toMatchObject({ protocol: "FTP", connType: "ftp", port: null, username: "anonymous" });
    expect(byName["ftps explícito"].node).toMatchObject({ protocol: "FTPS", connType: "ftps", port: 2121 });
    expect(byName["ftps implícito"].node).toMatchObject({ protocol: "FTPS", connType: "ftps", port: 990 });
  });

  it("recupera la contraseña ofuscada y solo esa", () => {
    expect(byName.web01.node.password).toBe("S3creta!");
    expect(flat.filter((c) => c.node.password).length).toBe(1);
    expect(result.meta.hasPasswords).toBe(true);
    expect(result.meta.lockedPasswords).toBe(0);
  });

  it("anota lo que no pudo traducir", () => {
    expect(result.issues).toEqual([
      { code: "jump", name: "sftp principal €", detail: "jump.acme.example" },
      { code: "proxy", name: "sftp principal €", detail: "proxy.acme.example:3128" },
      { code: "key_file", name: "sftp principal €", detail: "C:\\Users\\ana\\acme.ppk" },
      { code: "ftps_implicit", name: "ftps implícito", detail: "" },
      { code: "protocol", name: "nube", detail: "S3" },
      { code: "protocol", name: "dav", detail: "WebDAV" },
      { code: "no_host", name: "a medias", detail: "" },
    ]);
  });
});

describe("parseWinscp · contraseñas que no se pueden recuperar", () => {
  const site = (password) => `[Sessions\\web01]\nHostName=web01.example.com\nUserName=deploy\nPassword=${password}\n`;

  it("con contraseña maestra van cifradas de verdad: se cuentan, no se inventan", () => {
    // La sección de seguridad viene después de los sitios: tiene que valer igual.
    const text = `${site(obfuscate("S3creta!", KEY_WEB))}[Configuration\\Security]\nUseMasterPassword=1\nMasterPasswordVerifier=AB\n`;
    const result = parseWinscp([{ name: "WinSCP.ini", text }]);
    expect(result.tree[0].password).toBeNull();
    expect(result.meta).toMatchObject({ hasPasswords: false, lockedPasswords: 1 });
  });

  it("un valor que no corresponde al sitio se cuenta como no recuperable", () => {
    const result = parseWinscp([{ name: "WinSCP.ini", text: site(obfuscate("S3creta!", "otro" + "sitio")) }]);
    expect(result.tree[0].password).toBeNull();
    expect(result.meta).toMatchObject({ hasPasswords: false, lockedPasswords: 1 });
  });
});

describe("parseWinscp · rechazos y topes", () => {
  it("not_winscp si no hay secciones de WinSCP", () => {
    expect(codeOf(() => parseWinscp([{ name: "x.ini", text: "[General]\nclave=valor\n" }]))).toBe("not_winscp");
    expect(codeOf(() => parseWinscp([{ name: "x.ini", text: "" }]))).toBe("not_winscp");
    expect(codeOf(() => parseWinscp([]))).toBe("not_winscp");
  });

  it("un WinSCP.ini sin sitios es válido y vacío", () => {
    const result = parseWinscp([{ name: "WinSCP.ini", text: "[Configuration\\Interface]\nLanguage=es\n" }]);
    expect(result.tree).toEqual([]);
  });

  it("falla con too_deep si un sitio cuelga de más de 64 carpetas", () => {
    const path = (levels) => Array.from({ length: levels }, (_, i) => `c${i}`).join("/");
    const ini = (levels) => `[Sessions\\${path(levels)}/sitio]\nHostName=h.example\n`;
    expect(() => parseWinscp([{ name: "W.ini", text: ini(MAX_IMPORT_DEPTH) }])).not.toThrow();
    expect(codeOf(() => parseWinscp([{ name: "W.ini", text: ini(MAX_IMPORT_DEPTH + 1) }]))).toBe("too_deep");
  });

  it("falla con too_many en vez de podar", () => {
    const sites = (n) => Array.from({ length: n }, (_, i) => `[Sessions\\s${i}]\nHostName=h${i}.example\n`).join("");
    expect(flattenConnections(parseWinscp([{ name: "W.ini", text: sites(MAX_IMPORT_NODES) }]).tree)).toHaveLength(MAX_IMPORT_NODES);
    expect(codeOf(() => parseWinscp([{ name: "W.ini", text: sites(MAX_IMPORT_NODES + 1) }]))).toBe("too_many");
    // Secciones vacías: se retienen antes de traducir, así que también cuentan.
    const empty = Array.from({ length: MAX_IMPORT_NODES + 1 }, (_, i) => `[Sessions\\v${i}]`).join("\n");
    expect(codeOf(() => parseWinscp([{ name: "W.ini", text: empty }]))).toBe("too_many");
  });
});
