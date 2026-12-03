import { describe, expect, it } from "vitest";
import { ImportError, MAX_IMPORT_DEPTH, MAX_IMPORT_NODES } from "./limits.js";
import { decodeImportBytes } from "./decode.js";
import { flattenConnections } from "./tree.js";
import { csvTemplate, parseCsv, parseCsvRows } from "./csv.js";

// Código del `ImportError` que lanza `fn`, o el propio error si es otra cosa.
const codeOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return err instanceof ImportError ? err.code : err;
  }
  return null;
};

const csv = (text, name = "servidores.csv") => parseCsv([{ name, text }]);
const rowsOf = (result) => flattenConnections(result.tree).map((c) => ({ folder: c.folder, ...c.node }));

describe("parseCsvRows", () => {
  it("separa por comas, con comillas, comillas dobladas y saltos dentro de comillas", () => {
    const { rows, delimiter } = parseCsvRows('a,b,c\r\n1,"dos, con coma","dice ""hola"""\r\n2,"línea 1\nlínea 2",\r\n');
    expect(delimiter).toBe(",");
    expect(rows).toEqual([
      ["a", "b", "c"],
      ["1", "dos, con coma", 'dice "hola"'],
      ["2", "línea 1\nlínea 2", ""],
    ]);
  });

  it("detecta punto y coma y tabulador por la cabecera", () => {
    expect(parseCsvRows("a;b;c\n1;2,5;3\n")).toEqual({ rows: [["a", "b", "c"], ["1", "2,5", "3"]], delimiter: ";" });
    expect(parseCsvRows("a\tb\n1\t2\n").delimiter).toBe("\t");
    // Un separador dentro de comillas no cuenta para la detección.
    expect(parseCsvRows('"a;b;c;d",x,y\n').delimiter).toBe(",");
    expect(parseCsvRows("una sola columna\nvalor\n").delimiter).toBe(",");
  });

  it("quita el BOM, salta las líneas en blanco y acepta el final sin salto", () => {
    expect(parseCsvRows("\ufeff\r\n\r\na,b\r\n\r\n1,2").rows).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsvRows("a,b\r1,2\r").rows).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsvRows("").rows).toEqual([]);
  });

  it("recorta los espacios de las celdas sin comillas y conserva los de dentro", () => {
    expect(parseCsvRows('  a  , "  b  " ,c\n').rows).toEqual([["a", "  b   ", "c"]]);
  });

  it("unas comillas a media celda son un carácter más", () => {
    expect(parseCsvRows('pantalla 24",x\n').rows).toEqual([['pantalla 24"', "x"]]);
  });

  it("falla con csv_quote si unas comillas no se cierran", () => {
    const err = (() => { try { parseCsvRows('a,b\n1,"sin cerrar\n2,3\n'); } catch (e) { return e; } return null; })();
    expect(err).toBeInstanceOf(ImportError);
    expect(err.code).toBe("csv_quote");
    expect(err.detail).toBe("2");
  });

  it("falla con too_many o too_big en vez de devolver una parte", () => {
    expect(codeOf(() => parseCsvRows("a\n1\n2\n3\n", { maxRows: 3 }))).toBe("too_many");
    expect(() => parseCsvRows("a\n1\n2\n", { maxRows: 3 })).not.toThrow();
    // Una sola fila con más celdas de las que caben en una importación.
    expect(codeOf(() => parseCsvRows(",".repeat(700000)))).toBe("too_big");
  });

  it("muchas líneas en blanco al principio no cuestan más que leerlas", () => {
    expect(parseCsvRows(`${"\n".repeat(500000)}a;b\n`)).toEqual({ rows: [["a", "b"]], delimiter: ";" });
  });
});

