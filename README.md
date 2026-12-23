# Glasswing

**A private, subscription-free real-time AI copilot overlay for Windows and Linux.**

Glasswing sits as a translucent overlay above your other windows, hears both sides of your conversation (microphone + system audio), reads your screen, and gives you instant answers, talking points, follow-up questions and meeting notes. Bring your own free cloud API key — there is no subscription and no account.

Glasswing shows a first-run consent notice before it can capture audio or screen content. Recording and privacy laws vary: **only use Glasswing where you have the consent and legal right to capture participants, calls and screens.** See [Consent and lawful use](#consent-and-lawful-use).

![Glasswing overlay](docs/screenshot.png)

## Features

- **Invisible to screen sharing** — on Windows 10 2004+, the overlay is excluded from standard screen capture (`WDA_EXCLUDEFROMCAPTURE`), so it does not appear in Zoom, Teams, Meet, OBS, or normal screenshots/recordings. On Linux, content protection depends on the compositor/portal (best effort); use a separate display or device if you need a hard guarantee.
- **Hears the room** — captures your microphone as `You` and system audio as `Them`: WASAPI loopback on Windows, PulseAudio/PipeWire loopback on Linux/X11. On Wayland, audio and screen access go through xdg-desktop-portal and system-audio availability depends on the compositor. Works with any call app (Zoom, Teams, Meet, Webex, Slack, Discord) or in person; no bot joins the call.
- **Live transcription** — fast cloud Whisper transcription through any OpenAI-compatible `/audio/transcriptions` endpoint (Groq's free `whisper-large-v3-turbo` by default).
- **Live insights** — when the other person asks a question, Glasswing drafts a concise answer you can say aloud; when you speak, it suggests a sharp follow-up question.
- **One-click actions** — *What should I say?*, *Answer*, *Follow-ups*, *Fact-check*, *Recap*, plus free-form questions about your screen and conversation.
- **Screen awareness** — off by default. When enabled or when you press a screen action, captures the display you are pointing at, extracts text with bundled offline OCR (Tesseract.js, English), and uses a vision model when configured. No screenshot is written to disk.
- **Automatic notes** — when a session ends, Glasswing writes a summary, key points, action items and a ready-to-send follow-up email, saved to History.
- **Modes** — General, Meeting, Sales, Interview, Coding, Support, plus a standing instruction.
- **Privacy controls** — first-run consent gate, screen context off by default, stop-listening-on-hide by default, red tray icon while listening, settings and sessions encrypted at rest with the OS credential store (Windows DPAPI; Linux Secret Service/libsecret or KWallet), session retention, clear-on-exit, optional tray icon, PIN privacy curtain, and a panic-hide hotkey.
- **Hardened desktop shell** — sandboxed renderer with context isolation and no Node access, strict CSP, navigation/new-window blocking, IPC sender checks on every channel, HTTPS-only provider endpoints (no private/link-local addresses), and no saved-key forwarding to a different host.
- **External cloud only** — no local Ollama, no local Whisper, no Python runtime, no model downloads.

## Download (v1.2.2)

Grab the latest build for your platform from the **Releases** page. Windows builds are currently **unsigned**, so SmartScreen may show an "unknown publisher" warning.

Maintained by Ridgepost Labs. Website: <https://ridgepost-labs.net>. Contact: <RPL@ridgepost-labs.net>. Report security problems privately, as described in [SECURITY.md](SECURITY.md).

### Windows

1. Download `Glasswing-v1.2.2-win32-x64.zip` and extract it.
2. Run `Glasswing.exe`.
3. Add a free API key (see below).

Windows 10 2004 or newer is required (Windows 11 recommended). Compare downloads with `SHA256SUMS.txt` on the release page.

### Linux (x64)

Most current non-enterprise desktops are supported: Ubuntu 22.04+, Linux Mint 21+, Debian 12+, Pop!_OS, Fedora 36+, Arch Linux and openSUSE Leap 15.5+/Tumbleweed (x86_64, glibc 2.35+).

**Debian / Ubuntu / Mint / Pop!_OS (.deb — recommended):**

```bash
sudo apt install ./Glasswing-v1.2.2-linux-amd64.deb
```

Then launch **Glasswing** from your applications menu, or run `glasswing`.

**Portable tarball (any x64 distro):**

```bash
tar -xzf Glasswing-v1.2.2-linux-x64.tar.gz
cd Glasswing-linux-x64
chmod +x install-linux.sh && ./install-linux.sh   # optional per-user install + desktop entry
./Glasswing                                       # or run directly without installing
```

Linux notes:

- **Wayland** is supported natively (Electron 45). Screen-aware actions open the xdg-desktop-portal picker, and global shortcuts use the portal (install the `.deb` or run `install-linux.sh` so the app identity matches `com.glasswing.app.desktop`; GNOME asks for consent once). Wayland compositors do not let apps position their own windows — drag the overlay where you like. For the designed top-right placement and direct PulseAudio/PipeWire loopback, log into an X11/Xorg session or launch with `--ozone-platform=x11`.
- **OCR** is bundled and offline (English). For other languages, configure a vision model in Settings.
- **Encryption at rest** uses the Secret Service/libsecret keyring (GNOME Keyring, KWallet, KeePassXC, etc.). If no keyring is available, Glasswing still runs and clearly reports local obfuscation in Settings.
- **System audio** on Linux/X11 uses PulseAudio/PipeWire loopback. On Wayland it depends on the portal/compositor; the microphone always works.

## Bring your own key (free tier)

1. Create a free API key at **https://console.groq.com/keys** — no credit card needed.
2. Open Glasswing → **Settings** → paste the key → **Save settings** → **Test connection**.
3. That single key covers both chat (`openai/gpt-oss-120b` main, `openai/gpt-oss-20b` fast insights) and speech-to-text (`whisper-large-v3-turbo`).

Other supported presets:

| Preset | Base URL | Notes |
|---|---|---|
| **Groq** (default) | `https://api.groq.com/openai/v1` | One free key for chat + Whisper STT. Fastest option. |
| **Google Gemini** | `https://generativelanguage.googleapis.com/v1beta/openai` | Free key at https://aistudio.google.com/apikey. Reads screenshots directly (vision). For speech-to-text, also add a free Groq key in the STT key field and keep the Groq STT base URL. |
| **OpenAI** | `https://api.openai.com/v1` | Paid key. Chat + vision + `whisper-1`. |
| **Custom** | any external OpenAI-compatible URL | Cerebras, OpenRouter, a hosted proxy, etc. |

API keys, provider config, PIN and saved sessions are encrypted at rest with the OS credential store (Windows DPAPI, or the Linux keyring via libsecret/KWallet) and stay on your PC. They are only sent to the provider you configure.

## Run from source

Requirements: Windows 10 2004+ or a modern x64 Linux desktop, Node.js 20+ (22+ recommended), npm. On Linux also install the usual Electron runtime libraries (GTK 3, NSS, GBM, libsecret; most desktops already have them).

```bash
git clone https://github.com/Ridgepost-Labs/glasswing.git
cd glasswing
npm install
npm start
```

`npm install` downloads Electron. No Python, Ollama or Whisper install is needed.

## Keyboard shortcuts

Global shortcuts (on when **Enable global shortcuts** is checked in Settings; default on). Dedicated function-key chords avoid stealing everyday `Ctrl+R` / `Ctrl+Enter` / `Ctrl+Shift+S` shortcuts from other apps. Disable them in Settings if you prefer.

| Shortcut | Action |
|---|---|
| `Ctrl+Shift+F9` | Ask anything (uses the ask box text if present, otherwise "What should I say?") |
| `Ctrl+Shift+F10` | Answer the most recent question |
| `Ctrl+Shift+F11` | Ask about your screen (or about typed text + screen) |
| `Ctrl+Shift+F12` | Show / hide the overlay |
| `Ctrl+Shift+F8` | **Panic hide** — hide immediately, stop listening, clear the answer and screen context, lock if a PIN is set |

When Glasswing is focused: `Ctrl+Enter` send/ask, `Ctrl+Shift+Enter` answer, `Ctrl+Shift+S` ask about screen, `Ctrl+R` clear session context, and `Ctrl+\` hide.

The tray icon (when enabled) reflects capture state: it turns red and the tooltip says **LISTENING** while audio capture is active, and its menu offers **Stop capture**. The tray also offers Show/Hide, Expand/Collapse, Lock now, Panic hide, New session, Settings and Quit. On Linux GNOME the tray needs an AppIndicator extension; if no tray is shown, relaunch Glasswing or press `Ctrl+Shift+F12` to bring the window back.

## Consent and lawful use

Glasswing can capture your screen, microphone and system audio, and send derived data to a cloud AI provider. That is powerful and regulated in many places.

- **Get consent.** Recording, wiretapping, eavesdropping and privacy laws vary (some places require one party's consent; many require all parties'). You are solely responsible for complying with the law and with workplace, school, meeting-host and platform rules.
- **Do not use it for prohibited monitoring.** Glasswing is not intended for proctored exams, unauthorized surveillance, or evading detection or monitoring software. It is a normal desktop process and shows its listening state.
- **System-audio indicator.** Some operating systems do not show a microphone indicator for loopback/system audio. Glasswing shows a green in-app status while visible and turns its tray icon red while listening; enable **Keep listening while hidden** only when you intend background capture.
- **Children.** Not directed to children; where a minor is recorded, guardian consent may be required by law.
- First launch requires checking an acknowledgment before the UI unlocks.

## Privacy and security

- **Encrypted at rest** — the settings file (keys, provider config, PIN) and every saved session (transcripts, answers, notes) are encrypted with the OS credential store: Windows DPAPI tied to your Windows account, or the Linux keyring (Secret Service/libsecret or KWallet). If no keyring is available, Glasswing runs with clearly labelled local obfuscation instead of claiming encryption.
- **Screen context off by default** — enabling the Screen toggle sends screen OCR text and (when a vision model is set) a downscaled screenshot to your provider; it stays off unless you turn it on or use a screen action. Screen OCR now runs in-process with bundled Tesseract.js — no PowerShell, no external OCR binary, no temp screenshot file.
- **Background capture off by default** — hiding Glasswing stops listening unless **Keep listening while hidden** is enabled; the tray icon shows a red dot while listening.
- **External links require confirmation** — links produced by model output open in your browser only after you confirm the exact URL; provider setup links are fixed constants in the app.
- **Session retention** — keep sessions forever or auto-delete after 1 / 7 / 30 / 90 days.
- **Clear on exit** — optionally delete all saved sessions when Glasswing quits. (Force-killing the process skips this cleanup.)
- **PIN lock** — 4–8 digit PIN, required at startup and/or when hidden, with throttled wrong attempts. It is a privacy curtain for the UI, not a security boundary against software running as your user, and not full-disk encryption.
- **Optional tray icon** — turn it off in Settings; `Ctrl+Shift+F12` still brings Glasswing back.
- **Panic hide** — `Ctrl+Shift+F8` hides the window instantly, stops audio capture, clears the visible answer and screen context, and locks if configured.
- **Provider safety** — provider URLs must be `https://`; loopback is only allowed in local test mode or with `GLASSWING_ALLOW_LOCAL_ENDPOINTS=1`. Private, link-local and metadata addresses are rejected, redirects are not followed, and the saved API key is never sent to a different host than the one it was saved for. Request payload sizes and session data are validated and capped.
- **What Glasswing does not hide** — it is a normal desktop app and appears in Windows Task Manager or Linux system monitors, its files exist on disk (encrypted), its window can be enumerated by accessibility/automation tools, the OS microphone indicator shows while listening, and network traffic to AI providers is observable. On Linux, content protection is compositor-dependent. It is not designed to evade proctoring or monitoring software.
- **Privacy details** — see [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md). Release assets include `SHA256SUMS.txt`; verify downloads with `sha256sum -c SHA256SUMS.txt` (Linux) or `Get-FileHash` (Windows).

## External endpoint limitations

- **Internet required** — no offline mode; provider outages or slow connections delay answers and transcription.
- **Rate limits and quotas** — free tiers have per-minute/day request and audio limits (HTTP 429). Providers deprecate model IDs; use **Load models** in Settings and update model fields if calls fail.
- **Cost** — free within free-tier limits, which can change; paid providers bill per token/audio. Glasswing itself is free.
- **Data leaves your PC** — transcript context, spoken audio clips, OCR text and (when a vision model is used) downscaled screenshots are sent to your configured provider and subject to their terms.
- **Model limits** — answer quality, context size, language support and knowledge cutoff depend on the chosen model; answers can be wrong. There is no built-in web search unless your provider adds grounding.
- **Vision vs OCR** — without a vision model, screen understanding is limited to OCR text (no charts, images or layout). Bundled offline OCR is English; configure a vision model for other languages or for charts/images.
- **Speech-to-text** — utterances are cut at pauses or after 12 seconds; accuracy drops with noise or accents. Gemini's OpenAI-compatible endpoint does not support `/audio/transcriptions`, so pair it with a Whisper-compatible endpoint such as Groq. Only `You` and `Them` channels are distinguished, not individual speakers.
- **Compatibility** — chat requires an OpenAI-compatible streaming `/chat/completions` endpoint; Anthropic-native APIs are not supported directly.
- **Linux desktop differences** — Wayland uses portal dialogs for screen capture and portal registration for global shortcuts, and compositors do not let apps position their own windows; use an X11/Xorg session or `--ozone-platform=x11` if you want direct PulseAudio/PipeWire loopback and the default top-right placement. If unprivileged user namespaces are disabled on your distro and you use the tarball, launch with `--no-sandbox` or use the `.deb`, which configures the sandbox helper.

## Build packages

### Windows

```powershell
npm run package:win
```

Output: `dist/Glasswing-win32-x64/Glasswing.exe`.

### Linux

Run on Linux (or let the GitHub Actions workflow do it):

```bash
npm ci
npm run package:linux
npm run package:linux:deb
```

(`electron-installer-debian` is an optional dependency automatically installed on Linux and skipped on Windows.)

Outputs: `dist/Glasswing-linux-x64/` (portable folder) and `dist/Glasswing-v1.2.2-linux-amd64.deb`. For the portable release archive, copy `packaging/linux/README-LINUX.txt` and `packaging/linux/install-linux.sh` into `dist/Glasswing-linux-x64/` before creating the `.tar.gz`.

Pushing a `v*` tag runs `.github/workflows/release.yml`, which builds the Windows zip, Linux `.deb` and Linux `.tar.gz`, verifies the `.deb` installs, smoke-tests the Linux build under Xvfb, and publishes all assets with `SHA256SUMS.txt`. Build jobs run with read-only repository permissions; only the publish job can write to the release.

## Project structure

```
main.js             Electron main process: overlay window, tray, shortcuts, IPC, encrypted store/sessions, PIN, cloud proxies, screen capture + OCR
preload.js          contextBridge API (renderer has no Node access)
src/index.html      Overlay UI, lock screen, settings
src/styles.css      Dark glass theme
src/renderer.js     Live insights, transcript, asks, notes, history, PIN, privacy settings
src/audio.js        Mic + system loopback capture, VAD, 16 kHz resampling
assets/tessdata/    Bundled English OCR model (tessdata_fast, Apache-2.0; see LICENSE.txt)
packaging/linux/    Debian maintainer scripts, Linux install script and quick-start notes
scripts/build-deb.mjs   Debian package builder (Linux CI)
scripts/linux-smoke.sh  Headless smoke test for the Linux build
test/mock-server.js Mock OpenAI-compatible endpoint for local end-to-end tests
test/cdp.js         Chrome DevTools Protocol helper for UI tests
assets/             App icons
```

## Development notes

- Sessions and settings live in `%APPDATA%\Glasswing` on Windows and `~/.config/Glasswing` on Linux (encrypted). For a throwaway test profile, set `GLASSWING_USER_DATA` to a folder path before launching.
- OCR is bundled (English, Tesseract.js); no system OCR dependency is needed.
- Provider URLs must be HTTPS. For local development only, set `GLASSWING_ALLOW_LOCAL_ENDPOINTS=1` to allow `http://localhost` / `http://127.0.0.1` endpoints; tests use `GLASSWING_TEST=1`.
- `test/mock-server.js` serves fake chat, model-list and transcription endpoints on `127.0.0.1:8899` (accepts API key `test-key`) for offline UI testing.
- No telemetry, analytics or update checks are built in.

## License and legal

MIT — see [LICENSE](LICENSE). Bundled OCR data and third-party packages keep their own licenses (see `assets/tessdata/LICENSE.txt` and each package).

Glasswing is an independent project. Third-party names (Windows, Linux, Ubuntu, Debian, Fedora, Arch, Zoom, Microsoft Teams, Google Meet, Webex, Slack, Discord, Groq, Google Gemini, OpenAI, Cerebras, OpenRouter, etc.) are trademarks of their respective owners and do not imply affiliation or endorsement.

Glasswing is provided **“as is”**, without warranty of any kind. You are responsible for how you use it and for complying with recording, privacy, workplace and platform rules — see [Consent and lawful use](#consent-and-lawful-use).