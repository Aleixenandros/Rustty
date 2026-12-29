// Clusters guardados de conexiones contra tres `sshd` reales, por la interfaz:
//
//   1. Selecciona tres conexiones en la barra lateral y, desde el menú
//      contextual, «Crear un cluster con las 3 conexiones seleccionadas…». El
//      diálogo nace con las tres marcadas, pide nombre y guarda el cluster en
//      las preferencias sincronizadas (fechando el bundle).
//   2. Un clic en la fila del cluster abre las tres en rejilla con la difusión
//      encendida (opción del cluster).
//   3. La etiqueta de una pane la excluye: lo tecleado en otra llega a las dos
//      restantes y no a ella; lo tecleado en ella se queda en ella.
//   4. El menú de la pestaña la vuelve a incluir.
//   5. Excluida otra vez, su shell termina y reconecta en su pestaña: sigue
//      fuera de la difusión.
//   6. Renombrar y eliminar desde el menú del cluster.
//   7. La fila pulsada en la barra lateral no se queda sombreada al cambiar o
//      cerrar pestañas; una selección múltiple, sí se conserva.
//
// Cada servidor escucha en su puerto y el comando escribe un fichero con el
// puerto del servidor (`${SSH_CONNECTION##* }`): así se sabe qué sesiones
// recibieron la entrada. La entrada se mete por el `textarea` de xterm, el
// mismo camino que el teclado (`onData` → `handleTerminalInput`).
import fs from "node:fs";
import path from "node:path";
import { startSshd } from "./sshd.mjs";
import { sleep } from "./webdriver.mjs";

const IDS = ["e2e-cl-a", "e2e-cl-b", "e2e-cl-c"];
const shotDir = process.env.E2E_SHOT_DIR || "";

