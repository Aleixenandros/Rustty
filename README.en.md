# Rustty - Cross-Platform SSH Client🦀⚡

> 🌐 Versión en español: [README.md](README.md)

> ⚠️ **Notice**: this repository contains code and documentation generated in part with AI agents.
> Contributions and/or criticism are welcome. When taking part, follow the [Code of Conduct](CODE_OF_CONDUCT.md); for how the binaries are signed see [`CODE_SIGNING.md`](CODE_SIGNING.md).

**Rustty** is a cross-platform, modern and lightweight terminal client and connection manager, designed to deliver a smooth experience for administering remote servers. Built with **Rust** and **Tauri**, it combines the power of low-level tooling with a modern, agile web interface.

## Screenshots

Welcome screen with the system light theme:

![Welcome screen](images/Captura1.png)

Several sessions open in tabs and the connection panel context menu (dark theme):

![Tabs and context menu](images/Captura2.png)

Grid split view: four panels in the same tab with the *layout* selector in the top-right corner:

![Grid split view](images/Captura5.png)

**SFTP** panel docked to the session, with the server on one side and your computer on the other:

![SFTP panel](images/en/sftp.png)

**Resource monitor** for the server, with nothing to install on it:

![Resource monitor](images/en/monitor.png)

Active and saved **SSH tunnels**, in a single window:

![SSH tunnels](images/en/tunnels.png)

**Command palette**: actions, connections, snippets and scripts from the keyboard:

![Command palette](images/en/palette.png)

Preferences → **Appearance**: global interface theme and an independent terminal theme (with the "Same as UI" *swatch* for inheritance):

![Theme selector](images/Captura4.png)

Preferences → **Language**: interface available in Spanish, English, French, Portuguese, German, Traditional Chinese and Indonesian:

![Language selector](images/Captura3.png)

## Key features

