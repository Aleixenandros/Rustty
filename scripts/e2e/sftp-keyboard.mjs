// Panel SFTP manejado con el teclado, con teclas de verdad (acciones W3C del
// WebDriver, que pasan por los atajos globales igual que un teclado): pulsar
// una letra lleva al primer nombre que empieza por ella, las flechas mueven el
// cursor, Intro entra en una carpeta, Retroceso sube y deja el cursor en la
// carpeta de la que se viene, Ctrl+A y Esc, Ctrl+F abre el filtro (con
// comodines) y ↓ pasa del filtro al listado. En el listado largo de
// `sftp-scroll.mjs` (virtualizado), teclear el nombre de una fila lejana la
// trae a la vista.
//
// Se ejecuta con el panel ya abierto contra el `sshd` del smoke.
import fs from "node:fs";
import path from "node:path";
import { sleep } from "./webdriver.mjs";

const KEY = {
  ctrl: "", enter: "", back: "", esc: "", down: "", up: "",
};
const shotDir = process.env.E2E_SHOT_DIR || "";
const LIST = '.sftp-files[data-side="remote"]';

/** Carpeta de nombres variados para «saltar al escribir». */
function prepareKeyboardDir(base) {
  const dir = path.join(base, "teclado");
  fs.mkdirSync(path.join(dir, "backup"), { recursive: true });
  fs.mkdirSync(path.join(dir, "bin"), { recursive: true });
  fs.writeFileSync(path.join(dir, "backup", "dentro.txt"), "1\n");
  for (const name of ["alfa.txt", "Build.txt", "core.log", ".bashrc", "Música.mp3", "zeta.txt"]) {
    fs.writeFileSync(path.join(dir, name), `${name}\n`);
  }
  return dir;
}

/** Pulsa las teclas dadas, una tras otra y sin pausa (un mismo prefijo). */
function typeKeys(app, keys) {
  const actions = [];
  for (const key of keys) actions.push({ type: "keyDown", value: key }, { type: "keyUp", value: key });
  return app.actions({ actions: [{ type: "key", id: "teclado", actions }] });
}

/** Ctrl (Cmd no hace falta: el smoke es Linux) + tecla. */
function ctrlKey(app, key) {
  return app.actions({
    actions: [{
      type: "key", id: "teclado",
      actions: [
        { type: "keyDown", value: KEY.ctrl }, { type: "keyDown", value: key },
        { type: "keyUp", value: key }, { type: "keyUp", value: KEY.ctrl },
      ],
    }],
  });
}

const state = (app) => app.exec(`
  const div = document.querySelector(arguments[0]);
  const rows = [...div.querySelectorAll(".sftp-row")];
  const cursor = div.querySelector(".sftp-row.is-cursor");
  const box = div.getBoundingClientRect();
  const cbox = cursor && cursor.getBoundingClientRect();
  return {
    names: rows.map((r) => r.dataset.name),
    parents: [...new Set(rows.map((r) => r.dataset.path.slice(0, r.dataset.path.lastIndexOf("/"))))],
    selected: rows.filter((r) => r.classList.contains("selected")).map((r) => r.dataset.name),
    cursor: cursor ? cursor.dataset.name : null,
    cursorVisible: Boolean(cbox && cbox.top >= box.top - 1 && cbox.bottom <= box.bottom + 1),
    activeDescendant: div.getAttribute("aria-activedescendant") === (cursor && cursor.id),
    focused: document.activeElement === div,
    path: document.querySelector('.sftp-path[data-side="remote"]').value,
    count: document.querySelector('.sftp-side-count[data-side="remote"]').textContent,
    filterOpen: !document.querySelector('.sftp-search-bar[data-side="remote"]').classList.contains("hidden"),
    filterFocused: document.activeElement === document.querySelector('.sftp-search-input[data-side="remote"]'),
    total: rows.length ? Number(rows[0].getAttribute("aria-setsize")) : 0,
  };
`, [LIST]);

/** Espera a que el lado remoto enseñe `dir`. */
async function waitForPath(app, dir) {
  const started = Date.now();
  while (Date.now() - started < 15000) {
    const st = await state(app);
    // La caja de la ruta cambia antes que el listado: se espera a las filas.
    if (st.path === dir && st.names.length && st.parents.length === 1 && st.parents[0] === dir) return st;
    await sleep(200);
  }
  return state(app);
}

async function openRemote(app, dir) {
  await app.exec(`
    const input = document.querySelector('.sftp-path[data-side="remote"]');
    input.classList.remove("hidden");
    input.focus();
    input.value = arguments[0];
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    return true;
  `, [dir]);
  return waitForPath(app, dir);
}

const focusList = (app) => app.exec(`document.querySelector(arguments[0]).focus(); return true;`, [LIST]);

