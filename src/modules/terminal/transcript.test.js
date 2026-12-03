// @ts-check
import { describe, it, expect } from "vitest";
import { Terminal } from "@xterm/xterm";
import {
  REDACTED, REDACTION_RULES, buildTranscript, defaultRedactionRules, joinWrappedRows,
  readBufferRows, redactTranscript, totalRedactions,
} from "./transcript.js";

// Los datos de prueba con forma de secreto se montan a trozos: el escáner de
// secretos del CI (gitleaks) lee este fichero como cualquier otro y una clave
// de AWS o una cabecera PEM escritas de corrido le harían saltar.
/** @param {...string} parts */
const glue = (...parts) => parts.join("");

const AWS_ID = glue("AKIA", "ABCDEFGH", "IJKLMNOP");
const GH_CLASSIC = glue("ghp", "_", "a1B2c3".repeat(6));
const GH_FINE = glue("github", "_pat_", "11ABCDE_".repeat(4));
const JWT = [glue("eyJ", "hbGciOiJIUzI1NiJ9"), glue("eyJ", "zdWIiOiIxMjM0NTYifQ"), "c2lnbmF0dXJh"].join(".");
/** @param {string} kind */
const pemBegin = (kind) => glue("-----", "BEGIN ", kind, "PRIVATE KEY", "-----");
/** @param {string} kind */
const pemEnd = (kind) => glue("-----", "END ", kind, "PRIVATE KEY", "-----");
const KEY_ROWS = ["b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAAB", "QyNTUxOQAAACDx0aW1vIGRlIHBydWViYSBzaW4gdmFsb3I=", "AQIDBA=="];

/**
 * Oculta una sola línea con las reglas de serie (o las dadas).
 * @param {string} line
 * @param {import("./transcript.js").RedactionRules} [rules]
 */
const hide = (line, rules) => redactTranscript([line], rules).lines[0];

/**
 * Cuántos datos oculta en una línea cada regla.
 * @param {string} line
 * @param {import("./transcript.js").RedactionRules} [rules]
 */
const countsOf = (line, rules) => redactTranscript([line], rules).counts;

/**
 * Comprueba que ninguna de estas líneas cambia.
 * @param {string[]} lines
 * @param {import("./transcript.js").RedactionRules} [rules]
 */
function expectUntouched(lines, rules) {
  const res = redactTranscript(lines, rules);
  expect(res.lines).toEqual(lines);
  expect(totalRedactions(res.counts)).toBe(0);
}

describe("reglas de serie", () => {
  it("todas marcadas salvo las IP privadas", () => {
    const expected = {
      assignments: true,
      auth_headers: true,
      url_credentials: true,
      cloud_keys: true,
      private_keys: true,
      private_ips: false,
    };
    expect(defaultRedactionRules()).toEqual(expected);
    // El orden es el del diálogo: el de las claves de arriba.
    expect(REDACTION_RULES.map((r) => r.id)).toEqual(Object.keys(expected));
  });
});

