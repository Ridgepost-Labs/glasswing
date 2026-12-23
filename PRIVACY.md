# Glasswing Privacy Notes

Glasswing is a local desktop app with no Glasswing account, no telemetry, no analytics, no ads and no update checks. It only talks to the AI provider endpoint you configure.

## What is stored on your PC

Settings, API keys, PIN and saved sessions live in the app's user-data folder (`%APPDATA%\Glasswing` on Windows, `~/.config/Glasswing` on Linux):

- Everything in `settings.json` and `sessions/*.json` is encrypted with the OS credential store when available (Windows DPAPI; Linux Secret Service/libsecret or KWallet). If no keyring is available on Linux, Glasswing falls back to clearly labelled local obfuscation and warns you in the UI.
- The OCR worker caches its English recognition model under `ocr-cache/`; it contains no screen content.
- No screenshot files are written to disk. Screen captures and audio PCM stay in memory.

## What leaves your PC

Only requests to the provider you configure (chat base URL / speech-to-text base URL in Settings):

- Questions, recent transcript lines and standing instructions.
- Audio clips captured while **Listen** is on, sent to the configured `/audio/transcriptions` endpoint.
- When screen context is enabled (off by default) or you use a screen action: OCR text from the captured display, and if a vision model is set, a downscaled JPEG screenshot.
- Live insight and session-note requests use the same provider.

Glasswing does not send data anywhere else, does not follow provider redirects, rejects private/link-local/metadata endpoints, and never forwards your saved API key to a different host than the one it was saved for. Your provider's terms and privacy policy apply to the data it receives.

## Capture and permissions

- **Microphone / system audio:** only while **Listen** is on. Hiding the window stops listening unless **Keep listening while hidden** is enabled (off by default). The tray icon turns red and its tooltip says LISTENING while capture is active.
- **Screen:** only when you trigger a screen action or enable the Screen toggle. Off by default.
- **Clipboard:** Glasswing only writes text when you click Copy; it never reads your clipboard.
- **External links:** model-generated links open in your browser only after you confirm the exact URL.

## Your controls

- Delete saved sessions from History, set automatic retention (1/7/30/90 days), or enable **Clear saved sessions when Glasswing quits**.
- Remove API keys in Settings (clear fields) or delete the user-data folder.
- Revoke microphone/screen permissions in your OS settings or quit Glasswing.
- On Linux, run `install-linux.sh --uninstall` to remove the per-user app; add `--purge` behavior by deleting `~/.config/Glasswing` if you also want local settings/sessions removed.

## Consent and lawful use

You are responsible for obtaining any consent required by law or policy before capturing people, calls or screens, and for following workplace, school, meeting-host and platform rules. Glasswing is not intended for proctored exams, unlawful surveillance or evading monitoring software. Do not use it where prohibited. See the README's "Consent and lawful use" section.

## Security reporting

Please report security issues privately through GitHub's private vulnerability reporting or the repository's security contact rather than opening a public issue with exploit details.
