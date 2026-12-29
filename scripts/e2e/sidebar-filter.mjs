// Barra lateral en el WebView real: el chip de la búsqueda activa, el aspa que
// vuelve al workspace actual y las guías de nivel del árbol. Corre después de
// `tree.mjs`, que deja la carpeta `e2e-arbol` con una conexión dentro.
//
// Chip: una búsqueda escrita en el popover completo sigue filtrando al cerrarlo
// (así fue siempre); desde ahora la barra de contexto lo dice con el término y
// el recuento, y su aspa la quita. Guías: con la preferencia encendida (de
// serie) una carpeta abierta pinta su línea; apagada, no. Y el perfil actual como
// primera fila del árbol, con la opción que lo devuelve a su barra.
import { sleep } from "./webdriver.mjs";

const FOLDER = "e2e-arbol";
const settle = () => sleep(250);

export async function checkSidebarFilter(app, check) {
  const chip = () => app.exec(`
    const chip = document.getElementById("sidebar-filter-chip");
    return {
      visible: !!chip && !chip.classList.contains("hidden") && chip.getClientRects().length > 0,
      text: document.getElementById("sidebar-filter-text")?.textContent || "",
      count: document.getElementById("sidebar-filter-count")?.textContent || "",
      rows: document.querySelectorAll("#connection-list .conn-item").length,
    };
  `);
  const popoverOpen = () => app.exec('return !document.getElementById("sidebar-tools-popover").classList.contains("hidden");');

  // Búsqueda desde el popover completo y popover cerrado.
  await app.jsClick("#btn-sidebar-tools");
  await settle();
  await app.exec(`
    const input = document.getElementById("sidebar-search");
    input.value = "e2e-arbol-dentro";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  `);
  await settle();
  check("con el popover abierto no sale el chip", !(await chip()).visible);
  await app.jsClick("#btn-sidebar-tools");
  await settle();
  let c = await chip();
  check("con el popover cerrado, el chip enseña la búsqueda que sigue filtrando y su recuento",
    !(await popoverOpen()) && c.visible && c.text.includes("e2e-arbol-dentro") && Number(c.count) >= 1 && c.rows >= 1,
    JSON.stringify(c));
  await app.jsClick("#btn-sidebar-filter-edit");
  await settle();
  const editing = await app.exec(`
    return { open: !document.getElementById("sidebar-tools-popover").classList.contains("hidden"),
      value: document.getElementById("sidebar-search").value };
  `);
  check("pulsar el término reabre el popover con la búsqueda", editing.open && editing.value === "e2e-arbol-dentro",
    JSON.stringify(editing));
  await app.jsClick("#btn-sidebar-tools");
  await settle();
  await app.jsClick("#btn-sidebar-filter-clear");
  await settle();
  c = await chip();
  const cleared = await app.exec('return { query: document.getElementById("sidebar-search").value, folder: !!document.querySelector(".folder-item[data-folder-path=\\"e2e-arbol\\"]") };');
  check("el aspa del chip quita el filtro y vuelve el árbol", !c.visible && cleared.query === "" && cleared.folder,
    JSON.stringify({ c, cleared }));

  // Aspa junto a «Todos los perfiles»: vuelve al workspace actual.
  await app.jsClick("#btn-sidebar-tools");
  await settle();
  await app.jsClick('[data-view-mode="all"]');
  await settle();
  await app.jsClick("#btn-sidebar-tools");
  await settle();
  const resetVisible = await app.exec('const b = document.getElementById("btn-sidebar-view-reset"); return !b.classList.contains("hidden") && b.getClientRects().length > 0;');
  await app.jsClick("#btn-sidebar-view-reset");
  await settle();
  const after = await app.exec(`
    return { mode: JSON.parse(localStorage.getItem("rustty-prefs")).sidebarViewMode,
      hidden: document.getElementById("btn-sidebar-view-reset").classList.contains("hidden") };
  `);
  check("fuera del workspace actual hay un aspa que vuelve a él", resetVisible && after.mode === "current" && after.hidden,
    JSON.stringify({ resetVisible, after }));

  // Guías de nivel: carpeta abierta → línea; preferencia apagada → sin línea.
  const folderSel = `.folder-item[data-folder-path="${FOLDER}"]`;
  const expanded = await app.exec('return document.querySelector(arguments[0])?.getAttribute("aria-expanded");', [folderSel]);
  if (expanded !== "true") {
    await app.jsClick(`${folderSel} > .folder-header`);
    await settle();
  }
  const guide = () => app.exec(`
    const children = document.querySelector(arguments[0] + " > .folder-children");
    if (!children) return null;
    const before = getComputedStyle(children, "::before");
    return { content: before.content, width: before.width, left: before.left };
  `, [folderSel]);
  const on = await guide();
  check("una carpeta abierta pinta su guía de nivel", !!on && on.content !== "none" && on.width === "1px", JSON.stringify(on));
  const toggleGuides = async () => {
    await app.jsClick("#btn-sidebar-tools");
    await settle();
    await app.jsClick("#btn-sidebar-tree-guides");
    await settle();
    await app.jsClick("#btn-sidebar-tools");
    await settle();
  };
  await toggleGuides();
  const off = await guide();
  const stored = await app.exec('return JSON.parse(localStorage.getItem("rustty-prefs")).sidebarTreeGuides;');
  check("apagar «Guías de nivel» las quita y se recuerda", stored === false && (!off || off.content === "none"),
    JSON.stringify({ off, stored }));
  await toggleGuides();

  await checkProfileRoot(app, check);
}

