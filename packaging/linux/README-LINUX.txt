Glasswing for Linux (x64)
=========================

Requirements
------------
- x86_64 Linux with glibc 2.35 or newer (Ubuntu 22.04+, Debian 12+, Linux Mint 21+,
  Fedora 36+, Arch Linux, openSUSE Leap 15.5+/Tumbleweed and similar desktops).
- A desktop session (X11 or Wayland) with GTK 3, NSS, GBM and libsecret installed.
- Internet access and your own external cloud API key (Groq free tier works).

Recommended: Debian package
---------------------------
If you downloaded Glasswing-v1.2.2-linux-amd64.deb on Debian, Ubuntu, Linux Mint or
Pop!_OS:

    sudo apt install ./Glasswing-v1.2.2-linux-amd64.deb

Then launch "Glasswing" from your applications menu, or run:

    glasswing

The .deb installs the app in /usr/lib/com.glasswing.app, adds the desktop entry
com.glasswing.app.desktop and configures the Chromium sandbox helper.

Portable tarball
----------------
Extract this archive and either install it for your user (recommended):

    cd Glasswing-linux-x64
    chmod +x install-linux.sh
    ./install-linux.sh

That copies the app to ~/.local/opt/glasswing, adds ~/.local/bin/glasswing and
installs the desktop entry (needed for Wayland global shortcuts via portal).

Or run it directly from the folder:

    ./Glasswing-linux-x64/Glasswing

Desktop notes
-------------
- Wayland (default on current Ubuntu, Fedora, Debian, Arch and others):
  * Screen aware actions ask xdg-desktop-portal for permission each time. Choose
    the screen in the portal picker. Global shortcuts are registered through the
    portal; install the .deb or run install-linux.sh so the app identity matches
    com.glasswing.app.desktop. GNOME asks for consent the first time.
  * System-audio loopback works when the portal/compositor provides it; the
    microphone always works. If system audio is unavailable, use a headset mic
    or log into an X11/Xorg session (or launch with --ozone-platform=x11) for
    PulseAudio/PipeWire loopback.
  * Wayland compositors do not let apps position their own windows; drag the
    overlay where you want it. X11/Xorg remembers the designed top-right spot.
- Screen OCR is bundled and offline (English). Screen context is off by default;
  enable the Screen toggle or press a screen action only when you want screen
  text (and a screenshot when a vision model is set) sent to your AI provider.
  No PowerShell or external OCR package is used.
- Settings and sessions live in ~/.config/Glasswing and are encrypted with the
  Linux keyring (libsecret/Secret Service or KWallet) when one is available.
  If no keyring is running, Glasswing falls back to local obfuscation and labels
  that clearly in Settings.

First launch shows a consent notice covering microphone, system audio, screen
capture, cloud transmission and your responsibility to obtain consent.

Global shortcuts (can be disabled in Settings): Ctrl+Shift+F9 (ask),
Ctrl+Shift+F10 (answer), Ctrl+Shift+F11 (screen), Ctrl+Shift+F12 (show/hide),
Ctrl+Shift+F8 (panic hide). Focused shortcuts: Ctrl+Enter (send/ask),
Ctrl+Shift+Enter (answer), Ctrl+Shift+S (screen), Ctrl+R (clear context).
