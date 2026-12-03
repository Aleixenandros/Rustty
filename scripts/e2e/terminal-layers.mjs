// Capas flotantes del área del terminal en el WebView real: la barra de
// disposición, el panel de bloques (OSC 133), la búsqueda Ctrl+F, el aviso de
// reconexión y el diagnóstico de la conexión no se pisan en ninguna de sus
// combinaciones. Es una comprobación de la hoja de estilos: las capas se
// muestran quitándoles `hidden` sobre una consola local y se miden sus
// rectángulos; al final se dejan como estaban.
import { sleep } from "./webdriver.mjs";

const shotDir = process.env.E2E_SHOT_DIR || "";
/** Captura opcional (`E2E_SHOT_DIR`): para mirar el resultado, no solo medirlo. */
const snap = async (app, name) => { if (shotDir) await app.screenshot(`${shotDir}/${name}.png`); };

export async function checkTerminalLayers(app, check) {
  const press = (code, key, modifiers = {}) => app.exec(`
    const event = new KeyboardEvent("keydown", { code: arguments[0], key: arguments[1],
      bubbles: true, cancelable: true, ...arguments[2] });
    (document.activeElement || document.body).dispatchEvent(event);
    return event.defaultPrevented;
  `, [code, key, modifiers]);

  await press("KeyT", "T", { ctrlKey: true, shiftKey: true });
  await app.waitFor(".xterm-helper-textarea");
  await sleep(1500);
  const sessionId = await app.lastSessionId();
  await app.waitFor(`.terminal-pane[data-session="${sessionId}"] .terminal-search`);

  const result = await app.exec(`
    const pane = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"]');
    const bar = document.getElementById("view-layout-bar");
    const blocks = document.getElementById("blocks-panel");
    const search = pane.querySelector(".terminal-search");
    const reconnect = pane.querySelector(".terminal-reconnect-overlay");
    const log = pane.querySelector(".connection-log-panel");
    const all = [bar, blocks, search, reconnect, log];
    if (all.some((el) => !el)) return { missing: all.map((el) => !!el) };
    const rect = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
    const overlap = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    const wasHidden = all.map((el) => el.classList.contains("hidden"));
    const states = {
      "disposición + bloques": [bar, blocks],
      "disposición + búsqueda": [bar, search],
      "bloques + búsqueda": [blocks, search],
      "disposición + bloques + búsqueda": [bar, blocks, search],
      "reconexión + diagnóstico": [reconnect, log],
    };
    const out = {};
    const container = document.getElementById("terminals-container").getBoundingClientRect();
    for (const [name, els] of Object.entries(states)) {
      all.forEach((el) => el.classList.add("hidden"));
      els.forEach((el) => el.classList.remove("hidden"));
      const rects = els.map(rect);
      let ok = rects.every((r) => r.w > 0 && r.h > 0 && r.l >= container.left - 1 && r.r <= container.right + 1 && r.t >= container.top - 1 && r.b <= container.bottom + 1);
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) if (overlap(rects[i], rects[j])) ok = false;
      }
      out[name] = { ok, rects: rects.map((r) => [Math.round(r.l), Math.round(r.t), Math.round(r.r), Math.round(r.b)]) };
    }
    all.forEach((el, i) => el.classList.toggle("hidden", wasHidden[i]));
    out.tokens = all.map((el) => getComputedStyle(el).zIndex);
    return out;
  `, [sessionId]);

  if (result.missing) {
    check("la consola local tiene todas las capas flotantes", false, JSON.stringify(result.missing));
    return;
  }
  for (const [name, state] of Object.entries(result)) {
    if (name === "tokens") continue;
    check(`capas del terminal sin solaparse: ${name}`, state.ok, JSON.stringify(state.rects));
  }
  check("las capas del terminal apilan por la escala de tokens (ningún z-index auto)",
    result.tokens.every((z) => /^\d+$/.test(z)), JSON.stringify(result.tokens));
}

/**
 * Inspectores del terminal (bloques, nota y diagnóstico) con el flujo real:
 * comparten cajón (mismo sitio y mismo ancho, dentro del pane de la sesión),
 * abrir uno cierra el otro y el tirador cambia el ancho con el teclado.
 *
 * Usa la consola local que deja abierta `checkTerminalLayers`. La nota se abre
 * por el menú de la pestaña: la consola local no tiene ese botón, así que se le
 * pone uno de prueba (el menú lee los botones del DOM) y se quita al acabar.
 */
