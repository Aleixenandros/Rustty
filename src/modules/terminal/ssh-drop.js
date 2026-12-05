// @ts-check
//
// Soltar ficheros del SO sobre el terminal de una sesión SSH: núcleo puro.
//
// El flujo (en `main.js`, sección «Arrastrar ficheros del SO hacia la app»)
// sube por SFTP lo soltado al directorio actual del terminal y, al terminar,
// pega en el prompt las rutas remotas resultantes, citadas y sin ejecutar. Aquí
// solo vive lo que se puede decidir sin DOM ni IPC: si la sesión admite el
// gesto, a qué carpeta va, qué rutas se aceptan, qué texto se pega y cuándo ha
// terminado una tanda de la cola de transferencias.

import { buildDropInsertText, hasControlChars } from "../shell-quote.js";

/** Valores de la preferencia `sshTerminalDrop`. */
export const SSH_DROP_MODES = /** @type {const} */ (["ask", "upload", "off"]);

/** Por defecto se pregunta: subir ficheros a un servidor merece un vistazo. */
export const DEFAULT_SSH_DROP_MODE = "ask";

/**
 * Preferencia saneada: «ask» (confirmar destino), «upload» (subir directamente
 * si se conoce la carpeta del terminal) u «off» (soltar no hace nada).
 * @param {unknown} value
 * @returns {"ask"|"upload"|"off"}
 */
export function normalizeSshDropMode(value) {
  return value === "upload" || value === "off" ? value : DEFAULT_SSH_DROP_MODE;
}

/**
 * ¿Admite la sesión bajo el cursor el gesto? Devuelve `"ok"` o el motivo:
 * - `"local"`: consola local (tiene su propio flujo: inserta rutas locales);
 * - `"unsupported"`: no es un terminal SSH (RDP, VNC, Telnet, FTP…);
 * - `"tmux"`: tmux en modo control. Su canal es un protocolo de líneas y las
 *   panes no tienen panel de archivos propio: no se sube nada y se avisa;
 * - `"disconnected"`: la sesión no está conectada.
 * @param {{ type?: string, local?: boolean, tmux?: boolean, status?: string }} [session]
 * @returns {"ok"|"local"|"unsupported"|"tmux"|"disconnected"}
 */
export function sshDropEligibility({ type, local = false, tmux = false, status } = {}) {
  if (local) return "local";
  if (type !== "ssh") return "unsupported";
  if (tmux) return "tmux";
  if (status !== "connected") return "disconnected";
  return "ok";
}

/**
 * Separa las rutas soltadas en aceptadas y rechazadas. Se rechazan las que
 * llevan caracteres de control: pegadas en el prompt, un nombre como
 * `a<ESC>[201~…<CR>` saldría del pegado entre corchetes y ejecutaría órdenes.
 * Lo que no es una cadena, o está vacío, se ignora sin contarlo.
 * @param {unknown} paths
 * @returns {{ accepted: string[], rejected: number }}
 */
export function splitDropPaths(paths) {
  /** @type {string[]} */
  const accepted = [];
  let rejected = 0;
  for (const path of Array.isArray(paths) ? paths : []) {
    if (typeof path !== "string" || path.length === 0) continue;
    if (hasControlChars(path)) rejected += 1;
    else accepted.push(path);
  }
  return { accepted, rejected };
}

/** Ruta absoluta POSIX o de unidad de Windows (`C:/…`, `/C:/…`, `C:\…`). */
const ABSOLUTE_REMOTE = /^(?:\/|\/?[A-Za-z]:[\\/])/;

/**
 * Carpeta del terminal que se puede usar como destino, o `null` si no se
 * conoce. Sale del OSC 7 del shell (`session.remoteCwd`), que es entrada del
 * servidor: una ruta relativa o con caracteres de control no se usa.
 * @param {unknown} cwd
 * @returns {string|null}
 */
export function knownRemoteDir(cwd) {
  if (typeof cwd !== "string") return null;
  const value = cwd.trim();
  if (!value || hasControlChars(value) || !ABSOLUTE_REMOTE.test(value)) return null;
  return value;
}

/**
 * @typedef {object} SshDropPlan
 * @property {"off"|"upload"} action
 * @property {string|null} [dir] Carpeta de destino; `null` si no se conoce.
 * @property {boolean} [cwdKnown] Si la carpeta es la del terminal.
 * @property {boolean} [confirm] Si hay que preguntar antes de subir.
 */

/**
 * Decide destino y confirmación. Sin carpeta conocida no se adivina: se
 * pregunta siempre (aunque la preferencia diga «subir directamente») y el
 * diálogo ofrece la carpeta de inicio del servidor.
 * @param {{ mode?: unknown, remoteCwd?: unknown }} [input]
 * @returns {SshDropPlan}
 */
