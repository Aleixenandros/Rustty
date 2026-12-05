import { describe, it, expect, vi } from "vitest";
import {
  normalizeSshDropMode,
  sshDropEligibility,
  splitDropPaths,
  knownRemoteDir,
  planSshDrop,
  remoteShellPath,
  remotePathFlavor,
  buildRemoteDropInsertText,
  isSettledJobStatus,
  summarizeDropJobs,
  createJobBatch,
  DEFAULT_SSH_DROP_MODE,
} from "./ssh-drop.js";
import { DEFAULT_PREFS } from "../prefs/defaults.js";
import { SYNCED_PREF_KEYS } from "../prefs/sync.js";

describe("normalizeSshDropMode", () => {
  it("acepta los tres valores y cae en «preguntar»", () => {
    expect(normalizeSshDropMode("upload")).toBe("upload");
    expect(normalizeSshDropMode("off")).toBe("off");
    expect(normalizeSshDropMode("ask")).toBe("ask");
    expect(normalizeSshDropMode(undefined)).toBe("ask");
    expect(normalizeSshDropMode("UPLOAD")).toBe("ask");
    expect(normalizeSshDropMode(true)).toBe("ask");
  });

  it("la preferencia nace en «preguntar» y viaja con la sincronización", () => {
    expect(DEFAULT_PREFS.sshTerminalDrop).toBe(DEFAULT_SSH_DROP_MODE);
    expect(DEFAULT_SSH_DROP_MODE).toBe("ask");
    expect(SYNCED_PREF_KEYS).toContain("sshTerminalDrop");
  });
});

describe("sshDropEligibility", () => {
  it("solo admite terminales SSH conectados", () => {
    expect(sshDropEligibility({ type: "ssh", status: "connected" })).toBe("ok");
    expect(sshDropEligibility({ type: "ssh", status: "reconnecting" })).toBe("disconnected");
    expect(sshDropEligibility({ type: "ssh", status: "closed" })).toBe("disconnected");
  });

  it("la consola local tiene su propio flujo", () => {
    expect(sshDropEligibility({ type: "ssh", local: true, status: "connected" })).toBe("local");
  });

  it("RDP, VNC, Telnet y FTP no son destino", () => {
    for (const type of ["rdp", "vnc", "telnet", "ftp", "sftp", "tmux-window", undefined]) {
      expect(sshDropEligibility({ type, status: "connected" })).toBe("unsupported");
    }
  });

  it("tmux en modo control no se toca, aunque esté conectado", () => {
    expect(sshDropEligibility({ type: "ssh", tmux: true, status: "connected" })).toBe("tmux");
  });

  it("sin datos no admite nada", () => {
    expect(sshDropEligibility()).toBe("unsupported");
  });
});

describe("splitDropPaths", () => {
  it("rechaza (y cuenta) las rutas con caracteres de control", () => {
    expect(splitDropPaths(["/a/b.txt", "/a/x\x1b[201~y", "/a/c\nd", "/a/ok dir"])).toEqual({
      accepted: ["/a/b.txt", "/a/ok dir"],
      rejected: 2,
    });
  });

  it("ignora lo que no es una ruta sin contarlo", () => {
    expect(splitDropPaths(["", null, 3, "/x"])).toEqual({ accepted: ["/x"], rejected: 0 });
    expect(splitDropPaths(undefined)).toEqual({ accepted: [], rejected: 0 });
  });
});

describe("knownRemoteDir", () => {
  it("usa rutas absolutas POSIX y de unidad de Windows", () => {
    expect(knownRemoteDir("/home/ana")).toBe("/home/ana");
    expect(knownRemoteDir("/")).toBe("/");
    expect(knownRemoteDir("C:/Users/ana")).toBe("C:/Users/ana");
    expect(knownRemoteDir("/C:/Users/ana")).toBe("/C:/Users/ana");
    expect(knownRemoteDir("D:\\datos")).toBe("D:\\datos");
  });

  it("no adivina: vacía, relativa o con controles es desconocida", () => {
    expect(knownRemoteDir(null)).toBeNull();
    expect(knownRemoteDir("")).toBeNull();
    expect(knownRemoteDir("   ")).toBeNull();
    expect(knownRemoteDir("home/ana")).toBeNull();
    expect(knownRemoteDir("~/x")).toBeNull();
    expect(knownRemoteDir("/tmp/a\x07b")).toBeNull();
  });
});

describe("planSshDrop", () => {
  it("apagada no hace nada", () => {
    expect(planSshDrop({ mode: "off", remoteCwd: "/srv" })).toEqual({ action: "off" });
  });

  it("con carpeta conocida pregunta solo en «preguntar»", () => {
    expect(planSshDrop({ mode: "ask", remoteCwd: "/srv" }))
      .toEqual({ action: "upload", dir: "/srv", cwdKnown: true, confirm: true });
    expect(planSshDrop({ mode: "upload", remoteCwd: "/srv" }))
      .toEqual({ action: "upload", dir: "/srv", cwdKnown: true, confirm: false });
  });

  it("sin carpeta conocida pregunta siempre, también en «subir directamente»", () => {
    for (const mode of ["ask", "upload", undefined]) {
      expect(planSshDrop({ mode, remoteCwd: null }))
        .toEqual({ action: "upload", dir: null, cwdKnown: false, confirm: true });
    }
    expect(planSshDrop({ mode: "upload", remoteCwd: "relativa" }).confirm).toBe(true);
  });
});