describe("redactTranscript · asignaciones", () => {
  it("oculta el valor y conserva la clave", () => {
    expect(hide("PASSWORD=hunter2")).toBe(`PASSWORD=${REDACTED}`);
    expect(hide("export DB_PASSWORD=hunter2")).toBe(`export DB_PASSWORD=${REDACTED}`);
    expect(hide("SECRET=abc123")).toBe(`SECRET=${REDACTED}`);
    expect(hide("TOKEN=abc123")).toBe(`TOKEN=${REDACTED}`);
    expect(hide("API_KEY=abc123")).toBe(`API_KEY=${REDACTED}`);
    expect(hide("client_secret = abc123")).toBe(`client_secret = ${REDACTED}`);
    expect(hide("spring.datasource.password=abc123")).toBe(`spring.datasource.password=${REDACTED}`);
    expect(hide("MYSQL_PWD=hunter2 mysqldump tienda")).toBe(`MYSQL_PWD=${REDACTED} mysqldump tienda`);
    expect(hide("DB_PASS=hunter2")).toBe(`DB_PASS=${REDACTED}`);
    expect(hide("passphrase: hunter2")).toBe(`passphrase: ${REDACTED}`);
  });

  it("reconoce las claves de acceso compuestas", () => {
    const secret = "wJalr".repeat(8);
    expect(hide(`aws_secret_access_key = ${secret}`)).toBe(`aws_secret_access_key = ${REDACTED}`);
    expect(hide("SECRET_KEY=abc123")).toBe(`SECRET_KEY=${REDACTED}`);
    expect(hide("X-Api-Key: abc123")).toBe(`X-Api-Key: ${REDACTED}`);
    expect(hide("private_key=abc123")).toBe(`private_key=${REDACTED}`);
  });

  it("YAML, JSON y otros lenguajes: conserva comillas y lo de alrededor", () => {
    expect(hide("  password: hunter2")).toBe(`  password: ${REDACTED}`);
    expect(hide('MYSQL_ROOT_PASSWORD: "hunter 2"')).toBe(`MYSQL_ROOT_PASSWORD: "${REDACTED}"`);
    expect(hide('{"user":"ana","password":"hunter2","port":22}'))
      .toBe(`{"user":"ana","password":"${REDACTED}","port":22}`);
    expect(hide('{"token": "a\\"b", "ok": true}')).toBe(`{"token": "${REDACTED}", "ok": true}`);
    expect(hide("'password' => 'hunter2',")).toBe(`'password' => '${REDACTED}',`);
    expect(hide('token := "abc123"')).toBe(`token := "${REDACTED}"`);
    expect(hide("Server=db;User Id=sa;Password=hunter2;")).toBe(`Server=db;User Id=sa;Password=${REDACTED}`);
  });

  it("opciones de línea de comandos", () => {
    expect(hide("mysql -u root --password=hunter2 tienda")).toBe(`mysql -u root --password=${REDACTED} tienda`);
    expect(hide("mysql -u root --password hunter2 tienda")).toBe(`mysql -u root --password ${REDACTED} tienda`);
    expect(hide("mysql -u root -phunter2 tienda")).toBe(`mysql -u root -p${REDACTED} tienda`);
    expect(hide("mysql -u root -p hunter2")).toBe(`mysql -u root -p ${REDACTED}`);
    expect(hide("mysqldump -h db -p'hunter 2' tienda > t.sql")).toBe(`mysqldump -h db -p'${REDACTED}' tienda > t.sql`);
    expect(hide("sshpass -p hunter2 ssh ana@host")).toBe(`sshpass -p ${REDACTED} ssh ana@host`);
    expect(hide("deploy --api-key abc123 --env prod")).toBe(`deploy --api-key ${REDACTED} --env prod`);
    expect(hide("tool --db-password abc123")).toBe(`tool --db-password ${REDACTED}`);
    expect(hide(glue("curl -u ana", ":hunter2 https://api.example.com/v1")))
      .toBe(glue("curl -u ana", ":", REDACTED, " https://api.example.com/v1"));
  });

  it("cuenta cada dato oculto", () => {
    expect(countsOf("PASSWORD=hunter2 TOKEN=abc123").assignments).toBe(2);
    expect(countsOf("mysql -u root -phunter2").assignments).toBe(1);
  });

  it("no toca lo que solo se parece", () => {
    expectUntouched([
      'password_hash = "$2y$10$abcdefghij"',
      "PASSWORD_FILE=/run/secrets/db",
      "TOKEN_URL=https://auth.example.com/oauth/token",
      "token_type: bearer",
      "PasswordAuthentication no",
      "PermitEmptyPasswords no",
      "PWD=/home/ana",
      "OLDPWD=/tmp",
      "El token ha caducado, pide otro al administrador",
      "error: invalid token near line 3",
      "Enter passphrase for key '/home/ana/.ssh/id_ed25519':",
      "[sudo] password for ana:",
      "if (password == confirm) {",
      "if (password === confirm) {",
      "let t = Token::parse(input);",
      "tokenizer: whitespace",
      "aws_access_key_id = pendiente",
    ]);
  });

  it("no toca una asignación vacía", () => {
    expectUntouched([
      "PASSWORD=",
      "PASSWORD=   ",
      'PASSWORD=""',
      "password: ''",
      "Password:",
      "Password: ",
    ]);
  });

  it("no toca valores que no son un secreto", () => {
    expectUntouched([
      "PASSWORD=********",
      `PASSWORD=${REDACTED}`,
      "password=${DB_PASSWORD}",
      "password=$DB_PASSWORD",
      "password: {{ vault_db_password }}",
      'password: "{{ vault_db_password }}"',
      "PASSWORD=$(cat /run/secrets/db)",
      "password: <tu-contraseña>",
      "password: [FILTERED]",
      '"password": null,',
      "private_key: |",
    ]);
  });

  it("un -p suelto no es una contraseña fuera de mysql y compañía", () => {
    expectUntouched([
      "mkdir -p /srv/app/releases",
      "ssh -p 2222 ana@host",
      "docker run -p 8080:80 nginx",
      "cp -p origen destino",
      "mysql -u root -p",
      "mysql -u root -p -h db tienda",
      "mysql -h db -P 3306 -u root",
      "psql --no-password -h db tienda",
      "mysqldump -u root -p --all-databases",
      "curl -u ana https://api.example.com",
      'curl --user-agent "probe: 1.0" https://example.com',
    ]);
  });
});

