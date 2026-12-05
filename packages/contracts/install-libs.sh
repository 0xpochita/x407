#!/usr/bin/env bash
# Installs forge-std and OpenZeppelin into lib/ (not committed). Needs network once.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.foundry/bin:$PATH"
forge install --no-git foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts@v5.1.0
