#!/usr/bin/env bash
# Installs forge-std and OpenZeppelin into lib/ (not committed). Idempotent; needs network once if missing.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.foundry/bin:$PATH"

install_if_missing() {
  local dir=$1 marker=$2 pkg=$3
  if [ -f "$dir/$marker" ]; then return 0; fi
  [ -d "$dir" ] && rmdir "$dir" 2>/dev/null || true
  forge install --no-git "$pkg"
}

install_if_missing "lib/forge-std" "src/Test.sol" "foundry-rs/forge-std"
install_if_missing "lib/openzeppelin-contracts" "contracts/token/ERC20/IERC20.sol" "OpenZeppelin/openzeppelin-contracts@v5.1.0"