describe("redactTranscript · cabeceras y tokens Bearer", () => {
  it("oculta el valor de Authorization y conserva el esquema", () => {
    expect(hide("Authorization: Bearer abc.def-123")).toBe(`Authorization: Bearer ${REDACTED}`);
    expect(hide("> Proxy-Authorization: Basic dXNlcjpw")).toBe(`> Proxy-Authorization: Basic ${REDACTED}`);
    expect(hide("authorization: abc123")).toBe(`authorization: ${REDACTED}`);
    expect(hide('{"Authorization": "Bearer abc123", "Accept": "*/*"}'))
      .toBe(`{"Authorization": "Bearer ${REDACTED}", "Accept": "*/*"}`);
  });

  it("dentro de un curl deja intactas la comilla y la URL", () => {
    const line = glue('curl -H "Authori', 'zation: Bearer abc123def" https://api.example.com/v1');
    expect(hide(line)).toBe(`curl -H "Authorization: Bearer ${REDACTED}" https://api.example.com/v1`);
  });

  it("oculta un token Bearer suelto", () => {
    const token = "a1b2c3d4".repeat(3);
    expect(hide(`sent header Bearer ${token} to upstream`)).toBe(`sent header Bearer ${REDACTED} to upstream`);
  });

  it("una cabecera con su token cuenta una sola vez", () => {
    const counts = countsOf(`Authorization: Bearer ${JWT}`);
    expect(counts.auth_headers).toBe(1);
    expect(totalRedactions(counts)).toBe(1);
  });

  it("no toca la palabra en una frase", () => {
    expectUntouched([
      "Bearer authentication is required for this endpoint",
      "the bearer of this message",
      "Authorization failed for user ana",
      "AuthorizedKeysFile .ssh/authorized_keys",
      "Authorization: <redacted>",
    ]);
  });
});

describe("redactTranscript · credenciales en una URL", () => {
  it("oculta la clave y deja usuario, host y ruta", () => {
    expect(hide(glue("postgres://app:", "hunter2@db.internal:5432/tienda")))
      .toBe(`postgres://app:${REDACTED}@db.internal:5432/tienda`);
    expect(hide(glue("git clone https://ana:", "hunter2@git.example.com/org/repo.git")))
      .toBe(`git clone https://ana:${REDACTED}@git.example.com/org/repo.git`);
    expect(hide(glue("redis://:", "hunter2@cache:6379/0"))).toBe(`redis://:${REDACTED}@cache:6379/0`);
    expect(hide(glue("DATABASE_URL=mysql://root:", "hunter2@127.0.0.1/app")))
      .toBe(`DATABASE_URL=mysql://root:${REDACTED}@127.0.0.1/app`);
  });

  it("una @ sin codificar en la clave no la deja a medias", () => {
    expect(hide(glue("https://ana:", "p@ss:w0rd@git.example.com/repo")))
      .toBe(`https://ana:${REDACTED}@git.example.com/repo`);
  });

  it("no toca URLs sin clave", () => {
    expectUntouched([
      "https://example.com:8080/usuarios/ana@example.com",
      "ssh://git@github.com:22/org/repo.git",
      "git@github.com:org/repo.git",
      "http://[::1]:8080/estado",
      "rsync -av carpeta/ ana@host:/srv/app/",
      "http://localhost:3000/?correo=a@b.com",
    ]);
  });
});

