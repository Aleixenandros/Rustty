// @ts-check
import { describe, it, expect } from "vitest";
import {
  createLineStamps,
  LINE_STAMP_INTERVAL_MS,
  LINE_STAMP_MAX_MARKS,
} from "./line-stamps.js";

/**
 * Ancla de prueba: como un `IMarker`, su línea se puede mover.
 * @param {number} line
 */
const anchor = (line) => ({ line });

describe("createLineStamps · cuándo toca marca", () => {
  it("la primera línea siempre lleva marca", () => {
    const stamps = createLineStamps();
    expect(stamps.due(0)).toBe(true);
    expect(stamps.due(1_700_000_000_000)).toBe(true);
  });

  it("dentro del intervalo no toca; al cumplirse, sí", () => {
    const stamps = createLineStamps({ intervalMs: 250 });
    stamps.add(anchor(0), 1000);
    expect(stamps.due(1000)).toBe(false);
    expect(stamps.due(1249)).toBe(false);
    expect(stamps.due(1250)).toBe(true);
    expect(stamps.due(5000)).toBe(true);
  });

  it("un reloj que retrocede no deja el terminal sin marcas", () => {
    const stamps = createLineStamps({ intervalMs: 250 });
    stamps.add(anchor(0), 10_000);
    expect(stamps.due(9_000)).toBe(true);
  });

  it("los valores por defecto son los documentados", () => {
    expect(LINE_STAMP_INTERVAL_MS).toBe(250);
    expect(LINE_STAMP_MAX_MARKS).toBe(2000);
    const stamps = createLineStamps();
    stamps.add(anchor(0), 0);
    expect(stamps.due(LINE_STAMP_INTERVAL_MS - 1)).toBe(false);
    expect(stamps.due(LINE_STAMP_INTERVAL_MS)).toBe(true);
  });
});

describe("createLineStamps · una ráfaga comparte marca", () => {
  it("mil líneas en 100 ms dejan una sola marca y todas heredan su hora", () => {
    const stamps = createLineStamps({ intervalMs: 250 });
    let made = 0;
    for (let line = 0; line < 1000; line++) {
      const now = 5000 + line / 10; // 100 ms en total
      if (!stamps.due(now)) continue;
      stamps.add(anchor(line), now);
      made++;
    }
    expect(made).toBe(1);
    expect(stamps.size).toBe(1);
    expect(stamps.at(0)?.time).toBe(5000);
    expect(stamps.at(999)?.time).toBe(5000);
  });

  it("una salida sostenida deja una marca por intervalo, no por línea", () => {
    const stamps = createLineStamps({ intervalMs: 250 });
    // 100.000 líneas repartidas en 2 s: 50 líneas por ms.
    for (let line = 0; line < 100_000; line++) {
      const now = line / 50;
      if (stamps.due(now)) stamps.add(anchor(line), now);
    }
    // t = 0, 250, 500 … 1750 → 8 marcas.
    expect(stamps.size).toBe(8);
    expect(stamps.at(12_499)?.time).toBe(0);
    expect(stamps.at(12_500)?.time).toBe(250);
    expect(stamps.at(99_999)?.time).toBe(1750);
  });
});

