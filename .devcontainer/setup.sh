#!/usr/bin/env bash
#
# Provisions the dev container. Runs once, at container creation, from the
# workspace root. See .devcontainer/devcontainer.json.
set -euo pipefail

# `build-essential` and `python3` are for node-gyp, the day better-sqlite3 has no prebuilt
# binary for the pinned Node; `gnupg` dearmors mise's signing key. Why each:
# docs/setup-development-environment.md › What the dev container installs, and why.
sudo apt-get update
sudo apt-get install -y --no-install-recommends build-essential python3 gnupg

# mise from its own GPG-verified apt repository, unpinned: an exception to pinning every
# dependency (docs/guidelines/README.md). Why, and how to pin it if ever needed:
# docs/setup-development-environment.md › What the dev container installs, and why.
# `dpkg --print-architecture`: Codespaces is amd64, Docker on Apple Silicon arm64.
sudo install -dm 755 /etc/apt/keyrings
curl -fsSL https://mise.jdx.dev/gpg-key.pub \
  | sudo gpg --dearmor -o /etc/apt/keyrings/mise-archive-keyring.gpg
echo "deb [signed-by=/etc/apt/keyrings/mise-archive-keyring.gpg arch=$(dpkg --print-architecture)] https://mise.jdx.dev/deb stable main" \
  | sudo tee /etc/apt/sources.list.d/mise.list > /dev/null

sudo apt-get update
sudo apt-get install -y mise
sudo rm -rf /var/lib/apt/lists/*

# mise refuses to read a config file it has not been told to trust, which would
# otherwise prompt interactively on a container nobody is watching.
mise trust
mise install
mise deps install

# Put the pinned toolchain on PATH for interactive shells too, so `pnpm`, `node`
# and `mise run <task>` work in the container's terminal.
if [ -f "$HOME/.bashrc" ]; then
  # shellcheck disable=SC2016  # written unexpanded, for the shell to run at startup
  echo 'eval "$(mise activate bash)"' >> "$HOME/.bashrc"
fi

if [ -f "$HOME/.zshrc" ]; then
  # shellcheck disable=SC2016  # written unexpanded, for the shell to run at startup
  echo 'eval "$(mise activate zsh)"' >> "$HOME/.zshrc"
fi