describe("redactTranscript · claves de nube", () => {
  it("oculta identificadores de AWS, tokens de GitHub y JWT", () => {
    expect(hide(`aws_access_key_id = ${AWS_ID}`)).toBe(`aws_access_key_id = ${REDACTED}`);
    expect(hide(`id temporal ${glue("ASIA", "ABCDEFGH", "IJKLMNOP")}.`)).toBe(`id temporal ${REDACTED}.`);
    expect(hide(`remote: ${GH_CLASSIC} rechazado`)).toBe(`remote: ${REDACTED} rechazado`);
    expect(hide(`gh auth login --with-token <<< ${GH_FINE}`)).toBe(`gh auth login --with-token <<< ${REDACTED}`);
    expect(hide(`cookie sesion=${JWT}; Path=/`)).toBe(`cookie sesion=${REDACTED}; Path=/`);
  });

  it("dentro de una asignación cuenta una sola vez", () => {
    const counts = countsOf(`GITHUB_TOKEN=${GH_CLASSIC}`);
    expect(hide(`GITHUB_TOKEN=${GH_CLASSIC}`)).toBe(`GITHUB_TOKEN=${REDACTED}`);
    expect(totalRedactions(counts)).toBe(1);
  });

  it("sin su regla, la asignación lo sigue ocultando", () => {
    const rules = { cloud_keys: false };
    expect(hide(`GITHUB_TOKEN=${GH_CLASSIC}`, rules)).toBe(`GITHUB_TOKEN=${REDACTED}`);
    expect(hide(`remote: ${GH_CLASSIC} rechazado`, rules)).toBe(`remote: ${GH_CLASSIC} rechazado`);
  });

  it("no toca lo que no tiene la forma exacta", () => {
    expectUntouched([
      glue("AKIA", "ABCDEFGH", "IJKLMNO"), // 15 tras el prefijo
      glue("AKIA", "ABCDEFGH", "IJKLMNOPQ"), // 17: es otra cosa
      glue("akia", "abcdefgh", "ijklmnop"),
      glue("ghp", "_", "corto"),
      [glue("eyJ", "hbGciOiJIUzI1NiJ9"), glue("eyJ", "zdWIiOiIxMjM0NTYifQ")].join("."), // dos tramos
      "eyJ es como empieza un JSON en base64",
    ]);
  });
});

