// @ts-check
// Contra un xterm de verdad (sin DOM: el núcleo corre igual en Node): lo que
// se comprueba aquí son supuestos sobre xterm —qué línea cierra un salto, qué
// pasa con los marcadores al podar, al borrar y al reiniciar— que un doble de
// pruebas daría por buenos sin serlo.
import { describe, it, expect } from "vitest";
import { Terminal } from "@xterm/xterm";
import { attachLineStamps } from "./line-stamps-view.js";

/**
 * Terminal de prueba con reloj a mano.
 * @param {{ cols?: number, rows?: number, scrollback?: number, intervalMs?: number, maxMarks?: number }} [opts]
 */
function setup({ cols = 20, rows = 5, scrollback = 50, intervalMs = 250, maxMarks = undefined } = {}) {
  const terminal = new Terminal({ cols, rows, scrollback, allowProposedApi: true });
  const clock = { t: 1_000_000 };
  const stamps = attachLineStamps(terminal, { now: () => clock.t, intervalMs, maxMarks });
  /** @param {string} data */
  const write = (data) => new Promise((resolve) => terminal.write(data, () => resolve(undefined)));
  /**
   * Texto de una línea del buffer normal.
   * @param {number} line
   */
  const text = (line) => terminal.buffer.normal.getLine(line)?.translateToString(true);
  return { terminal, clock, stamps, write, text };
}

describe("attachLineStamps · apagado", () => {
  it("no registra nada: ni marcadores ni horas", async () => {
    const { terminal, stamps, write } = setup();
    await write("uno\r\ndos\r\ntres\r\n");
    expect(stamps.enabled).toBe(false);
    expect(terminal.markers.length).toBe(0);
    expect(stamps.stats()).toEqual({ marks: 0, shown: 0 });
    expect(stamps.timeAt(0)).toBeNull();
  });

  it("al apagar retira marcadores y etiquetas y deja de fechar", async () => {
    const { terminal, clock, stamps, write } = setup({ rows: 10 });
    stamps.setEnabled(true);
    await write("uno\r\n");
    clock.t += 1000;
    await write("dos\r\n");
    stamps.refresh();
    expect(stamps.stats()).toEqual({ marks: 2, shown: 2 });
    expect(terminal.markers.length).toBe(2);

    stamps.setEnabled(false);
    expect(stamps.stats()).toEqual({ marks: 0, shown: 0 });
    expect(terminal.markers.length).toBe(0);
    expect(stamps.timeAt(0)).toBeNull();

    clock.t += 1000;
    await write("tres\r\n");
    expect(terminal.markers.length).toBe(0);
  });
});

