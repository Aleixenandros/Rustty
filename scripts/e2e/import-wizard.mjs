// Asistente «Importar conexiones» con los orígenes nuevos, en el WebView real.
//
// El diálogo nativo de fichero (GTK) no se puede manejar desde el WebDriver, y
// el `invoke` de Tauri es de solo lectura (no se deja envolver para simularlo),
// así que el recorrido completo «elegir fichero → importar» queda fuera. Se
// comprueba lo que sí se alcanza y los tests unitarios no ven:
//
//   - El paso 1 de verdad: el desplegable sale de la tabla de orígenes, cada
//     uno trae su ayuda, la plantilla solo se ofrece en CSV y sin fichero no se
//     puede seguir.
//   - Los lectores puros, ejecutados DENTRO del WebView por el mismo camino que
//     usa el asistente (base64 → bytes → texto → lector del origen): es donde
//     WebKitGTK puede diferir de Node (decodificar UTF-16 y Windows-1252,
//     expresiones regulares, `normalize`).
import { sleep } from "./webdriver.mjs";

const shotDir = process.env.E2E_SHOT_DIR || "";
/** Captura opcional (`E2E_SHOT_DIR`): para mirar el resultado, no solo medirlo. */
const snap = async (app, name) => { if (shotDir) await app.screenshot(`${shotDir}/${name}.png`); };

/** Un inventario con lo que suele traer uno real: de todo un poco. */
const CSV = [
  "nombre;servidor;puerto;usuario;protocolo;carpeta;ubicación",
  '"Web <img src=x onerror=window.__e2eXss=1>";web1.example.com;2222;ana;ssh;Clientes/Producción;Madrid',
  "Escritorio;rdp1.example.com;;luis;rdp;Clientes;",
  "Antiguo;10.0.0.9;;root;rlogin;;",
  "Consola;192.0.2.7;abc;admin;telnet;Red;",
].join("\r\n");

const CSV_WITH_PASSWORDS = [
  "name,host,password",
  "uno,uno.example.com,no-es-de-verdad",
].join("\n");

const CSV_WITHOUT_HOST = "nombre;usuario\nuno;ana\n";

/** Sesiones exportadas con `reg export`: UTF-16 LE con BOM y nombres `%XX`. */
const PUTTY_REG = [
  "Windows Registry Editor Version 5.00",
  "",
  "[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Servidor%20de%20Le%F3n]",
  '"HostName"="leon.example.com"',
  '"PortNumber"=dword:00000016',
  '"Protocol"="ssh"',
  '"UserName"="ana"',
  "",
  "[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Router]",
  '"HostName"="192.0.2.1"',
  '"PortNumber"=dword:00000017',
  '"Protocol"="telnet"',
  "",
].join("\r\n");

/** Un `sitemanager.xml` en Windows-1252, con una carpeta y una contraseña en base64. */
const FILEZILLA_XML = [
  '<?xml version="1.0" encoding="windows-1252"?>',
  "<FileZilla3>",
  "  <Servers>",
  "    <Folder>Almacén",
  "      <Server>",
  "        <Host>ftp.example.com</Host>",
  "        <Port>21</Port>",
  "        <Protocol>0</Protocol>",
  "        <User>subidas</User>",
  '        <Pass encoding="base64">bm8tZXMtZGUtdmVyZGFk</Pass>',
  "        <Name>Copias de la señora</Name>",
  "      </Server>",
  "    </Folder>",
  "  </Servers>",
  "</FileZilla3>",
].join("\n");

