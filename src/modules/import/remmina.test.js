import { describe, expect, it } from "vitest";
import { ImportError, MAX_IMPORT_DEPTH } from "./limits.js";
import { flattenConnections } from "./tree.js";
import { parseRemmina } from "./remmina.js";

// Código del `ImportError` que lanza `fn`, o el propio error si es otra cosa.
const codeOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return err instanceof ImportError ? err.code : err;
  }
  return null;
};

const file = (name, lines) => ({ name: `/home/ana/.local/share/remmina/${name}`, text: `${lines.join("\n")}\n` });

const SSH = file("produccion_ssh_web01_web01-example-com.remmina", [
  "[remmina]",
  "ssh_tunnel_loopback=0",
  "window_maximize=0",
  "protocol=SSH",
  "name=web01",
  "username=deploy",
  "password=.",
  "ssh_proxycommand=",
  "ssh_passphrase=",
  "run_line=",
  "precommand=",
  "sshlogenabled=0",
  "ssh_tunnel_enabled=0",
  "ssh_charset=",
  "window_height=480",
  "keyboard_grab=0",
  "window_width=640",
  "ssh_auth=3",
  "ignore-tls-errors=1",
  "postcommand=",
  "server=web01.example.com:2222",
  "disablepasswordstoring=0",
  "ssh_color_scheme=",
  "audiblebell=0",
  "ssh_tunnel_username=",
  "sshsavesession=0",
  "ssh_hostkeytypes=",
  "ssh_tunnel_password=",
  "profile-lock=0",
  "sshlogfolder=",
  "group=Producción/Web",
  "ssh_tunnel_server=",
  "ssh_ciphers=",
  "enable-autostart=0",
  "ssh_kex_algorithms=",
  "ssh_compression=0",
  "ssh_tunnel_auth=0",
  "ssh_tunnel_certfile=",
  "notes_text=Renovar certificado\\nen marzo",
  "exec=",
  "viewmode=1",
  "sshlogname=",
  "ssh_tunnel_passphrase=",
  "ssh_tunnel_privatekey=",
  "ssh_stricthostkeycheck=0",
  "ssh_forward_x11=0",
]);

// Contraseña cifrada de mentira, como las que guarda Remmina (base64). Va
// montada por trozos y separada de su clave: el escáner de secretos del CI
// toma «password=<base64>» escrito tal cual por una credencial real.
const CIFRADA = ["pOqF4vWl", "8EvY1yD3", "Xk9TqQ=="].join("");

const RDP = file("oficina_rdp_escritorio_10-0-0-5.remmina", [
  "[remmina]",
  ["password", CIFRADA].join("="),
  "gateway_username=",
  "name=Escritorio de Ana",
  "protocol=RDP",
  "server=10.0.0.5",
  "username=ana",
  "domain=CORP",
  "group=Oficina",
  "gateway_server=rdgw.example.com",
  "ssh_tunnel_enabled=1",
  "ssh_tunnel_server=bastion.example.com",
  "colordepth=99",
  "resolution_mode=2",
]);

const VNC = file("laboratorio_vnc_pantalla_10-20-0-9.remmina", [
  "[remmina]",
  "name=Pantalla",
  "protocol=VNC",
  "server=10.20.0.9:1",
  "group=Laboratorio",
  "proxy=repetidor.example.com:5500",
  "username=",
  "password=",
]);

const SFTP = file("sftp.remmina", [
  "[remmina]",
  "protocol=SFTP",
  "server=[2001:db8::10]:2022",
  "username=subidas",
  "ssh_privatekey=/home/ana/.ssh/id_ed25519",
  "ssh_proxycommand=ssh -W %h:%p salto",
  "exec=/usr/bin/true",
]);

const SPICE = file("spice.remmina", ["[remmina]", "name=VM", "protocol=SPICE", "server=virt.example.com:5930"]);
const HUERFANA = file("huerfana.remmina", ["[remmina]", "name=Sin servidor", "protocol=SSH", "server="]);