describe("attachLineStamps · qué línea se fecha", () => {
  it("la que el salto de línea acaba de cerrar, con la hora del salto", async () => {
    const { clock, stamps, write, text } = setup();
    stamps.setEnabled(true);
    await write("$ make\r\n");
    expect(text(0)).toBe("$ make");
    expect(stamps.timeAt(0)).toBe(1_000_000);

    // Diez segundos de compilación y aparece el error: lleva SU hora.
    clock.t += 10_000;
    await write("error: falta ;\r\n");
    expect(text(1)).toBe("error: falta ;");
    expect(stamps.timeAt(1)).toBe(1_010_000);
    expect(stamps.timeAt(0)).toBe(1_000_000);
  });

  it("la línea que aún se está escribiendo hereda la anterior", async () => {
    const { clock, stamps, write } = setup();
    stamps.setEnabled(true);
    await write("listo\r\n");
    clock.t += 5000;
    await write("$ ");
    expect(stamps.stats().marks).toBe(1);
    expect(stamps.timeAt(1)).toBe(1_000_000);
  });

  it("las líneas de una ráfaga comparten la marca de la primera", async () => {
    const { clock, stamps, write } = setup({ rows: 10 });
    stamps.setEnabled(true);
    await write("a\r\nb\r\nc\r\n");
    clock.t += 249;
    await write("d\r\n");
    expect(stamps.stats().marks).toBe(1);
    for (const line of [0, 1, 2, 3]) expect(stamps.timeAt(line)).toBe(1_000_000);

    clock.t += 1;
    await write("e\r\n");
    expect(stamps.stats().marks).toBe(2);
    expect(stamps.timeAt(3)).toBe(1_000_000);
    expect(stamps.timeAt(4)).toBe(1_000_250);
  });

  it("una línea partida por el ancho se fecha en su primera fila", async () => {
    const { terminal, clock, stamps, write, text } = setup({ cols: 10, rows: 6 });
    stamps.setEnabled(true);
    await write("corta\r\n");
    clock.t += 1000;
    await write("0123456789ABCDEFGHIJ0123\r\n");
    expect(text(1)).toBe("0123456789");
    expect(terminal.buffer.normal.getLine(3)?.isWrapped).toBe(true);
    expect(terminal.markers.map((m) => m.line)).toEqual([0, 1]);
    for (const line of [1, 2, 3]) expect(stamps.timeAt(line)).toBe(1_001_000);

    // Al ensanchar, las tres filas vuelven a ser una y la marca sigue en ella.
    terminal.resize(30, 6);
    expect(text(1)).toBe("0123456789ABCDEFGHIJ0123");
    expect(stamps.stats().marks).toBe(2);
    expect(stamps.timeAt(1)).toBe(1_001_000);
    expect(stamps.timeAt(0)).toBe(1_000_000);
  });

  it("en la pantalla alternativa no se fecha nada, y al volver sigue", async () => {
    const { terminal, clock, stamps, write } = setup();
    stamps.setEnabled(true);
    await write("antes\r\n");
    await write("\x1b[?1049h");
    clock.t += 1000;
    await write("vim\r\nvim\r\nvim\r\n");
    expect(terminal.buffer.active.type).toBe("alternate");
    expect(stamps.stats().marks).toBe(1);

    await write("\x1b[?1049l");
    clock.t += 1000;
    await write("despues\r\n");
    expect(stamps.stats().marks).toBe(2);
    expect(stamps.timeAt(1)).toBe(1_002_000);
  });

  it("encendidas con vim abierto, no fechan hasta salir de él", async () => {
    const { clock, stamps, write } = setup();
    await write("antes\r\n\x1b[?1049h");
    stamps.setEnabled(true);
    await write("vim\r\n");
    expect(stamps.stats().marks).toBe(0);
    await write("\x1b[?1049l");
    clock.t += 1000;
    await write("despues\r\n");
    expect(stamps.stats().marks).toBe(1);
  });
});

describe("attachLineStamps · el scrollback manda", () => {
  it("las marcas siguen a sus líneas y se van cuando salen del buffer", async () => {
    const { terminal, clock, stamps, write, text } = setup({ rows: 5, scrollback: 10 });
    stamps.setEnabled(true);
    for (let i = 0; i < 12; i++) {
      await write(`linea ${i}\r\n`);
      clock.t += 1000;
    }
    // 15 filas de buffer: aún caben todas.
    expect(stamps.stats().marks).toBe(12);
    expect(text(11)).toBe("linea 11");
    expect(stamps.timeAt(11)).toBe(1_011_000);

    // Ocho líneas más en una ráfaga (20 escritas + la del cursor en un buffer
    // de 15 filas): el buffer expulsa las seis más antiguas.
    await write(Array.from({ length: 8 }, (_, i) => `rafaga ${i}\r\n`).join(""));
    expect(text(0)).toBe("linea 6");
    expect(stamps.timeAt(0)).toBe(1_006_000);
    expect(text(5)).toBe("linea 11");
    expect(stamps.timeAt(5)).toBe(1_011_000);
    // Toda la ráfaga comparte una marca: la de su primera línea.
    expect(text(6)).toBe("rafaga 0");
    expect(stamps.timeAt(13)).toBe(1_012_000);
    // 6 marcas antiguas vivas + la de la ráfaga.
    expect(stamps.stats().marks).toBe(7);
    expect(terminal.markers.length).toBe(7);
  });

  it("una salida masiva deja unas pocas marcas, no una por línea", async () => {
    const { terminal, clock, stamps, write } = setup({ cols: 40, rows: 10, scrollback: 1000 });
    stamps.setEnabled(true);
    // 20.000 líneas en 1 s de reloj, en bloques como los del drenaje.
    for (let block = 0; block < 20; block++) {
      await write(Array.from({ length: 1000 }, (_, i) => `linea ${block * 1000 + i}\r\n`).join(""));
      clock.t += 50;
    }
    expect(stamps.stats().marks).toBeLessThanOrEqual(4);
    expect(terminal.markers.length).toBe(stamps.stats().marks);
  });

  it("respeta el tope de marcas descartando las más antiguas", async () => {
    const { terminal, clock, stamps, write } = setup({ rows: 5, scrollback: 500, maxMarks: 10 });
    stamps.setEnabled(true);
    for (let i = 0; i < 40; i++) {
      await write(`l${i}\r\n`);
      clock.t += 1000;
    }
    expect(stamps.stats().marks).toBe(10);
    expect(terminal.markers.length).toBe(10);
    expect(stamps.timeAt(29)).toBeNull();
    expect(stamps.timeAt(30)).toBe(1_030_000);
    expect(stamps.timeAt(39)).toBe(1_039_000);
  });
});