- **Multi-protocol**: SSH, SFTP, FTP, FTPS, RDP, VNC and Telnet connections (VNC and Telnet via the system's external clients, `vncviewer`/TigerVNC and `telnet`; RDP, with the external `xfreerdp`/`mstsc` client or **inside the tab**). The **built-in RDP desktop** (Preferences → RDP → “Open remote desktop (RDP)”) shares the text clipboard and, if you enable it, copies files in both directions and mounts a local folder as a drive on the remote; the server certificate is confirmed by fingerprint the first time and you are warned if it changes. On Windows, RDP connects directly without asking for the password twice (a `TERMSRV` credential is injected through the system API and removed on close); on Linux, if the external RDP client fails at startup, Rustty shows the real reason (e.g. a changed server certificate). The **remote desktop window** is configurable —resizable, full screen, work area or fixed size—, globally and per profile; and a closed external session offers **Reconnect** in its own tab.
- **Modern terminal**: xterm.js with GPU (WebGL) rendering, themes, configurable cursor, scrollback, **in-buffer search** (Ctrl+F), **double-click selection** that breaks on field separators (`:`, `@`, `/`, `=`, `.`, `|`) to isolate chunks in dense output (`grep`, logs), batched output draining so very chatty commands (`cat` on large logs, `journalctl`, etc.) do not freeze the UI, a bottom bar with status/latency/diagnostics, OSC 7 support (tracking the remote `cwd`) and a **multi-line command editor** (Ctrl+Shift+E) to compose long commands, with a per-profile draft and a **shared command history across tabs** (opt-in) with **autocomplete** in that same editor: as you type it filters previous commands by match (prefix first) and you navigate with the arrow keys, accepting with `Tab` or `Enter`. Optional **per-line timestamps** (the time of each line, dimmed in the margin) and a **session transcript export** with those times and with sensitive data hidden by rules (passwords, tokens, credentials in URLs, private keys).
- **Snippets, commands and palette**: a library of **snippets** that insert into the active terminal and a catalog of **local commands** (run a command, open a URL or a folder), configurable in Preferences → Commands, both with `${host}/${user}/${var:…}/${ask:…}` substitutions and optional confirmation; a new or edited local command is authorized once per machine in a system dialog, and each substituted value reaches it as a single argument, without the shell interpreting it. A **global command palette** (`Ctrl+Shift+P`) offers fuzzy search over profiles, snippets, commands and app actions. Plus built-in **profile templates** (Linux SSH, SSH with key, bastion, legacy SSH, RDP, FTPS) to create connections with sensible defaults, and you can mark your own profiles as templates.
- **Markdown notes per connection (runbooks)**: right-click a connection to **add or edit a Markdown note**, with a live-preview editor, formatting toolbar, title and tags. Each note is stored as a self-contained `.md` file (syncable, opt-in in Backups), resolves `${host}/${user}/…` variables in the preview and can be shown as a **runbook panel** next to the session with interactive task checkboxes. Shortcut `Ctrl+Shift+M`.
- **Integrated file panel**: SFTP/FTP/FTPS explorer with a **split remote / local view** (remote on the left or right, configurable in Preferences → Aesthetics), recursive folder transfers, drag & drop between panels **and from the operating system's file manager** (dropping files/folders onto the remote panel uploads them), configurable conflicts, transfer queue, resizable tabbed logs, context menus, **quick rename with F2**, **back/forward history and a clickable breadcrumb path** on each side (`Ctrl+L` to type it by hand), **path autocompletion** (`Tab` and a suggestions dropdown), **file search** by name in the current directory or recursively, creation of folders and empty files on both sides, optional tracking of the terminal directory over SSH, and elevation to **sudo** when the server allows it. SFTP transfers use **pipelining** (simultaneous in-flight requests of 256 KiB, configurable in Preferences) and saturate the connection's actual bandwidth instead of being limited by RTT; the number of parallel requests can be lowered for servers with a handle limit (e.g. Hetzner Storage Box). When transferring folders, **small files travel several at a time** within that same limit, which is what speeds up folders holding hundreds or thousands of them. With “Resume interrupted transfers”, an **interrupted SFTP upload picks up** from what the server had already confirmed, and the file only takes its name once it is complete.
- **CLI for scripts**: without opening the graphical interface, `rustty -l` lists the saved connections, `rustty -c <profile>` connects and `--exec` runs a command and **exits with its code**; `--workspace`/`--group`/`--all` run it on several servers at once (with `--json` or streaming `--ndjson` output), `--script` sends a local script, `--get`/`--put` copy files or whole folders (`-r`) over SFTP and `--import` loads connections from a JSON file.
- **Integrated SSH tunnels**: **local** (`-L`), **remote** (`-R`) and **dynamic / SOCKS** (`-D`) port forwarding over an active session or from the global quick access, with a status panel, traffic, saved tunnels and optional per-profile auto-connect.
- **Advanced per-profile SSH options**: **keep the session alive** (keep-alive against idle/NAT disconnects; off by default, toggled per connection and by right-clicking the tab, with immediate effect), **automatic reconnection with backoff** on drops, **session recording** to file, bastion / ProxyJump, agent forwarding, X11 forwarding and an option to allow legacy ciphers / kex / MACs (aes-cbc, 3des-cbc, dh-sha1, hmac-sha1, ssh-rsa) on old servers, letting you pick which specific algorithms to offer.
- **Multiple users per connection**: add extra identities to a profile (each with its own authentication: password, master credential, SSH key or agent). Connecting uses the primary one; right-click → **“Connect as another user”** picks an alternative identity, and `Ctrl+P` pastes the password of the user that session logged in with. Available for SSH, RDP and SFTP/FTP.
- **Restore previous screen**: right-click → **“Connect and restore previous screen”** reconnects, repainting what was shown in the last session (a *visual* scrollback restore, not the remote process). The capture is stored on disk per profile and can be turned off in Preferences → Security; it is never synced.
- **Multi-tab and split views**: work with multiple simultaneous sessions, arrange them in horizontal / vertical / grid *splits* and enable *broadcast* to type into several at once.
- **Polished sidebar**: a vertical rail of icons (Profiles, Favorites, Tunnels, Activity, Sync, Preferences and quick actions), **drag & drop** between folders and workspaces, per-folder colors, remembering of the expanded tree, **renaming the selected connection with F2** and automatic selection of the connection associated with the active tab.
- **Diagnostics and activity**: a **Test** button in the connection modal without saving the profile, staged SSH logs, TCP checks for RDP/FTP/FTPS and a persistent global activity center with transfers, sync, errors and updates grouped by day.
- **System tray / quick launcher**: quick access to favorites, recents, workspaces, local console, **Wake On LAN** for profiles with a MAC address and show/hide window from the tray icon. The **local console** has its own status bar (user and machine, current folder, terminal size and, on Linux, the resource monitor for this machine), which can be hidden in Preferences → Terminal. Optionally **start Rustty with the system** and **start minimized** to the tray (opt-in, under Preferences → System).
- **Granular export**: export all profiles, those of a folder or those of a workspace to JSON from the context menu, asking first whether saved passwords/passphrases should be included.
- **Import from other tools**: import your `~/.ssh/config` or, via a **step-by-step wizard**, connections from **PuTTY / KiTTY**, **WinSCP**, **MobaXterm**, **FileZilla**, **Remmina**, **RDCMan**, **mRemoteNG**, **Ásbrú Connection Manager** or any **CSV** table (with a sample template) — it rebuilds the folder tree into a new workspace, lets you choose what to import, lists what could not be carried over as-is, shows progress and optionally imports the saved passwords into the system keyring (all locally).
- **Security**:
  - Native integration with the system keyring (Secret Service/KWallet on Linux, macOS Keychain, Windows Credential Store).
  - Support for **KeePass** databases (`.kdbx`) as a password source.
  - Reusable **master credentials**: define a password once and reference it from several profiles with `${master:name}`; the value lives only in the keyring and rotating it updates every profile that uses it. It is part of a **variable engine** (`${host}`, `${env:…}`, `${var:…}`, `${ask:…}`) resolved at connection time, including fields such as the host or the user.
  - Unified management in **Preferences → Credentials**, with separate views for local credentials, KeePass and variables; it unifies access without mixing their storage.
  - `Ctrl+P` shortcut to paste the active profile's password (the one of the **user the session logged in with**, if an additional user was used) without exposing it on screen. With *broadcast* active it is no longer blocked: a preference decides whether to send it to all panes, only the active one, or ask each time (see the Security tab).
  - **Security tab** in Preferences that centralizes sensitive options under a clear principle —never block, always offer choices— including password paste with *broadcast*, risky-paste confirmation, screen capture, `known_hosts` management and log retention.
  - **Private / ephemeral session** ("Open in private" from the profile menu): leaves no trace in recents, the activity center, drafts or session recording, and the tab is marked as private.
  - `known_hosts` verification with TOFU and a warning on fingerprint changes, plus a **visual `known_hosts` manager** in Preferences → Security to review fingerprints and remove conflicting entries.
  - **FTPS with a self-signed certificate by fingerprint (TOFU)**: NAS boxes and internal servers with their own certificate are accepted by confirming their fingerprint the first time —just like SSH keys— and you are warned if the certificate changes, instead of requiring a public CA or skipping verification. A visible warning when connecting over **plain FTP** (credentials and data in the clear).
  - Warning and confirmation when **enabling agent forwarding**, so you don't share the SSH agent with untrusted hosts by mistake.
  - **Least privilege between the interface and the core**: the open and save dialogs are opened by the Rust core and the interface only receives a single-use permission on the chosen path, so it cannot read or write files you did not pick yourself; local commands are authorized per machine in a native dialog; and the file panel cannot touch the app's data folder or upload a private key without confirming it in a native dialog.
  - **Configurable retention of session logs** (by age and size) with manual cleanup and a sensitive-content warning.
- **E2E backups and synchronization**: profiles, preferences, themes, shortcuts, connection notes and, if you enable it, saved passwords can be synchronized with Google Drive, iCloud Drive, a local folder / NAS or WebDAV. The remote blob is encrypted locally with `age` and a master passphrase. **Event-based** synchronization (it checks at startup and syncs if there are local/remote changes) and **restoration of historical snapshots** from the Backups tab.
- **Organization**: group connections into independent **container profiles (workspaces)**, in folders within each workspace, **favorite connections** and sidebar views (current workspace, all profiles, favorites), quick search with a **“Search in”** selector (the current workspace, a specific one or all of them) and duplication of connections / sessions from the context menu. **Alphabetical or manual ordering** of folders and connections: in manual mode, “Move up / down” from each folder's or machine's context menu. **Workspaces can be reordered too**: by dragging them in the ≡ menu list, with “Move this workspace” or with `Alt+↑/↓`, and the order travels with synchronization.
- **Customization**: 12 built-in base themes and an extended library of 223 preloaded Rustty v2 themes for the interface and terminal, plus cursor, scrollback and *bell* settings. Ability to import custom themes in JSON v2 format with UI and terminal tokens; see the [custom theme guide](web/docs/Temas.md#crear-un-tema-personalizado). **Adjustable interface size** (rail, sidebar, tabs and modals) independent of the terminal, with a control in Preferences and `Ctrl+Alt` shortcuts with `+` / `-` / `0`, and **interface density** in three levels (Spacious / Comfortable / Compact). Preferences → Appearance also offers **accessibility** settings (stronger contrast, reduced motion, visible focus, minimum terminal contrast and color-blind mode) and the **descriptions on hover** or when reaching an element with the keyboard, Rustty's own so they also show on Linux, and they can be turned off. The **Preferences window can be moved and resized** and remembers its position and size.
- **Internationalization**: interface translated into Spanish, English, French, Portuguese, German, Traditional Chinese and Indonesian. (Translations done with AI)

## Keyboard shortcuts

Rustty includes a **shortcut editor** in Preferences → *Shortcuts* that lets you reassign any action with live capture (press "Edit" and the new combination). The default shortcuts are:

| Shortcut                       | Action                                                 |
|--------------------------------|--------------------------------------------------------|
| `Ctrl+Shift+N`                 | New connection                                         |
| `Ctrl+Shift+T`                 | New local console                                      |
| `Ctrl+W`                       | Close active tab                                       |
| `Ctrl+Tab`                     | Next tab                                               |
| `Ctrl+Shift+Tab`               | Previous tab                                           |
| `Ctrl+,`                       | Open preferences                                       |
| `Ctrl+Alt+C`                   | Copy terminal selection                                |
| `Ctrl+Alt+V`                   | Paste into the terminal                                |
| `Ctrl+P`                       | Paste the active profile's password into the shell    |
| `Ctrl+Shift+E`                 | Open the multi-line command editor                     |
| `Ctrl+Shift+P`                 | Open the global command palette                        |
| `Ctrl+K`                       | Search connections from any view                       |
| `Ctrl+F`                       | Search within the terminal buffer                      |
| `Alt+↑` / `Alt+↓`             | Previous / next OSC 133 command block                  |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Increase / decrease / reset the font size              |

Block navigation only consumes `Alt+↑/↓` when the shell emits OSC 133
and there is a target; otherwise the keys still reach the remote.

## SSH CLI

Rustty can also be used from the terminal to work with saved SSH connections:

```bash
rustty -l
rustty --list
rustty -l --json
rustty -c <nombre|id|ip|host>
rustty --connect <nombre|id|ip|host>
rustty -c <nombre|id|ip|host> --exec "uptime"
rustty -c <nombre|id|ip|host> -- hostname
rustty -c <nombre|id|ip|host> "hostname"
rustty -c <nombre|id|ip|host> --tty -- sudo systemctl status nginx
rustty -c <perfil> --script parche.sh --sudo --timeout 60
rustty --workspace Produccion --exec "uptime" --ndjson
rustty -c <perfil> -r --get /var/www/sitio ./copias/
rustty --import conexiones.json --workspace Clientes
rustty -c <perfil> --host-key SHA256:… --exec "uptime"
rustty --workspace Produccion --accept-host-key --exec "uptime"
```

`-c` reuses the profile data, the system keyring, `known_hosts`, ProxyJump, keepalive, agent forwarding and the legacy compatibility configured on the connection. If a password or passphrase is not stored in the keyring, it will prompt for it in the terminal without showing it. The profile password also works on servers that only allow `keyboard-interactive` (PAM), and a second factor is asked for in the terminal. For scripts without a terminal, `--host-key <fingerprint>` accepts only that SHA256 server fingerprint without touching `known_hosts`, and `--accept-host-key` learns the fingerprint of an unknown server without asking.

When a remote command is added, Rustty opens an SSH `exec` channel, writes `stdout`/`stderr` to the local terminal and exits with the remote exit code. `--exec` is the recommended form for commands with quotes or pipes; `--` accepts a short form similar to `ssh`, and extra text after the profile is left as a convenient alias. `--tty` requests a pseudo-terminal for commands that need it, such as some uses of `sudo`.

With `--workspace`, `--group` or `--all` the command runs on every matching SSH profile, several at a time: the output arrives grouped by server, as an array with `--json` or **line by line as each one finishes** with `--ndjson`. `--get` and `--put` copy a file over SFTP or, with `-r`, a whole folder (symbolic links are skipped and a file that fails does not stop the rest). The full reference —exit codes, standard input, `--import`, limitations— is in [`web/docs/CLI.md`](web/docs/CLI.md).

## Installation

Each GitHub release provides precompiled binaries for Linux, Windows and macOS. You can download them from the [Releases](https://github.com/Aleixenandros/Rustty/releases) page or from the project website: [rustty.es/descargas](https://rustty.es/descargas).

### Quick install with a script

On Linux and macOS you can install Rustty with the official script:

```bash
curl -sSf https://rustty.es/install.sh | sh
```

The script queries the latest published release, detects your system and downloads the appropriate artifact. Internally it invokes `sudo` only when the package manager needs it; do **not** run `sudo sh` over the whole script.

If you prefer to review it first:

```bash
curl -sSf https://rustty.es/install.sh -o install.sh
less install.sh
sh install.sh
```

| Detected system | Artifact used | Installation |
| --- | --- | --- |
| Arch / Manjaro / EndeavourOS | `.pkg.tar.zst` | `sudo pacman -U` |
| Debian / Ubuntu / Mint | `.deb` | `sudo apt-get install` |
| Fedora / RHEL / CentOS / Rocky / AlmaLinux | `.rpm` | `sudo dnf install` |
| openSUSE / SUSE | `.rpm` | `sudo zypper install` |
| Other Linux distributions | `AppImage` | copied to `~/.local/bin/rustty` |
| macOS (Apple Silicon and Intel) | `.app.tar.gz` | extracted to `~/Applications/Rustty.app` |

To update to a new version, run the same command again. On Linux it will replace the package via the corresponding package manager; on macOS it will replace `~/Applications/Rustty.app`.

> The automatic installer is not available for Windows. Use the MSI, NSIS or portable from the release.

### Linux

Rustty requires **WebKitGTK 4.1** and **libayatana-appindicator** at runtime (on most distributions they are already installed or are resolved as a dependency when installing the package).

- **AppImage (`Rustty_<version>_amd64.AppImage`)** — portable, requires no installation:

  ```bash
  chmod +x Rustty_*_amd64.AppImage
  ./Rustty_*_amd64.AppImage
  ```

- **.deb (Debian / Ubuntu / Mint / ...)**:

  ```bash
  sudo apt install ./Rustty_*_amd64.deb
  ```

- **.rpm (Fedora / openSUSE / RHEL / ...)**:

  ```bash
  sudo dnf install ./Rustty-*-1.x86_64.rpm        # Fedora
  sudo zypper install ./Rustty-*-1.x86_64.rpm     # openSUSE
  ```

- **.pkg.tar.zst (Arch / Manjaro / EndeavourOS / ...)**:

  ```bash
  sudo pacman -U Rustty-*-1-x86_64.pkg.tar.zst
  ```

- **Flatpak (`Rustty-<version>-x86_64.flatpak`)** — self-contained bundle, no remotes needed:

  ```bash
  flatpak install ./Rustty-*-x86_64.flatpak
  flatpak run es.rustty.Rustty
  ```

  Requires the `org.gnome.Platform 50` runtime (Flatpak downloads it on first install). WebKitGTK ships inside the runtime, so there is no need to install it on the host.

### Windows

The recommended way is **winget**:

```powershell
winget install rustty
```

Or download a binary directly from the release:

- **MSI (`Rustty_<version>_x64.msi`)** — traditional installer. Double-click and follow the wizard.
- **NSIS (`Rustty_<version>_x64-setup.exe`)** — alternative, lighter installer.
- **Portable (`Rustty_<version>_x64-portable.exe`)** — single executable without installation, ideal for USB drives or locked-down machines.

In all cases the **Microsoft Edge WebView2 Runtime** is required (already included in Windows 10 22H2 and Windows 11). If your system does not have it, the MSI/NSIS installer will download it automatically; for the portable build, install it manually from [here](https://developer.microsoft.com/microsoft-edge/webview2/).

> Windows binaries are **not signed yet** (code signing is under evaluation; see [`CODE_SIGNING.md`](CODE_SIGNING.md)). In the meantime some antivirus may flag a false positive: verify the `sha256` published with the release.

#### True portable mode

When Rustty runs as `Rustty_<version>_x64-portable.exe` (filename with the `-portable.exe` suffix), it does **not** use `%APPDATA%`. It stores all configuration in a `.conf\com.rustty.app\` folder created automatically **next to the executable itself**. This includes `profiles.json` and other app data, so the USB drive remains *self-contained*: copy it to another machine and the configuration travels with it.

Caveats:

- The **Windows keyring** (Credential Manager) still belongs to the user running the binary, not to the USB drive. To move credentials between machines you can use a **KeePass `.kdbx`** database next to the portable build or enable E2E synchronization of saved passwords in **Preferences → Backups**.
- The window state (size, position) is saved in the user profile (`tauri-plugin-window-state` plugin); the visual session of the USB drive is not 100% portable.
- If you rename the `.exe` and remove the `-portable.exe` suffix, it returns to normal mode and reads `%APPDATA%\com.rustty.app\`.

### macOS (Apple Silicon and Intel)

The builds are signed with a **Developer ID Application** and notarized with Apple's service, so Gatekeeper shows no warnings on a clean installation.

The quickest way is the automatic installer (see [Quick install with a script](#quick-install-with-a-script)): `curl -sSf https://rustty.es/install.sh | sh`. Or download a binary directly from the release:

- **DMG (`Rustty_<version>_universal.dmg`)**: open the `.dmg` and drag `Rustty.app` to `Applications`.
- **App bundle (`Rustty_<version>_universal.app.tar.gz`)**: extract and run `Rustty.app`.

> The package is **universal**: the same file runs on Apple Silicon Macs and on Intel Macs. Versions up to 2.28.0 were only published for Apple Silicon (`_aarch64`) and do not start on an Intel Mac.

### Integrity verification

Alongside each artifact its `.sig` (Tauri updater signature) is published and, since v1.68.0, a **`SHA256SUMS.txt`** file with the digest of every artifact in the release:

```bash
# Download SHA256SUMS.txt and the artifact you want, into the same directory:
sha256sum --check --ignore-missing SHA256SUMS.txt
```

That manifest also carries a GitHub **build provenance attestation**, tying it to the workflow, the commit and the runner that produced it. Verifying it does not rely on the integrity of the release page, so it answers the question the `sha256` alone cannot — "what if whoever altered the binary also altered the number next to it?":

```bash
gh attestation verify SHA256SUMS.txt --repo Aleixenandros/Rustty
```

The **macOS** binaries are signed with Apple Developer ID and notarized, and the **automatic updates** are signed with minisign and verified against the embedded public key. **Windows** code signing is under evaluation. The full signing model (mechanisms, roles, verifiable build and how to verify a download) is in [`CODE_SIGNING.md`](CODE_SIGNING.md).

## Technologies used

- **Backend**: [Rust](https://www.rust-lang.org/) — 100% pure for SSH/SFTP and FTPS over `rustls` (no dependency on `libssh2`).
- **App framework**: [Tauri v2](https://tauri.app/)
- **Frontend**: [Vite](https://vitejs.dev/) + Vanilla JavaScript / CSS
- **Terminal**: [xterm.js](https://xtermjs.org/)
- **Protocols**: [russh](https://github.com/Eugeny/russh) (SSH), [russh-sftp](https://github.com/AspectUnk/russh-sftp) (SFTP), [`suppaftp`](https://github.com/veeso/suppaftp) (FTP/FTPS), [IronRDP](https://github.com/Devolutions/IronRDP) (built-in RDP desktop)
- **Security**: [keyring-rs](https://github.com/hwchen/keyring-rs), [keepass-rs](https://github.com/sseemayer/keepass-rs)

## Backups and synchronization

Rustty includes a **Preferences → Backups** tab with three flows:

- **Cloud synchronization**: Google Drive, iCloud Drive, local folder / NAS or WebDAV.
- **Encrypted backup**: export/import a `.rustty-sync.bin` encrypted with your passphrase, independent of any backend.
- **Local data**: JSON export/import of profiles for interoperability and simple copies.

Synchronization is opt-in and encrypts the state before uploading it. Profiles, preferences, custom themes, shortcuts, connection notes and snippets are synchronized. The **saved passwords/passphrases** have their own checkbox: if you enable it, Rustty reads the `password:<profile_id>` / `passphrase:<profile_id>` secrets from the local keyring, places them in the E2E-encrypted blob and restores them in the keyring of other machines. The unlocked KeePass database and local paths such as `keepassPath` or `keepassKeyfile` are never synchronized.

The local JSON exports of connections/folders/workspaces ask before including secrets. If you choose to include them, the JSON contains readable credentials; prefer the encrypted `.rustty-sync.bin` backup to transport passwords.

Synchronization checks the state when the app starts, is triggered when it detects local changes (1-minute debounce) and, if you enable it, also runs **periodically at the interval you choose** (1–60 min or disabled, in Preferences → Backups) to pick up changes from other machines without restarting. If the local and remote logical content already match, it does not rewrite the remote blob, does not create a new snapshot and leaves the UI untouched. Before overwriting a different remote blob, an encrypted snapshot is saved; clicking the sync status in the sidebar opens the saved **versions**, showing what each one would change, so you can recover only what you choose.

Also: the **first sync** against an already populated server shows a preview (what would be added, changed or deleted) and asks for confirmation; an **activity log** records what each pass did and from which machine (each machine can have its own name); **closing the app** with pending changes runs a quick final sync (can be disabled); network outages show as an "offline" state with automatic retry; the passphrase gets a **strength meter, a local generator and a rotation assistant** that re-encrypts the remote state (and optionally the history); and a button lets you **delete the encrypted state and all snapshots from the server**.

Backends:

- **Google Drive**: OAuth in the browser with a local callback; Rustty uses the `appDataFolder` space and stores the refresh token in the keyring.
- **iCloud Drive**: writes to the local iCloud Drive folder on macOS and lets the system synchronize.
- **Local folder / NAS**: useful for Syncthing, shared folders or external cloud clients.
- **WebDAV**: compatible with Nextcloud, ownCloud and generic WebDAV servers.

## Development and Building

If you want to compile the project from source, follow these steps:

### Prerequisites

1. **Rust**: [Install Rust](https://www.rust-lang.org/tools/install). The version is pinned by `src-tauri/rust-toolchain.toml` (currently 1.99.1) and `rustup` downloads it automatically the first time you build.
2. **Node.js**: v24 recommended to match the CI workflow.
3. **System dependencies**:

   #### Linux (compilation)

    **Ubuntu / Debian**:

    ```bash
    sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf libdbus-1-dev libssl-dev pkg-config
    ```

    **Fedora**:

    ```bash
    sudo dnf install webkit2gtk4.1-devel libayatana-appindicator-devel librsvg2-devel dbus-devel openssl-devel
    ```

    **Arch Linux**:

    ```bash
    sudo pacman -S webkit2gtk-4.1 libayatana-appindicator librsvg dbus openssl
    ```

    **openSUSE**:

    ```bash
    sudo zypper install webkit2gtk3-devel libayatana-appindicator3-devel librsvg-devel dbus-1-devel libopenssl-devel
    ```

   #### macOS (compilation)

    You need to have the **Xcode Command Line Tools** and [Homebrew](https://brew.sh/) installed.

    ```bash
    brew install openssl pkg-config
    ```

   #### Windows (compilation)

    You need to install the [Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) and have the **WebView2 Runtime** installed (included by default in Windows 10 and 11).

### Steps to run in development

1. Clone the repository:

    ```bash
    git clone https://github.com/Aleixenandros/Rustty.git
    cd Rustty
    ```

2. Install the Node.js dependencies:

    ```bash
    npm install
    ```

3. Run the application in development mode:

    ```bash
    npm run tauri dev
    ```

### Building for production

To generate the optimized executable for your operating system:

```bash
npm run tauri build
```

The binary and the packages (`.deb`, `.rpm`, `.AppImage`, `.msi`, `.dmg`, depending on the platform) are placed in `src-tauri/target/release/bundle/`.

### Automatic release

The GitHub Actions workflow (`.github/workflows/build.yml`) compiles binaries for Linux, Windows and macOS (universal: Apple Silicon and Intel) when a `v*` tag is pushed:

The single source of version truth is `package.json`. To prepare a release, change only the `version` field there and run:

```bash
npm run sync-version
```

That command synchronizes `Cargo.toml`, `Cargo.lock` and `package-lock.json`. The public website resolves its version from the latest GitHub release, not from `package.json`. `npm run build`, `npm run tauri dev` and `npm run tauri build` also run the synchronization automatically.

```bash
git tag v1.0.0
git push --tags
```

The artifacts end up in a GitHub release in draft mode.

For the official builds to include Google Drive, define these secrets in GitHub Actions:

```text
RUSTTY_GOOGLE_DRIVE_CLIENT_ID
RUSTTY_GOOGLE_DRIVE_CLIENT_SECRET
```

## Data paths

- **Linux**: `~/.local/share/com.rustty.app/` (profiles, configuration)
- **macOS**: `~/Library/Application Support/com.rustty.app/`
- **Windows**: `%APPDATA%\com.rustty.app\`

Passwords are not stored in these files: they live in the system keyring under the `rustty` service, or are resolved from a KeePass database referenced by UUID. If you enable password sync, they only travel inside the E2E-encrypted blob and are rehydrated into the local keyring again.

The synchronization configuration lives in `sync_config.json` and the last local snapshot in `sync_state.json` (cleared when synchronization is disabled). The sync secrets (master passphrase, WebDAV password, and the Google Drive OAuth token and client secret) are stored in the system keyring.

---

## 📄 License

Rustty is distributed under the [Apache License, Version 2.0](LICENSE).

```text
Copyright 2026 Alejandro Soriano

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0
```

See the [NOTICE](NOTICE) file for the attributions required when redistributing.

---