describe("parseCsv", () => {
  it("importa con la cabecera canónica", () => {
    const result = csv([
      "name,host,port,username,protocol,folder,notes,domain,password",
      "web-01,web-01.example.com,22,deploy,ssh,Producción/Web,\"nginx, app\",,",
      "win,win01.example.com,3389,Administrador,RDP,Oficina,,CORP,S3creta",
      "ficheros,ftp.example.com,,subidas,ftps,,,,otra",
      "",
    ].join("\r\n"));
    expect(rowsOf(result)).toMatchObject([
      { folder: "Producción/Web", name: "web-01", protocol: "SSH", connType: "ssh", host: "web-01.example.com", port: 22, username: "deploy", notes: "nginx, app", password: null },
      { folder: "Oficina", name: "win", protocol: "RDP", connType: "rdp", port: 3389, username: "Administrador", domain: "CORP", password: "S3creta" },
      { folder: "", name: "ficheros", protocol: "FTPS", connType: "ftps", port: null, password: "otra" },
    ]);
    expect(result.meta).toEqual({
      source: "csv", name: "servidores", needsMasterPassword: false, hasPasswords: true, lockedPasswords: 0,
      protocolMap: { SSH: "ssh", RDP: "rdp", FTPS: "ftps" },
    });
    expect(result.issues).toEqual([]);
  });

  it("reconoce las columnas en castellano, con acentos, mayúsculas y punto y coma", () => {
    const result = csv([
      "Nombre;Dirección;Puerto;Usuario;Tipo;Carpeta;Descripción;Contraseña",
      "Enrutador;192.168.1.1;23;admin;Telnet;Red\\Casa;El de la entrada;clave",
    ].join("\n"), "C:\\datos\\Mi lista.csv");
    expect(rowsOf(result)).toMatchObject([
      { folder: "Red/Casa", name: "Enrutador", protocol: "Telnet", connType: "telnet", host: "192.168.1.1", port: 23, username: "admin", notes: "El de la entrada", password: null },
    ]);
    // Telnet se abre sin contraseña guardada: no se ofrece importarla.
    expect(result.meta).toMatchObject({ name: "Mi lista", hasPasswords: false });
  });

  it("admite los alias habituales de otros programas", () => {
    const result = csv("Display Name,Host Name,User Name,Connection Type,Group,Comments\nA,h.example,u,VNC,G,nota\n");
    expect(rowsOf(result)).toMatchObject([{ name: "A", host: "h.example", username: "u", protocol: "VNC", connType: "vnc", folder: "G", notes: "nota" }]);
    const ip = csv("IP,Login\n10.0.0.1,root\n");
    expect(rowsOf(ip)).toMatchObject([{ name: "10.0.0.1", host: "10.0.0.1", username: "root", protocol: "SSH", connType: "ssh" }]);
  });

  it("solo el host es obligatorio: sin protocolo es SSH y sin nombre, el host", () => {
    expect(rowsOf(csv("host\nuno.example\ndos.example\n"))).toMatchObject([
      { name: "uno.example", connType: "ssh", port: null, username: "" },
      { name: "dos.example", connType: "ssh" },
    ]);
  });

  it("sin columna de puerto admite host:puerto", () => {
    expect(rowsOf(csv("name,host\na,h.example:2222\nb,[2001:db8::1]:22\nc,2001:db8::2\n"))).toMatchObject([
      { host: "h.example", port: 2222 }, { host: "2001:db8::1", port: 22 }, { host: "2001:db8::2", port: null },
    ]);
  });

  it("traduce los nombres de protocolo y deja desactivado el que no conoce", () => {
    const result = csv("host,type\na,SSH2\nb,sftp\nc,scp\nd,mstsc\ne,FTPES\nf,serial\n");
    expect(rowsOf(result).map((r) => [r.protocol, r.connType])).toEqual([
      ["SSH", "ssh"], ["SFTP", "ssh"], ["SCP", "ssh"], ["RDP", "rdp"], ["FTPS", "ftps"], ["serial", null],
    ]);
    expect(result.issues).toEqual([{ code: "protocol", name: "f", detail: "serial" }]);
  });

  it("anota columnas sin usar, puertos no válidos y filas sin host", () => {
    const result = csv("name,host,port,color,ID interno\nbien,h.example,22,rojo,1\nmal puerto,h2.example,99999,,2\nsin host,,22,,3\n,,,,\n");
    expect(rowsOf(result).map((r) => [r.name, r.port])).toEqual([["bien", 22], ["mal puerto", null]]);
    expect(result.issues).toEqual([
      { code: "column", name: "color", detail: "" },
      { code: "column", name: "ID interno", detail: "" },
      { code: "port", name: "mal puerto", detail: "99999" },
      { code: "no_host", name: "sin host", detail: "" },
      // Una fila que solo trae separadores no tiene ni nombre: se cita por su número.
      { code: "no_host", name: "#5", detail: "" },
    ]);
  });

  it("si dos columnas valen para el mismo campo, usa la primera con dato", () => {
    expect(rowsOf(csv("host,ip,name\n,10.0.0.9,a\nh.example,10.0.0.8,b\n")).map((r) => r.host)).toEqual(["10.0.0.9", "h.example"]);
  });

  it("lee un CSV de Excel en Windows-1252 o en UTF-16 con tabuladores", () => {
    const cp1252 = Uint8Array.from([...Buffer.from("Nombre;Servidor\n", "latin1"), ...Buffer.from("Almac\xe9n;nas.example\n", "latin1")]);
    expect(rowsOf(csv(decodeImportBytes(cp1252)))).toMatchObject([{ name: "Almacén", host: "nas.example" }]);
    const utf16 = Buffer.from("\ufeffNombre\tServidor\r\nAlmacén\tnas.example\r\n", "utf16le");
    expect(rowsOf(csv(decodeImportBytes(new Uint8Array(utf16))))).toMatchObject([{ name: "Almacén", host: "nas.example" }]);
  });

  it("un nombre con marcado llega como texto", () => {
    const result = csv('name,host\n"<img src=x onerror=alert(1)>",h.example\n');
    expect(result.tree[0].name).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("parseCsv · rechazos y topes", () => {
  it("csv_no_host si no hay cabecera o le falta la columna del host", () => {
    expect(codeOf(() => csv(""))).toBe("csv_no_host");
    expect(codeOf(() => csv("\n\n"))).toBe("csv_no_host");
    expect(codeOf(() => csv("name,port\na,22\n"))).toBe("csv_no_host");
    // Un fichero sin cabecera: la primera fila son datos, no nombres de columna.
    expect(codeOf(() => csv("web,web.example.com,22\n"))).toBe("csv_no_host");
    expect(codeOf(() => parseCsv([]))).toBe("csv_no_host");
  });

  it("falla con too_many al pasar de 20000 filas", () => {
    const body = (n) => `host\n${Array.from({ length: n }, (_, i) => `h${i}.example`).join("\n")}\n`;
    expect(flattenConnections(csv(body(MAX_IMPORT_NODES)).tree)).toHaveLength(MAX_IMPORT_NODES);
    expect(codeOf(() => csv(body(MAX_IMPORT_NODES + 1)))).toBe("too_many");
  });

  it("las carpetas también cuentan como nodos", () => {
    const body = `host,folder\n${Array.from({ length: MAX_IMPORT_NODES }, (_, i) => `h${i}.example,c`).join("\n")}\n`;
    expect(codeOf(() => csv(body))).toBe("too_many");
  });

  it("falla con too_deep si la carpeta anida más de 64 niveles", () => {
    const folder = (levels) => Array.from({ length: levels }, (_, i) => `c${i}`).join("/");
    expect(() => csv(`host,folder\nh.example,${folder(MAX_IMPORT_DEPTH)}\n`)).not.toThrow();
    expect(codeOf(() => csv(`host,folder\nh.example,${folder(MAX_IMPORT_DEPTH + 1)}\n`))).toBe("too_deep");
  });
});

describe("csvTemplate", () => {
  const template = csvTemplate();

  it("lleva BOM y CRLF, para que Excel lo abra bien", () => {
    expect(template.charCodeAt(0)).toBe(0xfeff);
    expect(template.endsWith("\r\n")).toBe(true);
    expect(template.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("se importa tal cual, sin incidencias y con una fila por tipo de conexión", () => {
    const result = csv(template, "rustty-conexiones.csv");
    expect(result.issues).toEqual([]);
    const rows = rowsOf(result);
    expect(new Set(rows.map((r) => r.connType))).toEqual(new Set(["ssh", "rdp", "ftps", "telnet", "vnc"]));
    expect(rows[0]).toMatchObject({
      folder: "Production/Web", name: "web-01", host: "web-01.example.com", port: 22, username: "deploy",
      notes: "Backups: daily, 03:00",
    });
    expect(rows.find((r) => r.connType === "rdp")).toMatchObject({ domain: "EXAMPLE", port: 3389 });
    // La plantilla no trae contraseñas de ejemplo.
    expect(result.meta.hasPasswords).toBe(false);
  });

  it("solo usa nombres y direcciones reservados para ejemplos", () => {
    for (const row of parseCsvRows(template).rows.slice(1)) {
      expect(row[1]).toMatch(/(\.example\.com|^192\.0\.2\.\d+)$/);
    }
  });
});