describe("redactTranscript · bloques de clave privada", () => {
  it("deja el bloque entero en una sola línea marcadora", () => {
    const lines = [
      "$ cat ~/.ssh/id_ed25519",
      pemBegin("OPENSSH "),
      ...KEY_ROWS,
      pemEnd("OPENSSH "),
      "$ echo listo",
    ];
    const res = redactTranscript(lines);
    expect(res.lines).toEqual([
      "$ cat ~/.ssh/id_ed25519",
      `${pemBegin("OPENSSH ")} ${REDACTED} ${pemEnd("OPENSSH ")}`,
      "$ echo listo",
    ]);
    expect(res.origins).toEqual([0, 1, 6]);
    expect(res.counts.private_keys).toBe(1);
    expect(res.lines.join("\n")).not.toContain(KEY_ROWS[0]);
  });

  it("admite las cabeceras de una clave cifrada y varios bloques seguidos", () => {
    const lines = [
      pemBegin("RSA "),
      "Proc-Type: 4,ENCRYPTED",
      "DEK-Info: AES-128-CBC,0123456789ABCDEF",
      "",
      ...KEY_ROWS,
      pemEnd("RSA "),
      pemBegin("EC "),
      KEY_ROWS[0],
      pemEnd("EC "),
    ];
    const res = redactTranscript(lines);
    expect(res.lines).toEqual([
      `${pemBegin("RSA ")} ${REDACTED} ${pemEnd("RSA ")}`,
      `${pemBegin("EC ")} ${REDACTED} ${pemEnd("EC ")}`,
    ]);
    expect(res.counts.private_keys).toBe(2);
  });

  it("oculta una clave escrita en una sola línea (JSON con \\n)", () => {
    const line = `{"private_key": "${pemBegin("")}\\n${KEY_ROWS[0]}\\n${pemEnd("")}\\n", "client_email": "a@b.c"}`;
    const out = hide(line, { assignments: false });
    expect(out).toBe(`{"private_key": "${pemBegin("")} ${REDACTED} ${pemEnd("")}\\n", "client_email": "a@b.c"}`);
    expect(out).not.toContain(KEY_ROWS[0]);
  });

  it("si la salida se cortó sin el cierre, oculta el cuerpo hasta lo primero que ya no es clave", () => {
    const lines = [
      "$ head -3 clave.pem",
      pemBegin(""),
      KEY_ROWS[0],
      KEY_ROWS[1],
      "ana@servidor:~$ ls -la",
      "total 12",
    ];
    const res = redactTranscript(lines);
    expect(res.lines).toEqual([
      "$ head -3 clave.pem",
      `${pemBegin("")} ${REDACTED} ${pemEnd("")}`,
      "ana@servidor:~$ ls -la",
      "total 12",
    ]);
  });

  it("oculta también el cuerpo con sangría o numerado", () => {
    const lines = [
      "ssh_key: |",
      `  ${pemBegin("OPENSSH ")}`,
      ...KEY_ROWS.map((row) => `  ${row}`),
      `  ${pemEnd("OPENSSH ")}`,
      "usuario: ana",
    ];
    const res = redactTranscript(lines);
    expect(res.lines).toEqual([
      "ssh_key: |",
      `  ${pemBegin("OPENSSH ")} ${REDACTED} ${pemEnd("OPENSSH ")}`,
      "usuario: ana",
    ]);

    const numbered = [pemBegin(""), ...KEY_ROWS.map((row, i) => `     ${i + 2}  ${row}`), pemEnd("")];
    expect(redactTranscript(numbered).lines).toEqual([`${pemBegin("")} ${REDACTED} ${pemEnd("")}`]);
  });

  it("no toca claves públicas ni certificados", () => {
    expectUntouched([
      "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGNvbW8gdW5hIGNsYXZlIHB1YmxpY2E ana@portatil",
      glue("-----", "BEGIN PUBLIC KEY", "-----"),
      "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE",
      glue("-----", "END PUBLIC KEY", "-----"),
      glue("-----", "BEGIN CERTIFICATE", "-----"),
    ]);
  });

  it("con la regla desmarcada el bloque se queda como está", () => {
    const lines = [pemBegin("OPENSSH "), ...KEY_ROWS, pemEnd("OPENSSH ")];
    expect(redactTranscript(lines, { private_keys: false }).lines).toEqual(lines);
  });
});

describe("redactTranscript · IP privadas", () => {
  const on = { private_ips: true };

  it("de serie no se ocultan", () => {
    expectUntouched(["inet 192.168.1.10/24 brd 192.168.1.255 scope global eth0"]);
  });

  it("marcada, oculta los tres rangos privados y deja puerto y máscara", () => {
    expect(hide("ssh ana@10.0.0.5", on)).toBe(`ssh ana@${REDACTED}`);
    expect(hide("upstream 172.16.1.1:8080;", on)).toBe(`upstream ${REDACTED}:8080;`);
    expect(hide("172.31.255.254", on)).toBe(REDACTED);
    expect(hide("inet 192.168.1.10/24 brd 192.168.1.255", on)).toBe(`inet ${REDACTED}/24 brd ${REDACTED}`);
    expect(hide("ping 10.0.0.5.", on)).toBe(`ping ${REDACTED}.`);
    expect(countsOf("de 10.0.0.1 a 10.0.0.9", on).private_ips).toBe(2);
  });

  it("no toca una IP pública ni lo que no es una dirección", () => {
    expectUntouched([
      "nameserver 8.8.8.8",
      "curl https://203.0.113.7/estado",
      "172.15.0.1 y 172.32.0.1 quedan fuera del rango",
      "192.169.1.1",
      "110.0.0.1",
      "10.0.0.256",
      "Microsoft Windows [Versión 10.0.19045.3803]",
      "paquete 1.10.0.0.1 instalado",
      "v10.1.2.3",
    ], on);
  });
});