describe("attachLineStamps · herencia cuando la marca ya salió del buffer", () => {
  it("tras una salida masiva, las líneas heredan la hora de la marca expulsada", async () => {
    const { terminal, clock, stamps, write, text } = setup({ cols: 40, rows: 10, scrollback: 100 });
    stamps.setEnabled(true);
    // 5.000 líneas de golpe: una sola marca, en la primera, que el scrollback
    // (100 líneas) expulsa enseguida.
    await write(Array.from({ length: 5000 }, (_, i) => `linea ${i}\r\n`).join(""));
    expect(stamps.stats().marks).toBe(0);
    expect(terminal.markers.length).toBe(0);
    const last = terminal.buffer.normal.length - 2;
    expect(text(last)).toBe("linea 4999");
    expect(stamps.timeAt(0)).toBe(1_000_000);
    expect(stamps.timeAt(last)).toBe(1_000_000);

    // La siguiente línea ya lleva su marca; lo de encima conserva la heredada.
    clock.t += 1000;
    await write("fin\r\n");
    const end = terminal.buffer.normal.length - 2;
    expect(text(end)).toBe("fin");
    expect(stamps.timeAt(end)).toBe(1_001_000);
    expect(stamps.timeAt(end - 1)).toBe(1_000_000);
  });

  it("si salen varias marcas a la vez, vale la más reciente", async () => {
    const { clock, stamps, write, text } = setup({ rows: 5, scrollback: 50 });
    stamps.setEnabled(true);
    await write("a\r\n");
    clock.t += 1000;
    await write("b\r\n");
    clock.t += 1000;
    // «c» y quince líneas más sin que pase el tiempo: comparten la marca de «c».
    await write(`c\r\n${Array.from({ length: 15 }, (_, i) => `r${i}\r\n`).join("")}`);
    expect(stamps.stats().marks).toBe(3);

    // Vaciar el scrollback (ED 3) expulsa las tres de una vez.
    await write("\x1b[3J");
    expect(stamps.stats().marks).toBe(0);
    expect(text(0)).toBe("r11");
    expect(stamps.timeAt(0)).toBe(1_002_000);
  });

  it("una marca borrada en pantalla no da su hora a lo que había antes", async () => {
    const { clock, stamps, write, text } = setup({ rows: 5, scrollback: 50 });
    // Con las marcas apagadas: estas líneas no tienen hora.
    await write(Array.from({ length: 12 }, (_, i) => `vieja ${i}\r\n`).join(""));
    stamps.setEnabled(true);
    await write("nueva\r\n");
    expect(stamps.stats().marks).toBe(1);
    expect(stamps.timeAt(0)).toBeNull();

    // Ctrl+L: borra la pantalla, no el scrollback.
    clock.t += 1000;
    await write("\x1b[H\x1b[2J");
    expect(stamps.stats().marks).toBe(0);
    expect(text(0)).toBe("vieja 0");
    expect(stamps.timeAt(0)).toBeNull();
    expect(stamps.timeAt(5)).toBeNull();
  });

  it("al apagar y volver a encender no queda hora heredada", async () => {
    const { stamps, write } = setup({ cols: 40, rows: 10, scrollback: 100 });
    stamps.setEnabled(true);
    await write(Array.from({ length: 500 }, (_, i) => `linea ${i}\r\n`).join(""));
    expect(stamps.timeAt(0)).toBe(1_000_000);
    stamps.setEnabled(false);
    stamps.setEnabled(true);
    expect(stamps.timeAt(0)).toBeNull();
  });
});

