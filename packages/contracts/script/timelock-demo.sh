#!/usr/bin/env bash
# Testnet demo of timelock governance: deploys a TimelockController (15 s delay) and a separate gated X407Circle
# reusing MockUSD, then schedules and executes setParams (feeBps 10 -> 15). Keys are read from the workspace
# .secrets directory (never printed). Does not touch X407_CIRCLE_ADDRESS or deployments/hedera-testnet.json.
# Run from packages/contracts with Foundry (forge, cast) and ./install-libs.sh installed.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="${HOME}/.foundry/bin:${PATH}"

RPC=${HEDERA_RPC_URL:-https://testnet.hashio.io/api}
SECDIR=${X407_SECRETS:-../../../../.secrets}
D=deployments/hedera-testnet.json
ID=${TIMELOCK_IDENTITY:-borrower}
DELAY=${TIMELOCK_DELAY:-15}
MAX_HBAR=${MAX_HBAR:-11}
ZERO=0x0000000000000000000000000000000000000000
ZERO32=0x0000000000000000000000000000000000000000000000000000000000000000
SALT=0x0000000000000000000000000000000000000000000000000000000000000000

j() { node -e "const s=require('./$SECDIR/hedera-testnet.json'),d=require('./$D');console.log($1)"; }
USD=$(j "d.contracts.MockUSD.address")
PK=0x$(j "s['$ID'].privateKey")
PK=${PK#0x0x}; PK=0x${PK#0x}
WHO=$(j "(s['$ID'].evmAddress.startsWith('0x')?'':'0x')+s['$ID'].evmAddress")
GAS_PRICE=$(cast gas-price --rpc-url "$RPC")
TOTAL_EST_GAS=0

hbar_est() {
  node -e "const g=BigInt(process.argv[1]),p=BigInt(process.argv[2]);console.log((Number(g*p)/1e18).toFixed(4))" "$1" "$GAS_PRICE"
}

check_budget() { # next_est_gas
  local next=$1
  local projected=$((TOTAL_EST_GAS + next))
  node -e "const g=BigInt(process.argv[1]),p=BigInt(process.argv[2]),cap=Number(process.argv[3]);const h=Number(g*p)/1e18;if(h>cap){console.error('Budget exceeded: '+h.toFixed(4)+' HBAR > '+cap+' HBAR');process.exit(1)}" "$projected" "$GAS_PRICE" "$MAX_HBAR"
  TOTAL_EST_GAS=$projected
}

DEPLOYED_ADDR=""
deploy() { # label, contractSpec, ctorSig, args...
  local label=$1 spec=$2 sig=$3; shift 3
  local bin args est out
  bin=$(forge inspect "$spec" bytecode)
  args=$(cast abi-encode "$sig" "$@")
  est=$(cast estimate --rpc-url "$RPC" --from "$WHO" --create "${bin}${args#0x}" 2>&1 | tail -1)
  check_budget "$est"
  echo "$label | est.gas $est (~$(hbar_est "$est") HBAR; cum. ~$(hbar_est "$TOTAL_EST_GAS") / ${MAX_HBAR} HBAR)"
  out=$(forge create "$spec" --rpc-url "$RPC" --private-key "$PK" --legacy --gas-estimate-multiplier 110 --broadcast --json --constructor-args "$@")
  DEPLOYED_ADDR=$(echo "$out" | node -e 'const j=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(j.deployedTo)')
  echo "$label | $(echo "$out" | node -e 'const j=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log("tx",j.transactionHash,"deployedTo",j.deployedTo)')"
  sleep 2
}

send() { # label, to, sig, args...
  local label=$1 to=$2 sig=$3; shift 3
  local est out
  est=$(cast estimate --rpc-url "$RPC" --from "$WHO" "$to" "$sig" "$@" 2>&1 | tail -1)
  check_budget "$est"
  echo "$label | est.gas $est (~$(hbar_est "$est") HBAR; cum. ~$(hbar_est "$TOTAL_EST_GAS") / ${MAX_HBAR} HBAR)"
  out=$(cast send --legacy --gas-estimate-multiplier 110 --rpc-url "$RPC" --private-key "$PK" "$to" "$sig" "$@" --json)
  echo "$label | $(echo "$out" | node -e 'const j=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log("status",j.status,"tx",j.transactionHash,"gasUsed",parseInt(j.gasUsed,16))')"
}

echo "identity=$ID ($WHO) mockUSD=$USD delay=${DELAY}s gasPrice=${GAS_PRICE} maxHbar=${MAX_HBAR}"

# 1. Deploy TimelockController and a separate gated demo X407Circle (main X407_CIRCLE_ADDRESS is untouched).
if [ -z "${TIMELOCK:-}" ]; then
  deploy "deploy TimelockController" \
    "lib/openzeppelin-contracts/contracts/governance/TimelockController.sol:TimelockController" \
    "constructor(uint256,address[],address[],address)" \
    "$DELAY" "[$WHO]" "[$WHO]" "$ZERO"
  TIMELOCK=$DEPLOYED_ADDR
fi
echo "demo TimelockController: $TIMELOCK (minDelay=$(cast call --rpc-url "$RPC" "$TIMELOCK" "getMinDelay()(uint256)"))"

if [ -z "${DEMO_CIRCLE:-}" ]; then
  deploy "deploy demo X407Circle" \
    "src/X407Circle.sol:X407Circle" \
    "constructor(address,(uint16,uint16,uint16,uint256),uint64,uint64,uint64,address)" \
    "$USD" "(8000,1000,10,10000000000)" 300 180 180 "$TIMELOCK"
  DEMO_CIRCLE=$DEPLOYED_ADDR
fi
echo "demo X407Circle: $DEMO_CIRCLE (owner=$(cast call --rpc-url "$RPC" "$DEMO_CIRCLE" "owner()(address)"))"
echo "before params: $(cast call --rpc-url "$RPC" "$DEMO_CIRCLE" "params()((uint16,uint16,uint16,uint256))")"

# Direct call from borrower must revert NotOwner() (read-only call, no tx).
echo "direct setParams check: $(cast call --rpc-url "$RPC" --from "$WHO" "$DEMO_CIRCLE" "setParams((uint16,uint16,uint16,uint256))" "(8000,1000,15,10000000000)" 2>&1 || true)"

# 2. Schedule setParams(feeBps: 10 -> 15) through the timelock.
CALLDATA=$(cast calldata "setParams((uint16,uint16,uint16,uint256))" "(8000,1000,15,10000000000)")
send "schedule setParams(feeBps=15)" "$TIMELOCK" \
  "schedule(address,uint256,bytes,bytes32,bytes32,uint256)" \
  "$DEMO_CIRCLE" 0 "$CALLDATA" "$ZERO32" "$SALT" "$DELAY"

# 3. Wait past minDelay, then execute.
WAIT=$((DELAY + 5))
echo "waiting ${WAIT}s for timelock delay..."
sleep "$WAIT"

send "execute setParams(feeBps=15)" "$TIMELOCK" \
  "execute(address,uint256,bytes,bytes32,bytes32)" \
  "$DEMO_CIRCLE" 0 "$CALLDATA" "$ZERO32" "$SALT"

echo "currentEpoch:  $(cast call --rpc-url "$RPC" "$DEMO_CIRCLE" "currentEpoch()(uint64)")"
echo "after params (same epoch): $(cast call --rpc-url "$RPC" "$DEMO_CIRCLE" "params()((uint16,uint16,uint16,uint256))")"
echo "pendingParams: $(cast call --rpc-url "$RPC" "$DEMO_CIRCLE" "pendingParams()((uint16,uint16,uint16,uint256),uint64)")"
echo "done"
