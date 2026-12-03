import { describe, expect, it } from "vitest";
import { IMPORT_SOURCES, IMPORT_SOURCE_GROUPS, importSource, sourceFilters, sourceOptionLabel } from "./sources.js";
import { ImportError } from "./limits.js";

describe("tabla de orígenes", () => {
  it("cada origen tiene id único, grupo conocido y los campos que usa el asistente", () => {
    const ids = IMPORT_SOURCES.map((source) => source.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(["mremoteng", "asbru", "mobaxterm", "remmina", "rdcman", "putty", "kitty", "winscp", "filezilla", "csv"]);
    for (const source of IMPORT_SOURCES) {
      expect(source.id).toMatch(/^[a-z]+$/);
      expect(source.label).toBeTruthy();
      expect(source.hint).toBeTruthy();
      expect(IMPORT_SOURCE_GROUPS).toContain(source.group);
      expect(Array.isArray(source.extensions)).toBe(true);
      for (const ext of source.extensions) expect(ext).toMatch(/^[a-z0-9]+$/);
      expect(typeof source.multiple).toBe("boolean");
    }
  });

  it("todos los grupos tienen algún origen", () => {
    for (const group of IMPORT_SOURCE_GROUPS) {
      expect(IMPORT_SOURCES.some((source) => source.group === group)).toBe(true);
    }
  });

  it("solo mRemoteNG y Ásbrú se leen fuera de los módulos puros", () => {
    expect(IMPORT_SOURCES.filter((source) => !source.parse).map((source) => source.id)).toEqual(["mremoteng", "asbru"]);
  });

  it("la tabla no se puede alterar desde fuera", () => {
    expect(Object.isFrozen(IMPORT_SOURCES)).toBe(true);
    expect(IMPORT_SOURCES.every((source) => Object.isFrozen(source))).toBe(true);
  });

  it("importSource devuelve el origen pedido, o el primero si no existe", () => {
    expect(importSource("winscp").label).toBe("WinSCP");
    expect(importSource("no-existe").id).toBe("mremoteng");
    expect(importSource(undefined).id).toBe("mremoteng");
    expect(importSource("__proto__").id).toBe("mremoteng");
  });

  it("los filtros del diálogo salen de las extensiones; sin extensiones no hay filtro", () => {
    expect(sourceFilters(importSource("putty"))).toEqual([{ name: "PuTTY / KiTTY", extensions: ["reg"] }]);
    expect(sourceFilters(importSource("mobaxterm"))).toEqual([{ name: "MobaXterm", extensions: ["mxtsessions", "ini"] }]);
    expect(sourceFilters(importSource("kitty"))).toEqual([]);
    // Es una copia: tocarla no cambia la tabla.
    sourceFilters(importSource("csv"))[0].extensions.push("exe");
    expect(importSource("csv").extensions).toEqual(["csv", "tsv", "txt"]);
  });

  it("la opción del desplegable dice el programa y el fichero que espera", () => {
    expect(sourceOptionLabel(importSource("filezilla"))).toBe("FileZilla (sitemanager.xml)");
    expect(sourceOptionLabel(importSource("remmina"))).toBe("Remmina (.remmina)");
  });
});

describe("cada parser de la tabla", () => {
  const parsers = IMPORT_SOURCES.filter((source) => source.parse);

  it("rechaza con un código propio un fichero que no es el suyo", () => {
    const stray = [{ name: "notas.txt", text: "esto no es una exportación de nada\nsolo texto\n" }];
    for (const source of parsers) {
      let error = null;
      try {
        source.parse?.(stray);
      } catch (err) {
        error = err;
      }
      expect(error, source.id).toBeInstanceOf(ImportError);
      expect(/** @type {ImportError} */ (error).code, source.id).toMatch(/^(not_[a-z]+|xml|csv_no_host)$/);
    }
  });

  it("no revienta sin ficheros: falla con su código", () => {
    for (const source of parsers) {
      expect(() => source.parse?.([]), source.id).toThrow(ImportError);
    }
  });

  it("un tipo de sesión llamado como algo heredado de Object es un protocolo desconocido", () => {
    // MobaXterm y RDCMan no entran: el tipo de uno es un número y el otro solo trae RDP.
    const hostile = {
      remmina: (word) => `[remmina]\nname=mala\nserver=h.example.com\nprotocol=${word}\n`,
      putty: (word) => `Windows Registry Editor Version 5.00\r\n\r\n[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\mala]\r\n"HostName"="h.example.com"\r\n"Protocol"="${word}"\r\n`,
      kitty: (word) => `HostName\\h.example.com\\\nProtocol\\${word}\\\n`,
      winscp: (word) => `[Sessions\\mala]\nHostName=h.example.com\nFSProtocol=${word}\n`,
      filezilla: (word) => `<FileZilla3><Servers><Server><Host>h.example.com</Host><Protocol>${word}</Protocol><Name>mala</Name></Server></Servers></FileZilla3>`,
      csv: (word) => `name,host,type\nmala,h.example.com,${word}\n`,
    };
    for (const source of parsers) {
      const build = hostile[/** @type {keyof typeof hostile} */ (source.id)];
      if (!build) continue;
      for (const word of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
        const result = source.parse?.([{ name: "mala", text: build(word) }]);
        const tag = `${source.id} ${word}`;
        expect(result?.tree, tag).toHaveLength(1);
        expect(result?.tree[0].connType, tag).toBeNull();
        expect(typeof result?.tree[0].protocol, tag).toBe("string");
        expect(result?.tree[0].protocol, tag).not.toMatch(/function|object/i);
        expect(Object.keys(result?.meta.protocolMap ?? { x: 1 }), tag).toEqual([]);
        expect(result?.issues.map((item) => item.code), tag).toContain("protocol");
      }
    }
  });

  it("devuelve la misma forma: meta, árbol e incidencias", () => {
    const samples = {
      mobaxterm: "[Bookmarks]\nSubRep=\nImgNum=42\nweb=#109#0%web.example.com%22%deploy%%-1%-1%%%22%%0%0%0%%%-1%0%0%0%%1080%%0%0%1#MobaFont%10%0%0%0%15%236,236,236%30,30,30%180,180,192%0%-1%0%%xterm%-1%-1%_Std_Colors_0_%80%24%0%1%-1%<none>%%0#0# #-1\n",
      remmina: "[remmina]\nname=web\nserver=web.example.com\nprotocol=SSH\nusername=deploy\n",
      rdcman: '<?xml version="1.0" encoding="utf-8"?><RDCMan programVersion="2.7" schemaVersion="3"><file><properties><name>lab</name></properties><server><properties><name>win.example.com</name></properties></server></file></RDCMan>',
      putty: 'Windows Registry Editor Version 5.00\r\n\r\n[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\web]\r\n"HostName"="web.example.com"\r\n"PortNumber"=dword:00000016\r\n"Protocol"="ssh"\r\n',
      kitty: "HostName\\web.example.com\\\nPortNumber\\22\\\nProtocol\\ssh\\\n",
      winscp: "[Sessions\\web]\nHostName=web.example.com\nUserName=deploy\n",
      filezilla: '<?xml version="1.0" encoding="UTF-8"?><FileZilla3><Servers><Server><Host>ftp.example.com</Host><Port>21</Port><Protocol>0</Protocol><Name>ftp</Name></Server></Servers></FileZilla3>',
      csv: "name,host\nweb,web.example.com\n",
    };
    for (const source of parsers) {
      const text = samples[/** @type {keyof typeof samples} */ (source.id)];
      expect(text, source.id).toBeTruthy();
      const result = source.parse?.([{ name: source.id === "kitty" ? "web" : `muestra.${source.extensions[0] ?? ""}`, text }]);
      expect(result, source.id).toBeTruthy();
      if (!result) continue;
      expect(Object.keys(result).sort(), source.id).toEqual(["issues", "meta", "tree"]);
      expect(result.meta.needsMasterPassword, source.id).toBe(false);
      expect(result.tree, source.id).toHaveLength(1);
      expect(result.tree[0], source.id).toMatchObject({ type: "Connection", host: expect.stringMatching(/\.example\.com$/) });
      expect(result.tree[0].connType, source.id).toMatch(/^(ssh|rdp|ftp)$/);
    }
  });
});