describe("redactTranscript · varias reglas a la vez", () => {
  it("cada regla se puede desmarcar por separado", () => {
    const line = glue("PASSWORD=hunter2 postgres://app:", "hunter2@10.0.0.5/db");
    expect(hide(line)).toBe(`PASSWORD=${REDACTED} postgres://app:${REDACTED}@10.0.0.5/db`);
    expect(hide(line, { assignments: false })).toBe(`PASSWORD=hunter2 postgres://app:${REDACTED}@10.0.0.5/db`);
    expect(hide(line, { url_credentials: false, private_ips: true }))
      .toBe(glue(`PASSWORD=${REDACTED} postgres://app:`, `hunter2@${REDACTED}/db`));
    const none = { assignments: false, auth_headers: false, url_credentials: false, cloud_keys: false, private_keys: false };
    expect(hide(line, none)).toBe(line);
  });

  it("ocultar dos veces no cambia nada más", () => {
    const lines = [
      "PASSWORD=hunter2",
      `Authorization: Bearer ${JWT}`,
      glue("https://ana:", "hunter2@git.example.com/repo"),
      `id ${AWS_ID}`,
      "ssh ana@10.0.0.5",
    ];
    const once = redactTranscript(lines, { private_ips: true });
    const twice = redactTranscript(once.lines, { private_ips: true });
    expect(twice.lines).toEqual(once.lines);
    expect(totalRedactions(twice.counts)).toBe(0);
  });

  it("no revienta con entradas raras", () => {
    // @ts-expect-error entradas defensivas
    expect(redactTranscript([null, undefined, 42]).lines).toEqual(["", "", "42"]);
    expect(redactTranscript([]).lines).toEqual([]);
    expect(totalRedactions(null)).toBe(0);
  });
});

describe("redactTranscript · líneas enormes del servidor", () => {
  const MIB = 1024 * 1024;
  /** @param {string} unit */
  const fill = (unit) => unit.repeat(Math.ceil(MIB / unit.length)).slice(0, MIB);
  const all = { private_ips: true };

  // Cada caso está pensado para hacer retroceder a una regla concreta si su
  // patrón no estuviera acotado y anclado.
  const cases = {
    "una sola letra": fill("a"),
    "base64 sin espacios": fill("QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0NTY3ODkrLw"),
    "comienzos de JWT": fill("eyJ"),
    "comienzos de JWT con puntos": fill("eyJhbGciOi.eyJ"),
    "asignaciones sin cerrar": fill('token="a'),
    "una comilla que no se cierra": `token="${fill("a")}`,
    "esquemas de URL sin arroba": fill("a://a:b"),
    "una clave de URL interminable": `https://ana:${fill("b")}`,
    "guiones": fill("-"),
    "opciones largas": fill(" --a-b-c"),
    "órdenes mysql": fill("mysql "),
    "cabeceras de clave sin cierre": fill(glue("-----", "BEGIN ", "PRIVATE KEY", "----- ")),
    "números con puntos": fill("10.10."),
    "Bearer repetido": fill("Bearer abcdefghijklmnop "),
    "palabras clave pegadas": fill("passwordtokensecret"),
  };

  for (const [name, line] of Object.entries(cases)) {
    it(`1 MiB de ${name} no se atasca`, () => {
      const started = performance.now();
      const res = redactTranscript([line], all);
      const ms = performance.now() - started;
      expect(res.lines.length).toBe(1);
      // Holgado a propósito (un runner lento): si un patrón retrocede, son minutos.
      expect(ms).toBeLessThan(1500);
    });
  }

  it("con un bloque de clave abierto, una fila enorme tampoco se atasca", () => {
    // Filas que casi parecen cuerpo de clave: es donde el patrón del cuerpo
    // tendría que retroceder.
    const rows = [`${fill("7")}!`, `${fill("A")}${fill(" ")}!`, `${fill(" ")}!`, `Comment: ${fill("x")}`, `${fill("+")}`];
    for (const row of rows) {
      const started = performance.now();
      const res = redactTranscript([pemBegin(""), row, "$ echo fin"]);
      expect(performance.now() - started).toBeLessThan(1500);
      expect(res.lines[res.lines.length - 1]).toBe("$ echo fin");
    }
  });

  it("una línea enorme con un secreto dentro lo oculta igual", () => {
    const line = `${fill("x ")} PASSWORD=hunter2 ${fill("y ")}`;
    const res = redactTranscript([line]);
    expect(res.counts.assignments).toBe(1);
    expect(res.lines[0]).not.toContain("hunter2");
  });

  it("no deja a la vista la cola de un valor muy largo", () => {
    const secret = fill("s3");
    const res = redactTranscript([`TOKEN=${secret} fin`]);
    expect(res.lines[0]).toBe(`TOKEN=${REDACTED} fin`);
  });
});

