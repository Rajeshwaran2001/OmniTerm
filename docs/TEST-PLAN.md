# OmniTerm v1.0.0 — Manual Test Plan

Test in the order listed. Each section depends on the previous being stable.
Run `wails dev` from the repo root before starting.

---

## 1. Vault unlock (foundation for everything else)

**Goal:** master password flow works end-to-end; wrong password is rejected cleanly.

| # | Step | Expected |
|---|---|---|
| 1.1 | First launch (no vault file) | Setup modal appears — "Create a strong master password" |
| 1.2 | Enter a weak password (< 8 chars) | Strength bar stays red; "Create Vault" stays blocked |
| 1.3 | Enter a strong password, confirm, click Create Vault | App unlocks; sidebar shows "Connections" |
| 1.4 | Click the lock icon or use Lock action | App locks; unlock modal reappears |
| 1.5 | Enter wrong password | "Incorrect master password" error shown |
| 1.6 | Enter correct password | App unlocks |
| 1.7 | Quit and relaunch | Unlock modal shown (not setup modal) |

---

## 2. SSH quick-connect (core terminal)

**Goal:** basic SSH PTY works; host-key TOFU flow works.

Prerequisites: an SSH server reachable from this machine.

| # | Step | Expected |
|---|---|---|
| 2.1 | Fill Host/Port/User/Pass in the Quick Connect form, click Connect Now | Progress spinner; connection established |
| 2.2 | First connect to a new host | Host-key fingerprint modal appears with SHA-256 fingerprint |
| 2.3 | Click Cancel on the host-key modal | Connection aborted; tab stays in disconnected state |
| 2.4 | Connect again, click "Trust & Connect" | Terminal opens; prompt visible |
| 2.5 | Type `ls`, `top`, `htop` | Commands execute; output streams in real time |
| 2.6 | Resize the app window | Terminal reflows correctly (no garbage) |
| 2.7 | Click the × on the tab | Disconnect; tab closes |
| 2.8 | Reconnect to the same host | No host-key modal (key is now trusted) |
| 2.9 | Connect to a second server in a new tab | Both tabs work independently |

---

## 3. SSH authentication methods

| # | Step | Expected |
|---|---|---|
| 3.1 | Go to Keychain view; click Generate | Ed25519 key created and listed |
| 3.2 | Click Copy Public Key | Clipboard contains `ssh-ed25519 ...` |
| 3.3 | Add the public key to a test server's `authorized_keys` | — |
| 3.4 | Create a profile using Key auth, select the generated key | Connect without password |
| 3.5 | Create a profile using SSH Agent auth | Connects via `SSH_AUTH_SOCK` |
| 3.6 | Create a profile with a Jump Host set | Connects through the bastion to the target |

---

## 4. Connection profiles and sidebar

| # | Step | Expected |
|---|---|---|
| 4.1 | Click "+" in the sidebar → Add Connection | ProfileEditor modal opens |
| 4.2 | Fill in a name, host, port, user; save | Profile appears in sidebar |
| 4.3 | Double-click the profile | Connects (host-key flow if new) |
| 4.4 | Add a profile with a Folder name | Profile appears under that folder in sidebar |
| 4.5 | Edit an existing profile | Changes persist after closing and reopening the modal |
| 4.6 | ⌘K (or Ctrl+K) | Command palette opens |
| 4.7 | Type the profile name in palette | Profile appears; Enter connects |
| 4.8 | Type "Toggle theme" in palette | Theme switches light↔dark |

---

## 5. Terminal features

| # | Step | Expected |
|---|---|---|
| 5.1 | In an open terminal, click the `A+` button in the toolbar | Font size increases; terminal refits |
| 5.2 | Click `A−` | Font size decreases; clamps at 8 |
| 5.3 | Click the broadcast toggle (antenna icon) | Toggle highlights; indicator shown |
| 5.4 | Open two SSH tabs with broadcast on; type in one | Both terminals receive keystrokes |
| 5.5 | Click Import Theme; load a `.itermcolors` file | Terminal colours change live |
| 5.6 | Load a base16 `.json` theme file | Colours change |
| 5.7 | Load an invalid file | Error shown in toolbar; colours unchanged |

---

## 6. Live telemetry dashboard

Prerequisites: at least one active SSH session.

| # | Step | Expected |
|---|---|---|
| 6.1 | With a session open, look at the tab bar | "Telemetry" chevron row appears below tabs |
| 6.2 | Click the chevron | Dashboard expands showing hostname, status dot, CPU/MEM/DISK sparklines |
| 6.3 | Let it run for 30 seconds | Sparklines animate; values update every ~2 s |
| 6.4 | Run `stress --cpu 4` on the remote | CPU sparkline spikes |
| 6.5 | Close the session | Dashboard collapses and disappears |
| 6.6 | In Settings, set alert threshold (e.g. CPU > 10%) | Alert badge appears when CPU exceeds threshold |

---

## 7. SFTP browser

