// @ts-check
/**
 * Transcripción limpia del terminal: de las filas del buffer a un texto que
 * se puede pasar a un compañero o pegar en un ticket, con la hora de cada
 * línea y sin los secretos más habituales.
 *
 * Módulo puro (sin xterm ni DOM). Tres pasos:
 *
 *  1. `joinWrappedRows` vuelve a unir las líneas que el ancho del terminal
 *     partió en varias filas: un token cortado en dos renglones no casaría
 *     con ninguna regla.
 *  2. `redactTranscript` sustituye por `••••` lo que casa con las reglas
 *     marcadas, conservando la clave (`PASSWORD=••••`), y cuenta cuánto.
 *  3. `buildTranscript` lo junta todo y, si se pide, antepone la hora.
 *
 * **La ocultación es una ayuda, no una garantía.** Reconoce formatos
 * habituales; un secreto sin forma reconocible (una contraseña suelta en
 * mitad de una frase) pasa. Por eso el diálogo enseña cuántos datos oculta y
 * pide revisar el resultado.
 *
 * **Las reglas corren sobre texto arbitrario del servidor**, líneas de varios
 * megas incluidas, así que ninguna puede retroceder sin límite:
 *
 *  - Todo tramo repetido que va seguido de algo obligatorio (una comilla de
 *    cierre, una `@`, un punto) está acotado (`{1,4096}`).
 *  - Y su principio está anclado a un literal o a un borde que el propio
 *    tramo no puede contener: sin eso, un tramo acotado se reintentaría desde
 *    cada posición (n × 4096 pasos en una línea larga).
 *  - Los tramos sin cota (`\S+`) son siempre el final del patrón: avanzan y no
 *    vuelven atrás. Acotarlos dejaría la cola de un secreto largo a la vista.
 *  - Nada de `lookbehind`: no todos los WebKit en uso lo traen.
 */
import { formatClock } from "../datetime.js";

/** Lo que queda en lugar de un dato oculto. */
export const REDACTED = "••••";

/**
 * @typedef {"assignments"|"auth_headers"|"url_credentials"|"cloud_keys"|"private_keys"|"private_ips"} RedactionRuleId
 * @typedef {Partial<Record<RedactionRuleId, boolean>>} RedactionRules
 * @typedef {Record<RedactionRuleId, number>} RedactionCounts
 */

/**
 * Reglas, en el orden en que las enseña el diálogo. Todas marcadas de serie
 * salvo las IP privadas: suelen ser justo lo que hace falta para entender una
 * incidencia.
 */
export const REDACTION_RULES = Object.freeze(/** @type {ReadonlyArray<{ id: RedactionRuleId, byDefault: boolean }>} */ ([
  Object.freeze({ id: "assignments", byDefault: true }),
  Object.freeze({ id: "auth_headers", byDefault: true }),
  Object.freeze({ id: "url_credentials", byDefault: true }),
  Object.freeze({ id: "cloud_keys", byDefault: true }),
  Object.freeze({ id: "private_keys", byDefault: true }),
  Object.freeze({ id: "private_ips", byDefault: false }),
]));

/** @returns {Record<RedactionRuleId, boolean>} */
export function defaultRedactionRules() {
  const rules = /** @type {Record<RedactionRuleId, boolean>} */ ({});
  for (const rule of REDACTION_RULES) rules[rule.id] = rule.byDefault;
  return rules;
}

/** @returns {RedactionCounts} */
function emptyCounts() {
  const counts = /** @type {RedactionCounts} */ ({});
  for (const rule of REDACTION_RULES) counts[rule.id] = 0;
  return counts;
}

/**
 * Suma de lo ocultado por todas las reglas.
 * @param {Partial<RedactionCounts>|null|undefined} counts
 */
export function totalRedactions(counts) {
  let total = 0;
  for (const rule of REDACTION_RULES) total += Number(counts?.[rule.id]) || 0;
  return total;
}

// ─── Valores ────────────────────────────────────────────────────────────

/**
 * Valores que no son un secreto aunque estén donde iría uno: una máscara que
 * ya venía puesta, una referencia a variable, una plantilla o un literal vacío.
 */