describe("joinWrappedRows", () => {
  it("une las filas partidas por el ancho", () => {
    const rows = [
      { text: "$ export TOK" },
      { text: "EN=abc123", wrapped: true },
      { text: "ok" },
    ];
    expect(joinWrappedRows(rows)).toEqual([
      { text: "$ export TOKEN=abc123", time: null },
      { text: "ok", time: null },
    ]);
  });

  it("la hora de la línea es la de su primera fila con marca", () => {
    const rows = [
      { text: "aaa", time: 100 },
      { text: "bbb", wrapped: true, time: 200 },
      { text: "ccc" },
      { text: "ddd", wrapped: true, time: 300 },
    ];
    expect(joinWrappedRows(rows)).toEqual([
      { text: "aaabbb", time: 100 },
      { text: "cccddd", time: 300 },
    ]);
  });

  it("acepta cadenas sueltas y una primera fila marcada como continuación", () => {
    expect(joinWrappedRows(["a", "b"])).toEqual([{ text: "a", time: null }, { text: "b", time: null }]);
    expect(joinWrappedRows([{ text: "x", wrapped: true }])).toEqual([{ text: "x", time: null }]);
  });
});

describe("readBufferRows · contra un xterm real", () => {
  /**
   * @param {string} data
   * @param {number} cols
   */
  async function bufferOf(data, cols) {
    const terminal = new Terminal({ cols, rows: 6, scrollback: 50, allowProposedApi: true });
    await new Promise((resolve) => terminal.write(data, () => resolve(undefined)));
    return terminal.buffer.normal;
  }

  it("marca las continuaciones y conserva los espacios del corte", async () => {
    // El corte de ancho cae justo tras un espacio: es parte de la línea.
    const buffer = await bufferOf("uno dos   tres cuatro\r\nfin\r\n", 10);
    const rows = readBufferRows(buffer);
    expect(rows.slice(0, 4)).toEqual([
      { text: "uno dos   ", wrapped: false, time: null },
      { text: "tres cuatr", wrapped: true, time: null },
      { text: "o", wrapped: true, time: null },
      { text: "fin", wrapped: false, time: null },
    ]);
    expect(joinWrappedRows(rows)[0].text).toBe("uno dos   tres cuatro");
  });

  it("un token partido en dos renglones se oculta al unirlos", async () => {
    const buffer = await bufferOf(`export GITHUB_TOKEN=${GH_CLASSIC}\r\n`, 30);
    const rows = readBufferRows(buffer);
    expect(rows[1].wrapped).toBe(true);
    // Fila a fila, la segunda mitad del token no casa con nada…
    expect(hide(rows[1].text)).toBe(rows[1].text);
    // …unidas, sí.
    expect(buildTranscript(rows, { redact: true })).toBe(`export GITHUB_TOKEN=${REDACTED}\n`);
  });

  it("pregunta la hora solo por la primera fila de cada línea", async () => {
    const buffer = await bufferOf("0123456789ABCDE\r\nfin\r\n", 10);
    /** @type {number[]} */
    const asked = [];
    const rows = readBufferRows(buffer, (row) => {
      asked.push(row);
      return 1000 + row;
    });
    expect(asked).toEqual([0, 2, 3, 4, 5]);
    expect(rows[0].time).toBe(1000);
    expect(rows[1].time).toBeNull();
    expect(rows[2].time).toBe(1002);
  });
});