| # | Step | Expected |
|---|---|---|
| 7.1 | With an SSH session open, the SFTP panel appears on the right | File listing of home directory |
| 7.2 | Double-click a directory | Navigates into it; path bar updates |
| 7.3 | Click the ↑ button | Navigates up |
| 7.4 | Click Upload; select a local file | File appears in the listing; progress queue shows and disappears |
| 7.5 | Select a file; click Download | OS save dialog; file saved locally |
| 7.6 | Select a file; click New Folder icon | PromptModal appears; enter name → folder created |
| 7.7 | Select a file; click Rename (pencil) | PromptModal appears; enter new name → file renamed |
| 7.8 | Select a file; click Delete (trash) | ConfirmModal appears; confirm → file removed |
| 7.9 | Click Cancel on the ConfirmModal | File not deleted |
| 7.10 | Upload a large file (>10 MB) | Progress queue shows animated fill; completes cleanly |

---

## 8. Port forwarding / tunnels

| # | Step | Expected |
|---|---|---|
| 8.1 | With a session open, open the Tunnels panel | "No tunnels" empty state |
| 8.2 | Create a local forward: local port 18080 → remote 80 | Entry appears; `curl localhost:18080` returns remote HTTP |
| 8.3 | Create a SOCKS5 tunnel: local port 11080 | Entry appears; curl `--proxy socks5://localhost:11080` works |
| 8.4 | Close the session | Tunnels close; entries removed |

---

## 9. OS-keychain biometric unlock

| # | Step | Expected |
|---|---|---|
| 9.1 | Open Settings; enable "Remember unlock" | Checkbox visible; biometric prompt appears on next unlock if supported |
| 9.2 | Lock the vault | Vault locks |
| 9.3 | Reopen app (or click unlock) | Biometric/PIN prompt fires; vault opens without password |
| 9.4 | Lock; clear keychain in Settings | Biometric entry removed; next unlock requires password |

---

## 10. Zero-knowledge sync (requires running server)

Start the server: `cd server && docker-compose up`

| # | Step | Expected |
|---|---|---|
| 10.1 | Open Settings → Sync Server section | Connect form visible |
| 10.2 | Enter `http://localhost:8080`, email, password; click Connect | "Connected" shown; SyncStatusIndicator goes green |
| 10.3 | Click Push | Vault items uploaded; last-sync timestamp updates |
| 10.4 | Click Pull | Items downloaded; profiles visible |
| 10.5 | Disconnect | Indicator goes grey; token cleared locally |
| 10.6 | Try `http://remote-server.example.com` (non-loopback HTTP) | Error: "must use https://" |
| 10.7 | Try an HTTPS server URL | Accepted |

---

## 11. Team vaults and RBAC

Prerequisites: sync server running; two accounts registered.

| # | Step | Expected |
|---|---|---|
| 11.1 | With sync connected, open the Teams section in the sidebar | "Teams" header with `+` button |
| 11.2 | Click `+`, enter a team name | Team appears in the list |
| 11.3 | Click the team | Detail overlay opens; Members and Audit log tabs visible |
| 11.4 | Click the Invite (person+) icon | ShareSheet modal opens |
| 11.5 | Enter the second account's email; select role "member" | Member appears in MemberList |
| 11.6 | With the owner, change a member's role to "admin" | Role badge updates |
| 11.7 | Try to invite with the member account (not admin) | Role selector only shows roles below "member" |
| 11.8 | As owner, click Remove next to a member | ConfirmModal appears; confirm → member removed from list |
| 11.9 | Click Audit log tab | Login, member.add, member.remove events visible with timestamps |
| 11.10 | Click Export CSV | `.csv` file downloads with correct columns |

---

## 12. RDP and VNC

| # | Step | Expected |
|---|---|---|
| 12.1 | Add an RDP profile; double-click to connect | Native RDP client launches with pre-filled credentials |
| 12.2 | Add a VNC profile; double-click to connect | Native VNC viewer opens |

---

## 13. Network tools

| # | Step | Expected |
|---|---|---|
| 13.1 | Open Network Tools; run a subnet scan on `192.168.1.0/24` | Live results stream in; reachable hosts listed |
| 13.2 | Run a port scan on `127.0.0.1` ports 1–1024 | Open ports listed (at minimum 22 if SSH running) |

---

## 14. Light / dark theme and accent

| # | Step | Expected |
|---|---|---|
| 14.1 | Click the sun/moon toggle in the sidebar footer | Theme switches; all surfaces update |
| 14.2 | Open Settings; change accent colour | All accent elements update in real time |
| 14.3 | Switch between light and dark with a custom accent | Accent persists across theme switch |

---

## 15. Regression smoke (run last)

| # | Step | Expected |
|---|---|---|
| 15.1 | `wails build` | Binary produced in `build/bin/`; no errors |
| 15.2 | `cd frontend && npm test` | 119 tests, 0 failures |
| 15.3 | `go test ./...` (root) | All pass |
| 15.4 | `cd server && go test ./...` | All pass |
| 15.5 | Lock vault, quit, relaunch, unlock | App state clean on next launch |
| 15.6 | Open 4+ SSH tabs simultaneously | No crash; telemetry tracks all hosts |
| 15.7 | Disconnect all sessions | Sidebar empty; dashboard disappears |

---

## Defect severity guide

| Label | Meaning |
|---|---|
| **P0 — Blocker** | Data loss, security bypass, crash on launch, cannot build |
| **P1 — Critical** | Feature completely broken; no workaround |
| **P2 — Major** | Feature partially broken; workaround exists |
| **P3 — Minor** | Visual glitch, suboptimal UX, non-blocking error message |

File bugs at `.github/ISSUE_TEMPLATE/bug_report.md`.