/**
 * El perfil actual como primera fila del árbol (opción «Perfil en el árbol»):
 * sustituye a la barra de contexto, no sangra lo que cuelga de él, se pliega y
 * sigue plegado tras un repintado, y apagada la opción vuelve la barra.
 */
async function checkProfileRoot(app, check) {
  const state = () => app.exec(`
    const list = document.getElementById("connection-list");
    const bar = document.getElementById("sidebar-context-bar");
    const roots = [...list.querySelectorAll(":scope > .ws-folder-item")];
    const root = roots[0];
    const folder = list.querySelector('.folder-item[data-folder-path="' + arguments[0] + '"]');
    const left = (el) => el?.querySelector(":scope > .folder-header > .folder-arrow")?.getBoundingClientRect().left;
    return {
      roots: roots.length,
      first: list.firstElementChild === root,
      name: root?.querySelector(":scope > .folder-header > .folder-name").textContent,
      label: document.getElementById("sidebar-context-label").textContent,
      count: Number(root?.querySelector(":scope > .folder-header > .folder-count").textContent),
      total: root?.querySelectorAll(".conn-item").length,
      expanded: root?.getAttribute("aria-expanded"),
      barVisible: bar.getClientRects().length > 0,
      indent: root && folder ? Math.round(left(folder) - left(root)) : null,
      folderLevel: folder?.getAttribute("aria-level"),
      stops: [...list.querySelectorAll("[data-tree-key]")].filter((r) => r.getAttribute("tabindex") === "0").length,
    };
  `, [FOLDER]);
  const inPopover = async (selector) => {
    await app.jsClick("#btn-sidebar-tools");
    await settle();
    await app.jsClick(selector);
    await settle();
    await app.jsClick("#btn-sidebar-tools");
    await settle();
  };

  const on = await state();
  check("el perfil actual es la primera fila del árbol, con su total, y la barra de contexto no lo repite",
    on.roots === 1 && on.first && on.name === on.label && on.count === on.total && on.expanded === "true" && !on.barVisible,
    JSON.stringify(on));
  check("lo que cuelga del perfil no se sangra, pero cuenta como un nivel más",
    on.indent === 0 && on.folderLevel === "2", JSON.stringify(on));

  // «Nueva carpeta» desde el menú del perfil: el campo sale dentro de su fila.
  const inline = await app.exec(`
    const header = document.querySelector("#connection-list > .ws-folder-item > .folder-header");
    const r = header.getBoundingClientRect();
    header.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 40, clientY: r.top + 8 }));
    document.querySelector('#context-menu [data-ctx="new-folder"]').click();
    const input = document.querySelector(".folder-inline-input");
    const inside = !!input && input.parentElement === header.nextElementSibling;
    input?.querySelector("input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return { inside, left: !!document.querySelector(".folder-inline-input") };
  `);
  check("«Nueva carpeta» sobre el perfil abre el campo dentro de su fila", inline.inside && !inline.left, JSON.stringify(inline));

  // Plegado: el teclado se queda en la única fila y un repintado no lo abre.
  await app.jsClick("#connection-list > .ws-folder-item > .folder-header");
  await settle();
  await inPopover("#btn-sidebar-folders-first");
  await inPopover("#btn-sidebar-folders-first");
  const folded = await state();
  check("el perfil plegado sigue plegado tras repintar, con una sola parada de teclado",
    folded.expanded === "false" && folded.stops === 1, JSON.stringify(folded));
  await app.jsClick("#connection-list > .ws-folder-item > .folder-header");
  await settle();

  await inPopover("#btn-sidebar-profile-root");
  const off = await state();
  const stored = await app.exec('return JSON.parse(localStorage.getItem("rustty-prefs")).sidebarProfileRoot;');
  check("apagar «Perfil en el árbol» devuelve la barra con el nombre y se recuerda",
    stored === false && off.roots === 0 && off.barVisible && off.folderLevel === "1", JSON.stringify({ off, stored }));
  await inPopover("#btn-sidebar-profile-root");
  const back = await state();
  check("al encenderla vuelve la fila, desplegada", back.roots === 1 && back.expanded === "true" && !back.barVisible, JSON.stringify(back));
}
