import { describe, expect, it } from "vitest";
import { ImportError, MAX_IMPORT_DEPTH } from "./limits.js";
import { parseXml, xmlChild, xmlChildText, xmlChildren } from "./xml-lite.js";

// Código del `ImportError` que lanza `fn`, o el propio error si es otra cosa.
const codeOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return err instanceof ImportError ? err.code : err;
  }
  return null;
};

describe("parseXml · lo que entiende", () => {
  it("elementos, atributos y texto propio de cada elemento", () => {
    const root = parseXml(`<?xml version="1.0" encoding="UTF-8"?>
<FileZilla3 version="3.66.5" platform='windows'>
  <Servers>
    <Folder expanded="1">Clientes
      <Server><Host>ftp.example.com</Host><Port>21</Port></Server>
      <Server><Host>sftp.example.com</Host></Server>
    </Folder>
    <Vacio/>
    <Otro attr="x" />
  </Servers>
</FileZilla3>`);
    expect(root.name).toBe("FileZilla3");
    expect({ ...root.attrs }).toEqual({ version: "3.66.5", platform: "windows" });
    const servers = xmlChild(root, "Servers");
    const folder = xmlChild(servers, "Folder");
    // El texto es el del propio elemento, no el de sus hijos.
    expect(folder.text.trim()).toBe("Clientes");
    expect(xmlChildren(folder, "Server").map((s) => xmlChildText(s, "Host"))).toEqual([
      "ftp.example.com", "sftp.example.com",
    ]);
    expect(xmlChildText(xmlChildren(folder, "Server")[1], "Port")).toBe("");
    expect(xmlChild(servers, "Vacio")).toMatchObject({ name: "Vacio", children: [], text: "" });
    expect(xmlChild(servers, "Otro").attrs.attr).toBe("x");
    expect(xmlChild(servers, "NoExiste")).toBeNull();
    expect(xmlChildText(null, "x")).toBe("");
  });

  it("entidades predefinidas y numéricas, en texto y en atributos", () => {
    const root = parseXml(`<a t="&quot;x&quot; &amp; &#65;&#x42;">&lt;b&gt; &amp;amp; &apos;c&apos; &#241;&#x1F980;</a>`);
    expect(root.attrs.t).toBe('"x" & AB');
    expect(root.text).toBe("<b> &amp; 'c' ñ🦀");
  });

  it("CDATA sin interpretar, comentarios ignorados y BOM inicial", () => {
    const root = parseXml(`\uFEFF<!-- antes --><a><!-- <b> no es un hijo --><![CDATA[1 < 2 && <c/> &amp;]]>fin</a><!-- después -->`);
    expect(root.children).toEqual([]);
    expect(root.text).toBe("1 < 2 && <c/> &amp;fin");
  });

  it("un > dentro de un atributo no cierra la etiqueta", () => {
    const root = parseXml(`<a cmd="x > y" other='"z"'><b/></a>`);
    expect(root.attrs.cmd).toBe("x > y");
    expect(root.attrs.other).toBe('"z"');
    expect(root.children).toHaveLength(1);
  });

  it("un atributo llamado __proto__ es un atributo más", () => {
    const root = parseXml(`<a __proto__="x" constructor="y"/>`);
    expect(root.attrs.__proto__).toBe("x");
    expect(root.attrs.constructor).toBe("y");
    expect({}.x).toBeUndefined();
    // Y un elemento sin atributos no hereda ninguno.
    expect(parseXml("<a/>").attrs.toString).toBeUndefined();
  });
});

describe("parseXml · lo que rechaza", () => {
  it("DOCTYPE y declaraciones de entidades (sin expansión posible)", () => {
    const bomb = `<?xml version="1.0"?>
<!DOCTYPE lolz [
  <!ENTITY lol "lol">
  <!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">
  <!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">
]>
<lolz>&lol3;</lolz>`;
    expect(codeOf(() => parseXml(bomb))).toBe("xml_doctype");
    expect(codeOf(() => parseXml(`<!DOCTYPE a SYSTEM "file:///etc/passwd"><a/>`))).toBe("xml_doctype");
    expect(codeOf(() => parseXml(`<a><!ENTITY x "y"></a>`))).toBe("xml_doctype");
    expect(codeOf(() => parseXml(`<a><!ELEMENT b ANY></a>`))).toBe("xml_doctype");
  });

  it("entidades sin declarar o mal escritas", () => {
    for (const bad of ["<a>&nbsp;</a>", "<a>&lol;</a>", "<a>a & b</a>", "<a>&#0;</a>", "<a>&#xD800;</a>",
      "<a>&#x110000;</a>", "<a>&#;</a>", "<a>&#x;</a>", `<a t="&desconocida;"/>`, "<a>&amp</a>"]) {
      expect(codeOf(() => parseXml(bad)), bad).toBe("xml");
    }
  });

  it("documentos mal formados", () => {
    for (const bad of ["", "   ", "texto", "<a>", "<a></b>", "</a>", "<a/><b/>", "<a/>cola", "<a", "<a b></a>",
      "<a b=c/>", `<a b="1" b="2"/>`, "<a><!-- sin cerrar</a>", "<a><![CDATA[sin cerrar</a>", "<?xml sin cerrar",
      "<a><b></a></b>", "< a/>", `<a b="<"/>`]) {
      expect(codeOf(() => parseXml(bad)), JSON.stringify(bad)).toBe("xml");
    }
  });

  it("CDATA fuera de la raíz", () => {
    expect(codeOf(() => parseXml("<![CDATA[x]]><a/>"))).toBe("xml");
  });
});

describe("parseXml · topes", () => {
  const nested = (levels) => `${"<n>".repeat(levels)}${"</n>".repeat(levels)}`;

  it("admite 64 niveles de etiquetas y rechaza el 65", () => {
    expect(() => parseXml(nested(MAX_IMPORT_DEPTH))).not.toThrow();
    const err = (() => { try { parseXml(nested(MAX_IMPORT_DEPTH + 1)); } catch (e) { return e; } return null; })();
    expect(err.code).toBe("too_deep");
    expect(err.detail).toBe(String(MAX_IMPORT_DEPTH));
    // También cuenta un elemento vacío en el nivel de más.
    expect(codeOf(() => parseXml(`${"<n>".repeat(MAX_IMPORT_DEPTH)}<hoja/>${"</n>".repeat(MAX_IMPORT_DEPTH)}`))).toBe("too_deep");
  });

  it("un anidamiento enorme falla con too_deep, no desbordando la pila", () => {
    expect(codeOf(() => parseXml(nested(200000)))).toBe("too_deep");
  });

  it("cuenta elementos y atributos contra el tope de piezas", () => {
    const flat = (n) => `<r>${"<e/>".repeat(n)}</r>`;
    expect(() => parseXml(flat(9), { maxItems: 10 })).not.toThrow();
    expect(codeOf(() => parseXml(flat(10), { maxItems: 10 }))).toBe("too_big");
    expect(codeOf(() => parseXml(`<r a="1" b="2" c="3"/>`, { maxItems: 3 }))).toBe("too_big");
    // Con el tope por defecto, un fichero hecho solo de etiquetas vacías no pasa.
    expect(codeOf(() => parseXml(flat(700000)))).toBe("too_big");
  });

  it("se puede estrechar la profundidad", () => {
    expect(codeOf(() => parseXml("<a><b><c/></b></a>", { maxDepth: 2 }))).toBe("too_deep");
  });
});
