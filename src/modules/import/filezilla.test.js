import { describe, expect, it } from "vitest";
import { ImportError, MAX_IMPORT_DEPTH, MAX_IMPORT_NODES } from "./limits.js";
import { flattenConnections } from "./tree.js";
import { parseFilezilla } from "./filezilla.js";

// Código del `ImportError` que lanza `fn`, o el propio error si es otra cosa.
const codeOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return err instanceof ImportError ? err.code : err;
  }
  return null;
};

const b64 = (text) => Buffer.from(text, "utf8").toString("base64");

const SITEMANAGER = `<?xml version="1.0" encoding="UTF-8"?>
<FileZilla3 version="3.66.5" platform="windows">
	<Servers>
		<Server>
			<Host>ftp.example.com</Host>
			<Port>21</Port>
			<Protocol>0</Protocol>
			<Type>0</Type>
			<User>ana</User>
			<Pass encoding="base64">${b64("contraseña €")}</Pass>
			<Logontype>1</Logontype>
			<EncodingType>Auto</EncodingType>
			<BypassProxy>0</BypassProxy>
			<Name>Web &amp; correo</Name>
			<Comments>Alojamiento compartido.
Renovar en marzo.</Comments>
			<LocalDir/>
			<RemoteDir>1 0 3 www</RemoteDir>
			<SyncBrowsing>0</SyncBrowsing>
			<DirectoryComparison>0</DirectoryComparison>
		</Server>
		<Folder expanded="1">Clientes
			<Folder expanded="0">ACME
				<Server>
					<Host>sftp.acme.example</Host>
					<Port>2222</Port>
					<Protocol>1</Protocol>
					<Type>0</Type>
					<User>acme</User>
					<Keyfile>/home/ana/.ssh/acme_ed25519</Keyfile>
					<Logontype>5</Logontype>
					<Name>ACME SFTP</Name>
				</Server>
				<Server>
					<Host>ftps.acme.example</Host>
					<Port>21</Port>
					<Protocol>4</Protocol>
					<User>subidas</User>
					<Pass encoding="crypt" pubkey="abc" >ZXN0byBlcyB1biBjaWZyYWRv</Pass>
					<Logontype>1</Logontype>
					<Name>ACME FTPS</Name>
				</Server>
			</Folder>
			<Server>
				<Host>old.example.org</Host>
				<Protocol>3</Protocol>
				<User>subidas</User>
				<Pass>en claro </Pass>
				<Logontype>1</Logontype>
				<Name>Implícito</Name>
			</Server>
			<Server>
				<Host>mirror.example.org</Host>
				<Port>21</Port>
				<Protocol>6</Protocol>
				<Logontype>0</Logontype>
				<Name>Espejo</Name>
			</Server>
		</Folder>
		<Folder expanded="1">Sin sitios</Folder>
		<Server>
			<Host>s3.amazonaws.com</Host>
			<Port>443</Port>
			<Protocol>7</Protocol>
			<User>AKIAEXAMPLE</User>
			<Logontype>1</Logontype>
			<Name>Cubo</Name>
		</Server>
		<Server>
			<Port>21</Port>
			<Protocol>0</Protocol>
			<Name>A medias</Name>
		</Server>
	</Servers>
</FileZilla3>
`;

describe("parseFilezilla", () => {
  const result = parseFilezilla([{ name: "sitemanager.xml", text: SITEMANAGER }]);
  const flat = flattenConnections(result.tree);
  const byName = Object.fromEntries(flat.map((c) => [c.node.name, c.node]));

  it("reconstruye las carpetas, también las vacías", () => {
    expect(flat.map((c) => [c.folder, c.node.name])).toEqual([
      ["", "Web & correo"],
      ["Clientes/ACME", "ACME SFTP"],
      ["Clientes/ACME", "ACME FTPS"],
      ["Clientes", "Implícito"],
      ["Clientes", "Espejo"],
      ["", "Cubo"],
    ]);
    expect(result.tree.map((n) => `${n.type}:${n.name}`)).toEqual([
      "Connection:Web & correo", "Container:Clientes", "Container:Sin sitios", "Connection:Cubo",
    ]);
  });

  it("traduce Protocol: FTP, SFTP y las dos variantes de FTPS", () => {
    expect(byName["Web & correo"]).toMatchObject({
      protocol: "FTP", connType: "ftp", host: "ftp.example.com", port: 21, username: "ana",
      notes: "Alojamiento compartido.\nRenovar en marzo.",
    });
    expect(byName["ACME SFTP"]).toMatchObject({ protocol: "SFTP", connType: "ssh", port: 2222, username: "acme" });
    expect(byName["ACME FTPS"]).toMatchObject({ protocol: "FTPS", connType: "ftps", port: 21 });
    // Sin <Port>, el implícito va al 990.
    expect(byName["Implícito"]).toMatchObject({ protocol: "FTPS", connType: "ftps", port: 990 });
    expect(byName.Espejo).toMatchObject({ protocol: "FTP", connType: "ftp", username: "anonymous" });
    expect(result.meta.protocolMap).toEqual({ FTP: "ftp", SFTP: "ssh", FTPS: "ftps" });
  });

  it("recupera las contraseñas en base64 y en claro; las cifradas, no", () => {
    expect(byName["Web & correo"].password).toBe("contraseña €");
    expect(byName["Implícito"].password).toBe("en claro ");
    expect(byName["ACME FTPS"].password).toBeNull();
    expect(byName["ACME SFTP"].password).toBeNull();
    expect(result.meta).toMatchObject({
      source: "filezilla", name: "FileZilla", needsMasterPassword: false, hasPasswords: true, lockedPasswords: 1,
    });
  });

  it("anota lo que no pudo traducir", () => {
    expect(result.issues).toEqual([
      { code: "key_file", name: "ACME SFTP", detail: "/home/ana/.ssh/acme_ed25519" },
      { code: "ftps_implicit", name: "Implícito", detail: "" },
      { code: "protocol", name: "Cubo", detail: "S3" },
      { code: "no_host", name: "A medias", detail: "" },
    ]);
    expect(byName.Cubo).toMatchObject({ connType: null });
  });
});

