#!/usr/bin/env bash
# Testnet demo of the fungible-token escrow: the seller locks an ERC-20 for a buyer, the buyer signs a voucher for the price,
# pays it in cash in the Payment phase, and the escrow releases the tokens. Keys are read from the workspace .secrets
# directory (never printed). Run from packages/contracts with Foundry on PATH; takes about 10 minutes.
# Seller = the `test` identity of hedera-testnet.json (already a member); buyer = erc20-demo-buyer.json (a fresh key).
set -euo pipefail
cd "$(dirname "$0")/.."
RPC=https://testnet.hashio.io/api
SECDIR=${X407_SECRETS:-../../../../.secrets}
D=deployments/hedera-testnet.json
j() { node -e "const s=require('./$SECDIR/hedera-testnet.json'),b=require('./$SECDIR/erc20-demo-buyer.json'),d=require('./$D');console.log($1)"; }
CIRCLE=$(j "d.contracts.X407Circle.address"); USD=$(j "d.contracts.MockUSD.address")
ESC=$(j "d.contracts.AssetEscrow.address"); TOK=$(j "d.contracts.MockAssetToken.address")
PK_S=0x$(j "s.test.privateKey"); S=$(j "'0x'+s.test.evmAddress")
PK_B=$(j "b.privateKey"); B=$(j "b.address")
U=1000000; AMOUNT=300000000000000000000; PRICE=$((5*U)); STAKE=$((100*U))
call() { cast call --rpc-url $RPC "$@"; }
now() { date +%s; }
send() { # label, private key, to, sig, args...  (estimates gas first, then sends and prints the receipt status)
  local label=$1 pk=$2; shift 2
  local gas; gas=$(cast estimate --rpc-url $RPC --from "$(cast wallet address --private-key $pk)" "$@" 2>&1 | tail -1)
  local out; out=$(cast send --legacy --rpc-url $RPC --private-key $pk "$@" --json)
  echo "$label | est.gas $gas | $(echo "$out" | node -e 'const j=JSON.parse(require("fs").readFileSync(0));console.log("status",j.status==="0x1"?"success":"FAILED",j.transactionHash,"gasUsed",parseInt(j.gasUsed,16))')"
}
GEN=$(call $CIRCLE "genesis()(uint64)" | awk '{print $1}'); EL=$(call $CIRCLE "epochLength()(uint64)" | awk '{print $1}')
CW=$(call $CIRCLE "clearingWindow()(uint64)" | awk '{print $1}')
echo "circle $CIRCLE escrow $ESC token $TOK seller $S buyer $B"

# 1. buyer setup: gas from the seller, mUSD from the faucet, approve, join
if [ "$(call $CIRCLE 'statusOf(address)(uint8)' $B | awk '{print $1}')" = "0" ]; then
  send "seller sends 3 HBAR to buyer" $PK_S $B --value 3ether
  send "buyer mUSD faucet" $PK_B $USD "faucet(address,uint256)" $B $((200*U))
  send "buyer approves circle" $PK_B $USD "approve(address,uint256)" $CIRCLE $((1000*U))
  send "buyer joins circle (stake 100 mUSD)" $PK_B $CIRCLE "join(uint256)" $STAKE
fi
# 2. seller setup: mint the demo token, approve the escrow
send "seller mints 1000 demo tokens" $PK_S $TOK "mint(address,uint256)" $S 1000000000000000000000
send "seller approves escrow" $PK_S $TOK "approve(address,uint256)" $ESC $AMOUNT
send "buyer approves circle for payment" $PK_B $USD "approve(address,uint256)" $CIRCLE $((1000*U))

# 3. lock and voucher must happen early in a fresh Open epoch: wait for the next one if less than 150 s are left
EP=$(call $CIRCLE "currentEpoch()(uint64)" | awk '{print $1}'); START=$((GEN + (EP-1)*EL))
if [ $((START + EL - $(now))) -lt 150 ]; then W=$((START + EL - $(now) + 2)); echo "waiting ${W}s for the next epoch"; sleep $W; EP=$((EP+1)); START=$((GEN + (EP-1)*EL)); fi
echo "epoch $EP, phase $(call $CIRCLE 'phaseOf(uint64)(uint8)' $EP | awk '{print $1}') (1 = Open)"
send "seller locks 300 tokens for buyer at 5 mUSD" $PK_S $ESC "lockAsset(address,address,uint8,uint256,uint256,uint256,uint64)" $B $TOK 2 0 $AMOUNT $PRICE $EP
echo "deal 1 status: $(call $ESC 'isPaid(uint256)(bool)' $(call $ESC 'dealCount()(uint256)' | awk '{print $1}')) (paid?) ; escrow holds $(call $TOK 'balanceOf(address)(uint256)' $ESC | awk '{print $1}') tokens"
cat > /tmp/x407-erc20-voucher.json <<JSON
{"types":{"EIP712Domain":[{"name":"name","type":"string"},{"name":"version","type":"string"},{"name":"chainId","type":"uint256"},{"name":"verifyingContract","type":"address"}],
"Voucher":[{"name":"epoch","type":"uint64"},{"name":"debtor","type":"address"},{"name":"creditor","type":"address"},{"name":"cumulative","type":"uint256"},{"name":"nonce","type":"uint64"}]},
"primaryType":"Voucher","domain":{"name":"X407","version":"1","chainId":296,"verifyingContract":"$CIRCLE"},
"message":{"epoch":$EP,"debtor":"$B","creditor":"$S","cumulative":$PRICE,"nonce":1}}
JSON
SIG=$(cast wallet sign --private-key $PK_B --data --from-file /tmp/x407-erc20-voucher.json); rm -f /tmp/x407-erc20-voucher.json
send "voucher buyer->seller 5 mUSD registered" $PK_S $CIRCLE "registerVoucher((uint64,address,address,uint256,uint64),bytes)" "($EP,$B,$S,$PRICE,1)" $SIG
echo "completeEscrow before payment must fail: $(cast call --rpc-url $RPC $ESC 'completeEscrow(uint256)' 1 --from $S 2>&1 | tail -1 | cut -c1-80)"

# 4. Payment phase: the buyer pays the remaining edge in cash, then anyone completes the escrow
T=$((START + EL + CW - $(now) + 3)); [ $T -gt 0 ] && echo "waiting ${T}s for the Payment phase" && sleep $T
send "buyer settles 5 mUSD to seller" $PK_B $CIRCLE "settle(uint64,address)" $EP $S
echo "isPaid(1): $(call $ESC 'isPaid(uint256)(bool)' 1)"
send "completeEscrow(1) by seller" $PK_S $ESC "completeEscrow(uint256)" 1
echo "buyer token balance: $(call $TOK 'balanceOf(address)(uint256)' $B | awk '{print $1}') ; escrow: $(call $TOK 'balanceOf(address)(uint256)' $ESC | awk '{print $1}')"
echo done
