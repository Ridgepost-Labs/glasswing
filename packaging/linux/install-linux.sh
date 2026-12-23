#!/bin/sh
# Optional per-user installer for the portable Glasswing Linux tarball.
set -eu

SELF_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
APP_SRC="$SELF_DIR"
INSTALL_DIR="${HOME}/.local/opt/glasswing"
BIN_DIR="${HOME}/.local/bin"
APPS_DIR="${HOME}/.local/share/applications"
ICON_DIR="${HOME}/.local/share/icons/hicolor/256x256/apps"
ICON_DEST="${ICON_DIR}/glasswing.png"
DESKTOP_DEST="${APPS_DIR}/com.glasswing.app.desktop"

if [ "${1:-}" = "--uninstall" ]; then
  rm -rf "$INSTALL_DIR"
  rm -f "$BIN_DIR/glasswing" "$DESKTOP_DEST" "$ICON_DEST"
  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
  fi
  echo "Glasswing removed from ~/.local. Your settings in ${XDG_CONFIG_HOME:-$HOME/.config}/Glasswing were kept."
  exit 0
fi

if [ "$APP_SRC" = "$INSTALL_DIR" ]; then
  echo "Glasswing is already installed in $INSTALL_DIR."
else
  mkdir -p "$INSTALL_DIR"
  cp -a "$APP_SRC"/. "$INSTALL_DIR"/
fi
mkdir -p "$BIN_DIR" "$APPS_DIR" "$ICON_DIR"
chmod +x "$INSTALL_DIR/Glasswing" "$INSTALL_DIR/install-linux.sh" 2>/dev/null || true
if [ -f "$INSTALL_DIR/chrome-sandbox" ]; then
  chmod 755 "$INSTALL_DIR/chrome-sandbox" 2>/dev/null || true
fi

ln -sf "$INSTALL_DIR/Glasswing" "$BIN_DIR/glasswing"
cp "$INSTALL_DIR/assets/icon.png" "$ICON_DEST"

cat > "$DESKTOP_DEST" <<EOF
[Desktop Entry]
Type=Application
Name=Glasswing
GenericName=AI copilot overlay
Comment=Private, subscription-free real-time AI copilot overlay
Exec=$INSTALL_DIR/Glasswing %U
Icon=$ICON_DEST
Terminal=false
Categories=Utility;Office;
StartupNotify=true
StartupWMClass=Glasswing
EOF
chmod 644 "$DESKTOP_DEST"

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
fi

echo "Glasswing installed to $INSTALL_DIR"
echo "Launch it from your applications menu as 'Glasswing', or run: glasswing"
case ":${PATH}:" in
  *":$BIN_DIR:"*) ;;
  *) echo "Note: $BIN_DIR is not in your PATH. Add it or run $INSTALL_DIR/Glasswing directly." ;;
esac