describe("parseFilezilla · variantes", () => {
  const wrap = (inner) => `<?xml version="1.0"?><FileZilla3><Servers>${inner}</Servers></FileZilla3>`;

  it("en las versiones antiguas el nombre es el texto de <Server>", () => {
    const text = wrap("<Server><Host>viejo.example.com</Host><Port>21</Port><Protocol>0</Protocol>\n  Sitio viejo\n</Server>");
    expect(parseFilezilla([{ name: "s.xml", text }]).tree[0]).toMatchObject({ name: "Sitio viejo", host: "viejo.example.com" });
  });

  it("sin nombre usa el host, y un protocolo desconocido queda desactivado", () => {
    const text = wrap("<Server><Host>h.example</Host><Protocol>42</Protocol></Server>");
    expect(parseFilezilla([{ name: "s.xml", text }]).tree[0]).toMatchObject({ name: "h.example", protocol: "Protocol 42", connType: null });
  });

  it("un base64 roto se cuenta como contraseña no recuperable", () => {
    const text = wrap(`<Server><Host>h.example</Host><Pass encoding="base64">***</Pass></Server>`);
    const result = parseFilezilla([{ name: "s.xml", text }]);
    expect(result.tree[0].password).toBeNull();
    expect(result.meta).toMatchObject({ hasPasswords: false, lockedPasswords: 1 });
  });

  it("acepta el XML de «Exportar…», que trae más ramas", () => {
    const text = `<FileZilla3 version="3.66.5"><Settings><Setting name="x">1</Setting></Settings><Queue/>` +
      `<Servers><Server><Host>h.example</Host><Name>Uno</Name></Server></Servers></FileZilla3>`;
    expect(flattenConnections(parseFilezilla([{ name: "FileZilla.xml", text }]).tree)).toHaveLength(1);
  });
});

describe("parseFilezilla · rechazos y topes", () => {
  const wrap = (inner) => `<FileZilla3><Servers>${inner}</Servers></FileZilla3>`;

  it("not_filezilla si el XML es de otra cosa", () => {
    expect(codeOf(() => parseFilezilla([{ name: "x.xml", text: "<RDCMan><file/></RDCMan>" }]))).toBe("not_filezilla");
    expect(codeOf(() => parseFilezilla([{ name: "x.xml", text: "<FileZilla3><Settings/></FileZilla3>" }]))).toBe("not_filezilla");
  });

  it("xml si no es XML bien formado", () => {
    expect(codeOf(() => parseFilezilla([{ name: "x.xml", text: "<FileZilla3><Servers>" }]))).toBe("xml");
    expect(codeOf(() => parseFilezilla([{ name: "x.xml", text: "" }]))).toBe("xml");
    expect(codeOf(() => parseFilezilla([]))).toBe("xml");
  });

  it("no expande entidades: un DOCTYPE se rechaza", () => {
    const text = `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]>${wrap("<Server><Host>&b;</Host></Server>")}`;
    expect(codeOf(() => parseFilezilla([{ name: "x.xml", text }]))).toBe("xml_doctype");
  });

  it("falla con too_deep ante carpetas anidadas sin fin", () => {
    const nested = (levels) => wrap(`${"<Folder>c".repeat(levels)}${"</Folder>".repeat(levels)}`);
    expect(() => parseFilezilla([{ name: "x.xml", text: nested(40) }])).not.toThrow();
    expect(codeOf(() => parseFilezilla([{ name: "x.xml", text: nested(MAX_IMPORT_DEPTH + 1) }]))).toBe("too_deep");
    expect(codeOf(() => parseFilezilla([{ name: "x.xml", text: nested(50000) }]))).toBe("too_deep");
  });

  it("falla con too_many en vez de podar", () => {
    const servers = (n) => wrap(Array.from({ length: n }, (_, i) => `<Server><Host>h${i}.example</Host></Server>`).join(""));
    expect(flattenConnections(parseFilezilla([{ name: "x.xml", text: servers(MAX_IMPORT_NODES) }]).tree)).toHaveLength(MAX_IMPORT_NODES);
    expect(codeOf(() => parseFilezilla([{ name: "x.xml", text: servers(MAX_IMPORT_NODES + 1) }]))).toBe("too_many");
  });

  it("un nombre con marcado llega como texto, sin interpretar", () => {
    const text = wrap(`<Server><Host>h.example</Host><Name>&lt;img src=x onerror=alert(1)&gt;</Name></Server>`);
    expect(parseFilezilla([{ name: "x.xml", text }]).tree[0].name).toBe("<img src=x onerror=alert(1)>");
  });
});
