import { describe, expect, it } from "vitest";
import { iterIni, iterLines } from "./ini.js";

describe("iterLines", () => {
  it("admite los tres finales de línea y no pierde la última", () => {
    expect([...iterLines("a\r\nb\nc\rd")]).toEqual(["a", "b", "c", "d"]);
    expect([...iterLines("a\n\nb\n")]).toEqual(["a", "", "b", ""]);
    expect([...iterLines("")]).toEqual([""]);
  });

  it("es perezoso: no trocea el fichero entero para dar la primera línea", () => {
    const lines = iterLines("primera\n".repeat(200000));
    expect(lines.next().value).toBe("primera");
  });
});

describe("iterIni", () => {
  it("emite secciones y claves, y salta comentarios y líneas sin =", () => {
    const text = [
      "; comentario",
      "# otro",
      "suelta=1",
      "[Sessions\\Mi%20Servidor]",
      "HostName=example.com",
      "  Note = a=b=c  ",
      "sin igual",
      "=sin clave",
      "",
      "[ remmina ]",
      "vacía=",
    ].join("\r\n");
    expect([...iterIni(text)]).toEqual([
      { key: "suelta", value: "1" },
      { section: "Sessions\\Mi%20Servidor" },
      { key: "HostName", value: "example.com" },
      { key: "Note", value: "a=b=c" },
      { section: "remmina" },
      { key: "vacía", value: "" },
    ]);
  });

  it("conserva el valor de una sesión de MobaXterm, que empieza por #", () => {
    const [event] = [...iterIni("web=#109#0%10.0.0.1%22%root%#MobaFont#0# #-1")];
    expect(event).toEqual({ key: "web", value: "#109#0%10.0.0.1%22%root%#MobaFont#0# #-1" });
  });
});
