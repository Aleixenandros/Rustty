// Soltar ficheros del SO sobre el terminal de una sesión SSH, contra un `sshd`
// real: el terminal anuncia su carpeta (OSC 7), se sueltan un fichero con
// espacio en el nombre y una carpeta, se confirma el diálogo, la subida va por
// SFTP a esa carpeta y las rutas remotas se pegan en el prompt. Como el `sshd`
// de prueba sirve el disco real, lo «remoto» son carpetas del directorio de
// trabajo, y lo pegado se comprueba ejecutándolo: delante va un `cp -r ` y
// detrás el destino, así que la copia solo existe si las rutas llegaron bien
// citadas.
//
// El arrastre nativo no se puede hacer desde WebDriver: Tauri lo entrega al
// webview como eventos `tauri://drag-*` con las rutas y la posición física, y
// aquí se emiten esos mismos eventos por el IPC (`plugin:event|emit`).

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { startSshd } from "./sshd.mjs";
import { sleep } from "./webdriver.mjs";

const PROFILE_NAME = "e2e-ssh-drop";

/**
 * @param {any} app Sesión WebDriver (`webdriver.mjs`).
 * @param {(name: string, ok: boolean, detail?: string) => void} check
 * @param {{ sshd: string, workDir: string, home: string, children: any[],
 *   importProfile: (profile: object) => void }} ctx
 */