export function planSshDrop({ mode, remoteCwd } = {}) {
  const normalized = normalizeSshDropMode(mode);
  if (normalized === "off") return { action: "off" };
  const dir = knownRemoteDir(remoteCwd);
  if (!dir) return { action: "upload", dir: null, cwdKnown: false, confirm: true };
  return { action: "upload", dir, cwdKnown: true, confirm: normalized === "ask" };
}

/** Ruta SFTP de unidad de Windows (`/C:/Users`): la barra inicial sobra en el shell. */
const SFTP_DRIVE_PATH = /^\/[A-Za-z]:[\\/]/;

/**
 * Ruta tal como la escribe el shell remoto: la de SFTP salvo la barra inicial
 * de una unidad de Windows (`/C:/Users/ana` → `C:/Users/ana`).
 * @param {string} path
 * @returns {string}
 */
export function remoteShellPath(path) {
  return SFTP_DRIVE_PATH.test(path) ? path.slice(1) : path;
}

/**
 * Estilo de citado para el shell remoto: Windows si la ruta es de unidad
 * (OpenSSH para Windows), POSIX en otro caso.
 * @param {string} path
 * @returns {"windows"|"posix"}
 */
export function remotePathFlavor(path) {
  return /^\/?[A-Za-z]:[\\/]/.test(path) ? "windows" : "posix";
}

/**
 * Texto que se pega en el prompt con las rutas remotas subidas: citadas para
 * el shell, separadas por un espacio, con espacio final y, si el shell tiene el
 * modo activo, entre los marcadores de bracketed paste. Nunca lleva salto de
 * línea: no ejecuta nada. Las rutas con caracteres de control se descartan.
 * @param {string[]} remotePaths Rutas SFTP de lo subido.
 * @param {{ bracketed?: boolean }} [opts]
 * @returns {string}
 */
export function buildRemoteDropInsertText(remotePaths, { bracketed = false } = {}) {
  const list = (Array.isArray(remotePaths) ? remotePaths : [])
    .filter((p) => typeof p === "string" && p.length > 0)
    .map(remoteShellPath);
  if (!list.length) return "";
  return buildDropInsertText(list, { platform: remotePathFlavor(list[0]), bracketed });
}

/** Estados con los que un trabajo de la cola ya no va a cambiar solo. */
const TERMINAL_JOB_STATUSES = new Set(["done", "error", "skip", "skipped", "cancel", "canceled"]);

/**
 * @param {unknown} status
 * @returns {boolean}
 */
export function isSettledJobStatus(status) {
  return typeof status === "string" && TERMINAL_JOB_STATUSES.has(status);
}

/**
 * @typedef {object} DropJobLike
 * @property {string} id
 * @property {string} [status]
 * @property {string} [finalPath] Ruta remota con la que quedó (tras renombrar).
 */

/**
 * Resume una tanda terminada: rutas remotas subidas (en el orden en que se
 * soltaron) y cuántas fallaron, se omitieron o se cancelaron.
 * @param {DropJobLike[]} jobs
 * @returns {{ uploaded: string[], failed: number, skipped: number, canceled: number, total: number }}
 */
export function summarizeDropJobs(jobs) {
  const list = Array.isArray(jobs) ? jobs : [];
  /** @type {string[]} */
  const uploaded = [];
  let failed = 0;
  let skipped = 0;
  let canceled = 0;
  for (const job of list) {
    const status = job?.status;
    if (status === "done" && typeof job.finalPath === "string" && job.finalPath) uploaded.push(job.finalPath);
    else if (status === "skip" || status === "skipped") skipped += 1;
    else if (status === "cancel" || status === "canceled") canceled += 1;
    else failed += 1;
  }
  return { uploaded, failed, skipped, canceled, total: list.length };
}

/**
 * Tanda de trabajos de la cola que espera a que TODOS terminen (bien, mal,
 * omitidos o cancelados) y entonces llama una sola vez a `onDone` con ellos en
 * el orden de alta. Un trabajo que se vuelve a liquidar después (un
 * «Reintentar» del panel) ya no cuenta: la tanda se cerró.
 * @template {DropJobLike} J
 * @param {J[]} jobs
 * @param {(jobs: J[]) => void} onDone
 */
export function createJobBatch(jobs, onDone) {
  const list = [...jobs];
  const pending = new Set(list.map((job) => job.id));
  let closed = false;
  const finish = () => {
    if (closed) return;
    closed = true;
    onDone(list);
  };
  return {
    /** @param {string} id */
    settle(id) {
      if (closed || !pending.delete(id)) return;
      if (pending.size === 0) finish();
    },
    get closed() { return closed; },
    /** Para tandas vacías: se cierran al momento. */
    closeIfEmpty() { if (pending.size === 0) finish(); },
  };
}
