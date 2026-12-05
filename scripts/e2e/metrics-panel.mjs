// Tabla de procesos del monitor de recursos, en el WebView real, sobre la
// consola local (en Linux muestrea este equipo).
//
//   - El filtro, el orden y la pausa viven en la sesión: el buscador no se
//     recrea con cada muestra (conserva foco, texto y cursor) y las filas
//     siguen filtradas tras los refrescos.
//   - Las cabeceras ordenan y dicen el sentido con `aria-sort`.
//   - «Pausar refresco» congela la tabla aunque sigan llegando muestras.
// Terminar un proceso no se prueba aquí: en la consola local no se ofrece.
import { sleep } from "./webdriver.mjs";

/** Filas visibles de la tabla: PID, usuario y comando. */
const ROWS = `
  return [...document.querySelectorAll(".metrics-panel .metrics-proc-table tbody tr")]
    .filter((tr) => tr.querySelector(".metrics-proc-pid"))
    .map((tr) => ({
      pid: Number(tr.querySelector(".metrics-proc-pid").textContent),
      user: tr.querySelector(".metrics-proc-user")?.textContent || "",
      cmd: tr.querySelector(".metrics-proc-cmd")?.textContent || "",
    }));
`;

export async function checkMetricsPanel(app, check, { shot } = {}) {
  const linux = await app.exec("return /linux/i.test(navigator.platform || '');");
  if (!linux) {
    console.log("  --   fuera de Linux no hay monitor local: se salta la tabla de procesos");
    return;
  }
  await app.jsClick("#home-tab");
  await sleep(300);
  await app.jsClick("#btn-welcome-local");
  await app.waitFor("#status-bar:not(.hidden)", 20000);
  await sleep(800);
  await app.jsClick("#status-metrics-expand");
  let rows = [];
  for (let i = 0; i < 30 && rows.length < 2; i++) {
    await sleep(500);
    rows = await app.exec(ROWS);
  }
  check("el panel de recursos enseña la tabla de procesos de este equipo", rows.length >= 2, JSON.stringify(rows.slice(0, 3)));
  if (rows.length < 2) return;
  check("cada proceso trae su usuario", rows.every((r) => r.user.length > 0), JSON.stringify(rows.slice(0, 3)));

  // Filtro: se escribe, llegan dos muestras y el buscador sigue siendo el
  // mismo elemento, con el foco y lo escrito.
  // El filtro sale de un proceso que siga ahí en la muestra siguiente: el más
  // activo puede ser el propio `ps` con el que se toma la muestra (o un `sh`
  // de paso), y entonces el filtro se quedaba sin filas y la prueba fallaba.
  // Mejor aún, uno de la propia app (el binario o sus procesos de WebKit), que
  // vive lo que dura la prueba: un proceso ajeno del equipo (un `jcmd` de otra
  // sesión, p. ej.) puede salir de la tabla entre dos muestras.
  const stable = rows.find((r) => /rustty|webkit/i.test(r.cmd))
    || rows.find((r) => !/^(ps|sh|bash|dash|cat|sleep|top|awk)$/i.test(r.cmd.trim()))
    || rows[0];
  const needle = stable.cmd.slice(0, 4).toLowerCase();
  await app.exec(`
    const input = document.querySelector(".metrics-panel .metrics-proc-filter");
    input.__e2e = true;
    input.focus();
    input.value = arguments[0];
    input.setSelectionRange(2, 2);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  `, [needle]);
  await sleep(7000);
  const filtered = await app.exec(`
    const input = document.querySelector(".metrics-panel .metrics-proc-filter");
    return {
      same: !!input?.__e2e,
      focused: document.activeElement === input,
      value: input?.value,
      caret: input?.selectionStart,
      count: document.querySelector(".metrics-panel .metrics-procs-count")?.textContent || "",
    };
  `);
  rows = await app.exec(ROWS);
  check("el buscador sobrevive a los refrescos con su foco, su texto y su cursor",
    filtered.same && filtered.focused && filtered.value === needle && filtered.caret === 2, JSON.stringify(filtered));
  check("las filas siguen filtradas tras los refrescos",
    rows.length > 0 && rows.every((r) => `${r.cmd} ${r.user} ${r.pid}`.toLowerCase().includes(needle)),
    JSON.stringify({ needle, rows: rows.slice(0, 5), count: filtered.count }));
  // Escape vacía el filtro.
  await app.exec(`
    const input = document.querySelector(".metrics-panel .metrics-proc-filter");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    return true;
  `);
  await sleep(200);
  const cleared = await app.exec('return document.querySelector(".metrics-panel .metrics-proc-filter").value;');
  check("Escape en el buscador lo vacía", cleared === "", JSON.stringify(cleared));

  // Actualización en sitio: entre muestras el panel conserva sus nodos (los
  // trazos, las barras y las filas de cada proceso); solo cambian sus cifras.
  const KEPT = ['[data-m="cpu-spark"]', '[data-m="rx-spark"]', '[data-m="mem-bar"] .metrics-bar-row', ".metrics-summary", ".metrics-proc-table tbody"];
  const FINGERPRINT = `
    const fp = (panel) => [
      panel.querySelector('[data-m="cpu-pct"]')?.textContent,
      panel.querySelector('[data-m="cpu-spark"] path')?.getAttribute("d"),
      panel.querySelector('[data-m="rx-spark"] path')?.getAttribute("d"),
      panel.querySelector(".metrics-proc-table tbody")?.textContent,
    ].join("|");
  `;
  const marked = await app.exec(`
    ${FINGERPRINT}
    const panel = document.querySelector(".metrics-panel");
    const found = arguments[0].map((sel) => {
      const el = panel.querySelector(sel);
      if (el) el.__e2eKept = sel;
      return !!el;
    });
    for (const tr of panel.querySelectorAll(".metrics-proc-table tbody tr")) {
      const pid = tr.querySelector(".metrics-proc-pid")?.textContent;
      if (pid) tr.__e2ePid = pid;
    }
    return { found, before: fp(panel) };
  `, [KEPT]);
  await sleep(7000);
  const reuse = await app.exec(`
    ${FINGERPRINT}
    const panel = document.querySelector(".metrics-panel");
    const kept = arguments[0].map((sel) => panel.querySelector(sel)?.__e2eKept === sel);
    let reused = 0, swapped = 0, fresh = 0, keyed = true;
    for (const tr of panel.querySelectorAll(".metrics-proc-table tbody tr")) {
      const pid = tr.querySelector(".metrics-proc-pid")?.textContent;
      if (!pid) continue;
      if (tr.dataset.key !== pid) keyed = false;
      if (tr.__e2ePid === undefined) fresh++;
      else if (tr.__e2ePid === pid) reused++;
      else swapped++;
    }
    return { kept, reused, swapped, fresh, keyed, changed: fp(panel) !== arguments[1] };
  `, [KEPT, marked.before]);
  check("el resumen del monitor tiene sus trazos y barras", marked.found.every(Boolean), JSON.stringify(marked.found));
  check("entre muestras llegan datos nuevos y el resumen conserva sus nodos (se actualiza en sitio)",
    reuse.changed && reuse.kept.every(Boolean), JSON.stringify({ changed: reuse.changed, kept: reuse.kept }));
  check("las filas de procesos se reutilizan por PID, sin recrear la tabla",
    reuse.keyed && reuse.reused >= 1 && reuse.swapped === 0,
    JSON.stringify({ reused: reuse.reused, swapped: reuse.swapped, fresh: reuse.fresh, keyed: reuse.keyed }));

  // Reparto según el ancho del PANEL (consulta de contenedor): ancho, el
  // resumen y los procesos van lado a lado; estrecho, uno debajo del otro.
  const layout = await app.exec(`
    const panel = document.querySelector(".metrics-panel");
    const body = panel.querySelector(".metrics-body");
    const summary = body.querySelector(".metrics-summary");
    const procs = body.querySelector(".metrics-section-procs");
    const measure = () => {
      const a = summary.getBoundingClientRect();
      const b = procs.getBoundingClientRect();
      return {
        width: Math.round(panel.getBoundingClientRect().width),
        dir: getComputedStyle(body).flexDirection,
        beside: b.left >= a.right - 1 && Math.abs(b.top - a.top) <= 2,
        below: b.top >= a.bottom - 1,
      };
    };
    const natural = measure();
    const prev = panel.style.maxWidth;
    panel.style.maxWidth = "900px";
    const wide = measure();
    // Con las dos columnas, el buscador y las cabeceras se quedan arriba al
    // desplazar la lista, sin montarse uno sobre otro.
    let sticky = null;
    const scroller = procs.querySelector(".metrics-proc-scroll");
    if (scroller && scroller.scrollHeight > scroller.clientHeight + 40) {
      const filter = procs.querySelector(".metrics-proc-filter");
      const filterBefore = filter.getBoundingClientRect().top;
      scroller.scrollTop = 120;
      const box = scroller.getBoundingClientRect();
      const f = filter.getBoundingClientRect();
      const th = procs.querySelector(".metrics-proc-table thead th").getBoundingClientRect();
      const row = procs.querySelector(".metrics-proc-table tbody tr").getBoundingClientRect();
      sticky = {
        filterFixed: Math.abs(f.top - filterBefore) <= 1,
        headTop: Math.round(th.top - box.top),
        clear: th.top >= f.bottom - 1,
        scrolled: row.top < th.bottom,
      };
      scroller.scrollTop = 0;
    }
    panel.style.maxWidth = "560px";
    const narrow = measure();
    panel.style.maxWidth = prev;
    return { natural, wide, narrow, sticky, container: getComputedStyle(panel).containerName };
  `);
  check("el monitor es un contenedor de consulta y, ancho, pone el resumen junto a los procesos",
    layout.container === "metrics" && layout.wide.width >= 720 && layout.wide.dir === "row" && layout.wide.beside, JSON.stringify(layout));
  check("estrecho, vuelve a una columna con los procesos debajo",
    layout.narrow.width < 720 && layout.narrow.dir === "column" && layout.narrow.below, JSON.stringify(layout.narrow));
  if (layout.sticky) {
    check("al desplazar los procesos, el buscador no se mueve y las cabeceras se quedan arriba sin pisarlo",
      layout.sticky.scrolled && layout.sticky.filterFixed && layout.sticky.clear && Math.abs(layout.sticky.headTop) <= 1,
      JSON.stringify(layout.sticky));
  }
  if (shot) await shot("metrics-panel-wide");

  // Orden por PID: creciente y, al repetir, decreciente; aria-sort lo dice.
  await app.jsClick('.metrics-panel [data-proc-sort="pid"]');
  await sleep(200);
  let state = await app.exec(`
    const th = (k) => document.querySelector('.metrics-panel th[data-proc-col="' + k + '"]').getAttribute("aria-sort");
    return { pid: th("pid"), cpu: th("cpu") };
  `);
  rows = await app.exec(ROWS);
  const asc = rows.every((r, i) => i === 0 || rows[i - 1].pid <= r.pid);
  check("pulsar PID ordena de menor a mayor y lo anuncia con aria-sort",
    asc && state.pid === "ascending" && state.cpu === "none", JSON.stringify({ state, pids: rows.map((r) => r.pid) }));
  await app.jsClick('.metrics-panel [data-proc-sort="pid"]');
  await sleep(4000);
  rows = await app.exec(ROWS);
  state = await app.exec("return document.querySelector('.metrics-panel th[data-proc-col=\"pid\"]').getAttribute('aria-sort');");
  const desc = rows.every((r, i) => i === 0 || rows[i - 1].pid >= r.pid);
  check("repetir invierte el sentido y aguanta los refrescos", desc && state === "descending", JSON.stringify({ state, pids: rows.map((r) => r.pid) }));

  // Pausa: la tabla no cambia aunque lleguen muestras; reanudar la suelta.
  await app.jsClick('.metrics-panel [data-proc-sort="cpu"]');
  await app.jsClick('.metrics-panel [data-metrics-act="pause"]');
  await sleep(200);
  const frozen = await app.exec(`
    const btn = document.querySelector('.metrics-panel [data-metrics-act="pause"]');
    return {
      pressed: btn.getAttribute("aria-pressed"),
      badge: !document.querySelector(".metrics-panel .metrics-paused-badge").classList.contains("hidden"),
      html: document.querySelector(".metrics-panel .metrics-body").innerHTML,
    };
  `);
  if (shot) await shot("metrics-panel-paused");
  await sleep(7000);
  const later = await app.exec('return document.querySelector(".metrics-panel .metrics-body").innerHTML;');
  check("en pausa el botón queda pulsado, avisa y el panel no cambia con las muestras",
    frozen.pressed === "true" && frozen.badge && later === frozen.html, JSON.stringify({ pressed: frozen.pressed, badge: frozen.badge, same: later === frozen.html }));
  await app.jsClick('.metrics-panel [data-metrics-act="pause"]');
  await sleep(200);
  const resumed = await app.exec(`return document.querySelector('.metrics-panel [data-metrics-act="pause"]').getAttribute("aria-pressed");`);
  check("reanudar suelta la pausa", resumed === "false", String(resumed));

  await app.jsClick('.metrics-panel [data-metrics-act="close"]');
  await sleep(200);
  await app.jsClick("#status-metrics-toggle");
  await sleep(300);
}
