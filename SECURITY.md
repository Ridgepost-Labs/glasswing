# Security Policy

## Supported versions

Security fixes are provided for the latest release line (currently **1.2.x**).

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting on this repository (Security → Report a vulnerability) instead of a public issue. Include steps to reproduce and affected version. Never paste real API keys, transcripts, screenshots or other personal data into a report; redact them.

This is a volunteer open-source project, so response times are best-effort. Please allow time for a fix before public disclosure.

## Scope and design notes

- In scope: the Electron main/preload/renderer code, IPC channels, local data storage, packaging scripts and release workflow in this repository.
- Out of scope: the external AI providers you configure, and vulnerabilities requiring an attacker who already has code execution as your OS user.
- Layer boundaries: the PIN lock is a privacy curtain for the UI, not a security boundary against software running as your user. Content protection on Linux depends on the compositor/portal. These are documented in the README and Privacy Notes.
- Secrets at rest use the OS credential store when available (Windows DPAPI; Linux libsecret/KWallet). When no Linux keyring is available, Glasswing labels the fallback as local obfuscation rather than claiming encryption.