export async function checkClusters(app, check, { sshd, workDir, home, children }) {
  const invoke = async (command, args) => {
    const result = await app.invoke(command, args);
    if (!result.ok) throw new Error(`${command}: ${result.reason}`);
    return result.value;
  };
  const servers = [];
  for (let i = 0; i < IDS.length; i++) {
    const server = await startSshd(sshd, path.join(workDir, `sshd-cluster-${i}`));
    children.push({ kill: server.stop });
    servers.push(server);
  }
  fs.mkdirSync(path.join(home, ".ssh"), { recursive: true });
  fs.appendFileSync(path.join(home, ".ssh/known_hosts"), servers.map((s) => `${s.knownHostsLine}\n`).join(""));
  const marks = path.join(workDir, "cluster-marcas");
  fs.mkdirSync(marks, { recursive: true });

  const all = await invoke("get_profiles");
  const base = all[0];
  if (!base) throw new Error("falta un perfil de partida para probar los clusters");
  await invoke("save_profiles", {
    profiles: IDS.map((id, i) => ({
      ...base,
      id,
      name: `e2e-cluster-${i + 1}`,
      group: null,
      host: "127.0.0.1",
      port: servers[i].port,
      username: servers[i].user,
      connection_type: "ssh",
      auth_type: "public_key",
      key_path: servers[i].clientKey,
      password_source: "own",
      keepass_entry_uuid: null,
      master_credential_id: null,
      extra_credentials: [],
      ssh_tunnels: [],
      proxy_jump: null,
      proxy_jump_profile_id: null,
      ignore_active_jump: true,
      auto_reconnect: null,
      tmux_control: false,
      remote_command: null,
    })),
  });
  // Sin salto activo de secciones anteriores: estas conexiones van directas.
  await app.exec(`
    const prefs = JSON.parse(localStorage.getItem("rustty-prefs") || "{}");
    prefs.activeJumpProfileId = null;
    localStorage.setItem("rustty-prefs", JSON.stringify(prefs));
    setTimeout(() => location.reload(), 50);
    return true;
  `);
  await sleep(2000);
  await app.waitForApp();
  await sleep(800);
  await app.exec(`
    const input = document.getElementById("sidebar-search");
    input.value = "e2e-cluster";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  `);
  await app.waitFor(`#connection-list .conn-item[data-id="${IDS[2]}"]`);

  // ── 1. Crear desde la selección múltiple ────────────────────────────────
  for (let i = 0; i < IDS.length; i++) {
    await app.exec(`
      const item = document.querySelector('#connection-list .conn-item[data-id="' + arguments[0] + '"]');
      item.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: arguments[1] }));
      return true;
    `, [IDS[i], i > 0]);
    await sleep(150);
  }
  await app.exec(`
    document.getElementById("context-menu").classList.add("hidden");
    const item = document.querySelector('#connection-list .conn-item[data-id="' + arguments[0] + '"]');
    const r = item.getBoundingClientRect();
    item.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 5 }));
    return true;
  `, [IDS[2]]);
  await app.waitFor("#context-menu:not(.hidden)");
  const ctxLabel = await app.exec("return document.getElementById('ctx-create-cluster-label').textContent;");
  check("el menú de la selección ofrece crear un cluster con las 3", /3/.test(String(ctxLabel)), String(ctxLabel));
  await app.jsClick('#context-menu [data-ctx="create-cluster"]');
  await app.waitFor("#cluster-edit-overlay:not(.hidden)");
  const dialog = await app.exec(`
    const boxes = [...document.querySelectorAll("#cluster-edit-members input[type=checkbox]")];
    return {
      checked: boxes.filter((b) => b.checked).map((b) => b.value),
      broadcast: document.getElementById("cluster-edit-broadcast").checked,
      layout: document.getElementById("cluster-edit-layout").value,
      focus: document.activeElement && document.activeElement.id,
    };
  `);
  check(
    "el diálogo nace con la selección marcada, rejilla y la difusión apagada",
    IDS.every((id) => dialog.checked.includes(id)) && dialog.checked.length === 3
      && dialog.broadcast === false && dialog.layout === "grid",
    JSON.stringify(dialog),
  );
  check("el foco empieza en el nombre", dialog.focus === "cluster-edit-name", String(dialog.focus));
  await app.jsClick("#btn-cluster-edit-save");
  await sleep(200);
  const nameError = await app.exec(`
    const err = document.getElementById("cluster-edit-error");
    return { shown: !err.classList.contains("hidden"), open: !document.getElementById("cluster-edit-overlay").classList.contains("hidden") };
  `);
  check("sin nombre no se guarda y lo dice", nameError.shown && nameError.open, JSON.stringify(nameError));
  const before = await app.exec("return JSON.parse(localStorage.getItem('rustty-prefs') || '{}')._prefsUpdatedAt || null;");
  await app.exec(`
    document.getElementById("cluster-edit-name").value = "Granja e2e";
    document.getElementById("cluster-edit-broadcast").checked = true;
    document.getElementById("btn-cluster-edit-save").click();
    return true;
  `);
  await sleep(400);
  const saved = await app.exec(`
    const prefs = JSON.parse(localStorage.getItem("rustty-prefs") || "{}");
    const section = document.getElementById("sidebar-clusters");
    return {
      clusters: prefs.connectionClusters || null,
      ts: prefs._prefsUpdatedAt || null,
      visible: !section.classList.contains("hidden"),
      rows: [...section.querySelectorAll(".cluster-row-name")].map((n) => n.textContent),
      count: (section.querySelector(".cluster-row-count") || {}).textContent,
    };
  `);
  const cluster = saved.clusters && saved.clusters[0];
  check(
    "el cluster se guarda en las preferencias sincronizadas con sus tres conexiones y la difusión",
    !!cluster && cluster.name === "Granja e2e" && JSON.stringify(cluster.members) === JSON.stringify(IDS)
      && cluster.broadcast === true && cluster.layout === "grid",
    JSON.stringify(saved.clusters),
  );
  check("crear un cluster fecha el bundle de preferencias", !!saved.ts && saved.ts !== before, `${before} → ${saved.ts}`);
  check(
    "la barra lateral enseña la sección con el cluster y sus 3 conexiones",
    saved.visible && saved.rows.length === 1 && saved.rows[0] === "Granja e2e" && saved.count === "3",
    JSON.stringify(saved),
  );

  // ── 2. Abrir con un clic: rejilla y difusión ─────────────────────────────
  const tabsBefore = await app.exec("return [...document.querySelectorAll('.tab[data-session]')].map((t) => t.dataset.session);");
  await app.jsClick("#sidebar-clusters .cluster-row");
  const sids = [];
  const started = Date.now();
  while (Date.now() - started < 60000) {
    const state = await app.exec(`
      const overlay = document.getElementById("credential-modal-overlay");
      const before = arguments[0];
      const tabs = [...document.querySelectorAll('.tab[data-session]')].filter((t) => !before.includes(t.dataset.session));
      return {
        prompt: !overlay.classList.contains("hidden"),
        tabs: tabs.map((t) => ({ sid: t.dataset.session, dot: (t.querySelector(".tab-dot") || {}).className || "" })),
        opening: !!document.querySelector("#sidebar-clusters .cluster-item.is-opening"),
      };
    `, [tabsBefore]);
    if (state.prompt) {
      // Clave sin passphrase y sin keyring en el bus de la prueba: vacía.
      await app.exec(`
        const remember = document.getElementById("credential-modal-remember");
        if (remember) remember.checked = false;
        document.getElementById("credential-modal-input").value = "";
        document.getElementById("btn-credential-submit").click();
        return true;
      `);
      await sleep(300);
      continue;
    }
    if (!state.opening && state.tabs.length === 3 && state.tabs.every((t) => /connected/.test(t.dot))) {
      sids.push(...state.tabs.map((t) => t.sid));
      break;
    }
    await sleep(300);
  }
  check("abrir el cluster conecta sus tres conexiones", sids.length === 3, JSON.stringify(sids));
  if (sids.length !== 3) return;
  await sleep(500);
  const view = await app.exec(`
    const split = document.querySelector("#terminals-container .view-split");
    return {
      grid: !!split && split.classList.contains("split-grid"),
      parts: split ? split.querySelectorAll(".view-part .terminal-pane").length : 0,
      broadcast: document.querySelector('#view-layout-bar button[data-action="broadcast"]').classList.contains("active"),
      receiving: document.querySelectorAll(".terminal-pane.pane-broadcasting").length,
      chips: [...document.querySelectorAll(".terminal-pane .pane-bcast-chip")].map((c) => c.textContent.trim()),
    };
  `);
  check(
    "las tres sesiones quedan juntas en rejilla con la difusión encendida",
    view.grid && view.parts === 3 && view.broadcast && view.receiving === 3 && view.chips.length === 3,
    JSON.stringify(view),
  );
  if (shotDir) await app.screenshot(path.join(shotDir, "cluster-rejilla.png")).catch(() => {});

  // Orden de la vista: el del cluster.
  const order = await app.exec(`
    return [...document.querySelectorAll("#terminals-container .view-split .terminal-pane")].map((p) => p.dataset.session);
  `);
  const [s1, s2, s3] = order;
  const portOf = Object.fromEntries(order.map((sid, i) => [sid, servers[i].port]));

  const typeIn = (sid, text) => app.exec(`
    const ta = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"] .xterm-helper-textarea');
    if (!ta) return false;
    ta.focus();
    ta.dispatchEvent(new InputEvent("input", { data: arguments[1], inputType: "insertText", bubbles: true, cancelable: true }));
    return true;
  `, [sid, text]);
  const marked = (prefix) => fs.readdirSync(marks).filter((f) => f.startsWith(prefix)).map((f) => Number(f.slice(prefix.length))).sort();
  const waitMarks = async (prefix, n) => {
    for (let i = 0; i < 40 && marked(prefix).length < n; i++) await sleep(250);
    await sleep(600); // por si llega alguna de más
    return marked(prefix);
  };
  const touch = (prefix) => `touch "${marks}/${prefix}\${SSH_CONNECTION##* }"\r`;
  const sorted = (list) => [...list].sort((a, b) => a - b);

  // ── 3. Excluir con la etiqueta de la pane ───────────────────────────────
  await app.exec(`
    const chip = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"] .pane-bcast-chip');
    chip.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    chip.click();
    return true;
  `, [s2]);
  await sleep(200);
  const excludedState = await app.exec(`
    const pane = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"]');
    const tab = document.querySelector('.tab[data-session="' + arguments[0] + '"]');
    const chip = pane.querySelector(".pane-bcast-chip");
    return {
      pane: pane.classList.contains("pane-broadcast-excluded") && !pane.classList.contains("pane-broadcasting"),
      chip: chip.classList.contains("is-excluded") && chip.getAttribute("aria-pressed") === "true",
      tab: tab.classList.contains("is-broadcast-excluded"),
      said: (tab.querySelector(".tab-state") || {}).textContent || "",
    };
  `, [s2]);
  check(
    "la etiqueta excluye la sesión y la pane, la etiqueta y la pestaña lo dicen",
    excludedState.pane && excludedState.chip && excludedState.tab && /excluida/.test(excludedState.said),
    JSON.stringify(excludedState),
  );
  if (shotDir) await app.screenshot(path.join(shotDir, "cluster-excluida.png")).catch(() => {});

  await typeIn(s1, touch("a-"));
  const gotA = await waitMarks("a-", 2);
  check(
    "lo tecleado en una pane llega a las demás salvo a la excluida",
    JSON.stringify(gotA) === JSON.stringify(sorted([portOf[s1], portOf[s3]])),
    JSON.stringify({ got: gotA, excluded: portOf[s2] }),
  );
  await typeIn(s2, touch("b-"));
  const gotB = await waitMarks("b-", 1);
  check(
    "lo tecleado en la excluida se queda en ella",
    JSON.stringify(gotB) === JSON.stringify([portOf[s2]]),
    JSON.stringify(gotB),
  );

  // ── 4. Volver a incluirla desde el menú de la pestaña ────────────────────
  await app.exec(`
    const tab = document.querySelector('.tab[data-session="' + arguments[0] + '"]');
    const r = tab.getBoundingClientRect();
    tab.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 }));
    return true;
  `, [s2]);
  await app.waitFor("#tab-context-menu:not(.hidden)");
  const tabItem = await app.exec(`
    const item = document.querySelector('#tab-context-menu [data-tabctx="toggle-broadcast-exclude"]');
    return { visible: !item.classList.contains("hidden"), checked: item.getAttribute("aria-checked") };
  `);
  check("el menú de la pestaña ofrece la exclusión, marcada", tabItem.visible && tabItem.checked === "true", JSON.stringify(tabItem));
  await app.jsClick('#tab-context-menu [data-tabctx="toggle-broadcast-exclude"]');
  await sleep(200);
  await typeIn(s1, touch("c-"));
  const gotC = await waitMarks("c-", 3);
  check(
    "reincluida, vuelve a recibir la difusión",
    JSON.stringify(gotC) === JSON.stringify(sorted(servers.map((s) => s.port))),
    JSON.stringify(gotC),
  );

  // ── 5. Una sesión excluida que reconecta sigue excluida ──────────────────
  await app.exec(`
    document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"] .pane-bcast-chip').click();
    return true;
  `, [s2]);
  await app.exec(
    "window.__TAURI_INTERNALS__.invoke('ssh_send_input', { sessionId: arguments[0], data: Array.from(new TextEncoder().encode('exit\\n')) }); return true;",
    [s2],
  );
  let closed = false;
  for (let i = 0; i < 60 && !closed; i++) {
    closed = await app.exec(`
      const dot = document.querySelector('.tab[data-session="' + arguments[0] + '"] .tab-dot');
      return !!dot && /error|closed/.test(dot.className);
    `, [s2]);
    if (!closed) await sleep(250);
  }
  check("la shell de la excluida termina", closed);
  await app.exec(`
    const btn = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"] .terminal-reconnect-btn');
    if (btn) btn.click();
    return !!btn;
  `, [s2]);
  let reconnected = false;
  for (let i = 0; i < 160 && !reconnected; i++) {
    const state = await app.exec(`
      const overlay = document.getElementById("credential-modal-overlay");
      const dot = document.querySelector('.tab[data-session="' + arguments[0] + '"] .tab-dot');
      return { prompt: !overlay.classList.contains("hidden"), dot: dot ? dot.className : "" };
    `, [s2]);
    if (state.prompt) {
      await app.exec(`
        const remember = document.getElementById("credential-modal-remember");
        if (remember) remember.checked = false;
        document.getElementById("credential-modal-input").value = "";
        document.getElementById("btn-credential-submit").click();
        return true;
      `);
    }
    reconnected = /\bconnected\b/.test(state.dot);
    if (!reconnected) await sleep(250);
  }
  check("reconecta en su pestaña", reconnected);
  const stillOut = await app.exec(`
    const pane = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"]');
    return pane.classList.contains("pane-broadcast-excluded");
  `, [s2]);
  check("tras reconectar sigue excluida de la difusión", stillOut === true);
  await sleep(800);
  await typeIn(s3, touch("d-"));
  const gotD = await waitMarks("d-", 2);
  check(
    "y la difusión la sigue saltando",
    JSON.stringify(gotD) === JSON.stringify(sorted([portOf[s1], portOf[s3]])),
    JSON.stringify(gotD),
  );

  // ── 6. Renombrar y eliminar desde el menú del cluster ────────────────────
  const openMenu = async () => {
    await app.jsClick("#sidebar-clusters .cluster-row-more");
    await app.waitFor("#cluster-menu:not(.hidden)");
  };
  await openMenu();
  await app.jsClick('#cluster-menu [data-cluster-menu="rename"]');
  await app.waitFor("#credential-modal-overlay:not(.hidden)");
  await app.exec(`
    document.getElementById("credential-modal-input").value = "Granja renombrada";
    document.getElementById("btn-credential-submit").click();
    return true;
  `);
  await sleep(400);
  const renamed = await app.exec(`
    const prefs = JSON.parse(localStorage.getItem("rustty-prefs") || "{}");
    return {
      stored: (prefs.connectionClusters || []).map((c) => c.name),
      row: (document.querySelector("#sidebar-clusters .cluster-row-name") || {}).textContent,
    };
  `);
  check(
    "renombrar cambia el cluster guardado y su fila",
    renamed.stored.length === 1 && renamed.stored[0] === "Granja renombrada" && renamed.row === "Granja renombrada",
    JSON.stringify(renamed),
  );
  await openMenu();
  await app.jsClick('#cluster-menu [data-cluster-menu="delete"]');
  await app.waitFor("#credential-modal-overlay:not(.hidden)");
  await app.jsClick("#btn-credential-submit");
  await sleep(400);
  const removed = await app.exec(`
    const prefs = JSON.parse(localStorage.getItem("rustty-prefs") || "{}");
    return {
      stored: prefs.connectionClusters,
      hidden: document.getElementById("sidebar-clusters").classList.contains("hidden"),
    };
  `);
  const profilesLeft = (await invoke("get_profiles")).filter((p) => IDS.includes(p.id)).length;
  check(
    "eliminar el cluster lo quita y esconde la sección, sin borrar sus conexiones",
    Array.isArray(removed.stored) && removed.stored.length === 0 && removed.hidden && profilesLeft === 3,
    JSON.stringify({ ...removed, profilesLeft }),
  );

  // ── 7. La selección de la barra lateral sigue a la pestaña activa ────────
  const clickRow = (id, ctrlKey = false) => app.exec(`
    const item = document.querySelector('#connection-list .conn-item[data-id="' + arguments[0] + '"]');
    item.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: arguments[1] }));
    return true;
  `, [id, ctrlKey]);
  const clickTab = async (sid) => {
    await app.exec('document.querySelector(\'.tab[data-session="\' + arguments[0] + \'"]\').click(); return true;', [sid]);
    await sleep(300);
  };
  const highlighted = () => app.exec(`
    const ids = (sel) => [...document.querySelectorAll("#connection-list .conn-item" + sel)].map((el) => el.dataset.id).sort();
    return { active: ids(".active"), selected: ids(".selected") };
  `);
  await clickTab(s3);
  await clickRow(IDS[0]);
  await clickRow(IDS[1], true);
  await clickTab(s2);
  const multi = await highlighted();
  check("cambiar de pestaña conserva una selección múltiple",
    multi.selected.includes(IDS[0]) && multi.selected.includes(IDS[1]), JSON.stringify(multi));
  await clickRow(IDS[0]);
  await clickTab(s1);
  await app.exec('document.querySelector(\'.tab[data-session="\' + arguments[0] + \'"] .tab-close\').click(); return true;', [s1]);
  await app.waitFor("#credential-modal-overlay:not(.hidden)");
  await app.jsClick("#btn-credential-submit");
  for (let i = 0; i < 40 && await app.exec('return !!document.querySelector(\'.tab[data-session="\' + arguments[0] + \'"]\');', [s1]); i++) await sleep(100);
  await sleep(300);
  const afterClose = await highlighted();
  check("al cerrar una conexión, su fila no se queda sombreada junto a la activa",
    afterClose.active.length === 1 && afterClose.active[0] !== IDS[0]
      && JSON.stringify(afterClose.selected) === JSON.stringify(afterClose.active), JSON.stringify(afterClose));

  // La barra de la izquierda y el icono llevan el color del estado: verde conectada, rojo
  // desconectada (la shell termina y la pestaña sigue abierta).
  const bar = (id) => app.exec(`
    const row = document.querySelector('#connection-list .conn-item[data-id="' + arguments[0] + '"]');
    const probe = document.body.appendChild(document.createElement("i"));
    const color = (v) => { probe.style.color = "var(" + v + ")"; return getComputedStyle(probe).color; };
    const css = getComputedStyle(row, "::before");
    const icon = getComputedStyle(row.querySelector(".conn-item-icon")).color;
    const out = { bar: css.content === "none" ? null : css.backgroundColor, icon, green: color("--green"), red: color("--red"), cls: row.className };
    probe.remove();
    return out;
  `, [id]);
  const barOf = { [s2]: IDS[1], [s3]: IDS[2] };
  const connectedBars = [await bar(barOf[s2]), await bar(barOf[s3])];
  check("la barra y el icono de una conexión conectada son verdes, esté o no en la pestaña activa",
    connectedBars.every((b) => b.bar && b.bar === b.green && b.icon === b.green), JSON.stringify(connectedBars));
  const idle = await bar(IDS[0]);
  check("una conexión sin pestañas no lleva barra ni el color de estado en el icono",
    idle.bar === null && idle.icon !== idle.green && idle.icon !== idle.red, JSON.stringify(idle));
  await clickTab(s3);
  await app.invoke("ssh_send_input", { sessionId: s3, data: [...Buffer.from("exit\n")] });
  let dropped = await bar(barOf[s3]);
  for (let i = 0; i < 40 && !/state-closed/.test(dropped.cls); i++) { await sleep(250); dropped = await bar(barOf[s3]); }
  await sleep(500); // el icono cambia de color con una transición corta
  dropped = await bar(barOf[s3]);
  check("al desconectarse, su barra y su icono pasan a rojo mientras la pestaña siga abierta",
    dropped.bar === dropped.red && dropped.icon === dropped.red, JSON.stringify(dropped));
  if (shotDir) await app.screenshot(path.join(shotDir, "barra-estado.png")).catch(() => {});

  // Limpieza: cerrar las sesiones del cluster y quitar el filtro.
  for (const sid of sids) await app.invoke("ssh_disconnect", { sessionId: sid });
  await app.exec(`
    const input = document.getElementById("sidebar-search");
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  `);
}
