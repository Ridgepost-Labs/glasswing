# Changelog

## v1.2.2 — 2026-12-23

Maintenance release. App features have not changed.

## v1.2.1 — 2026-12-22

- Windows builds remain unsigned; removed the unused code-signing setup.

## v1.2.0 — 2026-12-20

### Security & privacy
- First-run consent screen explaining microphone, system audio, screen capture, cloud transmission and user responsibility; acknowledgment is required before use.
- Renderer sandbox enabled (`sandbox: true`), strict CSP additions and navigation/new-window/webview blocking.
- Every privileged IPC channel now verifies the sender is the app's own main frame.
- Provider URLs must use HTTPS; non-local private, link-local and metadata addresses are rejected, redirects are refused, and saved API keys are never forwarded to a different host. Payload and session sizes are validated and capped.
- Media and display-capture permission handlers only grant access to the local app frame.
- Markdown sanitizer now fails closed and forbids active tags/attributes; external links require confirmation.
- Replaced the hidden PowerShell OCR helper with bundled offline Tesseract.js (English fast model) — no PowerShell, no external OCR binary, no temp screenshot files. Removed `src/ocr.ps1`.
- Screen context is off by default; hiding the window stops listening unless "Keep listening while hidden" is enabled; tray icon turns red while listening and offers Stop capture.
- Global shortcuts moved to dedicated `Ctrl+Shift+F8`–`F12` combinations and can be disabled in Settings, so everyday app shortcuts are not hijacked.
- PIN wording clarified as a UI privacy curtain, not a security boundary.

### Everything else
- Added `PRIVACY.md`, legal/consent and trademark notes, and SHA256 checksums in releases.
- Release workflow: least-privilege permissions (read-only build jobs, write only for publish), `.deb` install verification, optional Linux dependency locked in `package-lock.json`.
- Screen capture targets the display under the cursor.
- Accessibility labels and live status roles for icon buttons/status; link-click double-open fix.

## v1.1.0 — 2026-12-20

### Added
- Linux support for common non-enterprise x64 distributions (Ubuntu 22.04+, Debian 12+, Linux Mint 21+, Pop!_OS, Fedora 36+, Arch Linux, openSUSE): installable `.deb` and portable `.tar.gz` with desktop entry, icon and `glasswing` launcher.
- Debian package build scripts (`scripts/build-deb.mjs`, `packaging/linux/`) and a headless Linux smoke test in CI.
- Native Wayland support using the `com.glasswing.app` desktop identity, xdg-desktop-portal screen picker and portal global shortcuts.
- Linux OCR fallback through optional `tesseract` (override languages with `GLASSWING_OCR_LANGS`).
- Linux system-audio capture via PulseAudio/PipeWire loopback on X11, with resilient `getDisplayMedia` constraint fallbacks.
- OS-aware privacy UI: Windows DPAPI or Linux keyring (libsecret/KWallet), with an honest fallback label when no keyring is available.

### Changed
- Upgraded Electron to 45.8.2 for current Linux Wayland/portal support and security fixes.
- Release workflow now builds the Windows zip, Linux `.deb` and Linux `.tar.gz` and publishes them together.
- Platform-aware UI wording; fixed a leftover “unlock gw” toast.

## v1.0.0 — 2026-12-19

First public release of Glasswing.

### Added
- Translucent always-on-top overlay excluded from standard screen capture on Windows 10 2004+.
- Microphone + system-audio (WASAPI loopback) capture with voice-activity detection and 16 kHz resampling.
- Cloud speech-to-text through any OpenAI-compatible `/audio/transcriptions` endpoint (Groq Whisper by default).
- Streaming cloud chat through any OpenAI-compatible `/chat/completions` endpoint (Groq, Google Gemini, OpenAI, custom).
- Live insights: automatic suggested answers when another speaker asks a question and suggested follow-ups after you speak.
- Actions: What should I say?, Answer, Follow-ups, Fact-check, Recap, plus free-form questions.
- Screen reading with Windows built-in OCR and optional vision-model support.
- Session notes (summary, key points, action items, follow-up email) and searchable History.
- Modes: General, Meeting, Sales, Interview, Coding, Support, plus a standing custom instruction.
- Global shortcuts for ask, answer, screen, panic hide, show/hide and clear.
- Privacy controls: DPAPI-encrypted settings and sessions, retention policy, clear-on-exit, optional tray icon, PIN lock and panic hide.
- MIT license.
