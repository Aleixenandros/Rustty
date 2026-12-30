// Arrastrar varias conexiones por las carpetas del árbol (en el WebView real).
// Suben a la carpeta de encima y, si ya están en la carpeta donde se sueltan,
// se acepta y se dice, en vez del cursor de «prohibido» sin explicación. La
// carpeta que se queda vacía no parece abierta: la fila siguiente no es suya.
import { sleep } from "./webdriver.mjs";

const IDS = ["e2e-drag-1", "e2e-drag-2"];
const TOP = "E2E-Arrastre";
const MID = `${TOP}/Cultura`;
const LEAF = `${MID}/PROD`;

export async function checkTreeDrag(app, check) {
  const invoke = async (command, args) => {
    const result = await app.invoke(command, args);
    if (!result.ok) throw new Error(`${command}: ${result.reason}`);
    return result.value;
  };
  const before = await app.exec('return localStorage.getItem("rustty-prefs");');
  const reload = async () => {
    await app.exec("setTimeout(() => location.reload(), 50); return true;");
    await sleep(1500);
    await app.waitForApp();
    await sleep(300);
  };
  const all = await invoke("get_profiles");
  const base = all[0];
  if (!base) throw new Error("falta un perfil de partida para probar el arrastre");
  const ws = await app.exec('return JSON.parse(localStorage.getItem("rustty-prefs")).activeWorkspaceId;') || base.workspace_id;
  await invoke("save_profiles", {
    profiles: [...all, ...IDS.map((id, i) => ({
      ...base, id, name: `arrastre-${i + 1}`, host: `192.0.2.${70 + i}`, connection_type: "ssh",
      group: LEAF, workspace_id: ws, proxy_jump: null, ssh_tunnels: [],
    }))],
  });
  try {
    await app.exec(`
      const p = JSON.parse(localStorage.getItem("rustty-prefs"));
      p.sidebarViewMode = "current";
      p.userFoldersByWorkspace = { ...(p.userFoldersByWorkspace || {}), [arguments[0]]: arguments[1] };
      localStorage.setItem("rustty-prefs", JSON.stringify(p));
      return true;
    `, [ws, [TOP, MID, LEAF]]);
    await reload();
    await app.exec(`
      for (const path of arguments[0]) {
        const f = document.querySelector('.folder-item[data-folder-path="' + path + '"]');
        if (f.getAttribute("aria-expanded") === "false") f.querySelector(":scope > .folder-header").click();
      }
      return true;
    `, [[TOP, MID, LEAF]]);
    await sleep(200);
    const drag = async (folder) => {
      const accepted = await app.exec(`
        document.querySelectorAll(".toast").forEach((el) => el.remove());
        const rows = arguments[0].map((id) => document.querySelector('.conn-item[data-id="' + id + '"]'));
        rows[0].click();
        rows[1].dispatchEvent(new MouseEvent("click", { ctrlKey: true, bubbles: true }));
        const dataTransfer = new DataTransfer();
        const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
        const header = document.querySelector('.folder-item[data-folder-path="' + arguments[1] + '"] > .folder-header');
        fire(rows[0], "dragstart");
        const ok = !fire(header, "dragover") && header.classList.contains("drag-over");
        fire(header, "drop");
        if (rows[0].isConnected) fire(rows[0], "dragend");
        return ok;
      `, [IDS, folder]);
      await sleep(600);
      const groups = (await invoke("get_profiles")).filter((p) => IDS.includes(p.id)).map((p) => p.group);
      const toast = await app.exec('return [...document.querySelectorAll(".toast-message")].map((el) => el.textContent).join("|");');
      return { accepted, groups, toast };
    };
    const at = (r, folder) => r.accepted && r.groups.length === 2 && r.groups.every((g) => g === folder);

    const up = await drag(MID);
    check("arrastrar dos conexiones las sube a la carpeta inmediatamente superior", at(up, MID), JSON.stringify(up));
    const arrows = await app.exec(`
      const vis = (path) => getComputedStyle(document.querySelector('.folder-item[data-folder-path="' + path + '"] > .folder-header .folder-arrow')).visibility;
      return { leaf: vis(arguments[0]), mid: vis(arguments[1]) };
    `, [LEAF, MID]);
    check("la carpeta que se queda vacía deja de parecer abierta", arrows.leaf === "hidden" && arrows.mid === "visible", JSON.stringify(arrows));
    const same = await drag(MID);
    check("soltarlas donde ya están se acepta y lo dice", at(same, MID) && same.toast.includes("Cultura") && same.toast.includes("2"), JSON.stringify(same));
    const top = await drag(TOP);
    check("y de ahí suben un nivel más", at(top, TOP), JSON.stringify(top));
  } finally {
    await invoke("delete_profiles", { ids: IDS });
    await app.exec('localStorage.setItem("rustty-prefs", arguments[0]); return true;', [before]);
    await reload();
  }
}
