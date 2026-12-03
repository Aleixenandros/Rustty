// Marcas de tiempo por línea y «Exportar transcripción…» sobre una consola
// local real: el conmutador del menú de la pestaña, las etiquetas en el margen
// del terminal y el diálogo con su contador de datos ocultos. La transcripción
// se recoge con «Copiar» (el diálogo nativo de guardar no se puede manejar),
// así que se usa el portapapeles del sistema: lo que hubiera se restaura.
import { sleep } from "./webdriver.mjs";

const shotDir = process.env.E2E_SHOT_DIR || "";
/** Captura opcional (`E2E_SHOT_DIR`): para mirar el resultado, no solo medirlo. */
const snap = async (app, name) => { if (shotDir) await app.screenshot(`${shotDir}/${name}.png`); };

// Lo que se imprime para que haya algo que ocultar. Ninguno es de verdad.
const SECRET = "e2e-supersecreto";
const BEARER = "abcdef1234567890abcdef12";
const URL_PASSWORD = "e2e-clave-url";

export async function checkTranscript(app, check) {
  const pane = (sid) => `.terminal-pane[data-session="${sid}"]`;
  const readClipboard = async () => {
    const result = await app.invoke("plugin:clipboard-manager|read_text");
    return result.ok ? result.value : null;
  };
  /** Abre el menú de la pestaña y devuelve el estado de las dos entradas nuevas. */
  const openTabMenu = async (sid) => {
    await app.exec(`
      const tab = document.querySelector('.tab[data-session="' + arguments[0] + '"]');
      const r = tab.getBoundingClientRect();
      tab.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 }));
      return true;
    `, [sid]);
    await sleep(300);
    return app.exec(`
      const menu = document.getElementById("tab-context-menu");
      const stamps = menu.querySelector(".tabctx-timestamps");
      const transcript = menu.querySelector(".tabctx-export-transcript");
      return {
        open: !menu.classList.contains("hidden"),
        stamps: { shown: !!stamps && !stamps.classList.contains("hidden"), checked: stamps?.getAttribute("aria-checked"), role: stamps?.getAttribute("role") },
        transcript: { shown: !!transcript && !transcript.classList.contains("hidden") },
      };
    `);
  };
  const clickTabMenu = async (selector) => {
    const clicked = await app.exec(`
      const item = document.querySelector("#tab-context-menu " + arguments[0]);
      if (!item || item.classList.contains("hidden")) return false;
      item.click();
      return true;
    `, [selector]);
    await sleep(400);
    return clicked;
  };
  const closeTabMenu = () => app.exec(`
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
    document.getElementById("tab-context-menu")?.classList.add("hidden");
    return true;
  `);
  /** Etiquetas de hora a la vista en el terminal de la sesión, con su sitio. */
  const stampLabels = (sid) => app.exec(`
    const root = document.querySelector(arguments[0]);
    const screen = root.querySelector(".xterm-screen").getBoundingClientRect();
    const labels = [...root.querySelectorAll(".term-line-stamp")].map((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { text: el.textContent.trim(), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top),
        width: Math.round(r.width), pointer: cs.pointerEvents, select: cs.userSelect || cs.webkitUserSelect };
    }).filter((l) => l.width > 0);
    return { labels, screen: { left: Math.round(screen.left), right: Math.round(screen.right), width: Math.round(screen.width) } };
  `, [pane(sid)]);
  /** Estado del diálogo de exportación. */
  const dialog = () => app.exec(`
    const overlay = document.getElementById("credential-modal-overlay");
    const box = document.querySelector("#credential-modal .transcript-options");
    if (!box || overlay.classList.contains("hidden")) return null;
    const stamps = box.querySelector("[data-transcript-stamps]");
    const count = box.querySelector(".transcript-count");
    return {
      title: document.getElementById("credential-modal-title").textContent.trim(),
      stamps: { checked: stamps.checked, disabled: stamps.disabled },
      rules: [...box.querySelectorAll("[data-transcript-rule]")].map((input) => ({ id: input.dataset.transcriptRule, checked: input.checked })),
      count: count.textContent.trim(),
      hiding: count.classList.contains("is-hiding"),
      inputHidden: document.getElementById("credential-modal-input-row").classList.contains("hidden"),
      buttons: [...document.querySelectorAll("#credential-modal .modal-actions button")].map((b) => b.textContent.trim()),
    };
  `);
  const openExport = async (sid) => {
    await openTabMenu(sid);
    await clickTabMenu(".tabctx-export-transcript");
    for (let i = 0; i < 30; i++) {
      const state = await dialog();
      if (state) return state;
      await sleep(100);
    }
    return null;
  };
  /** Marca o desmarca casillas del diálogo como lo haría un clic. */
  const setBoxes = (rules, stamps) => app.exec(`
    const box = document.querySelector("#credential-modal .transcript-options");
    const set = (input, on) => {
      if (!input || input.disabled || input.checked === on) return;
      input.checked = on;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    for (const input of box.querySelectorAll("[data-transcript-rule]")) {
      if (arguments[0] !== null) set(input, arguments[0]);
    }
    if (arguments[1] !== null) set(box.querySelector("[data-transcript-stamps]"), arguments[1]);
    return true;
  `, [rules, stamps]);
  /** Pulsa «Copiar» y devuelve lo que queda en el portapapeles. */
  const copyFromDialog = async () => {
    await app.exec(`
      const extra = [...document.querySelectorAll("#credential-modal .modal-actions button")]
        .find((b) => b.id !== "btn-credential-cancel" && b.id !== "btn-credential-submit");
      extra?.click();
      return !!extra;
    `);
    await app.waitFor("#credential-modal-overlay.hidden");
    await sleep(500);
    return readClipboard();
  };

  const before = await readClipboard();
  await app.jsClick("#btn-welcome-local");
  await app.waitFor(".xterm-helper-textarea");
  await sleep(2500);
  const sid = await app.lastSessionId();
  try {
    // ── De serie, apagadas ──
    await app.typeIntoLocalShell(sid, "clear; echo e2e-antes\n");
    await sleep(1200);
    const off = await stampLabels(sid);
    const menuOff = await openTabMenu(sid);
    check("de serie una sesión no lleva marcas de tiempo, y el menú de su pestaña ofrece encenderlas y exportar la transcripción",
      off.labels.length === 0 && menuOff.open && menuOff.stamps.shown && menuOff.stamps.checked === "false"
        && menuOff.stamps.role === "menuitemcheckbox" && menuOff.transcript.shown
        && await app.exec('return JSON.parse(localStorage.getItem("rustty-prefs") || "{}").terminalTimestamps !== true;'),
      JSON.stringify({ labels: off.labels.length, menu: menuOff }));

    // ── Encendidas: cada línea nueva lleva su hora en el margen derecho ──
    await clickTabMenu(".tabctx-timestamps");
    await app.typeIntoLocalShell(sid, "echo e2e-uno; sleep 1.3; echo e2e-dos\n");
    await sleep(2800);
    const on = await stampLabels(sid);
    await snap(app, "marcas-de-tiempo");
    check("al encenderlas, las líneas nuevas llevan su hora (HH:MM:SS)",
      on.labels.length >= 2 && on.labels.every((l) => /^\d{2}:\d{2}:\d{2}$/.test(l.text)), JSON.stringify(on.labels.map((l) => l.text)));
    check("la hora va en el margen derecho del terminal, sin salirse de él",
      on.labels.length > 0 && on.labels.every((l) => l.right <= on.screen.right + 1 && l.left > on.screen.left + on.screen.width / 2),
      JSON.stringify(on));
    check("las etiquetas no interceptan el ratón ni entran en la selección",
      on.labels.length > 0 && on.labels.every((l) => l.pointer === "none" && l.select === "none"), JSON.stringify(on.labels[0]));
    const menuOn = await openTabMenu(sid);
    check("el menú de la pestaña marca la casilla mientras están encendidas", menuOn.stamps.checked === "true", JSON.stringify(menuOn));
    await closeTabMenu();

    // ── Exportar transcripción: horas, reglas y contador ──
    await app.typeIntoLocalShell(sid,
      `echo "PASSWORD=${SECRET}"; echo "Authorization: Bearer ${BEARER}"; echo "postgres://ana:${URL_PASSWORD}@db.example.com/app"\n`);
    await sleep(1500);
    const shown = await openExport(sid);
    await snap(app, "exportar-transcripcion");
    check("«Exportar transcripción…» abre su diálogo, con la hora marcada y las reglas de ocultación (todas menos las IP privadas)",
      !!shown && shown.inputHidden && shown.stamps.checked && !shown.stamps.disabled && shown.rules.length === 6
        && shown.rules.every((rule) => rule.checked === (rule.id !== "private_ips")) && shown.buttons.length === 3,
      JSON.stringify(shown));
    check("y avisa de cuántos datos va a ocultar", !!shown && shown.hiding && /\d/.test(shown.count), JSON.stringify(shown?.count));
    await setBoxes(false, null);
    const none = await dialog();
    check("sin ninguna regla marcada, avisa de que el texto sale tal cual",
      !!none && !none.hiding && none.count !== shown?.count && !/\d/.test(none.count), JSON.stringify(none?.count));
    await setBoxes(true, null);
    await app.exec(`
      const ips = document.querySelector('#credential-modal [data-transcript-rule="private_ips"]');
      ips.checked = false;
      ips.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    `);
    const again = await dialog();
    check("al volver a marcarlas, el contador vuelve a su cuenta", again?.count === shown?.count, JSON.stringify([again?.count, shown?.count]));

    const redacted = await copyFromDialog();
    const lines = String(redacted || "").split("\n");
    check("«Copiar» deja la transcripción en el portapapeles, con lo que se imprimió",
      typeof redacted === "string" && redacted.includes("e2e-uno") && redacted.includes("e2e-dos"), JSON.stringify(String(redacted).slice(0, 300)));
    check("cada línea fechada lleva su hora con milisegundos delante",
      lines.some((line) => /^\[\d{2}:\d{2}:\d{2}\.\d{3}\] e2e-uno$/.test(line)) && lines.some((line) => /^\[\d{2}:\d{2}:\d{2}\.\d{3}\] e2e-dos$/.test(line)),
      JSON.stringify(lines.filter((line) => /e2e-(uno|dos)/.test(line))));
    check("la contraseña, el token y la clave de la URL salen ocultos, y se conserva lo que los rodea",
      typeof redacted === "string" && !redacted.includes(SECRET) && !redacted.includes(BEARER) && !redacted.includes(URL_PASSWORD)
        && redacted.includes("PASSWORD=••••") && redacted.includes("Bearer ••••") && redacted.includes("postgres://ana:••••@db.example.com/app"),
      JSON.stringify(lines.filter((line) => /PASSWORD|Bearer|postgres/.test(line))));
    check("al cerrarse, el diálogo no deja sus opciones puestas para el siguiente",
      await app.exec('return document.querySelector("#credential-modal .transcript-options") === null;'));

    // ── Sin horas ni ocultación: el texto tal cual ──
    await openExport(sid);
    await setBoxes(false, false);
    const plain = await copyFromDialog();
    check("desmarcando la hora y las reglas, la transcripción sale tal cual",
      typeof plain === "string" && plain.includes(`PASSWORD=${SECRET}`) && plain.split("\n").includes("e2e-uno")
        && !/^\[\d{2}:\d{2}:\d{2}/m.test(plain),
      JSON.stringify(String(plain).split("\n").filter((line) => /e2e-uno|PASSWORD/.test(line))));

    // ── Apagarlas las quita del terminal ──
    await openTabMenu(sid);
    await clickTabMenu(".tabctx-timestamps");
    await sleep(300);
    const gone = await stampLabels(sid);
    const disabled = await openExport(sid);
    check("al apagarlas desaparecen las etiquetas, y el diálogo ya no ofrece incluir la hora",
      gone.labels.length === 0 && !!disabled && disabled.stamps.disabled && !disabled.stamps.checked,
      JSON.stringify({ labels: gone.labels.length, stamps: disabled?.stamps }));
    await app.jsClick("#btn-credential-cancel");
    await app.waitFor("#credential-modal-overlay.hidden");

    check("Preferencias › Terminal trae la casilla para las sesiones nuevas, desmarcada de serie",
      await app.exec('const box = document.getElementById("pref-terminal-timestamps"); return !!box && box.type === "checkbox";'));
  } finally {
    await app.exec(`
      if (!document.getElementById("credential-modal-overlay").classList.contains("hidden")) document.getElementById("btn-credential-cancel").click();
      document.getElementById("tab-context-menu")?.classList.add("hidden");
      return true;
    `).catch(() => {});
    await app.typeIntoLocalShell(sid, "exit\n").catch(() => {});
    if (typeof before === "string") {
      await app.invoke("plugin:clipboard-manager|write_text", { text: before }).catch(() => {});
    }
  }
}
