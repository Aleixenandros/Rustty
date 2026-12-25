// @ts-check
/**
 * Diálogo «Versiones de la sincronización»: la lista de copias del backend y,
 * de la elegida, qué cambiaría al restaurarla, con casillas por sección y por
 * conexión. La comparación y el recorte son de `sync-versions.js`; leer, aplicar
 * y refrescar la app, de quien lo crea.
 *
 * Las copias ya descifradas pueden llevar contraseñas, y las de ahora se leen
 * del llavero para compararlas: solo viven mientras el diálogo está abierto y
 * sus valores nunca se pintan.
 */

import { compareVersion, pickFromVersion, secretKeysToCompare, versionTime } from "./sync-versions.js";

/** Secciones cuyos elementos tienen un nombre que el usuario reconoce. */
const NAMED_SECTIONS = new Set(["profile", "theme", "snippet", "note", "script", "cred", "secret"]);
/** Secciones cuyos elementos se eligen uno a uno. */
const PICK_SECTIONS = new Set(["profile", "secret"]);
/** Nombres que se enseñan por sección (los que se eligen salen todos). */
const MAX_NAMES = 12;

/**
 * @param {object} deps
 * @param {(key: string, params?: Record<string, unknown>) => string} deps.t
 * @param {() => string} deps.locale
 * @param {(iso: string) => string | null} deps.relative Antigüedad corta de una fecha ISO.
 * @param {() => Promise<{ id: string, label: string, modified?: string | null }[]>} deps.list
 * @param {(id: string) => Promise<any>} deps.read Descarga y descifra una copia.
 * @param {() => Promise<any>} deps.current Estado de ahora, sin contraseñas.
 * @param {(keys: string[]) => Promise<Map<string, string | null>>} deps.readSecrets Contraseñas de ahora; sin entrada, las que no se pudieron leer.
 * @param {(key: string, version: any) => string} deps.nameOf
 * @param {(err: unknown) => string} deps.errorText
 * @param {(state: any, sections: string[]) => Promise<boolean>} deps.restore Confirma y aplica; `true` si se aplicó.
 */
