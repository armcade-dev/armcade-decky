#!/usr/bin/env bash
# Builds the plugin with a CLI built from ../armcade and installs it on a device with Decky, then restarts Decky.
# Usage: ODIN_PASSWORD=… scripts/deploy.sh [user@host]   (the password is read from the environment, or asked for)
set -euo pipefail

host="${1:-armada@192.168.50.182}"
root="$(cd "$(dirname "$0")/.." && pwd)"
name="armcade"
stage="$root/out/$name"

if [[ -z "${ODIN_PASSWORD:-}" ]]; then
  read -rsp "Password for $host: " ODIN_PASSWORD && echo
fi
export ODIN_PASSWORD

# ssh reads the password through an askpass script that only echoes the variable, so it is never written to disk.
askpass="$(mktemp)"
control="$(mktemp -u)"
trap 'rm -f "$askpass"; ssh -o ControlPath="$control" -O exit "$host" 2>/dev/null || true' EXIT
printf '#!/bin/sh\nprintf "%%s\\n" "$ODIN_PASSWORD"\n' >"$askpass"
chmod 700 "$askpass"
remote() {
  SSH_ASKPASS="$askpass" SSH_ASKPASS_REQUIRE=force \
    ssh -o ControlMaster=auto -o ControlPath="$control" -o ControlPersist=60 "$host" "$@"
}

(cd "$root/../armcade" && make build-aarch64)
(cd "$root" && pnpm build)

mkdir -p "$stage/bin" "$stage/dist" "$stage/py_modules"
cp "$root/../armcade/dist/armcade-linux-aarch64" "$stage/bin/"
cp "$root/dist/index.js" "$stage/dist/"
cp "$root/py_modules/"*.py "$stage/py_modules/"
cp "$root/main.py" "$root/plugin.json" "$root/package.json" "$root/LICENSE" "$root/README.md" "$stage/"

# Plugins live in a root-owned folder: unpack in the user's home, then copy over the installed plugin as root.
tar -C "$root/out" -cf - "$name" | remote "mkdir -p ~/.cache/armcade-deploy && tar -xf - -C ~/.cache/armcade-deploy"
# \$HOME is expanded by the user's shell on the device, before sudo (as root, ~ would be /root).
printf '%s\n' "$ODIN_PASSWORD" | remote "sudo -S -p '' sh -c \"
  mkdir -p \$HOME/homebrew/plugins/$name &&
  cp -r \$HOME/.cache/armcade-deploy/$name/. \$HOME/homebrew/plugins/$name/ &&
  systemctl restart plugin_loader\""
echo "Deployed to $host:~/homebrew/plugins/$name; Decky restarted."