export async function checkImportWizard(app, check) {
  // ── Paso 1: el desplegable sale de la tabla de orígenes ──
  await app.exec('document.getElementById("btn-import-external").click(); return true;');
  await app.waitFor("#import-wizard-overlay:not(.hidden)");
  await sleep(350);
  const first = await app.exec(`
    const sel = document.getElementById("iw-source");
    const modal = document.getElementById("import-wizard-modal").getBoundingClientRect();
    const next = document.getElementById("iw-next");
    const box = next.getBoundingClientRect();
    return {
      groups: [...sel.querySelectorAll("optgroup")].map((g) => g.label),
      ids: [...sel.querySelectorAll("option")].map((o) => o.value),
      help: document.getElementById("iw-source-help").textContent.trim(),
      nextDisabled: next.disabled,
      gapRight: Math.round(modal.right - box.right),
      gapBottom: Math.round(modal.bottom - box.bottom),
    };
  `);
  check("el asistente de importación ofrece los orígenes nuevos, agrupados",
    first.groups.length === 4 && first.groups.every(Boolean)
      && ["mremoteng", "asbru", "mobaxterm", "remmina", "rdcman", "putty", "kitty", "winscp", "filezilla", "csv"]
        .every((id) => first.ids.includes(id)),
    JSON.stringify(first));
  check("sin fichero elegido no se puede seguir", first.nextDisabled, JSON.stringify(first.nextDisabled));
  check("el pie del asistente tiene aire (el botón no queda pegado al borde)",
    first.gapRight >= 10 && first.gapBottom >= 8, JSON.stringify({ right: first.gapRight, bottom: first.gapBottom }));

  const pickSource = (id) => app.exec(`
    const sel = document.getElementById("iw-source");
    sel.value = arguments[0];
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    return {
      value: sel.value,
      help: document.getElementById("iw-source-help").textContent.trim(),
      template: !document.getElementById("iw-csv-template").classList.contains("hidden"),
      clear: !document.getElementById("iw-clear-files").classList.contains("hidden"),
      nextDisabled: document.getElementById("iw-next").disabled,
      shown: document.getElementById("iw-source-combobox")?.textContent.trim() || "",
    };
  `, [id]);
  const helps = {};
  for (const id of first.ids) helps[id] = await pickSource(id);
  await snap(app, "importar-origen-csv");
  const texts = Object.values(helps).map((h) => h.help);
  check("cada origen explica dónde está su fichero o cómo se exporta",
    texts.every((text) => text.length > 20) && new Set(texts).size === texts.length, JSON.stringify(texts.map((text) => text.slice(0, 40))));
  check("la plantilla solo se ofrece con el origen CSV",
    helps.csv.template && Object.entries(helps).every(([id, h]) => id === "csv" || !h.template),
    JSON.stringify(Object.fromEntries(Object.entries(helps).map(([id, h]) => [id, h.template]))));
  check("cambiar de origen no deja nada a medias (ni ficheros que quitar ni paso siguiente)",
    Object.values(helps).every((h) => !h.clear && h.nextDisabled), JSON.stringify(helps.remmina));
  check("el desplegable propio enseña el origen elegido", /CSV/.test(helps.csv.shown), JSON.stringify(helps.csv.shown));
  await app.jsClick("#btn-import-wizard-close");
  await app.waitFor("#import-wizard-overlay.hidden");

  // ── Los lectores, dentro del WebView y por el camino del asistente ──
  const parsed = await app.execAsync(`
    const done = arguments[arguments.length - 1];
    const fixtures = arguments[0];
    (async () => {
      try {
        const [sources, decode, tree, csv, messages, limits] = await Promise.all([
          import("/src/modules/import/sources.js"),
          import("/src/modules/import/decode.js"),
          import("/src/modules/import/tree.js"),
          import("/src/modules/import/csv.js"),
          import("/src/modules/import/messages.js"),
          import("/src/modules/import/limits.js"),
        ]);
        const bytesOf = (text, encoding) => {
          if (encoding === "utf16le") {
            const bytes = new Uint8Array(2 + text.length * 2);
            bytes[0] = 0xff; bytes[1] = 0xfe;
            for (let i = 0; i < text.length; i++) {
              const code = text.charCodeAt(i);
              bytes[2 + i * 2] = code & 0xff;
              bytes[3 + i * 2] = code >> 8;
            }
            return bytes;
          }
          if (encoding === "latin1") return Uint8Array.from(text, (ch) => ch.charCodeAt(0) & 0xff);
          return new TextEncoder().encode(text);
        };
        const run = (sourceId, name, text, encoding) => {
          const bytes = bytesOf(text, encoding);
          let binary = "";
          for (const b of bytes) binary += String.fromCharCode(b);
          const decoded = decode.decodeImportBytes(decode.base64ToBytes(btoa(binary)));
          const result = sources.importSource(sourceId).parse([{ path: name, name, text: decoded, size: bytes.length }]);
          const conns = tree.flattenConnections(result.tree);
          return {
            total: conns.length,
            folders: tree.countContainers(result.tree),
            conns: conns.map((c) => ({
              name: c.node.name, folder: c.folder, type: c.node.connType, proto: c.node.protocol,
              host: c.node.host, port: c.node.port, user: c.node.username, password: c.node.password || "",
            })),
            meta: { name: result.meta.name, hasPasswords: !!result.meta.hasPasswords, locked: result.meta.lockedPasswords || 0 },
            issues: messages.importIssueLines(result.issues).map((line) => ({ key: line.key, names: line.names, total: line.total })),
          };
        };
        let noHost = "";
        try {
          run("csv", "mal.csv", fixtures.noHost, "utf8");
        } catch (err) {
          noHost = err instanceof limits.ImportError ? err.code : String(err);
        }
        done({
          ok: true,
          putty: run("putty", "putty.reg", fixtures.putty, "utf16le"),
          zilla: run("filezilla", "sitemanager.xml", fixtures.zilla, "latin1"),
          csv: run("csv", "inventario.csv", fixtures.csv, "utf8"),
          secret: run("csv", "claves.csv", fixtures.secret, "utf8"),
          template: csv.csvTemplate(),
          noHost,
        });
      } catch (err) {
        done({ ok: false, err: String((err && err.stack) || err) });
      }
    })();
  `, [{ putty: PUTTY_REG, zilla: FILEZILLA_XML, csv: CSV, secret: CSV_WITH_PASSWORDS, noHost: CSV_WITHOUT_HOST }]);
  if (!parsed?.ok) {
    check("los lectores de importación cargan y corren en el WebView", false, JSON.stringify(parsed));
    return;
  }
  const { putty, zilla, csv } = parsed;
  const named = (list, name) => list.conns.find((c) => c.name === name);

  check("un .reg de PuTTY en UTF-16 se lee en el WebView con los acentos de sus nombres en su sitio",
    putty.total === 2 && named(putty, "Servidor de León")?.type === "ssh" && named(putty, "Servidor de León")?.port === 22
      && named(putty, "Servidor de León")?.user === "ana" && named(putty, "Router")?.type === "telnet" && named(putty, "Router")?.port === 23
      && !putty.meta.hasPasswords,
    JSON.stringify(putty));
  check("un sitemanager.xml de FileZilla en Windows-1252 conserva la ñ, su carpeta y la contraseña en base64",
    zilla.total === 1 && named(zilla, "Copias de la señora")?.folder === "Almacén" && named(zilla, "Copias de la señora")?.type === "ftp"
      && named(zilla, "Copias de la señora")?.password === "no-es-de-verdad" && zilla.meta.hasPasswords,
    JSON.stringify(zilla));
  const web = csv.conns.find((c) => c.name.startsWith("Web "));
  check("un inventario CSV con cabeceras en castellano da 4 conexiones en 3 carpetas, 3 de ellas importables",
    csv.total === 4 && csv.folders === 3 && csv.conns.filter((c) => c.type).length === 3 && csv.meta.name === "inventario"
      && web?.type === "ssh" && web?.port === 2222 && web?.folder === "Clientes/Producción" && web?.name.includes("<img src=x")
      && named(csv, "Escritorio")?.type === "rdp" && named(csv, "Escritorio")?.port === null
      && named(csv, "Antiguo")?.type === null,
    JSON.stringify(csv.conns));
  const issueKeys = csv.issues.map((line) => line.key.split(".").pop());
  check("y enumera lo que no se pudo traer: protocolo sin equivalente, puerto no válido y columna desconocida",
    ["issue_protocol", "issue_port", "issue_column"].every((key) => issueKeys.includes(key))
      && csv.issues.some((line) => line.key.endsWith("issue_protocol") && line.names.includes("Antiguo"))
      && csv.issues.some((line) => line.key.endsWith("issue_port") && line.names.some((name) => name.startsWith("Consola")))
      && csv.issues.some((line) => line.key.endsWith("issue_column") && line.names.includes("ubicación")),
    JSON.stringify(csv.issues));
  check("la columna de contraseña del CSV se reconoce (es lo que activa el paso de contraseñas)",
    parsed.secret.meta.hasPasswords && parsed.secret.conns[0]?.password === "no-es-de-verdad" && !csv.meta.hasPasswords,
    JSON.stringify({ secret: parsed.secret.meta, csv: csv.meta }));
  check("un CSV sin columna de servidor se rechaza con su código", parsed.noHost === "csv_no_host", JSON.stringify(parsed.noHost));
  // Sin `trim()`: la marca de orden cuenta como espacio y se la llevaría.
  const rows = String(parsed.template).split("\r\n").filter(Boolean);
  check("la plantilla CSV lleva la marca de orden, la cabecera y filas de ejemplo sin contraseñas",
    parsed.template.charCodeAt(0) === 0xfeff && rows[0].slice(1) === "name,host,port,username,protocol,folder,notes,domain,password"
      && rows.length >= 5 && rows.slice(1).every((row) => row.endsWith(",")),
    JSON.stringify(parsed.template.slice(0, 160)));
}