describe("createLineStamps · consulta por línea", () => {
  const filled = () => {
    const stamps = createLineStamps({ intervalMs: 0 });
    const anchors = [10, 20, 30, 45].map(anchor);
    anchors.forEach((a, i) => stamps.add(a, 1000 * (i + 1)));
    return { stamps, anchors };
  };

  it("da la marca propia o la más cercana por encima", () => {
    const { stamps } = filled();
    expect(stamps.at(10)?.time).toBe(1000);
    expect(stamps.at(19)?.time).toBe(1000);
    expect(stamps.at(20)?.time).toBe(2000);
    expect(stamps.at(44)?.time).toBe(3000);
    expect(stamps.at(45)?.time).toBe(4000);
    expect(stamps.at(9_999)?.time).toBe(4000);
  });

  it("una línea anterior a todas las marcas no tiene hora", () => {
    const { stamps } = filled();
    expect(stamps.at(9)).toBeNull();
    expect(stamps.at(0)).toBeNull();
    expect(createLineStamps().at(5)).toBeNull();
  });

  it("sigue a las anclas cuando el scrollback expulsa líneas", () => {
    const { stamps, anchors } = filled();
    // xterm resta lo expulsado a cada marcador vivo.
    for (const a of anchors) a.line -= 12;
    // La primera (10 → -2) ha salido del buffer: xterm la retira y avisa.
    anchors[0].line = -1;
    expect(stamps.remove(anchors[0])?.time).toBe(1000);
    expect(stamps.size).toBe(3);
    expect(stamps.at(7)).toBeNull();
    expect(stamps.at(8)?.time).toBe(2000);
    expect(stamps.at(18)?.time).toBe(3000);
    expect(stamps.at(33)?.time).toBe(4000);
  });

  it("no da por buena un ancla ya retirada aunque nadie haya avisado", () => {
    const { stamps, anchors } = filled();
    anchors[0].line = -1;
    expect(stamps.at(5)).toBeNull();
  });

  it("devuelve las marcas propias de un tramo de líneas", () => {
    const { stamps } = filled();
    expect(stamps.between(0, 9)).toEqual([]);
    expect(stamps.between(10, 10).map((s) => s.time)).toEqual([1000]);
    expect(stamps.between(11, 44).map((s) => s.time)).toEqual([2000, 3000]);
    expect(stamps.between(0, 1000).map((s) => s.time)).toEqual([1000, 2000, 3000, 4000]);
    expect(stamps.between(46, 1000)).toEqual([]);
  });

  it("encuentra la hora entre miles de marcas sin recorrerlas todas", () => {
    const stamps = createLineStamps({ intervalMs: 0, maxMarks: 5000 });
    let reads = 0;
    for (let i = 0; i < 5000; i++) {
      const line = i * 3;
      stamps.add({ get line() { reads++; return line; } }, i);
    }
    reads = 0;
    expect(stamps.at(7_501)?.time).toBe(2500);
    // log2(5000) ≈ 12,3: la búsqueda binaria lee una docena de anclas.
    expect(reads).toBeLessThanOrEqual(16);
  });
});

describe("createLineStamps · tope de marcas", () => {
  it("al superarlo descarta las más antiguas y las devuelve", () => {
    const stamps = createLineStamps({ intervalMs: 0, maxMarks: 3 });
    const a = [0, 1, 2, 3, 4].map(anchor);
    expect(stamps.add(a[0], 10)).toEqual([]);
    expect(stamps.add(a[1], 20)).toEqual([]);
    expect(stamps.add(a[2], 30)).toEqual([]);
    expect(stamps.add(a[3], 40)).toEqual([{ time: 10, anchor: a[0] }]);
    expect(stamps.add(a[4], 50)).toEqual([{ time: 20, anchor: a[1] }]);
    expect(stamps.size).toBe(3);
    // Las líneas de las marcas descartadas se quedan sin hora.
    expect(stamps.at(1)).toBeNull();
    expect(stamps.at(2)?.time).toBe(30);
  });

  it("nunca pasa del tope por mucha salida que llegue", () => {
    const stamps = createLineStamps({ intervalMs: 0, maxMarks: 50 });
    for (let i = 0; i < 10_000; i++) stamps.add(anchor(i), i);
    expect(stamps.size).toBe(50);
    expect(stamps.first()?.time).toBe(9_950);
  });
});

