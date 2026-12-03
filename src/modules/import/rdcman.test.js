import { describe, expect, it } from "vitest";
import { ImportError, MAX_IMPORT_DEPTH, MAX_IMPORT_NODES } from "./limits.js";
import { flattenConnections } from "./tree.js";
import { parseRdcman } from "./rdcman.js";

// Código del `ImportError` que lanza `fn`, o el propio error si es otra cosa.
const codeOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return err instanceof ImportError ? err.code : err;
  }
  return null;
};

const DPAPI = "AQAAANCMnd8BFdERjHoAwE/Cl+sBAAAAl1Xb0mN3rkSdmbhJGq7lYQAAAAACAAAAAAAQZgAAAAEAACAAAAB";

const RDG = `<?xml version="1.0" encoding="utf-8"?>
<RDCMan programVersion="2.90" schemaVersion="3">
  <file>
    <credentialsProfiles />
    <properties>
      <expanded>True</expanded>
      <name>Servidores Corp</name>
    </properties>
    <logonCredentials inherit="None">
      <profileName scope="Local">Custom</profileName>
      <userName>admin</userName>
      <password>${DPAPI}</password>
      <domain>CORP</domain>
    </logonCredentials>
    <group>
      <properties>
        <expanded>True</expanded>
        <name>Producción</name>
      </properties>
      <gatewaySettings inherit="None">
        <enabled>True</enabled>
        <hostName>rdgw.corp.example</hostName>
        <logonMethod>Any</logonMethod>
        <localBypass>True</localBypass>
        <credSharing>True</credSharing>
        <profileName scope="Local">Custom</profileName>
        <userName />
        <password />
        <domain />
      </gatewaySettings>
      <group>
        <properties>
          <expanded>False</expanded>
          <name>Web</name>
        </properties>
        <server>
          <properties>
            <displayName>Web 01</displayName>
            <name>web01.corp.example</name>
            <comment>IIS &amp; ARR</comment>
          </properties>
        </server>
        <server>
          <properties>
            <name>web02.corp.example</name>
          </properties>
          <logonCredentials inherit="None">
            <profileName scope="Local">Custom</profileName>
            <userName>OTRO\\svc_web</userName>
            <password />
            <domain />
          </logonCredentials>
          <connectionSettings inherit="None">
            <connectToConsole>False</connectToConsole>
            <startProgram />
            <workingDir />
            <port>3390</port>
            <loadBalanceInfo />
          </connectionSettings>
          <gatewaySettings inherit="None">
            <enabled>False</enabled>
            <hostName />
          </gatewaySettings>
        </server>
      </group>
      <server>
        <properties>
          <displayName>Base de datos</displayName>
          <name>10.0.0.20</name>
        </properties>
        <logonCredentials inherit="FromParent" />
      </server>
    </group>
    <group>
      <properties>
        <name>Vacío</name>
      </properties>
    </group>
    <smartGroup>
      <properties>
        <expanded>False</expanded>
        <name>Los web</name>
      </properties>
      <ruleGroup operator="All">
        <rule>
          <property>DisplayName</property>
          <operator>Matches</operator>
          <value>web</value>
        </rule>
      </ruleGroup>
    </smartGroup>
    <server>
      <properties>
        <displayName>Sin host</displayName>
        <name></name>
      </properties>
    </server>
  </file>
  <connected />
  <favorites />
  <recentlyUsed />
  <workspace />
</RDCMan>
`;