export function createSyncVersionsDialog(deps) {
  const { t } = deps;
  /** @type {(id: string) => HTMLElement} */
  const el = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
  /** @type {Map<string, any>} */
  const cache = new Map();
  /**
   * Contraseñas de ahora ya leídas, por clave del llavero.
   * @type {Map<string, string | null>}
   */
  const liveSecrets = new Map();
  /** @type {{ id: string, time: number | null, label: string }[]} */
  let versions = [];
  let selected = -1;
  /** Cada apertura y cada selección invalidan lo que siga en vuelo. */
  let ticket = 0;
  let busy = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let debounce;
  /** @type {{ state: any, sections: import("./sync-versions.js").VersionSection[] } | null} */
  let shown = null;

  const isOpen = () => !el("sync-versions-overlay").classList.contains("hidden");

  /**
   * @param {string} text
   * @param {{ error?: boolean }} [opts]
   */
  function message(text, { error = false } = {}) {
    const box = document.createElement("div");
    box.className = `sync-versions-empty${error ? " is-error" : ""}`;
    box.textContent = text;
    el("sync-versions-detail").replaceChildren(box);
  }

  /** @param {{ time: number | null, label: string }} version */
  function absolute(version) {
    return version.time === null
      ? version.label
      : new Date(version.time).toLocaleString(deps.locale(), { dateStyle: "medium", timeStyle: "short" });
  }

  /** Pinta la lista de versiones y marca la elegida. */
  function paintList() {
    const list = el("sync-versions-list");
    list.replaceChildren(...versions.map((version, index) => {
      const row = document.createElement("div");
      row.className = "sync-version";
      row.id = `sync-version-${index}`;
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(index === selected));
      row.dataset.index = String(index);
      const when = document.createElement("div");
      when.className = "sync-version-when";
      when.textContent = (version.time !== null && deps.relative(new Date(version.time).toISOString())) || absolute(version);
      const date = document.createElement("div");
      date.className = "sync-version-date";
      date.textContent = absolute(version);
      row.append(when, date);
      return row;
    }));
    if (selected >= 0) {
      list.setAttribute("aria-activedescendant", `sync-version-${selected}`);
      list.children[selected]?.scrollIntoView({ block: "nearest" });
    } else {
      list.removeAttribute("aria-activedescendant");
    }
  }

  /**
   * @param {string} label
   * @param {boolean} checked
   */
  function checkbox(label, checked) {
    const wrap = document.createElement("label");
    wrap.className = "checkbox-label";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = checked;
    const text = document.createElement("span");
    text.className = "sync-entry-name";
    text.textContent = label;
    wrap.append(input, text);
    return { wrap, input };
  }

  /** @param {import("./sync-versions.js").VersionSection} section */
  function countText(section) {
    return [
      section.added && t("prefs_sync.diff_added", { n: section.added }),
      section.changed && t("prefs_sync.diff_changed", { n: section.changed }),
      section.deleted && t("prefs_sync.diff_deleted", { n: section.deleted }),
      section.unknown && t("sync_versions.count_unknown", { n: section.unknown }),
    ].filter(Boolean).join(" · ");
  }

  /** @param {import("./sync-versions.js").VersionSection} section */
  function paintSection(section) {
    const box = document.createElement("div");
    box.className = "sync-section";
    box.dataset.section = section.kind;
    const head = document.createElement("div");
    head.className = "sync-section-head";
    // Las contraseñas, solo si se piden: las de ahora pueden ser más nuevas.
    const main = checkbox(t(`sync_versions.sec_${section.kind}`), section.kind !== "secret");
    main.input.dataset.sectionCheck = section.kind;
    const count = document.createElement("span");
    count.className = "sync-section-count";
    count.textContent = countText(section);
    head.append(main.wrap, count);
    box.append(head);
    if (!NAMED_SECTIONS.has(section.kind)) return box;

    const choose = PICK_SECTIONS.has(section.kind);
    const entries = choose ? section.entries : section.entries.slice(0, MAX_NAMES);
    const ul = document.createElement("ul");
    ul.className = "sync-section-entries";
    /** @type {HTMLInputElement[]} */
    const children = [];
    for (const entry of entries) {
      const li = document.createElement("li");
      if (choose) {
        // Lo que se borraría y las contraseñas hay que marcarlo a propósito.
        const item = checkbox(entry.name, entry.change !== "deleted" && section.kind !== "secret");
        item.input.dataset[section.kind === "secret" ? "secretKey" : "profileKey"] = entry.key;
        item.wrap.style.flex = "1";
        item.wrap.style.minWidth = "0";
        children.push(item.input);
        li.append(item.wrap);
      } else {
        const name = document.createElement("span");
        name.className = "sync-entry-name";
        name.textContent = entry.name;
        li.append(name);
      }
      const change = document.createElement("span");
      change.className = `sync-entry-change ${entry.change}`;
      change.textContent = t(`sync_versions.change_${entry.change}`);
      li.append(change);
      ul.append(li);
    }
    if (entries.length < section.entries.length) {
      const li = document.createElement("li");
      li.textContent = t("sync_versions.more", { n: section.entries.length - entries.length });
      ul.append(li);
    }
    box.append(ul);
    if (choose) {
      const reflect = () => {
        const on = children.filter((c) => c.checked).length;
        main.input.checked = on > 0;
        main.input.indeterminate = on > 0 && on < children.length;
      };
      main.input.addEventListener("change", () => {
        for (const child of children) child.checked = main.input.checked;
      });
      for (const child of children) child.addEventListener("change", reflect);
      reflect();
    }
    return box;
  }

  /** Pinta qué cambiaría al restaurar la versión a la vista. */
  function paintDetail() {
    if (!shown) return;
    if (!shown.sections.length) {
      message(t("sync_versions.same"));
      return;
    }
    const note = document.createElement("p");
    note.className = "sync-versions-note";
    note.textContent = t("sync_versions.keep_note");
    el("sync-versions-detail").replaceChildren(note, ...shown.sections.map(paintSection));
    el("sync-versions-detail").scrollTop = 0;
    updateButton();
  }

  /** Secciones y conexiones marcadas. */
  function choice() {
    const detail = el("sync-versions-detail");
    /** @type {(selector: string) => HTMLInputElement[]} */
    const on = (selector) => /** @type {HTMLInputElement[]} */ ([...detail.querySelectorAll(selector)])
      .filter((input) => input.checked);
    return {
      sections: on("[data-section-check]").map((i) => String(i.dataset.sectionCheck)),
      profileKeys: on("[data-profile-key]").map((i) => String(i.dataset.profileKey)),
      secretKeys: on("[data-secret-key]").map((i) => String(i.dataset.secretKey)),
    };
  }

  /** Activa «Restaurar» solo si hay algo elegido y nada en marcha. */
  function updateButton() {
    const button = /** @type {HTMLButtonElement} */ (el("sync-versions-restore"));
    button.disabled = busy || !shown?.sections.length || choice().sections.length === 0;
  }

  /** @param {number} index */
  async function show(index) {
    const mine = ++ticket;
    const version = versions[index];
    shown = null;
    updateButton();
    if (!version) return;
    if (!cache.has(version.id)) message(t("sync_versions.reading"));
    try {
      const state = cache.get(version.id) ?? await deps.read(version.id);
      if (mine !== ticket) return;
      cache.set(version.id, state);
      const now = await deps.current();
      if (mine !== ticket) return;
      const pending = secretKeysToCompare(state, now).filter((key) => !liveSecrets.has(key));
      if (pending.length) {
        const read = await deps.readSecrets(pending);
        if (mine !== ticket) return;
        for (const [key, value] of read) liveSecrets.set(key, value);
      }
      shown = {
        state,
        sections: compareVersion(state, now, { nameOf: (key) => deps.nameOf(key, state), secrets: liveSecrets }),
      };
      paintDetail();
    } catch (err) {
      if (mine === ticket) message(t("sync_versions.read_failed", { err: deps.errorText(err) }), { error: true });
    }
  }

  /**
   * @param {number} index
   * @param {{ delay?: number }} [opts]
   */
  function select(index, { delay = 0 } = {}) {
    if (busy || index === selected || !versions[index]) return;
    selected = index;
    paintList();
    clearTimeout(debounce);
    // Con las flechas se pasa por muchas: solo se descarga la que se queda.
    if (delay) debounce = setTimeout(() => show(index), delay);
    else show(index);
  }

  /** Abre la ventana y pide la lista de versiones. */
  async function open() {
    const mine = ++ticket;
    cache.clear();
    liveSecrets.clear();
    versions = [];
    selected = -1;
    shown = null;
    el("sync-versions-overlay").classList.remove("hidden");
    paintList();
    updateButton();
    message(t("sync_versions.loading"));
    try {
      const entries = await deps.list();
      if (mine !== ticket || !isOpen()) return;
      versions = entries.map((e) => ({ id: e.id, label: e.label, time: versionTime(e) }));
      if (!versions.length) {
        message(t("sync_versions.none"));
        return;
      }
      select(0);
    } catch (err) {
      if (mine === ticket) message(t("sync_versions.list_failed", { err: deps.errorText(err) }), { error: true });
    }
  }

  /** Cierra la ventana y olvida lo leído, secretos incluidos. */
  function close() {
    ticket += 1;
    clearTimeout(debounce);
    cache.clear();
    liveSecrets.clear();
    shown = null;
    el("sync-versions-overlay").classList.add("hidden");
    el("sync-versions-detail").replaceChildren();
  }

  /** Restaura las partes elegidas de la versión a la vista. */
  async function restore() {
    if (busy || !shown) return;
    const picked = choice();
    if (!picked.sections.length) return;
    const state = pickFromVersion(shown.state, picked);
    busy = true;
    updateButton();
    let done = false;
    try {
      done = await deps.restore(state, picked.sections);
    } finally {
      busy = false;
      updateButton();
    }
    if (done) close();
  }

  el("sync-versions-close").addEventListener("click", close);
  el("sync-versions-overlay").addEventListener("mousedown", (e) => {
    if (e.target === el("sync-versions-overlay")) close();
  });
  el("sync-versions-restore").addEventListener("click", () => { restore(); });
  el("sync-versions-detail").addEventListener("change", updateButton);
  el("sync-versions-list").addEventListener("click", (e) => {
    const row = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest("[data-index]"));
    if (row) select(Number(row.dataset.index));
  });
  el("sync-versions-list").addEventListener("keydown", (e) => {
    const last = versions.length - 1;
    const next = { ArrowDown: Math.min(selected + 1, last), ArrowUp: Math.max(selected - 1, 0), Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(next, { delay: 250 });
  });

  return { open, close };
}