describe("buildTranscript", () => {
  const T0 = Date.parse("2026-03-10T09:05:07.042Z");

  it("sin opciones es el texto tal cual, sin las líneas vacías del final", () => {
    expect(buildTranscript(["uno", "", "dos", "", ""])).toBe("uno\n\ndos\n");
    expect(buildTranscript([])).toBe("");
    expect(buildTranscript(["", ""])).toBe("");
  });

  it("no oculta nada si no se pide", () => {
    expect(buildTranscript(["PASSWORD=hunter2"])).toBe("PASSWORD=hunter2\n");
    expect(buildTranscript(["PASSWORD=hunter2"], { redact: false })).toBe("PASSWORD=hunter2\n");
    expect(buildTranscript(["PASSWORD=hunter2"], { redact: true })).toBe(`PASSWORD=${REDACTED}\n`);
    expect(buildTranscript(["PASSWORD=hunter2 10.0.0.5"], { redact: { assignments: false, private_ips: true } }))
      .toBe(`PASSWORD=hunter2 ${REDACTED}\n`);
  });

  it("antepone la hora con milisegundos y las líneas sin marca heredan la anterior", () => {
    const rows = [
      { text: "$ make", time: T0 },
      { text: "cc -c main.c" },
      { text: "cc -c util.c" },
      { text: "error: falta ;", time: T0 + 10_500 },
      { text: "$ " },
    ];
    expect(buildTranscript(rows, { stamps: true, utc: true })).toBe([
      "[09:05:07.042] $ make",
      "[09:05:07.042] cc -c main.c",
      "[09:05:07.042] cc -c util.c",
      "[09:05:17.542] error: falta ;",
      "[09:05:17.542] $",
      "",
    ].join("\n"));
  });

  it("lo anterior a la primera marca va con el hueco en blanco, alineado", () => {
    const rows = [{ text: "antiguo" }, { text: "" }, { text: "nuevo", time: T0 }];
    expect(buildTranscript(rows, { stamps: true, utc: true })).toBe([
      "               antiguo",
      "",
      "[09:05:07.042] nuevo",
      "",
    ].join("\n"));
  });

  it("sin pedir las marcas, la hora de las filas no aparece", () => {
    expect(buildTranscript([{ text: "uno", time: T0 }])).toBe("uno\n");
  });

  it("une las filas partidas antes de fechar y ocultar", () => {
    const rows = [
      { text: "$ export TOK", time: T0 },
      { text: "EN=abc123", wrapped: true },
      { text: "hecho" },
    ];
    expect(buildTranscript(rows, { stamps: true, redact: true, utc: true })).toBe([
      `[09:05:07.042] $ export TOKEN=${REDACTED}`,
      "[09:05:07.042] hecho",
      "",
    ].join("\n"));
  });

  it("la línea marcadora de una clave privada conserva la hora de su cabecera", () => {
    const rows = [
      { text: "$ cat clave", time: T0 },
      { text: pemBegin(""), time: T0 + 1000 },
      { text: KEY_ROWS[0] },
      { text: pemEnd("") },
      { text: "$ exit", time: T0 + 5000 },
    ];
    expect(buildTranscript(rows, { stamps: true, redact: true, utc: true })).toBe([
      "[09:05:07.042] $ cat clave",
      `[09:05:08.042] ${pemBegin("")} ${REDACTED} ${pemEnd("")}`,
      "[09:05:12.042] $ exit",
      "",
    ].join("\n"));
  });

  it("ocultar un buffer grande es cosa de milisegundos", () => {
    // 50.000 líneas (el tope del scrollback) de salida corriente.
    const rows = Array.from({ length: 50_000 }, (_, i) =>
      `Mar 10 09:05:${String(i % 60).padStart(2, "0")} web01 nginx[812]: 203.0.113.${i % 250} "GET /api/v1/items/${i} HTTP/1.1" 200 ${i}`);
    rows[25_000] = "export DB_PASSWORD=hunter2";
    const started = performance.now();
    const res = redactTranscript(rows, { private_ips: true });
    const ms = performance.now() - started;
    expect(totalRedactions(res.counts)).toBe(1);
    expect(ms).toBeLessThan(1500);
  });
});