describe("parseRdcman", () => {
  const result = parseRdcman([{ name: "corp.rdg", text: RDG }]);
  const flat = flattenConnections(result.tree);
  const byName = Object.fromEntries(flat.map((c) => [c.node.name, c.node]));

  it("reconstruye los grupos y usa el nombre del fichero para el contenedor", () => {
    expect(flat.map((c) => [c.folder, c.node.name])).toEqual([
      ["Producción/Web", "Web 01"],
      ["Producción/Web", "web02.corp.example"],
      ["Producción", "Base de datos"],
    ]);
    expect(result.tree.map((n) => n.name)).toEqual(["Producción", "Vacío"]);
    expect(result.meta).toMatchObject({
      source: "rdcman", name: "Servidores Corp", needsMasterPassword: false, protocolMap: { RDP: "rdp" },
    });
  });

  it("todo es RDP: host en name, nombre en displayName, comentario en notas", () => {
    expect(byName["Web 01"]).toMatchObject({
      type: "Connection", protocol: "RDP", connType: "rdp", host: "web01.corp.example", port: null, notes: "IIS & ARR",
    });
  });

  it("hereda usuario y dominio del grupo salvo que el servidor declare los suyos", () => {
    expect(byName["Web 01"]).toMatchObject({ username: "admin", domain: "CORP" });
    expect(byName["Base de datos"]).toMatchObject({ username: "admin", domain: "CORP" });
    expect(byName["web02.corp.example"]).toMatchObject({ username: "svc_web", domain: "OTRO", port: 3390 });
  });

  it("no recupera las contraseñas cifradas con DPAPI: las cuenta por servidor", () => {
    expect(flat.every((c) => !c.node.password)).toBe(true);
    // Web 01 y Base de datos heredan la del fichero; web02 declara una vacía.
    expect(result.meta).toMatchObject({ hasPasswords: false, lockedPasswords: 2 });
  });

  it("anota la pasarela heredada (y no la que el servidor desactiva) y lo que queda sin host", () => {
    expect(result.issues).toEqual([
      { code: "jump", name: "Web 01", detail: "rdgw.corp.example" },
      { code: "jump", name: "Base de datos", detail: "rdgw.corp.example" },
      { code: "no_host", name: "Sin host", detail: "" },
    ]);
  });
});

describe("parseRdcman · perfiles de credenciales con nombre", () => {
  const PROFILES = `<?xml version="1.0" encoding="utf-8"?>
<RDCMan programVersion="2.7" schemaVersion="3">
  <file>
    <credentialsProfiles>
      <credentialsProfile inherit="None">
        <profileName scope="Local">CORP\\operador</profileName>
        <userName>operador</userName>
        <password>${DPAPI}</password>
        <domain>CORP</domain>
      </credentialsProfile>
      <credentialsProfile inherit="None">
        <profileName scope="Local">constructor</profileName>
        <userName>raro</userName>
        <password />
        <domain />
      </credentialsProfile>
    </credentialsProfiles>
    <properties><expanded>True</expanded><name>Perfiles</name></properties>
    <group>
      <properties><name>Con perfil</name></properties>
      <logonCredentials inherit="None"><profileName scope="File">CORP\\operador</profileName></logonCredentials>
      <server><properties><name>a.corp.example</name></properties></server>
      <server>
        <properties><name>b.corp.example</name></properties>
        <logonCredentials inherit="None"><profileName scope="File">constructor</profileName></logonCredentials>
      </server>
      <server>
        <properties><name>c.corp.example</name></properties>
        <logonCredentials inherit="None"><profileName scope="Global">no está en el fichero</profileName></logonCredentials>
      </server>
      <server>
        <properties><name>d.corp.example</name></properties>
        <logonCredentials inherit="None">
          <profileName scope="Local">Custom</profileName>
          <userName>propio</userName>
          <password />
          <domain>LOCAL</domain>
        </logonCredentials>
      </server>
    </group>
  </file>
</RDCMan>`;
  const result = parseRdcman([{ name: "perfiles.rdg", text: PROFILES }]);
  const byHost = Object.fromEntries(flattenConnections(result.tree).map((c) => [c.node.host, c.node]));

  it("un grupo que cita un perfil del fichero da su usuario y dominio a sus servidores", () => {
    expect(byHost["a.corp.example"]).toMatchObject({ username: "operador", domain: "CORP" });
  });

  it("un servidor puede citar otro perfil, se llame como se llame", () => {
    expect(byHost["b.corp.example"]).toMatchObject({ username: "raro", domain: null });
  });

  it("un perfil global no está en el fichero: el servidor entra sin usuario", () => {
    expect(byHost["c.corp.example"]).toMatchObject({ username: "", domain: null });
  });

  it("las credenciales escritas en el propio nodo mandan sobre cualquier perfil", () => {
    expect(byHost["d.corp.example"]).toMatchObject({ username: "propio", domain: "LOCAL" });
  });

  it("la contraseña del perfil va cifrada con DPAPI: se cuenta, no se importa", () => {
    // Solo el servidor que hereda el perfil con contraseña.
    expect(result.meta).toMatchObject({ hasPasswords: false, lockedPasswords: 1 });
    expect(result.issues).toEqual([]);
  });
});

