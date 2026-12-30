// Centro de actividad: recuentos por filtro, filtro transversal de errores,
// entradas «nuevas», distintivo de errores sin ver en el rail, y copiar una
// entrada o exportar las que se ven. De paso, dos
// pulidos de la misma tanda: la pista del atajo de búsqueda del inicio sale
// del atajo vigente y las flechas de los submenús son iconos, no un glifo.
//
// El historial se siembra en el almacenamiento y se recarga: así no depende de
// provocar errores de verdad. Al final se devuelve lo que había.
import { sleep } from "./webdriver.mjs";

const shotDir = process.env.E2E_SHOT_DIR || "";
/** Captura opcional (`E2E_SHOT_DIR`): para mirar el resultado, no solo medirlo. */
const snap = async (app, name) => { if (shotDir) await app.screenshot(`${shotDir}/${name}.png`); };

const HISTORY_KEY = "rustty-activity-history-v1";
const SEEN_KEY = "rustty-activity-seen-at-v1";

export async function checkActivityCenter(app, check) {
  const settle = () => sleep(250);
  const reload = async () => {
    await app.exec("setTimeout(() => location.reload(), 50); return true;");
    await sleep(2000);
    await app.waitForApp();
    await sleep(600);
  };
  const original = await app.exec(`
    return { history: localStorage.getItem(arguments[0]), seen: localStorage.getItem(arguments[1]) };
  `, [HISTORY_KEY, SEEN_KEY]);

  const now = Date.now();
  const at = (minutesAgo) => new Date(now - minutesAgo * 60_000).toISOString();
  const item = (id, kind, status, minutesAgo) => ({
    id, kind, status, title: `e2e ${id}`, detail: "", actionLabel: "", timestamp: at(minutesAgo),
  });
  // El historial se guarda con un retardo de 250 ms: se deja vaciar antes de
  // sembrar, y se recarga en el mismo paso para que nada lo pise.
  await sleep(600);
  await app.exec(`
    localStorage.setItem(arguments[0], JSON.stringify(arguments[2]));
    localStorage.setItem(arguments[1], arguments[3]);
    location.reload();
    return true;
  `, [HISTORY_KEY, SEEN_KEY, [
    item("act-err-conn", "connection", "error", 1),
    item("act-err-sftp", "sftp", "error", 2),
    item("act-ok-conn", "connection", "success", 3),
    item("act-err-viejo", "sync", "error", 60 * 48),
  ], at(60)]);
  await sleep(2000);
  await app.waitForApp();
  await sleep(600);

  try {
    const badge = await app.exec(`
      const b = document.getElementById("rail-activity-badge");
      const btn = document.querySelector('#rail [data-rail-action="activity"]');
      return { shown: !b.classList.contains("hidden"), text: b.textContent, label: btn.getAttribute("aria-label") || "" };
    `);
    await snap(app, "actividad-rail");
    check("el rail avisa de los errores registrados desde la última vez que se miró la actividad",
      badge.shown && badge.text === "2" && /2/.test(badge.label), JSON.stringify(badge));

    await app.jsClick('[data-rail-action="activity"]');
    await app.waitFor("#activity-center-overlay:not(.hidden)");
    await settle();
    const opened = await app.exec(`
      const count = (f) => document.querySelector('.activity-filter[data-activity-filter="' + f + '"]').dataset.count || "";
      return {
        counts: ["all", "connection", "sftp", "sync", "update", "error"].map(count).join(","),
        fresh: document.querySelectorAll("#activity-center-list .activity-new").length,
        badgeHidden: document.getElementById("rail-activity-badge").classList.contains("hidden"),
      };
    `);
    await snap(app, "actividad-centro");
    const layout = await app.exec(`
      const r = (sel) => document.querySelector(sel).getBoundingClientRect();
      const mid = (b) => b.top + b.height / 2;
      const close = r("#btn-activity-close"), panel = r("#activity-center-panel");
      const acts = ["#btn-activity-clear", "#btn-activity-export"].map(r);
      // Con recuentos de dos cifras en todos, que es como se ve en el día a día.
      const btns = [...document.querySelectorAll(".activity-filter")];
      const counts = btns.map((b) => b.dataset.count);
      btns.forEach((b, i) => { b.dataset.count = i ? "48" : "240"; });
      const chips = btns.map((b) => b.getBoundingClientRect());
      btns.forEach((b, i) => { if (counts[i] === undefined) delete b.dataset.count; else b.dataset.count = counts[i]; });
      return {
        line: acts.every((b) => Math.abs(mid(b) - mid(close)) <= 1), apart: close.left - acts[0].right > 24,
        inside: close.right <= panel.right && acts[0].left > r("#activity-center-title").right,
        rows: new Set(chips.map((b) => Math.round(b.top))).size, left: Math.round(chips[0].left - r("#activity-center-title").left),
      };
    `);
    check("«Limpiar» y «Exportar…» van en la cabecera con el aspa, y los filtros en una sola fila a la altura del título",
      layout.line && layout.apart && layout.inside && layout.rows === 1 && layout.left === 0, JSON.stringify(layout));
    check("cada filtro del centro de actividad enseña cuántas entradas tiene (vacío si no hay)",
      opened.counts === "4,2,1,1,,3", opened.counts);
    check("al abrirlo, lo registrado desde la última vez sale marcado como nuevo y el aviso del rail se apaga",
      opened.fresh === 3 && opened.badgeHidden, JSON.stringify(opened));

    await app.jsClick('.activity-filter[data-activity-filter="error"]');
    await settle();
    const errors = await app.exec(`
      const rows = [...document.querySelectorAll("#activity-center-list .activity-item")];
      const chip = document.querySelector('.activity-filter[data-activity-filter="error"]');
      return { n: rows.length, allError: rows.every((r) => r.classList.contains("error")), pressed: chip.getAttribute("aria-pressed") };
    `);
    check("el filtro «Errores» reúne los errores de cualquier tipo",
      errors.n === 3 && errors.allError && errors.pressed === "true", JSON.stringify(errors));

    // ── Copiar una entrada y exportar lo que se ve ──────────────
    const clearToasts = () => app.exec(
      'document.querySelectorAll("#toast-container .toast").forEach((el) => el.remove()); return true;',
    );
    const toastCount = () => app.exec('return document.querySelectorAll("#toast-container .toast").length;');
    const copyButtons = await app.exec(`
      const rows = [...document.querySelectorAll("#activity-center-list .activity-item")];
      const btns = rows.map((r) => r.querySelector(".activity-copy"));
      return {
        rows: rows.length,
        named: btns.filter((b) => b && (b.getAttribute("aria-label") || "").trim()).length,
        icons: btns.filter((b) => b && b.querySelector("svg use") && b.textContent.trim() === "").length,
      };
    `);
    check("cada entrada del centro de actividad tiene su botón de copiar, con nombre y con icono",
      copyButtons.rows === 3 && copyButtons.named === 3 && copyButtons.icons === 3, JSON.stringify(copyButtons));
    await clearToasts();
    await app.jsClick("#activity-center-list .activity-item .activity-copy");
    await settle();
    const afterCopy = await app.exec(`
      return {
        toasts: document.querySelectorAll("#toast-container .toast").length,
        rows: document.querySelectorAll("#activity-center-list .activity-item").length,
        stored: JSON.parse(localStorage.getItem(arguments[0]) || "[]").length,
      };
    `, [HISTORY_KEY]);
    check("copiar una entrada lo confirma con un aviso y no añade nada al propio historial",
      afterCopy.toasts === 1 && afterCopy.rows === 3 && afterCopy.stored === 4, JSON.stringify(afterCopy));
    // Con un filtro sin entradas no hay nada que guardar: avisa y no abre el
    // diálogo de fichero (que es nativo y aquí no se puede rellenar).
    await clearToasts();
    await app.jsClick('.activity-filter[data-activity-filter="update"]');
    await settle();
    await app.jsClick("#btn-activity-export");
    await settle();
    const emptyExport = await toastCount();
    check("exportar con un filtro vacío avisa de que no hay entradas en vez de abrir el diálogo de fichero",
      emptyExport === 1, String(emptyExport));
    await clearToasts();

    await app.jsClick('.activity-filter[data-activity-filter="all"]');
    await app.jsClick("#btn-activity-close");
    await app.waitFor("#activity-center-overlay.hidden");
    await settle();
    await app.jsClick('[data-rail-action="activity"]');
    await app.waitFor("#activity-center-overlay:not(.hidden)");
    await settle();
    const again = await app.exec(`
      return {
        fresh: document.querySelectorAll("#activity-center-list .activity-new").length,
        rows: document.querySelectorAll("#activity-center-list .activity-item").length,
      };
    `);
    check("al volver a abrirlo ya no queda nada marcado como nuevo", again.fresh === 0 && again.rows === 4, JSON.stringify(again));
    await app.jsClick("#btn-activity-close");
    await app.waitFor("#activity-center-overlay.hidden");
    await settle();

    // ── Pulidos de la tanda ─────────────────────────────────────
    const hint = await app.exec(`
      const el = document.getElementById("dashboard-search-kbd");
      return { text: el.textContent, hidden: el.classList.contains("hidden") };
    `);
    check("la pista de teclado del buscador del inicio sale del atajo vigente",
      hint.text === "Ctrl+K" && !hint.hidden, JSON.stringify(hint));
    const arrows = await app.exec(`
      const all = [...document.querySelectorAll(".ctx-submenu-arrow")];
      return { n: all.length, icons: all.filter((a) => a.querySelector("svg use")).length, text: all.map((a) => a.textContent.trim()).join("") };
    `);
    check("las flechas de los submenús son iconos, sin glifos de texto",
      arrows.n >= 5 && arrows.icons === arrows.n && arrows.text === "", JSON.stringify(arrows));
    const pressed = await app.exec(`
      return [...document.querySelectorAll("#rail [data-rail-view]")].map((b) => b.getAttribute("aria-pressed")).sort().join(",");
    `);
    check("las dos vistas del rail anuncian cuál está puesta (aria-pressed)", pressed === "false,true", pressed);
  } finally {
    await sleep(600);
    await app.exec(`
      const put = (key, value) => (value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value));
      put(arguments[0], arguments[2].history);
      put(arguments[1], arguments[2].seen);
      return true;
    `, [HISTORY_KEY, SEEN_KEY, original]);
    await reload();
  }
}