export async function checkSftpKeyboard(app, check, { longDir }) {
  const dir = prepareKeyboardDir(path.dirname(longDir));
  // El panel de la prueba es más bajo que una fila (la ventana es pequeña):
  // se le da sitio para poder comprobar que la fila del cursor se ve.
  await app.exec(`
    const panel = document.querySelector(".sftp-panel");
    panel.style.flexBasis = "88%";
    panel.style.maxHeight = "none";
    return true;
  `);
  let st = await openRemote(app, dir);
  check("el panel SFTP abre la carpeta de prueba del teclado", st.names.includes("core.log"), JSON.stringify(st.names));
  const total = st.names.length;
  check("la cabecera del lado cuenta los elementos", st.count.startsWith(`${total} `), st.count);

  // «Saltar al escribir»: una letra, la misma otra vez (pasado el plazo) y un prefijo.
  await focusList(app);
  await typeKeys(app, ["b"]);
  await sleep(250);
  st = await state(app);
  const firstB = st.names.find((n) => n.toLowerCase().startsWith("b"));
  check("pulsar «b» lleva al primer nombre que empieza por b", st.cursor === firstB
    && JSON.stringify(st.selected) === JSON.stringify([firstB]) && st.activeDescendant, JSON.stringify(st));
  await sleep(1200);
  await typeKeys(app, ["b"]);
  await sleep(250);
  const secondB = await state(app);
  check("la misma letra otra vez pasa al siguiente que empieza por ella",
    Boolean(secondB.cursor) && secondB.cursor !== firstB && secondB.cursor.toLowerCase().startsWith("b"),
    JSON.stringify(secondB));
  await sleep(1200);
  await typeKeys(app, ["c", "o"]);
  await sleep(250);
  st = await state(app);
  check("teclear «co» seguido lleva a core.log", st.cursor === "core.log", JSON.stringify(st));
  if (shotDir) await app.screenshot(`${shotDir}/sftp-teclado-saltar.png`);

  // Flechas.
  const before = st.names.indexOf(st.cursor);
  await typeKeys(app, [KEY.down]);
  await sleep(200);
  st = await state(app);
  check("↓ mueve el cursor y la selección a la fila siguiente",
    st.cursor === st.names[before + 1] && JSON.stringify(st.selected) === JSON.stringify([st.cursor]), JSON.stringify(st));

  // Intro entra en una carpeta; Retroceso sube y deja el cursor en ella.
  await sleep(1200);
  await typeKeys(app, ["b", "a", "c"]);
  await sleep(200);
  await typeKeys(app, [KEY.enter]);
  st = await waitForPath(app, `${dir}/backup`);
  check("Intro sobre una carpeta entra en ella", st.path === `${dir}/backup` && st.names.includes("dentro.txt"),
    JSON.stringify(st));
  check("tras entrar con el teclado el foco sigue en el listado", st.focused, JSON.stringify(st));
  await typeKeys(app, [KEY.back]);
  st = await waitForPath(app, dir);
  check("Retroceso sube y deja el cursor en la carpeta de la que se viene",
    st.path === dir && st.cursor === "backup" && JSON.stringify(st.selected) === JSON.stringify(["backup"]),
    JSON.stringify(st));

  // Ctrl+A y Esc.
  await ctrlKey(app, "a");
  await sleep(200);
  st = await state(app);
  check("Ctrl+A selecciona todo el listado", st.selected.length === st.names.length && st.names.length > 0,
    JSON.stringify(st));
  check("la cabecera cuenta lo seleccionado", st.count.includes(`· ${total} `), st.count);
  await typeKeys(app, [KEY.esc]);
  await sleep(200);
  st = await state(app);
  check("Esc deshace la selección", st.selected.length === 0, JSON.stringify(st));

  // Ctrl+F con el foco en el panel abre su filtro (no la búsqueda del terminal).
  await ctrlKey(app, "f");
  await sleep(300);
  st = await state(app);
  check("Ctrl+F en el listado abre el filtro del panel con el foco en la caja", st.filterOpen && st.filterFocused,
    JSON.stringify(st));
  await typeKeys(app, ["*", ".", "l", "o", "g"]);
  await sleep(600);
  st = await state(app);
  check("el filtro admite comodines: «*.log» deja solo core.log",
    JSON.stringify(st.names) === JSON.stringify(["core.log"]) && st.count.startsWith(`1 de ${total}`), JSON.stringify(st));
  await typeKeys(app, [KEY.down]);
  await sleep(250);
  st = await state(app);
  check("↓ desde el filtro pasa al listado con el cursor en la primera coincidencia",
    st.focused && st.cursor === "core.log", JSON.stringify(st));
  await typeKeys(app, [KEY.esc]);
  await sleep(300);
  st = await state(app);
  check("Esc en el listado quita el filtro y vuelven todos", !st.filterOpen && st.names.length === total && st.focused,
    JSON.stringify(st));

  // Listado largo y virtualizado: la fila lejana se pinta y se ve.
  st = await openRemote(app, longDir);
  await focusList(app);
  await typeKeys(app, [..."fichero-0350"]);
  await sleep(400);
  st = await state(app);
  if (shotDir) await app.screenshot(`${shotDir}/sftp-teclado-largo.png`);
  check("en un listado largo, teclear el nombre de una fila lejana la trae a la vista",
    st.cursor === "fichero-0350.txt" && st.cursorVisible && st.total === 400, JSON.stringify({ ...st, names: st.names.length }));
  await typeKeys(app, [KEY.up]);
  await sleep(200);
  st = await state(app);
  check("↑ sigue por el listado virtualizado", st.cursor === "fichero-0349.txt" && st.cursorVisible,
    JSON.stringify({ ...st, names: st.names.length }));
  await app.exec(`
    const panel = document.querySelector(".sftp-panel");
    panel.style.flexBasis = "";
    panel.style.maxHeight = "";
    return true;
  `);
}
