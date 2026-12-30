// Los menús y paneles flotantes caben en la ventana (en el WebView real).
// Las opciones de la barra lateral subían al borde de arriba, tapaban su botón
// y se cortaban por abajo sin poder desplazarse; aquí se mide cada menú con la
// ventana baja y con zoom, y que lo que no quepa se pueda desplazar.
import { sleep } from "./webdriver.mjs";

/** Mide `el` contra la ventana, en píxeles de la ventana. */
const BOX = `
  const box = (el) => {
    if (!el) return { ok: false, falta: true };
    const r = el.getBoundingClientRect();
    return {
      ok: r.height > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
      left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom),
      scrolls: el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY),
    };
  };
  const menuAt = (el, x, y) => el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  const submenus = (menu) => {
    const bad = []; let n = 0;
    for (const item of menu.querySelectorAll(".ctx-has-submenu:not(.hidden)")) {
      item.scrollIntoView({ block: "nearest" });
      item.setAttribute("aria-expanded", "true");
      item.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      const r = box(item.querySelector(".ctx-submenu"));
      item.setAttribute("aria-expanded", "false");
      n++; if (!r.ok) bad.push([item.id || "formato", r]);
    }
    return { n, bad };
  };
`;

export async function checkMenus(app, check, { shot } = {}) {
  const run = (body) => app.exec(BOX + body);
  const before = await app.exec('return localStorage.getItem("rustty-prefs");');
  const reload = async () => {
    await app.exec("setTimeout(() => location.reload(), 50); return true;");
    await sleep(1500); await app.waitForApp(); await sleep(900);
  };
  const close = async () => {
    await app.exec(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); document.body.click(); return true;`);
    await sleep(120);
  };

  for (const [zoom, height] of [[1, 500], [1, 700], [1.4, 620]]) {
    const at = `ventana de 800×${height}${zoom === 1 ? "" : ` con zoom ${zoom * 100} %`}: `;
    await app.resize(800, height);
    await app.exec(`
      const p = JSON.parse(localStorage.getItem("rustty-prefs") || "{}");
      p.uiZoom = ${zoom}; p.checkUpdatesOnStartup = false;
      const folders = Array.from({ length: 30 }, (_, i) => "Carpeta " + String(i).padStart(2, "0"));
      p.userFoldersByWorkspace = Object.fromEntries((p.workspaces || []).map((w) => [w.id, folders]));
      localStorage.setItem("rustty-prefs", JSON.stringify(p)); return true;
    `);
    await reload();
    // Con pestañas abiertas (y no en el inicio) la lupa abre su propio panel.
    for (let i = 0; i < 6; i++) { await app.jsClick("#rail-btn-local"); await sleep(120); }
    await sleep(400);

    const rail = await run(`
      const btns = [...document.querySelectorAll("#rail .rail-btn:not(.hidden)")].map((b) => b.getBoundingClientRect());
      return { n: btns.length, theme: box(document.getElementById("rail-btn-theme")), last: box(document.getElementById("rail-btn-settings")),
        overlap: btns.some((r, i) => i && r.top < btns[i - 1].bottom - 1), h: btns.map((r) => Math.round(r.height)) };
    `);
    check(`${at}los botones de la barra de iconos caben sin montarse`,
      rail.n === 10 && rail.theme.ok && rail.last.ok && !rail.overlap, JSON.stringify(rail));

    await app.jsClick("#btn-sidebar-tools");
    await sleep(200);
    const tools = await run(`
      const el = document.getElementById("sidebar-tools-popover");
      const r = box(el);
      r.button = Math.round(document.getElementById("btn-sidebar-tools").getBoundingClientRect().bottom);
      el.scrollTop = el.scrollHeight;
      r.last = Math.round(el.querySelector(".custom-select, #sidebar-search-scope").getBoundingClientRect().bottom);
      return r;
    `);
    if (shot) await shot(`menus-${zoom}-${height}-opciones`);
    check(`${at}las opciones de la barra lateral caben, sin tapar su botón y hasta la última`,
      tools.ok && tools.top >= tools.button && tools.last <= tools.bottom, JSON.stringify(tools));
    await app.jsClick("#btn-sidebar-tools");
    await sleep(120);

    await app.jsClick("#btn-sidebar-search");
    await sleep(200);
    const search = await run(`
      const el = document.getElementById("sidebar-tools-popover");
      return { ...box(el), kids: [...el.children].filter((c) => c.offsetParent || c.getClientRects().length).map((c) => c.id || c.className) };
    `);
    if (shot) await shot(`menus-${zoom}-${height}-buscar`);
    check(`${at}la lupa enseña solo el buscador`,
      search.ok && search.kids[0] === "sidebar-search" && search.kids.length === 2, JSON.stringify(search));
    await close();

    const tabs = await run(`document.getElementById("btn-tab-overflow").click(); return box(document.getElementById("tab-overflow-popover"));`);
    check(`${at}la lista de pestañas cabe`, tabs.ok, JSON.stringify(tabs));
    await close();

    // Menús contextuales y sus submenús, abiertos a varias alturas.
    const bad = [];
    let count = 0;
    const collect = (name, r) => {
      count += 1 + (r.subs?.n || 0);
      if (!r.menu.ok) bad.push([name, r.menu]);
      bad.push(...(r.subs?.bad || []).map((b) => [name, ...b]));
    };
    for (const y of [60, height / 2 - 60, height / 2, height - 20]) {
      collect(`conexión y=${y}`, await run(`
        const menu = document.getElementById("context-menu");
        menuAt(document.querySelector("#connection-list .conn-item"), 120, ${y});
        return { menu: box(menu), subs: submenus(menu) };
      `));
      await close();
    }
    collect("pestaña", await run(`
      const menu = document.getElementById("tab-context-menu");
      menuAt(document.querySelector("#tabs-container .tab.active"), innerWidth - 20, 20);
      return { menu: box(menu), subs: submenus(menu) };
    `));
    await close();

    // Formulario de conexión: carpeta (al final, junto a los botones fijos),
    // desplegables y menú de texto con el submenú de formato.
    await app.jsClick("#rail-btn-new");
    await app.waitFor("#modal-overlay:not(.hidden)");
    await sleep(350);
    const folder = await run(`
      const t = document.getElementById("f-folder-trigger");
      t.scrollIntoView({ block: "center" }); t.click();
      const r = box(document.getElementById("f-folder-popover"));
      r.rows = document.querySelectorAll("#f-folder-tree .ft-row").length;
      r.tabs = Math.round(document.querySelector("#modal-connection .modal-tabs").getBoundingClientRect().bottom);
      r.footer = Math.round(document.querySelector("#modal-connection .modal-actions").getBoundingClientRect().top);
      return r;
    `);
    if (shot) await shot(`menus-${zoom}-${height}-carpeta`);
    check(`${at}el selector de carpeta queda entre las pestañas y los botones del formulario`,
      folder.rows > 30 && folder.top >= folder.tabs - 1 && folder.bottom <= folder.footer + 1, JSON.stringify(folder));
    await app.jsClick("#f-folder-trigger");
    for (const y of [60, height / 2 - 60, height / 2, height - 20]) {
      collect(`texto y=${y}`, await run(`
        const menu = document.getElementById("text-context-menu");
        const field = document.getElementById("f-notes");
        field.dataset.markdown = "true";
        menuAt(field, innerWidth - 60, ${y});
        return { menu: box(menu), subs: submenus(menu) };
      `));
      await app.exec('document.getElementById("text-context-menu").classList.add("hidden"); return true;');
    }
    check(`${at}los ${count} menús contextuales y submenús caben`, count >= 16 && !bad.length, JSON.stringify(bad.slice(0, 4)));
    await app.jsClick("#btn-modal-cancel");
    await sleep(200);

    // Todos los desplegables de Preferencias, centrados y contra el borde.
    await app.jsClick("#rail-btn-settings");
    await app.waitFor("#modal-prefs-overlay:not(.hidden)");
    await sleep(400);
    const lists = await run(`
      const bad = []; let n = 0;
      for (const tab of document.querySelectorAll("[data-prefs-tab]")) {
        tab.click();
        for (const d of document.querySelectorAll("#modal-prefs .custom-select-display")) {
          if (!d.getClientRects().length || d.disabled) continue;
          for (const block of ["center", "end"]) {
            d.scrollIntoView({ block }); d.click();
            const r = box(document.getElementById(d.getAttribute("aria-controls")));
            d.click(); n++;
            if (!r.ok) bad.push([d.id, r]);
          }
        }
      }
      return { n, bad: bad.slice(0, 4) };
    `);
    check(`${at}las listas de los ${lists.n / 2} desplegables de Preferencias caben`, lists.n > 20 && !lists.bad.length, JSON.stringify(lists.bad));
    await app.jsClick("#btn-prefs-cancel");
    await sleep(200);
  }

  // El caso peor de la barra de iconos: la ventana mínima con zoom del 140 %.
  await app.resize(800, 500);
  await sleep(300);
  const tight = await run(`return { zoom: getComputedStyle(document.documentElement).getPropertyValue("--ui-zoom").trim(), last: box(document.getElementById("rail-btn-settings")) };`);
  check("en la ventana mínima con zoom 140 % sigue a la vista el botón de Preferencias",
    tight.zoom === "1.4" && tight.last.ok, JSON.stringify(tight));

  // Al achicar la ventana con el panel abierto, sigue dentro.
  await app.resize(800, 800);
  await sleep(300);
  await app.jsClick("#btn-sidebar-tools");
  await app.resize(800, 500);
  await sleep(400);
  const shrunk = await run('return box(document.getElementById("sidebar-tools-popover"));');
  check("al achicar la ventana, las opciones de la barra lateral siguen dentro", shrunk.ok && shrunk.scrolls, JSON.stringify(shrunk));
  await app.jsClick("#btn-sidebar-tools");

  await app.exec(`localStorage.setItem("rustty-prefs", ${JSON.stringify(before)}); return true;`);
  await app.resize(1180, 820);
  await reload();
}

/**
 * Las sugerencias de ruta del panel SFTP no se salen de un panel bajo, que las
 * recortaría. Con el panel abierto en el lado remoto.
 */
export async function checkPathSuggestions(app, check, dir) {
  await app.exec(`
    const panel = [...document.querySelectorAll(".sftp-panel")].find((p) => p.getClientRects().length);
    panel.dataset.e2eStyle = panel.getAttribute("style") || "";
    panel.style.flex = "none"; panel.style.height = "200px"; panel.style.minHeight = "0";
    const input = panel.querySelector('.sftp-path[data-side="remote"]');
    input.classList.remove("hidden");
    input.focus();
    input.value = arguments[0] + "/";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  `, [dir]);
  await sleep(1200);
  const r = await app.exec(`
    const panel = [...document.querySelectorAll(".sftp-panel")].find((p) => p.getClientRects().length);
    const popup = [...panel.querySelectorAll(".sftp-ac-popup")].find((p) => p.getClientRects().length);
    const out = popup && {
      items: popup.children.length, scrolls: popup.scrollHeight > popup.clientHeight,
      bottom: Math.round(popup.getBoundingClientRect().bottom), panel: Math.round(panel.getBoundingClientRect().bottom),
    };
    panel.setAttribute("style", panel.dataset.e2eStyle); delete panel.dataset.e2eStyle;
    const input = panel.querySelector('.sftp-path[data-side="remote"]');
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    input.blur();
    return out;
  `);
  await sleep(300);
  check("las sugerencias de ruta caben en un panel SFTP bajo", !!r && r.items > 5 && r.scrolls && r.bottom <= r.panel, JSON.stringify(r));
}