export async function checkSshTerminalDrop(app, check, { sshd, workDir, home, children, importProfile }) {
  const sshdLog = path.join(workDir, "sshd-drop.log");
  const server = await startSshd(sshd, path.join(workDir, "sshd-drop"), { logFile: sshdLog });
  children.push({ kill: server.stop });
  fs.mkdirSync(path.join(home, ".ssh"), { recursive: true });
  fs.appendFileSync(path.join(home, ".ssh/known_hosts"), `${server.knownHostsLine}\n`);
  importProfile({
    name: PROFILE_NAME,
    host: "127.0.0.1",
    port: server.port,
    username: server.user,
    auth_type: "public_key",
    key_path: server.clientKey,
    connection_type: "ssh",
  });

  // Lo que se suelta (un fichero con espacio y comilla, y una carpeta) y la
  // carpeta «remota» en la que está el terminal.
  const localDir = path.join(workDir, "drop-local");
  const remoteDir = path.join(workDir, "drop-remoto");
  const copyDir = path.join(workDir, "drop-copia");
  for (const dir of [path.join(localDir, "carpeta"), remoteDir, copyDir]) fs.mkdirSync(dir, { recursive: true });
  const fileName = "informe final's.txt";
  fs.writeFileSync(path.join(localDir, fileName), "hola\n");
  fs.writeFileSync(path.join(localDir, "carpeta", "dentro.txt"), "dentro\n");

  await app.exec("setTimeout(() => location.reload(), 50); return true;");
  await sleep(2000);
  await app.waitForApp();
  await sleep(800);

  // Chips de «Acceso rápido»: abren el formulario con el protocolo ya elegido
  // y su puerto por defecto.
  await app.jsClick('.dashboard-proto-chip[data-new-type="vnc"]');
  await sleep(600);
  const chipForm = await app.exec(`
    const overlay = document.getElementById("modal-overlay");
    return {
      open: !overlay.classList.contains("hidden"),
      type: document.getElementById("f-conn-type").value,
      port: document.getElementById("f-port").value,
    };
  `);
  check(
    "el chip VNC del inicio abre el formulario con VNC y su puerto",
    chipForm.open && chipForm.type === "vnc" && chipForm.port === "5900",
    JSON.stringify(chipForm),
  );
  await app.jsClick("#btn-modal-cancel");
  await sleep(400);
  await app.exec(`
    const input = document.getElementById("sidebar-search");
    input.value = arguments[0];
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  `, [PROFILE_NAME]);
  let listed = false;
  for (let i = 0; i < 40 && !listed; i++) {
    listed = await app.exec(`
      return [...document.querySelectorAll('#connection-list .conn-item[data-id]')]
        .some((el) => el.textContent.includes(arguments[0]));
    `, [PROFILE_NAME]);
    if (!listed) await sleep(250);
  }
  if (!listed) {
    const profiles = await app.invoke("get_profiles");
    const names = profiles.ok ? profiles.value.map((p) => p.name).join(", ") : profiles.reason;
    check("el perfil SSH importado sale en la barra lateral", false, `perfiles: ${names}`);
    return;
  }
  const before = await app.exec("return [...document.querySelectorAll('.tab[data-session]')].map((t) => t.dataset.session);");
  await app.exec(`
    const item = [...document.querySelectorAll('#connection-list .conn-item[data-id]')]
      .find((el) => el.textContent.includes(arguments[0]));
    item.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    return true;
  `, [PROFILE_NAME]);
  let sid = null;
  let state = null;
  for (let i = 0; i < 120 && !sid; i++) {
    state = await app.exec(`
      const tab = [...document.querySelectorAll('.tab[data-session]')].find((t) => !arguments[0].includes(t.dataset.session));
      const overlay = document.getElementById("credential-modal-overlay");
      return {
        sid: tab ? tab.dataset.session : null,
        dot: tab ? tab.querySelector(".tab-dot")?.className || "" : "",
        prompt: overlay && !overlay.classList.contains("hidden")
          ? document.getElementById("credential-modal-message").textContent : "",
      };
    `, [before]);
    if (state.prompt) {
      // Passphrase de la clave de prueba: no tiene; se contesta vacía.
      await app.exec(`
        document.getElementById("credential-modal-remember").checked = false;
        document.getElementById("credential-modal-input").value = "";
        document.getElementById("btn-credential-submit").click();
        return true;
      `);
    } else if (state.sid && /connected/.test(state.dot)) {
      sid = state.sid;
    }
    if (!sid) await sleep(250);
  }
  // Si no conecta, lo que dijo el servidor (autenticación, PTY…) va al detalle.
  const serverLog = () => (fs.existsSync(sshdLog)
    ? fs.readFileSync(sshdLog, "utf8").split("\n")
      .filter((l) => /fatal|error|fail|denied|refus|accepted|invalid|bad/i.test(l))
      .slice(-10).join(" | ")
    : "");
  check(
    "abre una sesión SSH contra el sshd real para soltarle ficheros",
    Boolean(sid),
    sid ? "" : `${JSON.stringify(state)} · sshd: ${serverLog()}`,
  );
  if (!sid) return;
  await sleep(1500);

  const send = (text) => app.exec(
    "window.__TAURI_INTERNALS__.invoke('ssh_send_input', { sessionId: arguments[0], data: Array.from(new TextEncoder().encode(arguments[1])) }); return true;",
    [sid, text],
  );
  // El shell anuncia su carpeta en cada prompt, como el gancho de Rustty.
  await send(` PROMPT_COMMAND='printf "\\033]7;file://e2e%s\\033\\\\" "$PWD"'; cd '${remoteDir}'\n`);
  let cwd = "";
  for (let i = 0; i < 40 && cwd !== remoteDir; i++) {
    await sleep(250);
    cwd = await app.exec("return document.getElementById('status-cwd')?.title || '';");
  }
  check("el terminal SSH conoce su carpeta por OSC 7", cwd === remoteDir, cwd);

  const emit = (event, payload) => app.invoke("plugin:event|emit", { event, payload });
  const position = await app.exec(`
    const area = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"] .term-area');
    const r = area.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    return { x: Math.round((r.left + r.width / 2) * dpr), y: Math.round((r.top + r.height / 2) * dpr) };
  `, [sid]);
  const paths = [path.join(localDir, fileName), path.join(localDir, "carpeta")];
  await emit("tauri://drag-enter", { paths, position });
  await emit("tauri://drag-over", { position });
  await sleep(300);
  const highlighted = await app.exec(
    "return !!document.querySelector('.terminal-pane[data-session=\"' + arguments[0] + '\"] .term-area.term-os-dragover');",
    [sid],
  );
  check("pasar ficheros por encima del terminal SSH lo resalta", highlighted);

  // Lo pegado irá detrás de esto; el destino, después.
  await send("cp -r ");
  await sleep(300);
  await emit("tauri://drag-drop", { paths, position });
  let dialog = "";
  for (let i = 0; i < 40 && !dialog; i++) {
    await sleep(150);
    dialog = await app.exec(`
      const overlay = document.getElementById("credential-modal-overlay");
      return overlay && !overlay.classList.contains("hidden")
        ? document.getElementById("credential-modal-message").textContent : "";
    `);
  }
  const noHighlight = await app.exec("return !document.querySelector('.term-os-dragover');");
  check("al soltar se quita el resaltado", noHighlight);
  check(
    "soltar pregunta antes de subir y enseña la carpeta del terminal",
    dialog.includes(remoteDir) && dialog.includes(fileName),
    dialog,
  );
  if (!dialog) return;
  await app.exec(`
    document.getElementById("credential-modal-remember").checked = false;
    document.getElementById("btn-credential-submit").click();
    return true;
  `);

  const uploadedFile = path.join(remoteDir, fileName);
  const uploadedNested = path.join(remoteDir, "carpeta", "dentro.txt");
  for (let i = 0; i < 80 && !(fs.existsSync(uploadedFile) && fs.existsSync(uploadedNested)); i++) await sleep(250);
  check(
    "lo soltado se sube por SFTP a la carpeta del terminal (fichero y carpeta)",
    fs.existsSync(uploadedFile) && fs.existsSync(uploadedNested),
  );
  const panelOpen = await app.exec(
    "const p = document.querySelector('.terminal-pane[data-session=\"' + arguments[0] + '\"] .sftp-panel'); return !!p && !p.classList.contains('hidden');",
    [sid],
  );
  check("sin panel de archivos abierto, se abre para la cola de la subida", panelOpen);

  // El pegado llega al terminar la tanda; se completa la orden y se ejecuta.
  await sleep(1500);
  await send(`'${copyDir}/'\n`);
  const copiedFile = path.join(copyDir, fileName);
  const copiedNested = path.join(copyDir, "carpeta", "dentro.txt");
  for (let i = 0; i < 40 && !(fs.existsSync(copiedFile) && fs.existsSync(copiedNested)); i++) await sleep(250);
  check(
    "las rutas remotas se pegan en el prompt, citadas y sin ejecutarse solas",
    fs.existsSync(copiedFile) && fs.existsSync(copiedNested),
    fs.existsSync(copyDir) ? fs.readdirSync(copyDir).join(", ") : "sin carpeta",
  );

  // Con la preferencia en «No hacer nada», ni se resalta ni se sube.
  await app.jsClick("#rail-btn-settings");
  await app.waitFor("#modal-prefs-overlay:not(.hidden)");
  await sleep(500);
  await app.exec(`
    const sel = document.getElementById("pref-ssh-terminal-drop");
    sel.value = "off";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    document.getElementById("btn-prefs-save").click();
    return true;
  `);
  await sleep(800);
  const stored = await app.exec("return JSON.parse(localStorage.getItem('rustty-prefs') || '{}').sshTerminalDrop || null;");
  check("la preferencia se guarda desde Preferencias", stored === "off", String(stored));
  await emit("tauri://drag-over", { position });
  await sleep(300);
  const offHighlight = await app.exec("return !!document.querySelector('.term-os-dragover');");
  await emit("tauri://drag-leave", null);
  check("con la preferencia apagada el terminal SSH no se resalta", !offHighlight);

  // Menú del panel de archivos: «Copiar ruta» y «Abrir terminal aquí», en una
  // carpeta con espacio y comilla para que el `cd` tenga que ir citado.
  const oddDir = path.join(remoteDir, "dir con 'comilla'");
  fs.mkdirSync(oddDir, { recursive: true });
  fs.writeFileSync(path.join(oddDir, "a.txt"), "a\n");
  await app.exec(`
    const input = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"] .sftp-path[data-side="remote"]');
    input.classList.remove("hidden");
    input.focus();
    input.value = arguments[1];
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    return true;
  `, [sid, oddDir]);
  let inOdd = false;
  for (let i = 0; i < 40 && !inOdd; i++) {
    await sleep(200);
    inOdd = await app.exec(
      "return [...document.querySelectorAll('.terminal-pane[data-session=\"' + arguments[0] + '\"] .sftp-files[data-side=\"remote\"] [data-path]')].some((r) => r.dataset.path.endsWith('/a.txt'));",
      [sid],
    );
  }
  check("el panel de archivos entra en la carpeta con comilla", inOdd);
  const openMenu = () => app.exec(`
    const files = document.querySelector('.terminal-pane[data-session="' + arguments[0] + '"] .sftp-files[data-side="remote"]');
    const r = files.getBoundingClientRect();
    files.dispatchEvent(new MouseEvent("contextmenu", {
      bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.bottom - 10,
    }));
    const item = document.querySelector('#sftp-context-menu [data-sftpctx="open-terminal"]');
    return !!item && !item.classList.contains("hidden");
  `, [sid]);
  check("el menú del lado remoto de una pestaña SSH ofrece «Abrir terminal aquí»", await openMenu());
  await app.jsClick('#sftp-context-menu [data-sftpctx="copy-path"]');
  let copiedToast = "";
  for (let i = 0; i < 20 && !copiedToast.includes(oddDir); i++) {
    await sleep(150);
    copiedToast = await app.exec("return document.getElementById('toast-container')?.textContent || '';");
  }
  check("«Copiar ruta» sin selección copia la carpeta actual", copiedToast.includes(oddDir), copiedToast.slice(-200));

  await checkFileOps(app, check, { sid, oddDir, openMenu });

  const tabsBefore = await app.exec("return [...document.querySelectorAll('.tab[data-session]')].map((t) => t.dataset.session);");
  await openMenu();
  await app.jsClick('#sftp-context-menu [data-sftpctx="open-terminal"]');
  let childSid = null;
  for (let i = 0; i < 80 && !childSid; i++) {
    await sleep(250);
    childSid = await app.exec(`
      const tab = [...document.querySelectorAll('.tab[data-session]')].find((t) => !arguments[0].includes(t.dataset.session));
      return tab && /connected/.test(tab.querySelector(".tab-dot")?.className || "") ? tab.dataset.session : null;
    `, [tabsBefore]);
  }
  check("«Abrir terminal aquí» abre una pestaña sobre la misma conexión", Boolean(childSid));
  if (!childSid) return;
  await sleep(1200);
  const pwdFile = path.join(workDir, "pwd-abrir-terminal.txt");
  await app.exec(
    "window.__TAURI_INTERNALS__.invoke('ssh_send_input', { sessionId: arguments[0], data: Array.from(new TextEncoder().encode(arguments[1])) }); return true;",
    [childSid, ` pwd > '${pwdFile}'\n`],
  );
  for (let i = 0; i < 40 && !fs.existsSync(pwdFile); i++) await sleep(200);
  const pwd = fs.existsSync(pwdFile) ? fs.readFileSync(pwdFile, "utf8").trim() : "";
  check("la pestaña nueva empieza en la carpeta del panel (ruta citada)", pwd === oddDir, pwd);
}

