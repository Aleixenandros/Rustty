#!/usr/bin/env node
// Smoke test de extremo a extremo: arranca Rustty de verdad, con un directorio
// de datos AISLADO, y comprueba lo que ningún test unitario puede ver.
//
//   1. La interfaz monta y enseña el dashboard.
//   2. Una consola local abre, ejecuta un comando y devuelve UTF-8 entero.
//   3. Al recargar el webview con esa consola viva, el backend la BARRE
//      (`sweep_orphan_sessions`): no quedan shells sin dueño.
//   4. Una consola que termina deja el aviso de cierre DESPUÉS de su salida.
//      Otra consola emite un título (OSC 0) y un progreso (OSC 9;4) que se ven
//      en su pestaña, y en solo lectura el editor de comandos no le envía nada
//      hasta que el aviso la desbloquea (`terminal-protocols.mjs`).
//   5. Mínimo privilegio del IPC: sin permiso del diálogo no se lee ni se
//      escribe nada; los `Include` de ~/.ssh/config no salen de ~/.ssh ni
//      devuelven una clave privada; un comando local autorizado recibe un valor
//      malicioso sin interpretarlo, y uno sin autorizar abre el diálogo NATIVO
//      (se cierra con `wmctrl`, que equivale a no autorizar); el selector de
//      ficheros lo abre el backend y el renderer ya no alcanza el plugin.
//      Elegir un fichero de verdad en el diálogo GTK no se puede automatizar.
//   6. Panel SFTP contra un `sshd` real (si la máquina lo tiene): sube y baja
//      una carpeta de 300+ ficheros —los pequeños viajan en lotes— y compara el
//      contenido fichero a fichero; y los límites del panel local: la carpeta
//      de datos no se toca ni desde una descarga ni desde un borrado, tampoco
//      borrando una carpeta que la contenga, y subir una clave privada abre el
//      diálogo nativo de confirmación (cerrarlo cancela la subida).
//   6b. Accesibilidad de controles por teclado (`keyboard.mjs`): el
//      desplegable de Idioma se abre y elige con las flechas y Enter, y su
//      Escape no cierra Preferencias; la preferencia de desplegables del
//      sistema deshace y rehace el control en vivo; en el menú contextual de
//      una conexión → abre el submenú y Escape vuelve al padre; y en la barra
//      de pestañas las flechas mueven el foco con tabindex itinerante.
//   6c. Preferencias se mueve, se redimensiona, recuerda su marco y se queda
//      en iconos cuando es estrecha; los tooltips propios salen con el ratón
//      y no dejan el `title` nativo a la vez (`frames.mjs`).
//   6d. El buscador de la barra lateral busca en el perfil actual, en uno
//      concreto o en todos, y los perfiles se reordenan (`workspaces.mjs`).
//   6e. La consola local tiene barra inferior y, en Linux, el monitor de
//      recursos de este equipo (`local-status.mjs`); su tabla de procesos se
//      filtra, se ordena y se pausa sin perder el buscador en los refrescos
//      (`metrics-panel.mjs`). Los botones de la pestaña se ocultan desde
//      Preferencias sin que el menú contextual pierda sus paneles
//      (`tab-buttons.mjs`).
//   6f. Con el zoom de la interfaz al 140 %, menús, desplegables y
//      Preferencias en su sitio y escalados (`zoom.mjs`).
//   7. Salto activo y bastiones por la interfaz (`jump.mjs`), sin servidores:
//      el formulario guarda el bastión elegido entre las conexiones guardadas,
//      «Usar como salto activo» enciende la píldora de la barra lateral y su ✕
//      la apaga, «Conectar a través de» ofrece lo que toca según el tipo,
//      borrar un bastión lo avisa y la paleta trae las acciones del salto.
//   8. Salto activo de verdad (`jump-real.mjs`, si hay `sshd`): dos servidores
//      reales con claves distintas; por la interfaz, el destino conecta a
//      través del salto activo, una segunda sesión reutiliza la conexión con el
//      salto, «Sin saltos» no pasa por él y «Probar el salto» lo da por bueno.
//   9. Soltar ficheros del SO sobre un terminal SSH (`ssh-drop.mjs`, si hay
//      `sshd`): resaltado, confirmación con la carpeta del terminal (OSC 7),
//      subida por SFTP y rutas remotas pegadas en el prompt; apagado, nada.
//      Solo esa sección: `E2E_ONLY=ssh-drop`.
//
// Requisitos (solo Linux): `tauri-driver` en el PATH (o en $TAURI_DRIVER),
// `WebKitWebDriver` (paquete webkit2gtk-driver / webkitgtk), el binario debug
// compilado (`cargo build` en src-tauri/) y un display (o `xvfb-run`).
//
//   npm run e2e:smoke
//
// El workflow manual E2E Rustty ejecuta este mismo smoke con Xvfb y Openbox.