const PLACEHOLDERS = [
  /^\*+$/,                                               // ya venía enmascarado
  /^•{2,}/,                                              // ya oculto por otra regla (`••••@host`)
  /^\$(?:\{[^}]{1,256}\}|[A-Za-z_][A-Za-z0-9_]{0,255})$/, // $VAR, ${VAR}
  /^(?:\$\(|`|\{\{)/,                                    // $(orden), `orden`, {{ plantilla }}
  /^<[^<>]{0,256}>$/,                                    // <redacted>, <tu-clave>
  /^\[(?:redacted|hidden|filtered|masked)\]$/i,
  /^(?:null|none|nil|undefined|true|false)$/i,
  /^[|>][+-]?$/,                                         // indicador de bloque YAML
];

/** @param {string} value */
function isPlaceholder(value) {
  return PLACEHOLDERS.some((re) => re.test(value));
}

/**
 * Separa las comillas de un valor capturado: `"abc"` → comilla `"` y `abc`.
 * @param {string} raw
 */
function unquote(raw) {
  const q = raw[0];
  if (raw.length >= 2 && (q === '"' || q === "'") && raw[raw.length - 1] === q) {
    return { quote: q, inner: raw.slice(1, -1) };
  }
  return { quote: "", inner: raw };
}

/**
 * Máscara de un valor capturado (conserva sus comillas) o `null` si no hay
 * nada que ocultar.
 * @param {string} raw
 */
function maskValue(raw) {
  const { quote, inner } = unquote(raw);
  if (!inner) return null;
  // Sin comillas el valor llega hasta el espacio y arrastra la coma o el punto
  // y coma que lo siga (`"password": null,`). A mano y desde el final: una
  // expresión con `+$` se reintentaría desde cada coma de una línea enorme.
  let end = inner.length;
  if (!quote) while (end > 0 && (inner[end - 1] === "," || inner[end - 1] === ";")) end--;
  if (end === 0 || isPlaceholder(end === inner.length ? inner : inner.slice(0, end))) return null;
  return `${quote}${REDACTED}${quote}`;
}

/** Un valor: entre comillas dobles, entre simples o hasta el primer espacio. */
const VALUE = String.raw`"(?:[^"\\\r\n]|\\.){1,4096}"|'[^'\r\n]{1,4096}'|\S+`;
/**
 * Igual, pero sin comillas no puede empezar por guion (sería la opción
 * siguiente) ni por una redirección del shell (`--with-token <<< …`).
 */
const ARG_VALUE = String.raw`"(?:[^"\\\r\n]|\\.){1,4096}"|'[^'\r\n]{1,4096}'|[^\s<>|&;-]\S*`;

// ─── Asignaciones y opciones de línea de comandos ───────────────────────

/**
 * `PASSWORD=x`, `api_key: x`, `"token": "x"`, `secret => 'x'`. La clave tiene
 * que **acabar** en la palabra (lo que lleve delante da igual: `DB_PASSWORD`,
 * `spring.datasource.password`), así que `password_hash=` o `TOKEN_URL=` no
 * casan. `_pass` y `_pwd` exigen el guion bajo: `PWD=/home/ana` es la carpeta
 * actual, no una contraseña.
 */
const ASSIGNMENT = new RegExp(
  String.raw`(pass(?:word|wd|phrase)|_pass|_pwd|secret(?:(?:[_-]access)?[_-]key)?|token|(?:api|access|private)[_-]?key)`
  + String.raw`(["']?[ \t]{0,8}(?::=|=>|[:=])[ \t]{0,8})`
  + `(${VALUE})`,
  "gi",
);

/** `--password x`, `--db-password x`, `--api-key x` (con `=` ya casa `ASSIGNMENT`). */
const LONG_OPTION = new RegExp(
  String.raw`(^|[\s"'` + "`" + String.raw`=(])`
  + String.raw`(--(?!no-)(?:[a-z0-9]{1,32}-){0,6}(?:pass(?:word|wd|phrase)?|secret|token|api-?key|private-?key)[ \t]{1,8})`
  + `(${ARG_VALUE})`,
  "gi",
);

/**
 * Órdenes cuyo `-p` es la contraseña (`mysql -psecreto`, `sshpass -p x`). Un
 * `-p` suelto es demasiadas cosas (`mkdir -p`, `ssh -p 2222`) para tocarlo
 * fuera de ellas. Se toma el tramo de la orden hasta el siguiente `|`, `;` o
 * `&` y dentro se busca la opción.
 */
const PASSWORD_FLAG_COMMAND = /\b(?:mysql(?:dump|admin|import|check|show|sh)?|mariadb(?:-dump|-admin|-check|-import|-show)?|mycli|mongo(?:sh|dump|restore|export|import)?|sshpass)\b[^\r\n|;&]{1,1024}/gi;
const PASSWORD_FLAG = new RegExp(String.raw`(\s-p[ \t]{0,8})(${ARG_VALUE})`, "g");

/** `curl -u usuario:clave`. */
const CURL_COMMAND = /\bcurl\b[^\r\n|;&]{1,2048}/gi;
const CURL_USER = /(\s(?:-u|-U|--user|--proxy-user)[ \t]{0,8}["']?[^\s:"']{1,256}:)([^\s"']+)/g;

/**
 * @param {string} text
 * @param {() => void} hit
 */
function redactAssignments(text, hit) {
  let out = text.replace(ASSIGNMENT, (match, key, sep, raw) => {
    // `password == otra`, `Token::parse`: es código, no una asignación.
    const { inner } = unquote(raw);
    if (inner[0] === "=" || (inner[0] === ":" && sep.includes(":"))) return match;
    const masked = maskValue(raw);
    if (masked === null) return match;
    hit();
    return `${key}${sep}${masked}`;
  });
  if (out.includes("--")) {
    out = out.replace(LONG_OPTION, (match, lead, option, raw) => {
      const masked = maskValue(raw);
      if (masked === null) return match;
      hit();
      return `${lead}${option}${masked}`;
    });
  }
  if (out.includes("-p")) {
    out = out.replace(PASSWORD_FLAG_COMMAND, (segment) => segment.replace(PASSWORD_FLAG, (match, flag, raw) => {
      const masked = maskValue(raw);
      if (masked === null) return match;
      hit();
      return `${flag}${masked}`;
    }));
  }
  return out.replace(CURL_COMMAND, (segment) => segment.replace(CURL_USER, (match, lead, secret) => {
    if (isPlaceholder(secret)) return match;
    hit();
    return `${lead}${REDACTED}`;
  }));
}

// ─── Cabeceras de autenticación y tokens Bearer ─────────────────────────

/** `Authorization: Basic …` (y `Proxy-Authorization`): se conserva el esquema. */
const AUTH_HEADER = /((?:proxy-)?authorization["']?[ \t]{0,8}[:=][ \t]{0,8}["']?(?:(?:basic|bearer|digest|token|negotiate|ntlm|apikey|aws4-hmac-sha256)[ \t]{1,8})?)([^"'\r\n]+)/gi;

/** `Bearer <token>` suelto (un log, un `curl -H`). Con cifra: «Bearer authentication» no es un token. */
const BEARER = /\b(bearer[ \t]{1,8})([A-Za-z0-9._~+/=-]{16,})/gi;

/**
 * @param {string} text
 * @param {() => void} hit
 */
function redactAuthHeaders(text, hit) {
  return text
    .replace(AUTH_HEADER, (match, head, value) => {
      if (!value.trim() || isPlaceholder(value.trim())) return match;
      hit();
      return `${head}${REDACTED}`;
    })
    .replace(BEARER, (match, head, token) => {
      if (!/\d/.test(token)) return match;
      hit();
      return `${head}${REDACTED}`;
    });
}

// ─── Credenciales dentro de una URL ─────────────────────────────────────

/**
 * `esquema://usuario:clave@host`. El borde izquierdo no puede ser un carácter
 * de esquema; la clave llega hasta la última `@` antes de la ruta (una `@`
 * sin codificar dentro de la clave no la deja a medias).
 */
const URL_CREDENTIALS = /(^|[^a-z0-9+.-])([a-z][a-z0-9+.-]{0,63}:\/\/[^\s:@/?#]{0,256}:)([^\s/?#]{1,4096})@/gi;

/**
 * @param {string} text
 * @param {() => void} hit
 */
function redactUrlCredentials(text, hit) {
  if (!text.includes("://")) return text;
  return text.replace(URL_CREDENTIALS, (match, lead, head, secret) => {
    if (isPlaceholder(secret)) return match;
    hit();
    return `${lead}${head}${REDACTED}@`;
  });
}

// ─── Claves de acceso de nube conocidas ─────────────────────────────────

/** Identificador de clave de acceso de AWS (permanente o temporal). */
const AWS_KEY_ID = /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g;
/** Tokens de GitHub: personales, de app, de instalación y de grano fino. */
const GITHUB_TOKEN = /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})/g;
/** JWT de tres tramos (cabecera y carga empiezan por `eyJ`: son JSON en base64). */
const JWT = /(^|[^A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{5,4096}\.eyJ[A-Za-z0-9_-]{5,4096}\.[A-Za-z0-9_-]{5,}/g;

/**
 * @param {string} text
 * @param {() => void} hit
 */
function redactCloudKeys(text, hit) {
  const mask = () => {
    hit();
    return REDACTED;
  };
  let out = text.replace(AWS_KEY_ID, mask).replace(GITHUB_TOKEN, mask);
  if (out.includes("eyJ")) {
    out = out.replace(JWT, (_match, lead) => {
      hit();
      return `${lead}${REDACTED}`;
    });
  }
  return out;
}

// ─── Direcciones IPv4 privadas ──────────────────────────────────────────

/** 10/8, 172.16/12 y 192.168/16, sin ser parte de un número con más puntos. */
const PRIVATE_IPV4 = /(^|[^A-Za-z0-9._])((?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3})(?![0-9]|\.[0-9])/g;

/**
 * @param {string} text
 * @param {() => void} hit
 */
function redactPrivateIps(text, hit) {
  return text.replace(PRIVATE_IPV4, (match, lead, ip) => {
    if (ip.split(".").some((/** @type {string} */ octet) => Number(octet) > 255)) return match;
    hit();
    return `${lead}${REDACTED}`;
  });
}

// ─── Bloques de clave privada ───────────────────────────────────────────

/** Cabecera PEM de una clave privada (RSA, EC, OPENSSH, ENCRYPTED, PGP…). */
const KEY_BEGIN = /-----BEGIN ([A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?)-----/g;
/** Fila en base64 del cuerpo, con el adorno que le ponga quien la imprime (`cat -n`, un diff). */
const KEY_BODY_ROW = /^[\s\d|>+\-#*:]{0,16}[A-Za-z0-9+/=]+\s*$/;
/** Cabecera de la armadura (`Proc-Type: 4,ENCRYPTED`, `Comment: …`): solo antes del cuerpo. */
const KEY_ARMOR_HEADER = /^\s*[A-Za-z][A-Za-z0-9-]{0,40}:\s.{0,200}$/;
/** Un bloque sin su `END` (una salida cortada) no se traga más líneas que estas. */
const KEY_BLOCK_MAX_LINES = 2000;

/** @param {string} label */
const keyMarker = (label) => `-----BEGIN ${label}----- ${REDACTED} -----END ${label}-----`;

/**
 * Sustituye por su marcador las claves privadas que empiezan en esta línea.
 * Si la última no trae su `END` aquí, lo que sigue a su cabecera se descarta
 * y se devuelve su etiqueta en `open`: el bloque continúa en las siguientes.
 * @param {string} text
 * @param {() => void} hit
 * @returns {{ text: string, open: string|null }}
 */
function redactKeysInLine(text, hit) {
  if (!text.includes("-----BEGIN ")) return { text, open: null };
  let out = "";
  let pos = 0;
  for (;;) {
    KEY_BEGIN.lastIndex = pos;
    const m = KEY_BEGIN.exec(text);
    if (!m) break;
    const label = m[1];
    const endTag = `-----END ${label}-----`;
    const end = text.indexOf(endTag, m.index + m[0].length);
    hit();
    out += text.slice(pos, m.index) + keyMarker(label);
    // Sin `END` en la línea no puede haberlo para ninguna cabecera posterior
    // de la misma etiqueta: se corta aquí (y la búsqueda no se repite).
    if (end < 0) return { text: out, open: label };
    pos = end + endTag.length;
  }
  return { text: out + text.slice(pos), open: null };
}

// ─── API ────────────────────────────────────────────────────────────────

/**
 * Oculta en `lines` (líneas lógicas, ya unidas) lo que casa con las reglas
 * marcadas. Sin `rules`, las de serie.
 *
 * Un bloque de clave privada de varias líneas queda en **una** sola línea
 * marcadora, así que el resultado puede tener menos líneas que la entrada:
 * `origins[i]` es el índice de la línea de entrada de la que sale la `i`.
 * @param {ReadonlyArray<string>} lines
 * @param {RedactionRules|null} [rules]
 * @returns {{ lines: string[], counts: RedactionCounts, origins: number[] }}
 */
export function redactTranscript(lines, rules) {
  const on = { ...defaultRedactionRules(), ...(rules || {}) };
  const counts = emptyCounts();
  /** @param {RedactionRuleId} id */
  const hitOf = (id) => () => {
    counts[id]++;
  };
  const hit = {
    assignments: hitOf("assignments"),
    auth_headers: hitOf("auth_headers"),
    url_credentials: hitOf("url_credentials"),
    cloud_keys: hitOf("cloud_keys"),
    private_keys: hitOf("private_keys"),
    private_ips: hitOf("private_ips"),
  };
  /** @type {string[]} */
  const out = [];
  /** @type {number[]} */
  const origins = [];
  /** Bloque de clave privada abierto en una línea anterior. */
  /** @type {{ endTag: string, left: number, body: boolean }|null} */
  let block = null;

  for (let i = 0; i < lines.length; i++) {
    let text = String(lines[i] ?? "");

    if (block) {
      const end = text.indexOf(block.endTag);
      if (end >= 0) {
        // Cierre del bloque: lo que quede detrás en la línea sigue su curso.
        text = text.slice(end + block.endTag.length);
        block = null;
        if (!text.trim()) continue;
      } else if (block.left > 0 && isKeyBodyLine(text, block)) {
        block.left--;
        continue;
      } else {
        // Ni cierre ni cuerpo: la salida se cortó; esta línea ya no es clave.
        block = null;
      }
    }

    if (on.private_keys) {
      const res = redactKeysInLine(text, hit.private_keys);
      text = res.text;
      if (res.open) block = { endTag: `-----END ${res.open}-----`, left: KEY_BLOCK_MAX_LINES, body: false };
    }
    // El orden evita contar dos veces: la cabecera se lleva su token antes de
    // que lo vean las claves de nube, y estas antes que la asignación.
    if (on.auth_headers) text = redactAuthHeaders(text, hit.auth_headers);
    if (on.url_credentials) text = redactUrlCredentials(text, hit.url_credentials);
    if (on.cloud_keys) text = redactCloudKeys(text, hit.cloud_keys);
    if (on.assignments) text = redactAssignments(text, hit.assignments);
    if (on.private_ips) text = redactPrivateIps(text, hit.private_ips);

    out.push(text);
    origins.push(i);
  }
  return { lines: out, counts, origins };
}

/**
 * ¿Es esta línea parte del cuerpo de la clave abierta?
 * @param {string} text
 * @param {{ body: boolean }} block
 */
function isKeyBodyLine(text, block) {
  if (!text.trim()) return true;
  if (KEY_BODY_ROW.test(text)) {
    block.body = true;
    return true;
  }
  return !block.body && KEY_ARMOR_HEADER.test(text);
}

/**
 * Fila del buffer del terminal.
 *  - `wrapped`: es continuación de la fila anterior (la partió el ancho).
 *  - `time`: hora (ms Unix) de su marca de tiempo, si tiene.
 * @typedef {{ text: string, wrapped?: boolean, time?: number|null }} TranscriptRow
 */

/**
 * Une las filas partidas por el ancho del terminal en líneas lógicas. La hora
 * de una línea es la de la primera de sus filas que tenga una.
 * @param {ReadonlyArray<string|TranscriptRow>} rows
 * @returns {{ text: string, time: number|null }[]}
 */
export function joinWrappedRows(rows) {
  /** @type {{ text: string, time: number|null }[]} */
  const out = [];
  for (const row of rows) {
    const isText = typeof row === "string";
    const text = isText ? row : String(row?.text ?? "");
    const rawTime = isText ? null : row?.time;
    const time = typeof rawTime === "number" && Number.isFinite(rawTime) ? rawTime : null;
    const prev = out[out.length - 1];
    if (!isText && row?.wrapped && prev) {
      prev.text += text;
      if (prev.time === null) prev.time = time;
    } else {
      out.push({ text, time });
    }
  }
  return out;
}

/**
 * Lee las filas de un buffer de xterm. Una fila que continúa en la siguiente
 * se lee **sin** recortar sus espacios finales: son parte de la línea.
 * @param {{ length: number, getLine(y: number): { isWrapped: boolean, translateToString(trimRight?: boolean): string }|undefined }} buffer
 * @param {(row: number) => number|null} [timeOf] Hora de la fila (solo se pregunta por la primera de cada línea).
 * @returns {TranscriptRow[]}
 */
export function readBufferRows(buffer, timeOf) {
  /** @type {TranscriptRow[]} */
  const rows = [];
  const total = buffer.length;
  let line = total > 0 ? buffer.getLine(0) : undefined;
  for (let y = 0; y < total; y++) {
    const next = y + 1 < total ? buffer.getLine(y + 1) : undefined;
    const wrapped = !!line?.isWrapped;
    rows.push({
      text: line ? line.translateToString(!next?.isWrapped) : "",
      wrapped,
      time: timeOf && !wrapped ? timeOf(y) : null,
    });
    line = next;
  }
  return rows;
}

/** Ancho de `[HH:MM:SS.mmm] `, para alinear las líneas sin hora. */
const STAMP_PAD = " ".repeat("[00:00:00.000] ".length);

/**
 * Texto de la transcripción a partir de las filas del buffer.
 *  - `stamps`: antepone `[HH:MM:SS.mmm]` a cada línea; la que no tiene hora
 *    propia hereda la anterior, y las anteriores a la primera marca van con el
 *    hueco en blanco.
 *  - `redact`: reglas de ocultación (`true` = las de serie; nada = sin ocultar).
 * Las líneas vacías del final del buffer se descartan.
 * @param {ReadonlyArray<string|TranscriptRow>} rows
 * @param {{ stamps?: boolean, redact?: RedactionRules|boolean|null, utc?: boolean }} [opts]
 * @returns {string}
 */
export function buildTranscript(rows, { stamps = false, redact = null, utc = false } = {}) {
  const logical = joinWrappedRows(rows);
  while (logical.length && logical[logical.length - 1].text === "") logical.pop();

  // La herencia se resuelve antes de ocultar: un bloque de clave privada
  // quita líneas, y la marcadora debe quedarse con la hora de su cabecera.
  /** @type {number|null} */
  let last = null;
  let times = logical.map((line) => {
    if (line.time !== null) last = line.time;
    return last;
  });
  let texts = logical.map((line) => line.text);

  if (redact) {
    const res = redactTranscript(texts, redact === true ? null : redact);
    const before = times;
    texts = res.lines;
    times = res.origins.map((i) => before[i]);
  }
  if (!texts.length) return "";
  if (!stamps) return `${texts.join("\n")}\n`;

  const out = texts.map((text, i) => {
    const time = times[i];
    const prefix = time === null ? STAMP_PAD : `[${formatClock(time, { millis: true, utc })}] `;
    return (prefix + text).trimEnd();
  });
  return `${out.join("\n")}\n`;
}
