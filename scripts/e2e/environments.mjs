// Entornos definidos por el usuario (`modules/environments.js`) y orden del
// formulario de conexión, por la interfaz y sin servidores reales.
//
// Crea dos conexiones, añade un entorno con el «+» del formulario, lo guarda en
// una de ellas y comprueba la insignia; después lo renombra y borra otro desde
// Preferencias, y mira que sus conexiones pasan al destino elegido.
import { sleep } from "./webdriver.mjs";

const IDS = ["e2e-env-a", "e2e-env-b"];

export async function checkEnvironments(app, check, shot = null) {
  const invoke = async (command, args) => {
    const result = await app.invoke(command, args);
    if (!result.ok) throw new Error(`${command}: ${result.reason}`);
    return result.value;
  };
  const envOf = async () => Object.fromEntries((await invoke("get_profiles")).filter((p) => IDS.includes(p.id)).map((p) => [p.id, p.environment]));
  const readPrefs = () => app.exec('return JSON.parse(localStorage.getItem("rustty-prefs") || "{}");');
  const setValue = (selector, value, type = "input") => app.exec(`
    const el = document.querySelector(arguments[0]);
    el.value = arguments[1];
    el.dispatchEvent(new Event(arguments[2], { bubbles: true }));
    return true;`, [selector, value, type]);
  const openEdit = async (id) => {
    await app.exec(`
      const el = document.querySelector('#connection-list .conn-item[data-id="' + arguments[0] + '"]');
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 5 }));
      return true;`, [id]);
    await sleep(250);
    await app.jsClick('#context-menu [data-ctx="edit-conn"]');
    await app.waitFor("#modal-overlay:not(.hidden)");
    await sleep(500);
  };
  const openSecurity = async () => {
    await app.jsClick("#rail-btn-settings");
    await app.waitFor("#modal-prefs-overlay:not(.hidden)");
    await sleep(500);
    await app.jsClick('[data-prefs-tab="security"]');
    await sleep(300);
    await app.exec('document.getElementById("environments-body").closest(".settings-row").scrollIntoView({ block: "center" }); return true;');
  };
  const savePrefs = async () => {
    await app.jsClick("#btn-prefs-save");
    await app.waitFor("#modal-prefs-overlay.hidden");
    await sleep(700);
  };
  const badge = (id) => app.exec(`
    const el = document.querySelector('#connection-list .conn-item[data-id="' + arguments[0] + '"] .env-badge');
    return el ? { text: el.textContent, cls: el.className } : null;`, [id]);

  const all = await invoke("get_profiles");
  const base = all.find((p) => p.id === "e2e-sync") || all[0];
  if (!base) throw new Error("falta un perfil de partida para probar los entornos");
  const before = await readPrefs();
  const previous = before.environments;
  await invoke("save_profiles", {
    profiles: IDS.map((id, i) => ({
      ...base, id, name: `e2e-entorno-${i + 1}`, host: `env-${i + 1}.example.com`, group: null, port: 22, username: "ana",
      auth_type: "password", password_source: "own", connection_type: "ssh", environment: i ? "stage" : null,
      updated_at: "2026-01-01T00:00:00.000Z",
    })),
  });
  await app.exec("setTimeout(() => location.reload(), 50); return true;");
  await sleep(2000);
  await app.waitForApp();
  await sleep(800);

  const showOnly = (query) => app.exec(`
    const input = document.getElementById("sidebar-search");
    input.value = arguments[0];
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;`, [query]);
  await showOnly("e2e-entorno");
  await sleep(400);

  try {
    // ── Orden del formulario y usuario de ejemplo ────────────────
    await openEdit(IDS[0]);
    const order = await app.exec(`
      const top = (id) => document.getElementById(id).getBoundingClientRect();
      const auth = top("field-auth-type"), source = top("field-password-source"), user = top("f-user"), pass = top("field-password");
      return { auth: auth.top, source: source.top, user: user.top, pass: pass.top, widths: [auth.width, source.width], ph: document.getElementById("f-user").placeholder };`);
    check("el formulario pregunta cómo se entra antes de pedir usuario y contraseña",
      order.auth < order.user && Math.abs(order.auth - order.source) < 2 && order.source < order.pass, JSON.stringify(order));
    check("el usuario de ejemplo de SSH es root", order.ph === "root", order.ph);
    await setValue("#f-conn-type", "rdp", "change");
    const rdp = await app.exec('return document.getElementById("f-user").placeholder;');
    check("y el de RDP, la cuenta de Windows", /^Admin/.test(rdp), rdp);
    await setValue("#f-conn-type", "ssh", "change");

    await app.jsClick("#btn-add-extra-cred");
    await sleep(250);
    const extra = await app.exec(`
      const row = document.querySelector("#extra-creds-list .extra-cred-row");
      const top = (sel) => { const el = row.querySelector(sel); return (el.closest(".custom-select") || el).getBoundingClientRect().top; };
      return { auth: top(".extra-cred-auth"), user: top(".extra-cred-user"), ph: row.querySelector(".extra-cred-user").placeholder, focused: row.contains(document.activeElement) };`);
    check("un usuario adicional también empieza por el tipo de autenticación",
      extra.auth < extra.user && extra.ph === "root" && extra.focused, JSON.stringify(extra));
    if (shot) await shot("entornos-usuario-adicional");
    await app.jsClick("#extra-creds-list .extra-cred-remove");

    // ── El «+» del formulario ────────────────────────────────────
    await app.jsClick("#btn-env-add");
    await sleep(200);
    await setValue("#env-new-name", "prod");
    await app.jsClick("#btn-env-new-save");
    const dup = await app.exec('const e = document.getElementById("env-new-error"); return { shown: !e.classList.contains("hidden"), text: e.textContent };');
    check("no deja repetir el nombre de un entorno", dup.shown && dup.text.length > 5, JSON.stringify(dup));
    await setValue("#env-new-name", "<b>QA</b>");
    await setValue("#env-new-name", "QA & co");
    await setValue("#env-new-color", "teal", "change");
    await app.exec('document.getElementById("env-new-critical").checked = true; return true;');
    if (shot) await shot("entornos-formulario");
    await app.jsClick("#btn-env-new-save");
    await sleep(300);
    const added = await app.exec(`return {
      value: document.getElementById("f-environment").value,
      options: [...document.getElementById("f-environment").options].map((o) => o.textContent),
      closed: document.getElementById("env-quick-add").classList.contains("hidden"),
      formOpen: !document.getElementById("modal-overlay").classList.contains("hidden"),
    };`);
    check("el «+» crea el entorno, lo deja elegido y no cierra el formulario",
      added.value === "qa-co" && added.options.at(-1) === "QA & co" && added.closed && added.formOpen, JSON.stringify(added));
    await app.jsClick("#btn-modal-save-only");
    await app.waitFor("#modal-overlay.hidden");
    await sleep(500);
    const qa = await badge(IDS[0]);
    check("la conexión enseña su entorno nuevo, con su color y como producción",
      qa?.text === "QA & co" && /env-c-teal/.test(qa.cls) && /env-critical/.test(qa.cls) && (await envOf())[IDS[0]] === "qa-co", JSON.stringify(qa));

    // ── Preferencias: renombrar, y borrar uno en uso ─────────────
    await openSecurity();
    const rows = await app.exec('return [...document.querySelectorAll("#environments-body tr")].map((tr) => tr.querySelector(".env-name").value);');
    check("Preferencias lista los de serie y el añadido", rows.join("|") === "PROD|STAGE|DEV|QA & co", rows.join("|"));
    await setValue('#environments-body tr[data-env-key="qa-co"] .env-name', "QA");
    await app.jsClick('#environments-body tr[data-env-key="qa-co"] .env-up');
    await app.jsClick('#environments-body tr[data-env-key="stage"] .env-delete');
    await sleep(200);
    const removed = await app.exec('const r = document.querySelector("#environments-body .env-removed"); return r ? r.textContent.replace(/\\s+/g, " ") : "";');
    check("borrar un entorno en uso dice cuántas conexiones lo tienen y pregunta a dónde van", /STAGE/.test(removed) && /1/.test(removed), removed.slice(0, 160));
    await setValue('#environments-body tr[data-env-key="stage"] .env-move', "qa-co", "change");
    if (shot) await shot("entornos-preferencias");
    check("nada cambia hasta guardar", (await envOf())[IDS[1]] === "stage");
    await savePrefs();
    const after = await envOf();
    const list = (await readPrefs()).environments.map((e) => `${e.id}:${e.name}`).join("|");
    check("al guardar, sus conexiones pasan al elegido y la lista queda ordenada",
      after[IDS[1]] === "qa-co" && list === "prod:PROD|qa-co:QA|dev:DEV", JSON.stringify({ after, list }));
    const both = [await badge(IDS[0]), await badge(IDS[1])];
    check("renombrar cambia la insignia de todas sin tocar las conexiones", both.every((b) => b?.text === "QA"), JSON.stringify(both));

    // ── Cancelar no toca nada; un id desconocido no se pierde ────
    await openSecurity();
    await app.jsClick('#environments-body tr[data-env-key="dev"] .env-delete');
    await app.jsClick("#btn-prefs-cancel");
    await sleep(400);
    check("cancelar deja la lista como estaba", (await readPrefs()).environments.length === 3);
  } finally {
    await showOnly("").catch(() => {});
    await app.exec(`
      document.getElementById("modal-overlay").classList.add("hidden");
      document.getElementById("modal-prefs-overlay").classList.add("hidden");
      return true;`).catch(() => {});
    await app.invoke("delete_profiles", { ids: IDS });
    await app.exec(`
      const prefs = JSON.parse(localStorage.getItem("rustty-prefs") || "{}");
      if (arguments[0] === null) delete prefs.environments; else prefs.environments = arguments[0];
      localStorage.setItem("rustty-prefs", JSON.stringify(prefs));
      setTimeout(() => location.reload(), 50);
      return true;`, [previous ?? null]).catch(() => {});
    await sleep(2000);
    await app.waitForApp();
    await sleep(500);
  }
}
