import { describe, expect, it } from "vitest";
import { ImportError, MAX_IMPORT_DEPTH, MAX_IMPORT_NODES } from "./limits.js";
import {
  PROTOCOL_TYPES, baseName, cleanLine, countContainers, createTreeBuilder, defaultPort,
  flattenConnections, parsePort, splitDomainUser, splitFolderPath, splitHostPort, splitUserHost,
  storesPassword, summarizeIssues, supportedProtocols,
} from "./tree.js";

// Código del `ImportError` que lanza `fn`, o el propio error si es otra cosa.
const codeOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return err instanceof ImportError ? err.code : err;
  }
  return null;
};

describe("utilidades de campos", () => {
  it("parsePort solo acepta puertos reales", () => {
    expect(parsePort("22")).toBe(22);
    expect(parsePort(3389)).toBe(3389);
    expect(parsePort(" 2222 ")).toBe(2222);
    for (const bad of ["", "0", "65536", "22a", "-1", "1e3", null, undefined, "999999"]) {
      expect(parsePort(bad), String(bad)).toBeNull();
    }
  });

  it("defaultPort conoce los tipos de Rustty", () => {
    expect(defaultPort("ssh")).toBe(22);
    expect(defaultPort("rdp")).toBe(3389);
    expect(defaultPort("vnc")).toBe(5900);
    expect(defaultPort("telnet")).toBe(23);
    expect(defaultPort("ftp")).toBe(21);
    expect(defaultPort("ftps")).toBe(21);
    expect(defaultPort(null)).toBe(22);
  });

  it("solo los tipos que conectan con contraseña guardada la conservan", () => {
    expect(["ssh", "rdp", "ftp", "ftps"].every(storesPassword)).toBe(true);
    expect(["vnc", "telnet", null, ""].some(storesPassword)).toBe(false);
  });

  it("SFTP y SCP son conexiones SSH en Rustty", () => {
    expect(PROTOCOL_TYPES.SFTP).toBe("ssh");
    expect(PROTOCOL_TYPES.SCP).toBe("ssh");
    // Solo tipos que el selector de «Nueva conexión» ofrece.
    expect(new Set(Object.values(PROTOCOL_TYPES))).toEqual(new Set(["ssh", "rdp", "vnc", "telnet", "ftp", "ftps"]));
  });

  it("splitFolderPath trocea por barras y descarta vacíos", () => {
    expect(splitFolderPath("Clientes/ACME\\Web")).toEqual(["Clientes", "ACME", "Web"]);
    expect(splitFolderPath(" /a// b /")).toEqual(["a", "b"]);
    expect(splitFolderPath("")).toEqual([]);
    expect(splitFolderPath(null)).toEqual([]);
    expect(splitFolderPath("a\\b/c", /\//)).toEqual(["a\\b", "c"]);
  });

  it("splitHostPort entiende host:puerto e IPv6", () => {
    expect(splitHostPort("web.example.com:2222")).toEqual({ host: "web.example.com", port: 2222 });
    expect(splitHostPort("web.example.com")).toEqual({ host: "web.example.com", port: null });
    expect(splitHostPort("[2001:db8::1]:22")).toEqual({ host: "2001:db8::1", port: 22 });
    expect(splitHostPort("[2001:db8::1]")).toEqual({ host: "2001:db8::1", port: null });
    expect(splitHostPort("2001:db8::1")).toEqual({ host: "2001:db8::1", port: null });
    expect(splitHostPort("host:abc")).toEqual({ host: "host:abc", port: null });
  });

  it("splitUserHost y splitDomainUser", () => {
    expect(splitUserHost("deploy@web")).toEqual({ user: "deploy", host: "web" });
    expect(splitUserHost("web")).toEqual({ user: "", host: "web" });
    expect(splitUserHost("a@b@web")).toEqual({ user: "a@b", host: "web" });
    expect(splitDomainUser("CORP\\ana")).toEqual({ domain: "CORP", user: "ana" });
    expect(splitDomainUser("ana")).toEqual({ domain: "", user: "ana" });
  });

  it("cleanLine deja una sola línea y baseName quita carpeta y extensión", () => {
    expect(cleanLine("  uno\r\n\tdos\u0000 ")).toBe("uno dos");
    expect(baseName("/home/u/servidores.csv")).toBe("servidores");
    expect(baseName("C:\\datos\\lista.v2.csv")).toBe("lista.v2");
    expect(baseName(".oculto")).toBe(".oculto");
    expect(baseName("")).toBe("");
  });
});

describe("createTreeBuilder", () => {
  it("crea las carpetas por ruta y funde las repetidas", () => {
    const b = createTreeBuilder("x", "X");
    b.connection(["A", "B"], { name: "uno", protocol: "SSH", host: "h1" });
    b.connection(["A", "B"], { name: "dos", protocol: "RDP", host: "h2", port: "3390", domain: "CORP" });
    b.connection(["A"], { name: "tres", protocol: "FTP", host: "h3" });
    b.folder(["Vacía"]);
    const { tree, meta, issues } = b.result();
    expect(tree.map((n) => n.name)).toEqual(["A", "Vacía"]);
    expect(tree[0].children.map((n) => `${n.type}:${n.name}`)).toEqual(["Container:B", "Connection:tres"]);
    expect(tree[0].children[0].children.map((n) => n.name)).toEqual(["uno", "dos"]);
    expect(countContainers(tree)).toBe(3);
    expect(issues).toEqual([]);
    expect(meta).toEqual({
      source: "x", name: "X", needsMasterPassword: false, hasPasswords: false, lockedPasswords: 0,
      protocolMap: { SSH: "ssh", RDP: "rdp", FTP: "ftp" },
    });
    const dos = tree[0].children[0].children[1];
    expect(dos).toMatchObject({
      type: "Connection", protocol: "RDP", connType: "rdp", host: "h2", port: 3390,
      username: "", domain: "CORP", notes: null, password: null, children: [],
    });
    // Cada nodo, carpetas incluidas, tiene un identificador distinto.
    const uids = [];
    const collect = (nodes) => nodes.forEach((n) => { uids.push(n.uid); collect(n.children); });
    collect(tree);
    expect(new Set(uids).size).toBe(uids.length);
  });

  it("sin nombre usa el host, y sin host no entra pero queda anotada", () => {
    const b = createTreeBuilder("x", "X");
    expect(b.connection([], { protocol: "SSH", host: " web " })).toBe(true);
    expect(b.connection([], { name: "huérfana", protocol: "SSH", host: "" })).toBe(false);
    expect(b.connection([], { name: "puerto serie", protocol: "Serial", host: "" })).toBe(false);
    const { tree, issues } = b.result();
    expect(tree.map((n) => [n.name, n.host])).toEqual([["web", "web"]]);
    expect(issues).toEqual([
      { code: "no_host", name: "huérfana", detail: "" },
      { code: "protocol", name: "puerto serie", detail: "Serial" },
    ]);
  });

  it("un protocolo sin equivalente entra desactivado y se anota", () => {
    const b = createTreeBuilder("x", "X");
    expect(b.connection([], { name: "viejo", protocol: "Rlogin", host: "h", password: "x" })).toBe(false);
    const { tree, issues, meta } = b.result();
    expect(tree[0]).toMatchObject({ name: "viejo", protocol: "Rlogin", connType: null, password: null });
    expect(issues).toEqual([{ code: "protocol", name: "viejo", detail: "Rlogin" }]);
    expect(meta.protocolMap).toEqual({});
    expect(supportedProtocols(tree).size).toBe(0);
  });

  it("un protocolo llamado como algo heredado de Object no pasa por conocido", () => {
    const b = createTreeBuilder("x", "X");
    for (const protocol of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"]) {
      expect(b.connection([], { name: protocol, protocol, host: "h.example" }), protocol).toBe(false);
    }
    const { tree, issues, meta } = b.result();
    expect(tree.map((node) => node.connType)).toEqual([null, null, null, null, null]);
    expect(issues.map((item) => item.code)).toEqual(["protocol", "protocol", "protocol", "protocol", "protocol"]);
    expect(Object.keys(meta.protocolMap)).toEqual([]);
    expect(PROTOCOL_TYPES.constructor).toBeUndefined();
    expect(defaultPort("constructor")).toBe(22);
  });

  it("solo guarda contraseñas de los tipos que las usan y lo refleja en meta", () => {
    const b = createTreeBuilder("x", "X");
    b.connection([], { name: "a", protocol: "VNC", host: "h", password: "secreta" });
    expect(b.result().meta.hasPasswords).toBe(false);
    b.connection([], { name: "b", protocol: "FTPS", host: "h", password: "secreta" });
    b.locked();
    b.locked(2);
    const { tree, meta } = b.result();
    expect(tree.map((n) => n.password)).toEqual([null, "secreta"]);
    expect(meta.hasPasswords).toBe(true);
    expect(meta.lockedPasswords).toBe(3);
  });

  it("rechaza campos desmesurados o con saltos en vez de guardarlos", () => {
    const b = createTreeBuilder("x", "X");
    b.connection([], { name: "n".repeat(300), protocol: "SSH", host: "h" });
    b.connection([], { name: "host largo", protocol: "SSH", host: "h".repeat(256) });
    b.connection([], { name: "host con espacio", protocol: "SSH", host: "a b" });
    b.connection([], { name: "notas", protocol: "SSH", host: "h", notes: "x".repeat(64 * 1024 + 1) });
    b.connection(["c".repeat(129)], { name: "carpeta", protocol: "SSH", host: "h" });
    b.folder(["d".repeat(129)]);
    const { tree, issues } = b.result();
    expect(tree).toEqual([]);
    expect(issues.map((i) => i.code)).toEqual(Array(6).fill("invalid"));
    // El nombre que se enseña va recortado: la lista de incidencias no crece con el fichero.
    expect(issues[0].name.length).toBeLessThanOrEqual(81);
  });

  it("nombre y usuario quedan en una línea; las notas conservan sus saltos", () => {
    const b = createTreeBuilder("x", "X");
    b.connection([], { name: "uno\ndos", protocol: "SSH", host: "h", username: "ro\tot", notes: " a\nb " });
    expect(b.result().tree[0]).toMatchObject({ name: "uno dos", username: "ro ot", notes: "a\nb" });
  });

  it("falla con too_many al pasar de 20000 nodos, contando carpetas y descartes", () => {
    const b = createTreeBuilder("x", "X");
    b.folder(["carpeta"]);
    for (let i = 0; i < MAX_IMPORT_NODES - 2; i++) b.connection(["carpeta"], { protocol: "SSH", host: `h${i}` });
    // Una sesión sin host también descuenta: es una sesión declarada.
    b.connection([], { name: "sin host", protocol: "SSH", host: "" });
    expect(codeOf(() => b.connection([], { protocol: "SSH", host: "una-mas" }))).toBe("too_many");
  });

  it("falla con too_deep al pasar de 64 niveles, sin crear nada", () => {
    const b = createTreeBuilder("x", "X");
    const deep = Array.from({ length: MAX_IMPORT_DEPTH + 1 }, (_, i) => `n${i}`);
    expect(codeOf(() => b.connection(deep, { protocol: "SSH", host: "h" }))).toBe("too_deep");
    expect(codeOf(() => b.folder(deep))).toBe("too_deep");
    expect(b.result().tree).toEqual([]);
    expect(() => b.connection(deep.slice(1), { protocol: "SSH", host: "h" })).not.toThrow();
  });

  it("rename ignora nombres vacíos", () => {
    const b = createTreeBuilder("x", "Por defecto");
    b.rename("  ");
    expect(b.result().meta.name).toBe("Por defecto");
    b.rename(" Servidores\n");
    expect(b.result().meta.name).toBe("Servidores");
  });
});

describe("flattenConnections", () => {
  const conn = (name, connType = "ssh", protocol = "SSH") => ({ uid: name, name, type: "Connection", protocol, connType, children: [] });
  const box = (name, children) => ({ uid: name, name, type: "Container", protocol: "", connType: null, children });

  it("da a cada conexión su ruta de carpetas", () => {
    const tree = [conn("raíz"), box("A", [conn("a1"), box("B", [conn("b1")])])];
    expect(flattenConnections(tree).map((c) => [c.node.name, c.folder])).toEqual([
      ["raíz", ""], ["a1", "A"], ["b1", "A/B"],
    ]);
  });

  it("no deja niveles vacíos cuando el nombre de una carpeta trae barras", () => {
    // Así llegan los contenedores de mRemoteNG, que no pasan por el constructor.
    const tree = [box("/var//www/", [conn("x")]), box("  ", [conn("y")])];
    expect(flattenConnections(tree).map((c) => c.folder)).toEqual(["var/www", ""]);
  });

  it("supportedProtocols solo cuenta lo importable", () => {
    const tree = [conn("a"), conn("b", "rdp", "RDP"), conn("c", null, "Serial")];
    expect([...supportedProtocols(tree)]).toEqual(["SSH", "RDP"]);
  });
});

describe("summarizeIssues", () => {
  it("agrupa por tipo, separa los protocolos y recorta la lista de nombres", () => {
    const issues = [
      { code: "proxy", name: "a", detail: "proxy:3128" },
      { code: "protocol", name: "com1", detail: "Serial" },
      { code: "protocol", name: "viejo", detail: "Rlogin" },
      { code: "protocol", name: "com2", detail: "Serial" },
      { code: "no_host", name: "vacía", detail: "" },
      ...Array.from({ length: 9 }, (_, i) => ({ code: "key_file", name: `k${i}`, detail: "" })),
      { code: "raro", name: "z", detail: "" },
    ];
    expect(summarizeIssues(issues, 3)).toEqual([
      { code: "no_host", detail: "", names: ["vacía"], total: 1 },
      { code: "protocol", detail: "Serial", names: ["com1", "com2"], total: 2 },
      { code: "protocol", detail: "Rlogin", names: ["viejo"], total: 1 },
      { code: "proxy", detail: "", names: ["a (proxy:3128)"], total: 1 },
      { code: "key_file", detail: "", names: ["k0", "k1", "k2"], total: 9 },
      { code: "raro", detail: "", names: ["z"], total: 1 },
    ]);
    expect(summarizeIssues([])).toEqual([]);
  });
});