describe("parseRdcman · formato de la versión 2.2", () => {
  const OLD = `<?xml version="1.0" encoding="utf-8"?>
<RDCMan schemaVersion="1">
  <version>2.2</version>
  <file>
    <properties>
      <name>Laboratorio</name>
      <expanded>True</expanded>
      <comment />
      <logonCredentials inherit="None">
        <userName>Administrador</userName>
        <domain>LAB</domain>
        <password storeAsClearText="True">Clave en claro</password>
      </logonCredentials>
    </properties>
    <logonCredentials inherit="None">
      <userName>Administrador</userName>
      <domain>LAB</domain>
      <password storeAsClearText="True">Clave en claro</password>
    </logonCredentials>
    <group>
      <properties>
        <name>Hyper-V</name>
        <expanded>True</expanded>
      </properties>
      <server>
        <name>hv01.lab.example</name>
        <displayName>HV 01</displayName>
        <comment>Nodo 1</comment>
        <logonCredentials inherit="FromParent" />
        <connectionSettings inherit="FromParent" />
      </server>
    </group>
  </file>
</RDCMan>`;

  it("lee nombre y host sueltos bajo <server> y la contraseña en claro", () => {
    const result = parseRdcman([{ name: "lab.rdg", text: OLD }]);
    expect(flattenConnections(result.tree).map((c) => [c.folder, c.node.name, c.node.host])).toEqual([
      ["Hyper-V", "HV 01", "hv01.lab.example"],
    ]);
    expect(result.tree[0].children[0]).toMatchObject({
      username: "Administrador", domain: "LAB", password: "Clave en claro", notes: "Nodo 1",
    });
    expect(result.meta).toMatchObject({ name: "Laboratorio", hasPasswords: true, lockedPasswords: 0 });
  });
});

describe("parseRdcman · rechazos y topes", () => {
  const wrap = (inner) => `<RDCMan><file><properties><name>F</name></properties>${inner}</file></RDCMan>`;

  it("not_rdcman si el XML es de otra cosa, xml si está roto", () => {
    expect(codeOf(() => parseRdcman([{ name: "x.rdg", text: "<FileZilla3><Servers/></FileZilla3>" }]))).toBe("not_rdcman");
    expect(codeOf(() => parseRdcman([{ name: "x.rdg", text: "<RDCMan><connected/></RDCMan>" }]))).toBe("not_rdcman");
    expect(codeOf(() => parseRdcman([{ name: "x.rdg", text: "<RDCMan><file>" }]))).toBe("xml");
    expect(codeOf(() => parseRdcman([]))).toBe("xml");
  });

  it("rechaza DOCTYPE y entidades propias", () => {
    const text = `<!DOCTYPE RDCMan [<!ENTITY x SYSTEM "file:///etc/passwd">]>${wrap("<server><properties><name>&x;</name></properties></server>")}`;
    expect(codeOf(() => parseRdcman([{ name: "x.rdg", text }]))).toBe("xml_doctype");
  });

  it("falla con too_deep ante grupos anidados sin fin", () => {
    const nested = (levels) => wrap(`${"<group><properties><name>g</name></properties>".repeat(levels)}${"</group>".repeat(levels)}`);
    expect(() => parseRdcman([{ name: "x.rdg", text: nested(40) }])).not.toThrow();
    expect(codeOf(() => parseRdcman([{ name: "x.rdg", text: nested(MAX_IMPORT_DEPTH + 1) }]))).toBe("too_deep");
  });

  it("falla con too_many en vez de podar", () => {
    const servers = (n) => wrap(Array.from({ length: n }, (_, i) => `<server><properties><name>h${i}</name></properties></server>`).join(""));
    expect(flattenConnections(parseRdcman([{ name: "x.rdg", text: servers(MAX_IMPORT_NODES) }]).tree)).toHaveLength(MAX_IMPORT_NODES);
    expect(codeOf(() => parseRdcman([{ name: "x.rdg", text: servers(MAX_IMPORT_NODES + 1) }]))).toBe("too_many");
  });
});
