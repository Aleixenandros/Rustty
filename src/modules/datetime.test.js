// @ts-check
import { describe, it, expect } from "vitest";
import { formatClock, formatDashboardTime, formatTime, formatRelativeTimeShort } from "./datetime.js";

// Reloj fijo dentro de 2026 para las comparaciones de año.
const NOW = Date.parse("2026-06-15T12:00:00Z");

describe("formatTime", () => {
  it("devuelve «» para un valor falsy", () => {
    expect(formatTime(0, { now: NOW })).toBe("");
    // @ts-expect-error probando entradas defensivas
    expect(formatTime(null, { now: NOW })).toBe("");
    // @ts-expect-error probando entradas defensivas
    expect(formatTime(undefined, { now: NOW })).toBe("");
  });

  it("dentro del año en curso incluye la hora (lleva «:»)", () => {
    const secs = Date.parse("2026-03-10T09:45:00Z") / 1000;
    const out = formatTime(secs, { now: NOW, locale: "en-US" });
    // La rama de mismo año añade toLocaleTimeString → siempre lleva ':'.
    // No fijamos el texto exacto para no depender de la zona horaria del runner.
    expect(out).toMatch(/:/);
    expect(out).not.toBe("");
  });

  it("de otro año muestra solo la fecha (sin «:»)", () => {
    const secs = Date.parse("2015-03-10T09:45:00Z") / 1000;
    const out = formatTime(secs, { now: NOW, locale: "en-US" });
    // La rama de otro año es solo toLocaleDateString → nunca lleva ':'.
    expect(out).not.toMatch(/:/);
    expect(out).toContain("2015");
  });
});

describe("formatRelativeTimeShort", () => {
  // t de prueba: devuelve la clave, y le pega el número si viene param.
  const t = (key, params) => (params ? `${key}:${params.n}` : key);

  it("devuelve null para una fecha no parseable", () => {
    expect(formatRelativeTimeShort("no-es-fecha", t, { now: NOW })).toBeNull();
    expect(formatRelativeTimeShort("", t, { now: NOW })).toBeNull();
  });

  it("por debajo de un minuto es «ahora»", () => {
    const iso = new Date(NOW - 30_000).toISOString();
    expect(formatRelativeTimeShort(iso, t, { now: NOW })).toBe("time.now");
  });

  it("minutos, horas y días, con el número interpolado", () => {
    expect(formatRelativeTimeShort(new Date(NOW - 5 * 60_000).toISOString(), t, { now: NOW }))
      .toBe("time.minutes_ago:5");
    expect(formatRelativeTimeShort(new Date(NOW - 3 * 3600_000).toISOString(), t, { now: NOW }))
      .toBe("time.hours_ago:3");
    expect(formatRelativeTimeShort(new Date(NOW - 2 * 86_400_000).toISOString(), t, { now: NOW }))
      .toBe("time.days_ago:2");
  });

  it("respeta los umbrales exactos (59 min sigue en minutos, 60 pasa a horas)", () => {
    expect(formatRelativeTimeShort(new Date(NOW - 59 * 60_000).toISOString(), t, { now: NOW }))
      .toBe("time.minutes_ago:59");
    expect(formatRelativeTimeShort(new Date(NOW - 60 * 60_000).toISOString(), t, { now: NOW }))
      .toBe("time.hours_ago:1");
  });
});

describe("formatDashboardTime", () => {
  const t = (key, params) => (params ? `${key}:${params.n}` : key);

  it("traduce la ausencia de actividad y las fechas inválidas", () => {
    expect(formatDashboardTime(null, t, { now: NOW })).toBe("dashboard.no_activity");
    expect(formatDashboardTime("mal", t, { now: NOW })).toBe("dashboard.no_activity");
  });

  it("reutiliza el tiempo relativo durante la última semana", () => {
    expect(formatDashboardTime(new Date(NOW - 3 * 3600_000).toISOString(), t, { now: NOW }))
      .toBe("time.hours_ago:3");
  });

  it("usa una fecha localizada para actividad más antigua", () => {
    const value = "2025-01-02T12:00:00Z";
    expect(formatDashboardTime(value, t, { now: NOW, locale: "en-CA" }))
      .toBe(new Date(value).toLocaleDateString("en-CA"));
  });
});

describe("formatClock", () => {
  const at = Date.parse("2026-03-10T09:05:07.042Z");

  it("da HH:MM:SS de 24 h con ceros a la izquierda", () => {
    expect(formatClock(at, { utc: true })).toBe("09:05:07");
    expect(formatClock(Date.parse("2026-03-10T23:59:59.999Z"), { utc: true })).toBe("23:59:59");
    expect(formatClock(Date.parse("2026-03-10T00:00:00.000Z"), { utc: true })).toBe("00:00:00");
  });

  it("añade los milisegundos con tres cifras cuando se piden", () => {
    expect(formatClock(at, { utc: true, millis: true })).toBe("09:05:07.042");
    expect(formatClock(Date.parse("2026-03-10T09:05:07.000Z"), { utc: true, millis: true }))
      .toBe("09:05:07.000");
  });

  it("por defecto usa la hora local del equipo", () => {
    const d = new Date(at);
    const two = (n) => String(n).padStart(2, "0");
    expect(formatClock(at)).toBe(`${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`);
  });

  it("devuelve «» si el instante no es un número finito", () => {
    expect(formatClock(NaN)).toBe("");
    expect(formatClock(Infinity)).toBe("");
    // @ts-expect-error probando entradas defensivas
    expect(formatClock(null)).toBe("");
  });
});
