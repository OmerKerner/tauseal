#!/usr/bin/env bash
# Prepares a GitHub runner: Lean's version manager, and the sandbox that Lean's comparator uses.
set -euo pipefail
curl -sSfL -o /tmp/elan.tar.gz https://github.com/leanprover/elan/releases/download/v4.5.0/elan-x86_64-unknown-linux-gnu.tar.gz
echo "797beeb1244d07a6887942f85b32b5c03339c5a69adbb24ffa6ca747eb6bd5e4  /tmp/elan.tar.gz" | sha256sum --check --quiet
tar xzf /tmp/elan.tar.gz -C /tmp
/tmp/elan-init -y --default-toolchain none
echo "$HOME/.elan/bin" >> "$GITHUB_PATH"
sudo apt-get install -y -q bubblewrap
sudo sysctl -q kernel.apparmor_restrict_unprivileged_userns=0 # Ubuntu blocks bubblewrap by default
