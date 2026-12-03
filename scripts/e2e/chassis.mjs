// Chasis adaptativo y pulsos de los indicadores, en el WebView real.
//
//   - El inicio y la barra de estado son contenedores de consulta: se
//     reorganizan según SU ancho (el que deja la barra lateral, la vista
//     partida…), no el de la ventana. Se comprueba estrechando el contenedor
//     con la ventana intacta, que es justo lo que una `@media` no veía.
//   - «Pulsos de los indicadores» (Apariencia) deja fijos los avisos que laten
//     en bucle sin tocar el resto de animaciones.
import { sleep } from "./webdriver.mjs";

const shotDir = process.env.E2E_SHOT_DIR || "";
/** Captura opcional (`E2E_SHOT_DIR`): para mirar el resultado, no solo medirlo. */
const snap = async (app, name) => { if (shotDir) await app.screenshot(`${shotDir}/${name}.png`); };

export async function checkAdaptiveChassis(app, check) {
  // ── Inicio: las tarjetas se reparten según el ancho del propio inicio ──
  await app.jsClick("#home-tab");
  await sleep(400);
  const dash = await app.exec(`
    const root = document.getElementById("welcome-screen");
    const grid = root.querySelector(".dashboard-grid");
    const cols = () => getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length;
    const prev = { right: root.style.right, width: root.style.width };
    // Lo que se sale por la derecha del inicio, aunque un overflow oculto lo
    // recorte: la hora de una fila del historial quedaba así, fuera y sin
    // verse. (No se mira scrollWidth: justo al aparecer la barra vertical
    // WebKit lo da con el ancho de antes.)
    const spill = () => {
      const limit = root.getBoundingClientRect().left + root.clientWidth + 1;
      const out = [];
      for (const el of root.querySelectorAll(".dashboard-shell *")) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > limit) out.push(el.className || el.tagName);
      }
      return out.slice(0, 5);
    };
    const at = (px) => {
      root.style.right = "auto";
      root.style.width = px + "px";
      const shell = root.querySelector(".dashboard-shell").getBoundingClientRect();
      return { cols: cols(), fits: shell.width <= px + 1, spill: spill() };
    };
    // Con historial: nombres largos, que son los que empujaban la hora fuera.
    const list = document.getElementById("dashboard-activity-list");
    const fake = document.createElement("div");
    fake.className = "dashboard-activity-row e2e-probe";
    fake.innerHTML = '<span class="dashboard-activity-name">Servidor de producción principal del cliente con un nombre muy largo</span>'
      + '<span class="dashboard-activity-meta">SSH · hace 3 h</span>';
    list?.appendChild(fake);
    const metaSeen = () => {
      const card = fake.closest(".dashboard-card")?.getBoundingClientRect();
      const meta = fake.querySelector(".dashboard-activity-meta").getBoundingClientRect();
      return !!card && meta.width > 0 && meta.right <= card.right + 1;
    };
    const out = {
      container: getComputedStyle(root).containerName,
      windowWidth: window.innerWidth,
      natural: { width: Math.round(root.getBoundingClientRect().width), cols: cols() },
      w900: at(900),
      meta900: metaSeen(),
      w700: at(700),
      meta700: metaSeen(),
      w520: at(520),
      w400: at(400),
      meta400: metaSeen(),
    };
    root.style.right = prev.right;
    root.style.width = prev.width;
    fake.remove();
    out.restored = cols();
    return out;
  `);
  check("el inicio es un contenedor de consulta", dash.container === "dashboard", JSON.stringify(dash.container));
  check("con el inicio ancho las tarjetas van en tres columnas (o 2×2 con anclados)",
    dash.w900.cols >= 2 && dash.w900.cols <= 3 && dash.w900.fits && dash.w900.spill.length === 0, JSON.stringify(dash.w900));
  check("al estrecharse el inicio (no la ventana) pasan a dos columnas",
    dash.w700.cols === 2 && dash.w700.fits && dash.w700.spill.length === 0 && dash.windowWidth > 860,
    JSON.stringify({ w700: dash.w700, window: dash.windowWidth }));
  check("y a una sola por debajo de 640 px, sin que nada se salga a lo ancho",
    dash.w520.cols === 1 && dash.w400.cols === 1 && dash.w520.spill.length === 0 && dash.w400.spill.length === 0,
    JSON.stringify({ w520: dash.w520, w400: dash.w400 }));
  check("en el historial, un nombre largo cede con «…» y la hora sigue a la vista en todos los anchos",
    dash.meta900 && dash.meta700 && dash.meta400, JSON.stringify({ w900: dash.meta900, w700: dash.meta700, w400: dash.meta400 }));
  check("al devolverle su ancho, el inicio vuelve a su reparto", dash.restored === dash.natural.cols, JSON.stringify(dash));

  // ── Barra de estado: cede el directorio y las dimensiones según su ancho ──
  await app.jsClick("#btn-welcome-local");
  await app.waitFor("#status-bar:not(.hidden)", 20000);
  await sleep(600);
  const bar = await app.exec(`
    const el = document.getElementById("status-bar");
    const probe = (cls) => {
      const node = document.createElement("span");
      node.className = cls + " e2e-probe";
      el.appendChild(node);
      return node;
    };
    // Sondas con las clases que ceden: la consola local puede no tener cwd.
    const cwd = probe("status-cwd");
    const dims = probe("status-dims");
    const shown = (node) => getComputedStyle(node).display !== "none";
    const prev = el.style.maxWidth;
    const at = (px) => { el.style.maxWidth = px ? px + "px" : prev; return { cwd: shown(cwd), dims: shown(dims) }; };
    const out = {
      container: getComputedStyle(el).containerName,
      wide: at(900), mid: at(600), narrow: at(420),
    };
    el.style.maxWidth = prev;
    el.querySelectorAll(".e2e-probe").forEach((n) => n.remove());
    return out;
  `);
  check("la barra de estado es un contenedor de consulta", bar.container === "statusbar", JSON.stringify(bar.container));
  check("ancha enseña el directorio y las dimensiones", bar.wide.cwd && bar.wide.dims, JSON.stringify(bar.wide));
  check("más estrecha cede primero el directorio", !bar.mid.cwd && bar.mid.dims, JSON.stringify(bar.mid));
  check("y después las dimensiones", !bar.narrow.cwd && !bar.narrow.dims, JSON.stringify(bar.narrow));

  // ── Pulsos de los indicadores ──
  const setPulse = async (on) => {
    await app.jsClick("#rail-btn-settings");
    await app.waitFor("#modal-prefs-overlay:not(.hidden)");
    await sleep(400);
    await app.jsClick('[data-prefs-tab="appearance"]');
    await sleep(150);
    const state = await app.exec(`
      const box = document.getElementById("pref-indicator-pulse");
      if (!box) return null;
      const was = box.checked;
      const row = box.closest(".settings-row");
      const label = row?.textContent.replace(/\\s+/g, " ").trim() || "";
      if (box.checked !== arguments[0]) {
        box.checked = arguments[0];
        box.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return { was, label };
    `, [on]);
    if (!on) await snap(app, "prefs-pulsos");
    await app.jsClick("#btn-prefs-save");
    await app.waitFor("#modal-prefs-overlay.hidden");
    await sleep(250);
    return state;
  };
  /** Animación de un punto «conectando» de prueba, puesto en una pestaña real. */
  const dotAnimation = () => app.exec(`
    const tab = document.querySelector(".tab[data-session]");
    const dot = document.createElement("span");
    dot.className = "tab-dot connecting e2e-probe";
    tab.appendChild(dot);
    const cs = getComputedStyle(dot);
    const out = { name: cs.animationName, count: cs.animationIterationCount };
    dot.remove();
    // La transición de las pestañas no es un pulso: no debe apagarse.
    out.tabTransition = getComputedStyle(tab).transitionDuration;
    return out;
  `);
  try {
    const before = await dotAnimation();
    check("de serie los indicadores laten (el punto «conectando» se anima en bucle)",
      !(await app.exec('return document.body.classList.contains("no-pulse");')) && before.name !== "none" && before.count === "infinite",
      JSON.stringify(before));
    const first = await setPulse(false);
    check("Apariencia ofrece «Pulsos de los indicadores», encendido de serie",
      !!first && first.was === true && /pulso/i.test(first.label), JSON.stringify(first));
    const stored = await app.exec('return JSON.parse(localStorage.getItem("rustty-prefs")).indicatorPulse;');
    const off = await dotAnimation();
    check("apagarlo se guarda y deja fijos los indicadores",
      stored === false && (await app.exec('return document.body.classList.contains("no-pulse");')) && off.name === "none",
      JSON.stringify({ stored, off }));
    check("sin tocar el resto de animaciones (no es «Reducir movimiento»)",
      !(await app.exec('return document.body.classList.contains("reduce-motion");')) && off.tabTransition === before.tabTransition,
      JSON.stringify({ before: before.tabTransition, off: off.tabTransition }));
  } finally {
    await setPulse(true).catch(() => {});
  }
  const back = await dotAnimation();
  check("al encenderlo vuelven a latir",
    !(await app.exec('return document.body.classList.contains("no-pulse");')) && back.name !== "none", JSON.stringify(back));
}