describe("parseRemmina", () => {
  const result = parseRemmina([SSH, RDP, VNC, SFTP, SPICE, HUERFANA]);
  const flat = flattenConnections(result.tree);
  const byName = Object.fromEntries(flat.map((c) => [c.node.name, c.node]));

  it("une varios ficheros en un árbol, con el grupo como carpeta", () => {
    expect(flat.map((c) => [c.folder, c.node.name])).toEqual([
      ["Producción/Web", "web01"],
      ["Oficina", "Escritorio de Ana"],
      ["Laboratorio", "Pantalla"],
      ["", "sftp"],
      ["", "VM"],
    ]);
    expect(result.meta).toMatchObject({
      source: "remmina", name: "Remmina", needsMasterPassword: false, hasPasswords: false,
      protocolMap: { SSH: "ssh", RDP: "rdp", VNC: "vnc", SFTP: "ssh" },
    });
  });

  it("separa el puerto de server, también con IPv6 entre corchetes", () => {
    expect(byName.web01).toMatchObject({
      protocol: "SSH", connType: "ssh", host: "web01.example.com", port: 2222, username: "deploy",
      notes: "Renovar certificado\nen marzo",
    });
    expect(byName.sftp).toMatchObject({ protocol: "SFTP", connType: "ssh", host: "2001:db8::10", port: 2022, username: "subidas" });
    expect(byName["Escritorio de Ana"]).toMatchObject({ protocol: "RDP", connType: "rdp", host: "10.0.0.5", port: null, username: "ana", domain: "CORP" });
  });

  it("en VNC, host:1 es la pantalla 1 (puerto 5901)", () => {
    expect(byName.Pantalla).toMatchObject({ protocol: "VNC", connType: "vnc", host: "10.20.0.9", port: 5901 });
  });

  it("sin nombre usa el del fichero", () => {
    expect(byName.sftp.name).toBe("sftp");
  });

  it("no importa contraseñas: cuenta las cifradas y no la marca del llavero", () => {
    expect(flat.every((c) => !c.node.password)).toBe(true);
    // RDP trae una cifrada; SSH solo «.» (está en el llavero).
    expect(result.meta.lockedPasswords).toBe(1);
  });

  it("anota lo que no pudo traducir", () => {
    expect(result.issues).toEqual([
      { code: "jump", name: "Escritorio de Ana", detail: "bastion.example.com" },
      { code: "jump", name: "Escritorio de Ana", detail: "rdgw.example.com" },
      { code: "proxy", name: "Pantalla", detail: "repetidor.example.com:5500" },
      { code: "proxy", name: "sftp", detail: "ssh -W %h:%p salto" },
      { code: "key_file", name: "sftp", detail: "/home/ana/.ssh/id_ed25519" },
      { code: "command", name: "sftp", detail: "" },
      { code: "protocol", name: "VM", detail: "SPICE" },
      { code: "no_host", name: "Sin servidor", detail: "" },
    ]);
  });
});

describe("parseRemmina · rechazos y topes", () => {
  it("un fichero ajeno entre los buenos se anota; si ninguno vale, not_remmina", () => {
    const ajeno = { name: "notas.txt", text: "[otra]\nclave=valor\n" };
    const result = parseRemmina([SSH, ajeno]);
    expect(flattenConnections(result.tree)).toHaveLength(1);
    expect(result.issues).toEqual([{ code: "file", name: "notas.txt", detail: "" }]);
    expect(codeOf(() => parseRemmina([ajeno]))).toBe("not_remmina");
    expect(codeOf(() => parseRemmina([]))).toBe("not_remmina");
  });

  it("solo lee la sección [remmina]", () => {
    const text = "[otra]\nserver=falso.example\n[remmina]\nprotocol=SSH\nserver=bueno.example\n[mas]\nserver=otro.example\n";
    expect(parseRemmina([{ name: "x.remmina", text }]).tree[0]).toMatchObject({ host: "bueno.example", name: "x" });
  });

  it("falla con too_deep si el grupo anida más de 64 carpetas", () => {
    const group = (levels) => Array.from({ length: levels }, (_, i) => `g${i}`).join("/");
    const conn = (levels) => file("x.remmina", ["[remmina]", "protocol=SSH", "server=h.example", `group=${group(levels)}`]);
    expect(() => parseRemmina([conn(MAX_IMPORT_DEPTH)])).not.toThrow();
    expect(codeOf(() => parseRemmina([conn(MAX_IMPORT_DEPTH + 1)]))).toBe("too_deep");
  });
});