export async function checkInspectorDrawers(app, check) {
  const press = (code, key, modifiers = {}) => app.exec(`
    const event = new KeyboardEvent("keydown", { code: arguments[0], key: arguments[1],
      bubbles: true, cancelable: true, ...arguments[2] });
    (document.activeElement || document.body).dispatchEvent(event);
    return event.defaultPrevented;
  `, [code, key, modifiers]);

  const sessionId = await app.exec('return document.querySelector(".tab.active[data-session]")?.dataset.session || null;');
  if (!sessionId) {
    check("hay una consola activa para probar los inspectores", false);
    return;
  }
  const storedBefore = await app.exec('return localStorage.getItem("rustty-inspector-width");');

  /** Estado y geometría de los tres cajones respecto al pane de la sesión. */
  const snapshot = () => app.exec(`
    const pane = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"]');
    const container = document.getElementById("terminals-container");
    const p = pane.getBoundingClientRect();
    const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ui-zoom")) || 1;
    const info = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        open: !el.classList.contains("hidden") && r.width > 0,
        inPane: el.parentElement === pane,
        drawer: el.classList.contains("inspector-drawer"),
        handle: !!el.querySelector(":scope > .inspector-resize-handle"),
        right: Math.round(p.right - r.right), top: Math.round(r.top - p.top), width: Math.round(r.width),
      };
    };
    return {
      zoom,
      paneWidth: Math.round(p.width),
      varWidth: parseFloat(getComputedStyle(container).getPropertyValue("--inspector-width")),
      blocks: info(document.getElementById("blocks-panel")),
      runbook: info(pane.querySelector(".runbook-panel")),
      connlog: info(pane.querySelector(".connection-log-panel")),
    };
  `, [sessionId]);

  const openBlocksFromPalette = async () => {
    await press("KeyP", "P", { ctrlKey: true, shiftKey: true });
    await app.waitFor("#command-palette-overlay:not(.hidden)");
    await app.exec(`
      const input = document.getElementById("command-palette-input");
      input.value = "bloques de comando";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    `);
    await sleep(250);
    const clicked = await app.exec(`
      const item = [...document.querySelectorAll("#command-palette-list [data-palette-idx]")]
        .find((el) => el.textContent.includes("Panel de bloques de comando"));
      if (!item) return false;
      item.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      return true;
    `);
    await sleep(350);
    if (!(await app.exec('return document.getElementById("command-palette-overlay").classList.contains("hidden");'))) {
      await app.exec('document.getElementById("command-palette-overlay").classList.add("hidden"); return true;');
    }
    return clicked;
  };

  const toggleRunbookFromTabMenu = async () => {
    await app.exec(`
      const tab = document.querySelector('.tab[data-session="' + arguments[0] + '"]');
      const r = tab.getBoundingClientRect();
      tab.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 }));
      return true;
    `, [sessionId]);
    await sleep(300);
    const clicked = await app.exec(`
      const item = document.querySelector("#tab-context-menu .tabctx-panel-runbook");
      if (!item || item.classList.contains("hidden")) return false;
      item.click();
      return true;
    `);
    await sleep(500);
    return clicked;
  };

  await app.exec(`
    const tab = document.querySelector('.tab[data-session="' + arguments[0] + '"]');
    const btn = document.createElement("button");
    btn.className = "tab-notes e2e-fake";
    tab.querySelector(".tab-close").before(btn);
    return true;
  `, [sessionId]);

  try {
    // ── Bloques: se abre desde la paleta y vive en el pane de la sesión ──
    check("la paleta ofrece el panel de bloques", await openBlocksFromPalette());
    let st = await snapshot();
    const expected = (s) => Math.min(s.varWidth, Math.floor((s.paneWidth / s.zoom) * 0.7)) * s.zoom;
    check("el panel de bloques se abre dentro del pane de la sesión, como cajón con tirador",
      !!st.blocks && st.blocks.open && st.blocks.inPane && st.blocks.drawer && st.blocks.handle, JSON.stringify(st.blocks));
    check("va pegado arriba y a la derecha del pane, con el ancho común",
      !!st.blocks && Math.abs(st.blocks.right) <= 1 && Math.abs(st.blocks.top) <= 1
        && Math.abs(st.blocks.width - expected(st)) <= 2, JSON.stringify(st));
    const blocksGeometry = st.blocks;
    await snap(app, "inspector-bloques");

    // ── Nota: abrirla cierra los bloques y ocupa exactamente su sitio ──
    check("el menú de la pestaña ofrece la nota", await toggleRunbookFromTabMenu());
    st = await snapshot();
    check("abrir la nota cierra el panel de bloques (no se apilan)",
      !!st.runbook && st.runbook.open && !!st.blocks && !st.blocks.open, JSON.stringify({ runbook: st.runbook, blocks: st.blocks }));
    check("la nota ocupa el mismo sitio y mide lo mismo que los bloques",
      !!st.runbook && st.runbook.drawer && st.runbook.handle && st.runbook.inPane
        && st.runbook.right === blocksGeometry.right && st.runbook.top === blocksGeometry.top
        && Math.abs(st.runbook.width - blocksGeometry.width) <= 1, JSON.stringify({ runbook: st.runbook, blocks: blocksGeometry }));
    await snap(app, "inspector-nota");
    check("cerrado, el panel de bloques vuelve fuera del pane (no se va con la sesión)",
      !!st.blocks && !st.blocks.inPane, JSON.stringify(st.blocks));
    const litNote = await app.exec(`
      const btn = document.querySelector('.tab[data-session="' + arguments[0] + '"] .tab-notes');
      return !!btn && btn.classList.contains("is-on");
    `, [sessionId]);
    check("el botón de la nota queda encendido con su panel abierto", litNote);

    // ── Y al revés: los bloques cierran la nota ──
    await openBlocksFromPalette();
    st = await snapshot();
    check("abrir los bloques cierra la nota",
      !!st.blocks && st.blocks.open && st.blocks.inPane && !!st.runbook && !st.runbook.open, JSON.stringify({ runbook: st.runbook, blocks: st.blocks }));
    const unlitNote = await app.exec(`
      const btn = document.querySelector('.tab[data-session="' + arguments[0] + '"] .tab-notes');
      return !!btn && !btn.classList.contains("is-on");
    `, [sessionId]);
    check("y apaga el botón de la nota", unlitNote);

    // ── Diagnóstico: si se enseña con los bloques abiertos, los bloques ceden ──
    const yielded = await app.exec(`
      const pane = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"]');
      const log = pane.querySelector(".connection-log-panel");
      const blocks = document.getElementById("blocks-panel");
      if (!log) return null;
      const wasHidden = log.classList.contains("hidden");
      log.classList.remove("hidden");
      const p = pane.getBoundingClientRect();
      const l = log.getBoundingClientRect();
      const out = {
        drawer: log.classList.contains("inspector-drawer"),
        blocksShown: getComputedStyle(blocks).display !== "none",
        right: Math.round(p.right - l.right), top: Math.round(l.top - p.top), width: Math.round(l.width),
      };
      log.classList.toggle("hidden", wasHidden);
      out.blocksBack = getComputedStyle(blocks).display !== "none";
      return out;
    `, [sessionId]);
    check("el diagnóstico usa el mismo cajón y, mientras se ve, los bloques le ceden el sitio",
      !!yielded && yielded.drawer && !yielded.blocksShown && yielded.blocksBack
        && yielded.right === blocksGeometry.right && yielded.top === blocksGeometry.top
        && Math.abs(yielded.width - blocksGeometry.width) <= 1, JSON.stringify(yielded));

    // ── Tirador: el teclado cambia el ancho común y se recuerda ──
    const key = (name) => app.exec(`
      const handle = document.querySelector("#blocks-panel > .inspector-resize-handle");
      handle.focus();
      const event = new KeyboardEvent("keydown", { key: arguments[0], bubbles: true, cancelable: true });
      handle.dispatchEvent(event);
      return {
        prevented: event.defaultPrevented,
        role: handle.getAttribute("role"),
        label: handle.getAttribute("aria-label"),
        now: handle.getAttribute("aria-valuenow"),
        stored: localStorage.getItem("rustty-inspector-width"),
      };
    `, [name]);
    const before = await snapshot();
    const afterHome = await key("Home");
    let now = await snapshot();
    check("Inicio sobre el tirador lleva el cajón a su ancho mínimo",
      afterHome.prevented && afterHome.role === "separator" && !!afterHome.label
        && now.varWidth === Math.min(280, Math.floor((now.paneWidth / now.zoom) * 0.7)) && afterHome.stored === String(now.varWidth)
        && afterHome.now === String(now.varWidth), JSON.stringify({ afterHome, varWidth: now.varWidth }));
    const narrow = now.varWidth;
    const afterLeft = await key("ArrowLeft");
    now = await snapshot();
    check("la flecha izquierda lo ensancha un paso, y el panel mide lo que dice la variable",
      afterLeft.prevented && now.varWidth >= narrow && now.varWidth <= narrow + 24
        && Math.abs(now.blocks.width - expected(now)) <= 2, JSON.stringify({ narrow, now }));
    await app.exec(`
      const handle = document.querySelector("#blocks-panel > .inspector-resize-handle");
      handle.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
      return true;
    `);
    now = await snapshot();
    check("doble clic en el tirador vuelve al ancho de serie",
      now.varWidth === Math.min(400, Math.floor((now.paneWidth / now.zoom) * 0.7)), JSON.stringify({ before: before.varWidth, now: now.varWidth }));

    // ── Cerrar con su aspa ──
    await app.jsClick("#blocks-panel-close");
    await sleep(200);
    st = await snapshot();
    check("el aspa cierra el panel de bloques", !!st.blocks && !st.blocks.open && !st.blocks.inPane, JSON.stringify(st.blocks));

    // ── Cerrar la sesión con el panel abierto no se lo lleva por delante ──
    // El panel es un nodo único que vive dentro del pane de la sesión activa:
    // al cerrarla tiene que mudarse a la que queda, no desaparecer con ella.
    await press("KeyT", "T", { ctrlKey: true, shiftKey: true });
    await sleep(1800);
    const extra = await app.exec('return document.querySelector(".tab.active[data-session]")?.dataset.session || null;');
    if (extra && extra !== sessionId) {
      await openBlocksFromPalette();
      const housed = await app.exec(`
        const pane = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"]');
        const blocks = document.getElementById("blocks-panel");
        return !!blocks && blocks.parentElement === pane && !blocks.classList.contains("hidden");
      `, [extra]);
      await app.jsClick(`.tab[data-session="${extra}"] .tab-close`);
      await sleep(900);
      const after = await app.exec(`
        const blocks = document.getElementById("blocks-panel");
        const active = document.querySelector(".tab.active[data-session]")?.dataset.session || null;
        const pane = active ? document.querySelector('.terminal-pane[data-session="' + active + '"]') : null;
        return {
          gone: !document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"]'),
          alive: !!blocks && blocks.isConnected,
          open: !!blocks && !blocks.classList.contains("hidden") && blocks.getBoundingClientRect().width > 0,
          inActivePane: !!blocks && !!pane && blocks.parentElement === pane,
          active,
        };
      `, [extra]);
      check("con el panel de bloques abierto, cerrar su sesión lo muda a la sesión que queda activa",
        housed && after.gone && after.alive && after.open && after.inActivePane, JSON.stringify({ housed, after }));
      await app.jsClick("#blocks-panel-close");
      await sleep(200);
    } else {
      check("se abre una consola más para probar el cierre con el panel abierto", false, String(extra));
    }
  } finally {
    await app.exec(`
      document.querySelectorAll(".e2e-fake").forEach((el) => el.remove());
      const pane = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"]');
      pane?.querySelector(".runbook-panel")?.classList.add("hidden");
      const blocks = document.getElementById("blocks-panel");
      if (blocks && !blocks.classList.contains("hidden")) document.getElementById("blocks-panel-close")?.click();
      const container = document.getElementById("terminals-container");
      if (arguments[1] == null) {
        localStorage.removeItem("rustty-inspector-width");
        container.style.removeProperty("--inspector-width");
      } else {
        localStorage.setItem("rustty-inspector-width", arguments[1]);
        container.style.setProperty("--inspector-width", arguments[1] + "px");
      }
      return true;
    `, [sessionId, storedBefore]);
  }
}