/**
 * SHA-256, comprimir, extraer, propietario y seguir un log desde el menú del panel de archivos: van por un
 * `exec` sobre la conexión SSH, en una carpeta con espacio y comilla.
 */
async function checkFileOps(app, check, { sid, oddDir, openMenu }) {
  const select = async (name) => {
    for (let i = 0; i < 40; i++) {
      const ok = await app.exec(`
        const row = [...document.querySelectorAll('.terminal-pane[data-session="' + arguments[0] + '"] .sftp-files[data-side="remote"] [data-path]')]
          .find((r) => r.dataset.path.endsWith("/" + arguments[1]));
        if (!row) return false;
        row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
        row.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
        row.click();
        return true;
      `, [sid, name]);
      if (ok) return true;
      await sleep(200);
    }
    return false;
  };
  const prompt = async (typed = null) => {
    await app.waitFor("#credential-modal-overlay:not(.hidden)");
    if (typed !== null) {
      await app.exec('document.getElementById("credential-modal-input").value = arguments[0]; return true;', [typed]);
    }
    const value = await app.exec('return document.getElementById("credential-modal-input").value;');
    await app.jsClick("#btn-credential-submit");
    return value;
  };
  const waitPath = async (target) => {
    for (let i = 0; i < 60 && !fs.existsSync(target); i++) await sleep(150);
    return fs.existsSync(target);
  };

  await select("a.txt");
  await openMenu();
  const states = await app.exec(`
    const item = (a) => document.querySelector('#sftp-context-menu [data-sftpctx="' + a + '"]');
    return {
      sha: !item("sha256").disabled && !item("sha256").classList.contains("hidden"),
      extract: !item("extract").classList.contains("hidden"),
    };
  `);
  check("con un fichero suelto se ofrece SHA-256 y no extraer", states.sha && !states.extract, JSON.stringify(states));
  if (process.env.E2E_SHOT_DIR) await app.screenshot(path.join(process.env.E2E_SHOT_DIR, "menu-sftp.png"));
  await app.jsClick('#sftp-context-menu [data-sftpctx="sha256"]');
  await app.waitFor("#hash-overlay:not(.hidden)");
  const want = createHash("sha256").update("a\n").digest("hex");
  const hash = await app.exec(`
    const input = document.getElementById("hash-compare");
    input.value = arguments[0];
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return {
      value: document.querySelector("#hash-list .hash-value").textContent,
      ok: document.getElementById("hash-verdict").classList.contains("is-ok"),
    };
  `, [want]);
  check("el SHA-256 del servidor es el del fichero y casa con el pegado", hash.value === want && hash.ok, JSON.stringify(hash));
  if (process.env.E2E_SHOT_DIR) {
    await sleep(400); // que el webview pinte el veredicto
    await app.screenshot(path.join(process.env.E2E_SHOT_DIR, "hash.png"));
  }
  await app.jsClick("#hash-close");

  await openMenu();
  await app.jsClick('#sftp-context-menu [data-sftpctx="compress"]');
  const archive = await prompt();
  check("comprimir crea el .tar.gz con el nombre propuesto",
    archive === "a.txt.tar.gz" && await waitPath(path.join(oddDir, archive)), archive);

  await select(archive);
  await openMenu();
  await app.jsClick('#sftp-context-menu [data-sftpctx="extract"]');
  const folder = await prompt();
  const extracted = path.join(oddDir, folder, "a.txt");
  check("extraer propone un nombre libre y lo deja en una carpeta nueva",
    folder === "a.txt-2" && await waitPath(extracted) && fs.readFileSync(extracted, "utf8") === "a\n", folder);

  // Repetir con el mismo nombre no pisa nada y lo dice.
  await sleep(600);
  await select(archive);
  await openMenu();
  await app.jsClick('#sftp-context-menu [data-sftpctx="extract"]');
  await prompt(folder);
  let text = "";
  for (let i = 0; i < 40 && !text.includes("Ya existe algo con ese nombre"); i++) {
    await sleep(150);
    text = await app.exec("return document.getElementById('toast-container')?.textContent || '';");
  }
  check("extraer otra vez avisa de que la carpeta ya existe", text.includes("Ya existe algo con ese nombre"), text.slice(-200));

  // Propietario: sin ser root solo se puede pasar a otro grupo propio.
  const own = (flag) => execFileSync("id", [flag], { encoding: "utf8" }).trim().split(" ");
  const primary = own("-gn")[0];
  const group = own("-Gn").find((g) => g !== primary) || primary;
  const gid = Number(own("-G")[own("-Gn").indexOf(group)]);
  const target = path.join(oddDir, "a.txt");
  const chown = async (owner) => {
    await select("a.txt");
    await openMenu();
    await app.jsClick('#sftp-context-menu [data-sftpctx="chown"]');
    await prompt(owner);
  };
  await chown(`:${group}`);
  for (let i = 0; i < 40 && fs.statSync(target).gid !== gid; i++) await sleep(150);
  check("cambiar propietario cambia el grupo en el servidor", fs.statSync(target).gid === gid,
    `${group}${group === primary ? " (único grupo: sin cambio real)" : ""}`);
  await sleep(600);
  await chown("grupo-que-no-existe-e2e");
  text = "";
  for (let i = 0; i < 40 && !text.includes("grupo-que-no-existe-e2e"); i++) {
    await sleep(150);
    text = await app.exec("return document.getElementById('toast-container')?.textContent || '';");
  }
  check("un propietario que no existe da el error del servidor",
    text.includes("grupo-que-no-existe-e2e") && fs.statSync(target).gid === gid, text.slice(-200));

  // Seguir: pestaña nueva con `tail -F` de verdad sobre la ruta citada, que
  // muere al cerrarla.
  const following = () => fs.readdirSync("/proc").filter((pid) => /^\d+$/.test(pid)).some((pid) => {
    try {
      const argv = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0");
      return path.basename(argv[0]) === "tail" && argv.includes("-F") && argv.includes(target);
    } catch { return false; } // el proceso acabó entre medias
  });
  const tabs = await app.exec("return [...document.querySelectorAll('.tab[data-session]')].map((t) => t.dataset.session);");
  await select("a.txt");
  await openMenu();
  await app.jsClick('#sftp-context-menu [data-sftpctx="follow"]');
  for (let i = 0; i < 80 && !following(); i++) await sleep(150);
  const tailSid = await app.exec(`
    const tab = [...document.querySelectorAll('.tab[data-session]')].find((t) => !arguments[0].includes(t.dataset.session));
    return tab ? tab.dataset.session : null;
  `, [tabs]);
  check("seguir un log abre una pestaña con tail -F sobre la ruta citada", following() && Boolean(tailSid));
  if (process.env.E2E_SHOT_DIR) {
    fs.appendFileSync(target, "línea nueva\n");
    await sleep(1500); // `tail -F` sondea una vez por segundo
    await app.screenshot(path.join(process.env.E2E_SHOT_DIR, "seguir.png"));
  }
  await app.invoke("ssh_disconnect", { sessionId: tailSid });
  for (let i = 0; i < 40 && following(); i++) await sleep(150);
  check("al cerrar esa sesión termina el tail del servidor", !following());
  await app.jsClick(`.tab[data-session="${sid}"]`);
  await sleep(400);
}