describe("attachLineStamps · borrados y reinicios", () => {
  it("al borrar la pantalla, xterm retira sus marcas y el registro lo sigue", async () => {
    const { clock, stamps, write } = setup({ rows: 5, scrollback: 50 });
    stamps.setEnabled(true);
    for (let i = 0; i < 3; i++) {
      await write(`l${i}\r\n`);
      clock.t += 1000;
    }
    expect(stamps.stats().marks).toBe(3);
    // `clear`: cursor arriba y borrar la pantalla.
    await write("\x1b[H\x1b[2J");
    expect(stamps.stats().marks).toBe(0);
    await write("nueva\r\n");
    expect(stamps.timeAt(0)).toBe(1_003_000);
  });

  it("tras un reinicio del terminal no quedan marcas huérfanas", async () => {
    const { terminal, clock, stamps, write, text } = setup({ rows: 5, scrollback: 50 });
    stamps.setEnabled(true);
    for (let i = 0; i < 8; i++) {
      await write(`vieja ${i}\r\n`);
      clock.t += 1000;
    }
    expect(stamps.stats().marks).toBe(8);

    await write("\x1bc");
    expect(stamps.stats()).toEqual({ marks: 0, shown: 0 });
    expect(stamps.timeAt(3)).toBeNull();

    await write("nueva\r\n");
    expect(text(0)).toBe("nueva");
    expect(stamps.stats().marks).toBe(1);
    expect(stamps.timeAt(0)).toBe(1_008_000);
    expect(terminal.markers.length).toBe(1);
  });

  it("una zona que se repinta se queda con la hora del último repintado", async () => {
    const { clock, stamps, write } = setup({ rows: 8, scrollback: 50 });
    stamps.setEnabled(true);
    await write("paso 1\r\n");
    clock.t += 1000;
    await write("paso 2\r\n");
    clock.t += 1000;
    // Sube dos líneas y las vuelve a escribir.
    await write("\x1b[2Apaso 1 ok\r\npaso 2 ok\r\n");
    expect(stamps.stats().marks).toBe(1);
    expect(stamps.timeAt(0)).toBe(1_002_000);
    expect(stamps.timeAt(1)).toBe(1_002_000);
  });
});

describe("attachLineStamps · etiquetas solo a la vista", () => {
  it("crea etiqueta para las marcas visibles y la suelta al salir de la vista", async () => {
    const { terminal, clock, stamps, write } = setup({ rows: 5, scrollback: 100 });
    stamps.setEnabled(true);
    for (let i = 0; i < 30; i++) {
      await write(`l${i}\r\n`);
      clock.t += 1000;
    }
    stamps.refresh();
    // 30 marcas vivas; a la vista, las 4 filas con texto de las 5 del terminal.
    expect(stamps.stats()).toEqual({ marks: 30, shown: 4 });

    terminal.scrollToTop();
    stamps.refresh();
    expect(stamps.stats()).toEqual({ marks: 30, shown: 5 });

    terminal.scrollToBottom();
    stamps.refresh();
    expect(stamps.stats()).toEqual({ marks: 30, shown: 4 });
  });

  it("no crea etiquetas en la pantalla alternativa", async () => {
    const { clock, stamps, write } = setup({ rows: 5 });
    stamps.setEnabled(true);
    await write("a\r\n");
    clock.t += 1000;
    await write("b\r\n\x1b[?1049h");
    stamps.refresh();
    expect(stamps.stats()).toEqual({ marks: 2, shown: 0 });
  });
});