describe("createLineStamps · la marca de la que se hereda ya no está", () => {
  const filled = () => {
    const stamps = createLineStamps({ intervalMs: 0 });
    const anchors = [10, 20, 30].map(anchor);
    anchors.forEach((a, i) => stamps.add(a, 1000 * (i + 1)));
    return { stamps, anchors };
  };

  it("timeAt da la hora propia o la heredada, como at", () => {
    const { stamps } = filled();
    expect(stamps.timeAt(9)).toBeNull();
    expect(stamps.timeAt(10)).toBe(1000);
    expect(stamps.timeAt(25)).toBe(2000);
    expect(stamps.timeAt(9_999)).toBe(3000);
    expect(stamps.timeAt(-1)).toBeNull();
    expect(stamps.timeAt(Number.NaN)).toBeNull();
  });

  it("si la más antigua sale por arriba, lo que queda encima de la siguiente hereda su hora", () => {
    const { stamps, anchors } = filled();
    // El scrollback expulsa 15 líneas: la primera marca (línea 10) se va.
    for (const a of anchors) a.line -= 15;
    anchors[0].line = -1;
    stamps.remove(anchors[0], true);
    // Líneas 0–4: se escribieron después de la marca expulsada.
    expect(stamps.timeAt(0)).toBe(1000);
    expect(stamps.timeAt(4)).toBe(1000);
    expect(stamps.timeAt(5)).toBe(2000);
    // `at` sigue hablando solo de marcas vivas.
    expect(stamps.at(0)).toBeNull();
  });

  it("vale la última expulsada, también cuando ya no queda ninguna marca", () => {
    const { stamps, anchors } = filled();
    for (const a of anchors) {
      a.line = -1;
      stamps.remove(a, true);
    }
    expect(stamps.size).toBe(0);
    expect(stamps.timeAt(0)).toBe(3000);
    expect(stamps.timeAt(500)).toBe(3000);
  });

  it("una marca borrada en pantalla no deja su hora a lo de encima", () => {
    const { stamps, anchors } = filled();
    anchors[0].line = -1;
    stamps.remove(anchors[0]);
    expect(stamps.timeAt(0)).toBeNull();
    expect(stamps.timeAt(15)).toBeNull();
    expect(stamps.timeAt(20)).toBe(2000);
  });

  it("solo cuenta la más antigua: una del medio que desaparece no mueve nada", () => {
    const { stamps, anchors } = filled();
    anchors[1].line = -1;
    stamps.remove(anchors[1], true);
    expect(stamps.timeAt(5)).toBeNull();
    // Sus líneas heredan ahora de la marca anterior.
    expect(stamps.timeAt(25)).toBe(1000);
  });

  it("descartar marcas por el tope deja sin hora lo que marcaban", () => {
    const stamps = createLineStamps({ intervalMs: 0, maxMarks: 2 });
    const a = [0, 10, 20, 30].map(anchor);
    stamps.add(a[0], 100);
    stamps.add(a[1], 200);
    // La primera sale por arriba: hay hora heredada…
    for (const x of a) x.line -= 5;
    a[0].line = -1;
    stamps.remove(a[0], true);
    expect(stamps.timeAt(0)).toBe(100);
    // …hasta que el tope descarta una marca cuya línea sigue en el buffer.
    stamps.add(a[2], 300);
    stamps.add(a[3], 400);
    expect(stamps.size).toBe(2);
    expect(stamps.timeAt(0)).toBeNull();
    expect(stamps.timeAt(14)).toBeNull();
    expect(stamps.timeAt(15)).toBe(300);
  });

  it("clear olvida también la hora heredada", () => {
    const { stamps, anchors } = filled();
    anchors[0].line = -1;
    stamps.remove(anchors[0], true);
    stamps.clear();
    expect(stamps.timeAt(0)).toBeNull();
  });
});

describe("createLineStamps · líneas reescritas", () => {
  it("una marca nueva sustituye a las de su línea y las de debajo", () => {
    const stamps = createLineStamps({ intervalMs: 0 });
    const a = [5, 6, 7].map(anchor);
    a.forEach((x, i) => stamps.add(x, 100 * (i + 1)));
    // El cursor sube a la línea 6 y se repinta desde ahí.
    const again = anchor(6);
    const dropped = stamps.add(again, 900);
    expect(dropped.map((s) => s.anchor)).toEqual([a[2], a[1]]);
    expect(stamps.size).toBe(2);
    expect(stamps.at(5)?.time).toBe(100);
    expect(stamps.at(6)?.time).toBe(900);
    expect(stamps.at(7)?.time).toBe(900);
  });
});

describe("createLineStamps · baja de anclas y vaciado", () => {
  it("remove ignora un ancla que no conoce", () => {
    const stamps = createLineStamps({ intervalMs: 0 });
    stamps.add(anchor(1), 1);
    expect(stamps.remove(anchor(1))).toBeNull();
    expect(stamps.size).toBe(1);
  });

  it("clear devuelve todas las marcas y deja el registro como nuevo", () => {
    const stamps = createLineStamps({ intervalMs: 250 });
    const a = anchor(3);
    stamps.add(a, 1000);
    expect(stamps.clear()).toEqual([{ time: 1000, anchor: a }]);
    expect(stamps.size).toBe(0);
    expect(stamps.first()).toBeNull();
    expect(stamps.at(3)).toBeNull();
    // Tras vaciar, la siguiente línea vuelve a llevar marca aunque no haya pasado el intervalo.
    expect(stamps.due(1001)).toBe(true);
  });
});
