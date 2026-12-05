import { describe, expect, it } from "vitest";
import { formatSyncWhen, syncFooterIcon, syncFooterView } from "./sync-footer.js";

const t = (key, params) => (params ? `${key}${JSON.stringify(params)}` : key);
// 2026-12-05 00:29 en Madrid (UTC+1).
const NOW = Date.UTC(2026, 11, 4, 23, 29);
const opts = { now: NOW, locale: "es", timeZone: "Europe/Madrid" };

describe("syncFooterIcon", () => {
  it("elige una nube por estado", () => {
    expect(syncFooterIcon("busy", true)).toBe("ci-cloud-sync");
    expect(syncFooterIcon("success", true)).toBe("ci-cloud-check");
    expect(syncFooterIcon("error", true)).toBe("ci-cloud-alert");
    expect(syncFooterIcon("offline", true)).toBe("ci-cloud-off");
    expect(syncFooterIcon("idle", true)).toBe("ci-cloud");
    expect(syncFooterIcon("loquesea", true)).toBe("ci-cloud");
  });
  it("sin sincronización, nube tachada", () => {
    expect(syncFooterIcon("success", false)).toBe("ci-cloud-off");
  });
});

describe("formatSyncWhen", () => {
  it("hoy y ayer se dicen, con hora de 24 h sin cero delante", () => {
    expect(formatSyncWhen(NOW, t, opts)).toBe('prefs_sync.footer_today{"time":"0:29"}');
    expect(formatSyncWhen(NOW - 6.5 * 3_600_000, t, opts))
      .toBe('prefs_sync.footer_yesterday{"time":"17:59"}');
  });
  it("antes de ayer, día y mes; de otro año, también el año", () => {
    expect(formatSyncWhen(Date.UTC(2026, 11, 1, 17, 2), t, opts)).toMatch(/^1 dic\.?, 18:02$/);
    expect(formatSyncWhen(Date.UTC(2025, 2, 15, 11, 30), t, opts)).toMatch(/^15 mar\.? 2025, 12:30$/);
  });
  it("el día lo marca la zona horaria, no UTC", () => {
    // 23:29 UTC del 4 ya es día 5 en Madrid: hoy.
    expect(formatSyncWhen(Date.UTC(2026, 11, 4, 23, 1), t, opts)).toContain("footer_today");
  });
  it("devuelve null con fechas vacías o corruptas", () => {
    expect(formatSyncWhen(null, t, opts)).toBeNull();
    expect(formatSyncWhen("", t, opts)).toBeNull();
    expect(formatSyncWhen("no-es-fecha", t, opts)).toBeNull();
  });
});

describe("syncFooterView", () => {
  const base = { enabled: true, backendLabel: "Google Drive", t, ...opts };
  it("al día: destino arriba y «Sincronizado · hoy, hora» debajo", () => {
    const v = syncFooterView({ ...base, state: "success", textKey: "prefs_sync.status_success", lastSyncAt: NOW });
    expect(v.title).toBe("Google Drive");
    expect(v.detail).toBe('prefs_sync.footer_synced_at{"when":"prefs_sync.footer_today{\\"time\\":\\"0:29\\"}"}');
    expect(v.icon).toBe("ci-cloud-check");
    expect(v.tooltip).toContain("prefs_sync.footer_last_tooltip");
    expect(v.error).toBe(false);
  });
  it("trabajando dice «Sincronizando…» aunque haya fecha", () => {
    const v = syncFooterView({ ...base, state: "busy", textKey: "prefs_sync.status_busy", lastSyncAt: NOW });
    expect(v.detail).toBe("prefs_sync.status_busy");
    expect(v.icon).toBe("ci-cloud-sync");
  });
  it("error y sin conexión muestran su propio texto", () => {
    const e = syncFooterView({ ...base, state: "error", textKey: "prefs_sync.status_bad_passphrase", lastSyncAt: NOW });
    expect(e.detail).toBe("prefs_sync.status_bad_passphrase");
    expect(e.error).toBe(true);
    const o = syncFooterView({ ...base, state: "offline", textKey: "prefs_sync.status_offline" });
    expect(o.detail).toBe("prefs_sync.status_offline");
    expect(o.error).toBe(false);
  });
  it("listo sin ninguna sincronización todavía", () => {
    const v = syncFooterView({ ...base, state: "idle", textKey: "prefs_sync.status_idle" });
    expect(v.detail).toBe("prefs_sync.last_never");
    expect(v.tooltip).toBe("prefs_sync.last_never");
  });
  it("desactivada: solo en este equipo", () => {
    const v = syncFooterView({ ...base, enabled: false, state: "success", textKey: "x", lastSyncAt: NOW });
    expect(v.title).toBe("prefs_sync.footer_local_only");
    expect(v.detail).toBe("prefs_sync.status_disabled");
    expect(v.icon).toBe("ci-cloud-off");
    expect(v.state).toBe("idle");
  });
});