import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findSshd, startSshd } from "./sshd.mjs";
import { openSession, sleep } from "./webdriver.mjs";
import { checkPrefsSync } from "./prefs-sync.mjs";
import { checkSyncFeedback } from "./sync-feedback.mjs";
import { checkShortcuts } from "./shortcuts.mjs";
import { checkDialogs } from "./dialogs.mjs";
import { checkConnectionFrame, checkFrames, checkTooltips } from "./frames.mjs";
import { checkWorkspaces } from "./workspaces.mjs";
import { checkImportWizard } from "./import-wizard.mjs";
import { checkLocalStatusBar } from "./local-status.mjs";
import { checkAdaptiveChassis } from "./chassis.mjs";
import { checkMetricsPanel } from "./metrics-panel.mjs";
import { checkTabButtons } from "./tab-buttons.mjs";
import { zoomDialogs, zoomFloating } from "./zoom.mjs";
import { checkKeyboard } from "./keyboard.mjs";
import { checkToasts } from "./toasts.mjs";
import { checkInspectorDrawers, checkTerminalLayers } from "./terminal-layers.mjs";
import { checkTree } from "./tree.mjs";
import { checkTreeDrag } from "./tree-drag.mjs";
import { checkTunnels } from "./tunnels.mjs";
import { checkThemeTone } from "./theme-tone.mjs";
import { checkTerminalProtocols } from "./terminal-protocols.mjs";
import { checkQuickSelect } from "./quick-select.mjs";
import { checkTranscript } from "./transcript.mjs";
import { checkJump } from "./jump.mjs";
import { checkBulkEdit } from "./bulk-edit.mjs";
import { checkEnvironments } from "./environments.mjs";
import { checkDesign } from "./design.mjs";
import { checkNotesAndText } from "./notes.mjs";
import { checkActivityCenter } from "./activity.mjs";
import { checkSftpSpace } from "./sftp-space.mjs";
import { checkSftpScroll, prepareLongListing } from "./sftp-scroll.mjs";
import { checkSftpSelection } from "./sftp-selection.mjs";
import { checkSftpKeyboard } from "./sftp-keyboard.mjs";
import { checkTotpForm } from "./totp-form.mjs";
import { checkJumpReal } from "./jump-real.mjs";
import { checkPrefsSearch } from "./prefs-search.mjs";
import { checkSidebarFilter } from "./sidebar-filter.mjs";
import { checkSftpSplit } from "./sftp-split.mjs";
import { checkClusters } from "./clusters.mjs";
import { checkMenus, checkPathSuggestions } from "./menus.mjs";
import { checkSshTerminalDrop } from "./ssh-drop.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const application = path.join(root, "src-tauri/target/debug/rustty");
const driverBin = process.env.TAURI_DRIVER || "tauri-driver";
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "rustty-e2e-"));
const children = [];
const failures = [];
const artifactsDir = process.env.E2E_ARTIFACT_DIR ? path.resolve(process.env.E2E_ARTIFACT_DIR) : null;
if (artifactsDir) fs.mkdirSync(artifactsDir, { recursive: true });