describe("rutas remotas para el shell", () => {
  it("quita la barra de una unidad de Windows", () => {
    expect(remoteShellPath("/C:/Users/ana/a.txt")).toBe("C:/Users/ana/a.txt");
    expect(remoteShellPath("/home/ana/a.txt")).toBe("/home/ana/a.txt");
    expect(remoteShellPath("/C/a")).toBe("/C/a");
  });

  it("elige el citado por la forma de la ruta", () => {
    expect(remotePathFlavor("/home/x")).toBe("posix");
    expect(remotePathFlavor("/C:/x")).toBe("windows");
    expect(remotePathFlavor("C:\\x")).toBe("windows");
  });

  it("cita para POSIX, une con espacios y deja espacio final sin salto de línea", () => {
    const text = buildRemoteDropInsertText(["/srv/app/a.txt", "/srv/app/mi informe.pdf", "/srv/app/it's"]);
    expect(text).toBe("/srv/app/a.txt '/srv/app/mi informe.pdf' '/srv/app/it'\\''s' ");
    expect(text).not.toMatch(/[\r\n]/);
  });

  it("neutraliza metacaracteres del shell remoto", () => {
    expect(buildRemoteDropInsertText(["/tmp/$(reboot)"])).toBe("'/tmp/$(reboot)' ");
  });

  it("usa bracketed paste solo si se pide", () => {
    expect(buildRemoteDropInsertText(["/a b"], { bracketed: true })).toBe("\x1b[200~'/a b' \x1b[201~");
  });

  it("cita para Windows las rutas de unidad", () => {
    expect(buildRemoteDropInsertText(["/C:/Users/ana/mi doc.txt"]))
      .toBe("'C:/Users/ana/mi doc.txt' ");
  });

  it("descarta rutas con caracteres de control y vacías", () => {
    expect(buildRemoteDropInsertText(["/a\rb", "", "/ok"])).toBe("/ok ");
    expect(buildRemoteDropInsertText([])).toBe("");
    expect(buildRemoteDropInsertText(["/a\x1bb"])).toBe("");
  });
});

describe("summarizeDropJobs", () => {
  it("separa lo subido (en orden y con su nombre final) del resto", () => {
    const summary = summarizeDropJobs([
      { id: "1", status: "done", finalPath: "/srv/a.txt" },
      { id: "2", status: "error" },
      { id: "3", status: "done", finalPath: "/srv/b (1).txt" },
      { id: "4", status: "skip" },
      { id: "5", status: "skipped" },
      { id: "6", status: "canceled" },
      { id: "7", status: "cancel" },
    ]);
    expect(summary).toEqual({
      uploaded: ["/srv/a.txt", "/srv/b (1).txt"],
      failed: 1,
      skipped: 2,
      canceled: 2,
      total: 7,
    });
  });

  it("un «hecho» sin ruta final no se pega", () => {
    expect(summarizeDropJobs([{ id: "1", status: "done" }]).uploaded).toEqual([]);
  });
});

describe("isSettledJobStatus", () => {
  it("en cola o en marcha aún no ha terminado", () => {
    expect(isSettledJobStatus("queued")).toBe(false);
    expect(isSettledJobStatus("running")).toBe(false);
    expect(isSettledJobStatus(undefined)).toBe(false);
    for (const s of ["done", "error", "skip", "skipped", "cancel", "canceled"]) {
      expect(isSettledJobStatus(s)).toBe(true);
    }
  });
});

describe("createJobBatch", () => {
  it("avisa una sola vez, cuando todos han terminado, con los trabajos en orden", () => {
    const jobs = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const onDone = vi.fn();
    const batch = createJobBatch(jobs, onDone);
    batch.settle("b");
    batch.settle("a");
    expect(onDone).not.toHaveBeenCalled();
    batch.settle("c");
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone.mock.calls[0][0].map((j) => j.id)).toEqual(["a", "b", "c"]);
    expect(batch.closed).toBe(true);
  });

  it("ignora repeticiones, ajenos y reintentos tras cerrar", () => {
    const onDone = vi.fn();
    const batch = createJobBatch([{ id: "a" }, { id: "b" }], onDone);
    batch.settle("a");
    batch.settle("a");
    batch.settle("zzz");
    expect(onDone).not.toHaveBeenCalled();
    batch.settle("b");
    batch.settle("a");
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("una tanda vacía se cierra al pedirlo", () => {
    const onDone = vi.fn();
    const batch = createJobBatch([], onDone);
    expect(onDone).not.toHaveBeenCalled();
    batch.closeIfEmpty();
    expect(onDone).toHaveBeenCalledWith([]);
  });
});