function check(name, ok, detail = "") {
  console.log(`${ok ? "  ok " : " FALLO"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(name);
}

function start(cmd, args, env = {}) {
  const child = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: "ignore" });
  children.push(child);
  return child;
}

/** Espera a que responda ALGUNA de las URLs (la misma máquina por IPv6 o IPv4). */
async function waitForHttp(urls, timeoutMs) {
  const started = Date.now();
  for (;;) {
    for (const url of urls) {
      try {
        await fetch(url);
        return;
      } catch {
        /* aún no escucha ahí */
      }
    }
    if (Date.now() - started > timeoutMs) throw new Error(`sin respuesta de ${urls.join(" ni ")}`);
    await sleep(300);
  }
}

function readLog() {
  const file = path.join(workDir, "com.rustty.app/logs/rustty.log");
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
}

/** ¿Hay una ventana (X11) cuyo título contenga `title`? Espera hasta el plazo. */
async function waitForWindow(title, timeoutMs) {
  const started = Date.now();
  for (;;) {
    let list = "";
    try {
      list = execFileSync("wmctrl", ["-l"], { encoding: "utf8" });
    } catch {
      /* sin gestor de ventanas o sin wmctrl */
    }
    if (list.includes(title)) return true;
    if (Date.now() - started > timeoutMs) return false;
    await sleep(250);
  }
}

/** Captura la ventana con ese título (ImageMagick `import`), si se pidió. */
function captureWindow(title, file) {
  if (!file) return;
  try {
    const line = execFileSync("wmctrl", ["-l"], { encoding: "utf8" })
      .split("\n")
      .find((l) => l.includes(title));
    if (line) execFileSync("import", ["-window", line.split(/\s+/)[0], file]);
  } catch {
    /* la captura es opcional */
  }
}

/** Cierra (como el botón de la barra de título) la ventana con ese título. */
function closeWindow(title) {
  try {
    execFileSync("wmctrl", ["-c", title]);
  } catch {
    /* ya no estaba */
  }
}

/**
 * Autoriza de antemano una plantilla de comando local, como si el usuario la
 * hubiera aceptado en el diálogo: mismo fichero y misma huella que
 * `local_command_policy.rs` (SHA-256 del texto sin bordes).
 */
function seedTrustedCommand(template) {
  const hash = crypto.createHash("sha256").update(template.trim()).digest("hex");
  const file = path.join(workDir, "com.rustty.app/trusted_local_commands.json");
  const doc = { version: 2, kind: "trusted_local_commands", items: [{ hash, approved: 0 }] };
  fs.writeFileSync(file, JSON.stringify(doc, null, 2), { mode: 0o600 });
}

/**
 * Clave privada de mentira. Los delimitadores se montan aquí: escritos tal cual,
 * el escáner de secretos del CI (gitleaks) la tomaría por una de verdad.
 */
function fakePrivateKey() {
  const pem = (edge) => `-----${edge} OPENSSH ${"PRIVATE KEY"}-----`;
  return `${pem("BEGIN")}\nAAAA\n${pem("END")}\n`;
}

/** HOME falso con un ~/.ssh de prueba: un Include legítimo y una clave. */
function prepareHome() {
  const home = path.join(workDir, "home");
  fs.mkdirSync(path.join(home, ".ssh/config.d"), { recursive: true });
  fs.writeFileSync(path.join(home, ".ssh/config.d/work"), "Host work\n  HostName 10.0.0.9\n");
  fs.writeFileSync(path.join(home, ".ssh/id_e2e"), fakePrivateKey());
  fs.writeFileSync(path.join(home, "notas.txt"), "secreto\n");
  return home;
}

/**
 * Árbol de prueba para las transferencias de carpeta: muchos ficheros pequeños
 * (los que viajan en lotes), un par grandes, subcarpetas y dos nombres que solo
 * se distinguen por mayúsculas.
 */
function buildTree(root) {
  fs.mkdirSync(path.join(root, "sub/deep"), { recursive: true });
  const put = (rel, size) => fs.writeFileSync(path.join(root, rel), crypto.randomBytes(size));
  for (let i = 0; i < 300; i++) put(`f${i}.txt`, 200 + ((i * 37) % 9000));
  for (let i = 0; i < 40; i++) put(`sub/deep/g${i}.bin`, 1 + i * 113);
  put("grande.bin", 1536 * 1024);
  put("sub/mediano.bin", 600 * 1024);
  fs.writeFileSync(path.join(root, "Caso.txt"), "mayúscula");
  fs.writeFileSync(path.join(root, "caso.txt"), "minúscula");
}

/** Huella SHA-256 de cada fichero del árbol, por ruta relativa y ordenada. */
function treeDigest(root) {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        const hash = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
        out.push(`${path.relative(root, full)} ${hash}`);
      }
    }
  };
  if (fs.existsSync(root)) walk(root);
  return out.sort();
}

/** Arranca el `sshd` de prueba y deja listos el perfil SFTP y su host key. */
async function prepareSftpServer(home) {
  const sshd = findSshd();
  if (!sshd) return null;
  const server = await startSshd(sshd, path.join(workDir, "sshd"));
  children.push({ kill: server.stop });
  // La host key, ya conocida: la primera conexión no pregunta.
  fs.writeFileSync(path.join(home, ".ssh/known_hosts"), `${server.knownHostsLine}\n`);
  // El perfil entra por la propia CLI (`--import`), con los datos aislados.
  const profileFile = path.join(workDir, "perfil-sftp.json");
  fs.writeFileSync(
    profileFile,
    JSON.stringify({
      name: "e2e-sftp",
      host: "127.0.0.1",
      port: server.port,
      username: server.user,
      auth_type: "public_key",
      key_path: server.clientKey,
      connection_type: "sftp",
    }),
  );
  execFileSync(application, ["--import", profileFile, "--workspace", "Default", "--quiet"], {
    env: { ...process.env, XDG_DATA_HOME: workDir, HOME: home },
    stdio: "ignore",
  });
  return server;
}

/** Da de alta un perfil por la CLI (`--import`), con los datos aislados. */
function importProfileViaCli(home, profile) {
  const file = path.join(workDir, `perfil-${profile.name}.json`);
  fs.writeFileSync(file, JSON.stringify(profile));
  execFileSync(application, ["--import", file, "--workspace", "Default", "--quiet"], {
    env: { ...process.env, XDG_DATA_HOME: workDir, HOME: home },
    stdio: "ignore",
  });
}

/** Soltar ficheros del SO sobre un terminal SSH real (si hay `sshd`). */
async function runSshTerminalDrop(app, home) {
  const sshd = findSshd();
  if (!sshd) {
    console.log("  --   sin sshd en esta máquina: se salta soltar ficheros sobre un terminal SSH");
    return;
  }
  await checkSshTerminalDrop(app, check, {
    sshd, workDir, home, children,
    importProfile: (profile) => importProfileViaCli(home, profile),
  });
}

/** Sección 6: panel SFTP contra el `sshd` real. */
async function checkSftpPanel(app) {
  const profiles = await app.invoke("get_profiles");
  const profile = profiles.ok ? profiles.value.find((p) => p.name === "e2e-sftp") : null;
  check("el perfil SFTP importado por la CLI está en la app", Boolean(profile), profiles.reason || "");
  if (!profile) return;
  const connected = await app.invoke("sftp_connect", { profileId: profile.id, sessionId: "e2e-sftp", maxConcurrent: 4 });
  check("el panel SFTP conecta con el sshd real", connected.ok, connected.reason || "");
  if (!connected.ok) return;
  const sessionId = connected.value;

  // Lo que el panel pregunta por su cuenta: el espacio del disco al entrar en
  // una carpeta y el destino de un enlace al parar el puntero sobre él.
  const linkDir = path.join(workDir, "enlaces");
  fs.mkdirSync(path.join(linkDir, "destino"), { recursive: true });
  fs.symlinkSync("destino", path.join(linkDir, "a-carpeta"));
  fs.symlinkSync("no-existe", path.join(linkDir, "roto"));
  const space = await app.invoke("sftp_disk_space", { sessionId, path: linkDir });
  check(
    "el servidor dice cuánto espacio libre queda en el disco de una carpeta remota",
    space.ok && space.value && space.value.total > 0 && space.value.available <= space.value.total,
    space.ok ? JSON.stringify(space.value) : space.reason,
  );
  const link = await app.invoke("sftp_read_link", { sessionId, path: path.join(linkDir, "a-carpeta") });
  check(
    "un enlace simbólico remoto dice a dónde apunta y que su destino es una carpeta",
    link.ok && link.value?.target === "destino" && link.value?.is_dir === true
      && link.value?.resolved === fs.realpathSync(path.join(linkDir, "destino")),
    link.ok ? JSON.stringify(link.value) : link.reason,
  );
  const broken = await app.invoke("sftp_read_link", { sessionId, path: path.join(linkDir, "roto") });
  check(
    "de un enlace roto se sabe el destino, pero no se da por carpeta",
    broken.ok && broken.value?.target === "no-existe" && broken.value?.is_dir !== true,
    broken.ok ? JSON.stringify(broken.value) : broken.reason,
  );

  // Subir y bajar una carpeta grande: los pequeños viajan en lotes.
  const tree = path.join(workDir, "arbol");
  const remoteTree = path.join(workDir, "remoto", "arbol");
  const back = path.join(workDir, "vuelta", "arbol");
  buildTree(tree);
  fs.mkdirSync(path.dirname(remoteTree), { recursive: true });
  fs.mkdirSync(path.dirname(back), { recursive: true });
  const expected = treeDigest(tree);
  let started = Date.now();
  const up = await app.invoke("sftp_upload_dir", {
    request: { sessionId, localPath: tree, remotePath: remoteTree, transferId: "e2e-up", conflictPolicy: "overwrite", lang: "es" },
  });
  const upMs = Date.now() - started;
  const upDigest = treeDigest(remoteTree);
  const upDiff = expected.filter((line) => !upDigest.includes(line)).map((line) => line.split(" ")[0]);
  check(
    `sube una carpeta de ${expected.length} ficheros intacta`,
    up.ok && upDiff.length === 0,
    up.ok
      ? `${upDigest.length}/${expected.length} ficheros en ${upMs} ms${upDiff.length ? `; distintos: ${upDiff.slice(0, 5).join(", ")}` : ""}`
      : up.reason,
  );
  started = Date.now();
  const down = await app.invoke("sftp_download_dir", {
    request: { sessionId, remotePath: remoteTree, localPath: back, transferId: "e2e-down", conflictPolicy: "overwrite" },
  });
  const downMs = Date.now() - started;
  const downDigest = treeDigest(back);
  check(
    "la baja de vuelta intacta",
    down.ok && JSON.stringify(downDigest) === JSON.stringify(expected),
    down.ok ? `${downDigest.length}/${expected.length} ficheros en ${downMs} ms` : down.reason,
  );

  // La carpeta de datos no se toca desde el panel.
  const dataDir = path.join(workDir, "com.rustty.app");
  const profilesFile = path.join(dataDir, "profiles.json");
  const before = fs.readFileSync(profilesFile, "utf8");
  const intoData = await app.invoke("sftp_download", {
    request: { sessionId, remotePath: path.join(remoteTree, "f1.txt"), localPath: profilesFile, transferId: "e2e-d1" },
  });
  check(
    "una descarga no puede escribir en la carpeta de datos",
    !intoData.ok && intoData.reason.startsWith("local-fs:protected") && fs.readFileSync(profilesFile, "utf8") === before,
    intoData.reason || "se descargó",
  );
  const removeData = await app.invoke("local_remove", { path: profilesFile });
  check(
    "el panel no borra ficheros de la carpeta de datos",
    !removeData.ok && removeData.reason.startsWith("local-fs:protected") && fs.existsSync(profilesFile),
    removeData.reason || "se borró",
  );
  const removeParent = await app.invoke("local_remove", { path: workDir });
  check(
    "ni una carpeta que la contenga",
    !removeParent.ok && removeParent.reason.startsWith("local-fs:protected") && fs.existsSync(profilesFile),
    removeParent.reason || "se borró",
  );
  const mkdirData = await app.invoke("local_mkdir", { path: path.join(dataDir, "intrusa") });
  check(
    "ni crea carpetas dentro",
    !mkdirData.ok && !fs.existsSync(path.join(dataDir, "intrusa")),
    mkdirData.reason || "se creó",
  );

  // Subir una clave privada pide confirmación nativa; cerrarla cancela.
  const secrets = path.join(workDir, "proyecto");
  fs.mkdirSync(secrets, { recursive: true });
  const key = path.join(secrets, "prod.pem");
  fs.writeFileSync(key, fakePrivateKey());
  const remoteKey = path.join(workDir, "remoto", "prod.pem");
  const promptTitle = "Subir un fichero sensible";
  await app.invokeDetached("key-upload", "sftp_upload", {
    request: { sessionId, localPath: key, remotePath: remoteKey, transferId: "e2e-key", lang: "es" },
  });
  const prompted = await waitForWindow(promptTitle, 15000);
  check("subir una clave privada abre el diálogo nativo", prompted);
  if (prompted) {
    await sleep(500);
    captureWindow(promptTitle, process.env.E2E_UPLOAD_DIALOG_SCREENSHOT);
    closeWindow(promptTitle);
  }
  const keyResult = await app.result("key-upload");
  check(
    "cerrar ese diálogo no sube nada",
    Boolean(keyResult) && !keyResult.ok && keyResult.reason.startsWith("local-fs:rejected") && !fs.existsSync(remoteKey),
    JSON.stringify(keyResult),
  );
  const plain = path.join(secrets, "leeme.txt");
  fs.writeFileSync(plain, "nada que esconder\n");
  const plainUp = await app.invoke("sftp_upload", {
    request: { sessionId, localPath: plain, remotePath: path.join(workDir, "remoto", "leeme.txt"), transferId: "e2e-plain", lang: "es" },
  });
  check(
    "un fichero normal sube sin preguntar",
    plainUp.ok && fs.existsSync(path.join(workDir, "remoto", "leeme.txt")),
    plainUp.reason || "",
  );
  await app.invoke("sftp_disconnect", { sessionId });
  const longDir = prepareLongListing(workDir);
  await checkSftpSpace(app, check, profile, {
    whileOpen: async () => {
      await checkSftpScroll(app, check, longDir);
      await checkSftpSelection(app, check, { dir: longDir });
      await checkSftpSplit(app, check);
      await checkSftpKeyboard(app, check, { longDir });
      await checkPathSuggestions(app, check, longDir);
    },
  });
}

/** Sección 5: los límites del IPC de ficheros y de los comandos locales. */
async function checkIpcLeastPrivilege(app, home) {
  const invented = await app.invoke("read_text_file", { grant: "inventado", maxBytes: 1024 });
  check("un permiso inventado no lee nada", !invented.ok && invented.reason.startsWith("fs-grant:"), invented.reason);
  const byPath = await app.invoke("read_text_file", { path: "/etc/hostname" });
  check("ya no se puede leer por ruta", !byPath.ok, byPath.reason);
  const target = path.join(workDir, "escrito-por-ruta.txt");
  const writeByPath = await app.invoke("write_text_file", { path: target, contents: "x" });
  check("ya no se puede escribir por ruta", !writeByPath.ok && !fs.existsSync(target), writeByPath.reason);

  const inc = await app.invoke("read_ssh_config_include", { path: path.join(home, ".ssh/config.d/work") });
  check("un Include bajo ~/.ssh se lee", inc.ok && String(inc.value).includes("Host work"), inc.reason);
  const key = await app.invoke("read_ssh_config_include", { path: path.join(home, ".ssh/id_e2e") });
  check("una clave privada bajo ~/.ssh no se devuelve", !key.ok && key.reason.startsWith("fs-grant:"), key.reason);
  const outside = await app.invoke("read_ssh_config_include", { path: path.join(home, "notas.txt") });
  check("un Include fuera de ~/.ssh se rechaza", !outside.ok && outside.reason.startsWith("fs-grant:"), outside.reason);

  const out = path.join(workDir, "comando.txt");
  const canary = path.join(workDir, "inyectado");
  const template = `printf '[%s]' \${ask:valor} > '${out}'`;
  seedTrustedCommand(template);
  const payload = `a; touch '${canary}'`;
  const ran = await app.invoke("run_local_command", {
    request: { template, name: "e2e", asks: { valor: payload }, lang: "es", timeoutSecs: 10 },
  });
  const written = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "";
  check(
    "un comando autorizado recibe un valor malicioso sin ejecutarlo",
    ran.ok && written === `[${payload}]` && !fs.existsSync(canary),
    ran.ok ? JSON.stringify(written) : ran.reason,
  );

  const promptTitle = "Autorizar comando local";
  await app.invokeDetached("untrusted", "run_local_command", {
    request: {
      template: `touch '${canary}' && ping -c 1 \${host} | tee "\${ask:Fichero}"`,
      name: "sin autorizar",
      context: { host: "10.0.0.9" },
      asks: { Fichero: "salida.txt" },
      lang: "es",
      timeoutSecs: 10,
    },
  });
  const prompted = await waitForWindow(promptTitle, 15000);
  check("un comando sin autorizar abre el diálogo nativo", prompted);
  if (prompted) {
    await sleep(500);
    captureWindow(promptTitle, process.env.E2E_DIALOG_SCREENSHOT);
    closeWindow(promptTitle);
  }
  const rejected = await app.result("untrusted");
  check(
    "cerrar el diálogo de autorización no ejecuta nada",
    Boolean(rejected) && !rejected.ok && rejected.reason.startsWith("local-command:rejected") && !fs.existsSync(canary),
    JSON.stringify(rejected),
  );

  const pickTitle = "E2E elegir fichero";
  await app.invokeDetached("pick", "fs_pick", { options: { mode: "open", title: pickTitle, filters: [] } });
  const picker = await waitForWindow(pickTitle, 15000);
  check("el selector de ficheros lo abre el backend", picker);
  if (picker) closeWindow(pickTitle);
  const picked = await app.result("pick");
  check("cancelar el selector no da ningún permiso", Boolean(picked) && picked.ok && picked.value === null, JSON.stringify(picked));

  const directTitle = "E2E plugin directo";
  await app.invokeDetached("direct", "plugin:dialog|open", { options: { title: directTitle } });
  const directWindow = await waitForWindow(directTitle, 3000);
  if (directWindow) closeWindow(directTitle);
  const direct = await app.result("direct", 5000);
  check(
    "el renderer ya no alcanza el plugin de diálogos",
    !directWindow && Boolean(direct) && !direct.ok,
    direct ? direct.reason : "sin respuesta",
  );
}

async function main() {
  if (!fs.existsSync(application)) {
    throw new Error(`falta ${application}: compila antes con «cargo build» en src-tauri/`);
  }
  // El binario debug carga la interfaz del servidor de desarrollo.
  // Sin vigilante de ficheros (ver `vite.config.js`): el test no recarga nada.
  start("npx", ["vite", "--strictPort"], { RUSTTY_E2E_NO_WATCH: "1" });
  // Vite escucha en `localhost`, que aquí es solo ::1; el `fetch` de Node
  // resuelve `localhost` a 127.0.0.1 y se queda esperando a nadie.
  await waitForHttp(["http://[::1]:1420", "http://127.0.0.1:1420"], 60000);
  // XDG_DATA_HOME aísla perfiles, preferencias, sync y log del usuario real;
  // GDK_BACKEND=x11 hace visible la ventana (y sus diálogos) a wmctrl y a las
  // herramientas de captura. HOME apunta a un ~/.ssh de prueba; XAUTHORITY se
  // fija para que el cambio de HOME no deje a la app sin acceso al display.
  const home = prepareHome();
  start(driverBin, ["--port", "4444"], {
    XDG_DATA_HOME: workDir,
    GDK_BACKEND: "x11",
    HOME: home,
    XAUTHORITY: process.env.XAUTHORITY || path.join(os.homedir(), ".Xauthority"),
  });
  await waitForHttp(["http://127.0.0.1:4444/status"], 20000);

  const app = await openSession({ application });
  try {
    await app.waitForApp();
    // El updater puede abrir un diálogo en mitad de otro caso y consumir su
    // confirmación. Preferencias solo del webview aislado; la recarga cancela
    // la comprobación inicial que ya pudiera estar en vuelo.
    await app.exec(`
      localStorage.setItem("rustty-prefs", JSON.stringify({ checkUpdatesOnStartup: false, lang: "es" }));
      setTimeout(() => location.reload(), 50);
      return true;
    `);
    await sleep(2000);
    await app.waitForApp();
    await sleep(2500);
    check("la interfaz monta y enseña el dashboard", true);

    // Atajo para iterar sobre el panel de archivos sin esperar al resto.
    if (process.env.E2E_ONLY === "sftp") {
      if (await prepareSftpServer(home)) await checkSftpPanel(app);
      else check("hay sshd para la sección del panel SFTP", false);
      return;
    }
    // Atajo para los clusters de conexiones (tres sshd reales).
    if (process.env.E2E_ONLY === "clusters") {
      const sshdOnly = findSshd();
      // Sin las secciones anteriores no hay perfiles: el del panel SFTP sirve
      // de plantilla para los del cluster.
      if (sshdOnly) await prepareSftpServer(home);
      if (sshdOnly) await checkClusters(app, check, { sshd: sshdOnly, workDir, home, children });
      else check("hay sshd para la sección de clusters", false);
      return;
    }
    if (process.env.E2E_ONLY === "prefs-sync") {
      await checkPrefsSync(app, workDir, check);
      return;
    }
    if (process.env.E2E_ONLY === "ssh-drop") {
      await runSshTerminalDrop(app, home);
      return;
    }

    await app.jsClick("#btn-welcome-local");
    await app.waitFor(".xterm-helper-textarea");
    await sleep(2000);
    const first = await app.lastSessionId();
    check("abre una consola local", typeof first === "string" && first.startsWith("local-"), String(first));

    // Recarga con la consola viva: es un frontend nuevo y la consola, huérfana.
    await app.exec("setTimeout(() => location.reload(), 50); return true;");
    await sleep(5000);
    await app.waitForApp();
    await sleep(2000);
    check(
      "el backend barre la consola del frontend anterior",
      /barrido al arrancar la interfaz: 0 SSH, 0 SFTP y 1 consolas/.test(readLog()),
    );

    // Consola nueva: UTF-8 partido en bytes por `printf`, y cierre ordenado.
    const marker = path.join(workDir, "salida.txt");
    await app.jsClick("#btn-welcome-local");
    await app.waitFor(".xterm-helper-textarea");
    await sleep(2500);
    const second = await app.lastSessionId();
    await app.typeIntoLocalShell(second, `printf 'a\\xc3\\xb1o \\xe2\\x94\\x80 ok\\n' > '${marker}'; exit\n`);
    await sleep(3000);
    const written = fs.existsSync(marker) ? fs.readFileSync(marker, "utf8") : "";
    check("la consola ejecuta lo tecleado", written === "año ─ ok\n", JSON.stringify(written));
    const closed = await app.exec(
      "const tab = document.querySelector('.tab[data-session=\"' + arguments[0] + '\"] .tab-dot'); return tab ? tab.className : '';",
      [second],
    );
    check("al terminar el shell la pestaña pasa a cerrada", /error/.test(String(closed)), String(closed));

    await checkTerminalProtocols(app, check, workDir);

    await checkPrefsSync(app, workDir, check);
    await checkSyncFeedback(app, check);
    await checkShortcuts(app, check);
    await checkDialogs(app, check);
    await checkFrames(app, check);
    await checkConnectionFrame(app, check);
    await checkTooltips(app, check);
    await checkWorkspaces(app, check);
    await checkImportWizard(app, check);
    await checkLocalStatusBar(app, check);
    await checkMetricsPanel(app, check, {
      shot: artifactsDir ? (name) => app.screenshot(path.join(artifactsDir, `${name}.png`)) : null,
    });
    await checkTabButtons(app, check);
    await checkAdaptiveChassis(app, check);
    await checkPrefsSearch(app, check);
    await zoomFloating(app, check);
    await zoomDialogs(app, check);
    await checkKeyboard(app, check);
    await checkToasts(app, check);
    await checkActivityCenter(app, check);
    await checkTotpForm(app, check);
    await checkTerminalLayers(app, check);
    await checkInspectorDrawers(app, check);
    await checkTree(app, check);
    await checkTreeDrag(app, check);
    await checkSidebarFilter(app, check);
    await checkMenus(app, check, {
      shot: artifactsDir ? (name) => app.screenshot(path.join(artifactsDir, `${name}.png`)) : null,
    });
    await checkIpcLeastPrivilege(app, home);
    const sftpServer = await prepareSftpServer(home);
    if (sftpServer) {
      await checkSftpPanel(app);
    } else {
      if (process.env.E2E_REQUIRE_SFTP === "1") throw new Error("falta sshd: SFTP es obligatorio en esta ejecución");
      console.log("  --   sin sshd en esta máquina: se salta la sección del panel SFTP");
    }
    await checkTunnels(app, check, artifactsDir);
    await checkThemeTone(app, check, artifactsDir);
    await checkQuickSelect(app, check, workDir);
    await checkTranscript(app, check);
    await checkJump(app, check, artifactsDir);
    await checkBulkEdit(app, check);
    await checkEnvironments(app, check, artifactsDir ? (name) => app.screenshot(path.join(artifactsDir, `${name}.png`)) : null);
    await checkDesign(app, check, {
      shot: artifactsDir ? (name) => app.screenshot(path.join(artifactsDir, `${name}.png`)) : null,
    });
    await checkNotesAndText(app, check);
    const sshdBin = findSshd();
    if (sshdBin) {
      await checkJumpReal(app, check, { sshd: sshdBin, workDir, home, children });
      await checkClusters(app, check, { sshd: sshdBin, workDir, home, children });
    } else {
      console.log("  --   sin sshd en esta máquina: se salta el salto activo de verdad y los clusters");
    }
    await runSshTerminalDrop(app, home);
    if (process.env.E2E_SCREENSHOT) await app.screenshot(process.env.E2E_SCREENSHOT);
  } catch (err) {
    if (artifactsDir) await app.screenshot(path.join(artifactsDir, "failure.png")).catch(() => {});
    throw err;
  } finally {
    await app.close().catch(() => {});
  }
}

let exitCode = 0;
try {
  await main();
  if (failures.length) exitCode = 1;
} catch (err) {
  console.error(`\nE2E abortado: ${err.message}`);
  exitCode = 2;
} finally {
  if (artifactsDir) fs.writeFileSync(path.join(artifactsDir, "rustty.log"), readLog());
  for (const child of children) child.kill("SIGTERM");
  // Los procesos recién terminados pueden seguir escribiendo un instante
  // (cachés de GTK en el HOME de prueba): se reintenta en vez de fallar.
  await sleep(500);
  fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
console.log(exitCode === 0 ? "\nSmoke E2E: todo en orden." : `\nSmoke E2E: ${failures.length} comprobaciones fallidas.`);
process.exit(exitCode);
