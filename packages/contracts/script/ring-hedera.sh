#!/usr/bin/env bash
# Testnet ring: A owes B 100, B owes C 90, C owes A 80 (mUSD). Join, vouchers, cycle clearing, settlement of the remainder.
# Keys come from <workspace>/.secrets (never printed). Run from packages/contracts with Foundry on PATH. Takes ~11 minutes.
set -euo pipefail
cd "$(dirname "$0")/.."
RPC=https://testnet.hashio.io/api
SEC=../../../.secrets/hedera-testnet.json
D=deployments/hedera-testnet.json
j() { node -e "const s=require('./$SEC'),d=require('./$D');console.log($1)"; }
CIRCLE=$(j "d.contracts.X407Circle"); USD=$(j "d.contracts.MockUSD")
PK_A=0x$(j "s.borrower.privateKey"); A=$(j "'0x'+s.borrower.evmAddress")
PK_B=0x$(j "s.provider.privateKey"); B=$(j "'0x'+s.provider.evmAddress")
PK_C=0x$(j "s.x407.privateKey");     C=$(j "'0x'+s.x407.evmAddress")
U=1000000
send() { cast send --legacy --rpc-url $RPC "$@" 2>&1 | grep -E "^transactionHash|^status" | tr '\n' ' ' | sed 's/  */ /g'; echo; }
call() { cast call --rpc-url $RPC "$@"; }
now() { date +%s; }
GEN=$(call $CIRCLE "genesis()(uint64)" | awk '{print $1}'); EL=$(call $CIRCLE "epochLength()(uint64)" | awk '{print $1}')
CW=$(call $CIRCLE "clearingWindow()(uint64)" | awk '{print $1}'); PW=$(call $CIRCLE "paymentWindow()(uint64)" | awk '{print $1}')
echo "circle $CIRCLE token $USD genesis $GEN"
for who in A B C; do
  pk=PK_$who; a=${!who}
  echo "$who join"; send --private-key ${!pk} $USD "faucet(address,uint256)" $a $((1000*U))
  send --private-key ${!pk} $USD "approve(address,uint256)" $CIRCLE $((1000*U*100))
  send --private-key ${!pk} $CIRCLE "join(uint256)" $((500*U))
done
# vouchers must be signed for a fresh Open epoch: wait for the next one if less than 90 s are left
EP=$(call $CIRCLE "currentEpoch()(uint64)" | awk '{print $1}'); START=$((GEN + (EP-1)*EL))
if [ $((START + EL - $(now))) -lt 90 ]; then W=$((START + EL - $(now) + 2)); echo "waiting ${W}s for the next epoch"; sleep $W; EP=$((EP+1)); START=$((GEN + (EP-1)*EL)); fi
echo "epoch $EP"
voucher() { # key debtor creditor cumulative
  cat > /tmp/x407-voucher.json <<JSON
{"types":{"EIP712Domain":[{"name":"name","type":"string"},{"name":"version","type":"string"},{"name":"chainId","type":"uint256"},{"name":"verifyingContract","type":"address"}],
"Voucher":[{"name":"epoch","type":"uint64"},{"name":"debtor","type":"address"},{"name":"creditor","type":"address"},{"name":"cumulative","type":"uint256"},{"name":"nonce","type":"uint64"}]},
"primaryType":"Voucher","domain":{"name":"X407","version":"1","chainId":296,"verifyingContract":"$CIRCLE"},
"message":{"epoch":$EP,"debtor":"$2","creditor":"$3","cumulative":$4,"nonce":1}}
JSON
  SIG=$(cast wallet sign --private-key $1 --data --from-file /tmp/x407-voucher.json); rm -f /tmp/x407-voucher.json
  send --private-key $PK_A $CIRCLE "registerVoucher((uint64,address,address,uint256,uint64),bytes)" "($EP,$2,$3,$4,1)" $SIG
}
echo "A->B 100"; voucher $PK_A $A $B $((100*U))
echo "B->C 90";  voucher $PK_B $B $C $((90*U))
echo "C->A 80";  voucher $PK_C $C $A $((80*U))
echo "remaining A->B: $(call $CIRCLE 'remaining(uint64,address,address)(uint256)' $EP $A $B)"
T=$((START + EL - $(now) + 3)); [ $T -gt 0 ] && echo "waiting ${T}s for the Clearing phase" && sleep $T
echo "clearCycle (solver = x407)"; send --private-key $PK_C $CIRCLE "clearCycle(uint64,address[])" $EP "[$A,$B,$C]"
echo "remaining after clearing: A->B $(call $CIRCLE 'remaining(uint64,address,address)(uint256)' $EP $A $B) B->C $(call $CIRCLE 'remaining(uint64,address,address)(uint256)' $EP $B $C) C->A $(call $CIRCLE 'remaining(uint64,address,address)(uint256)' $EP $C $A)"
T=$((START + EL + CW - $(now) + 3)); [ $T -gt 0 ] && echo "waiting ${T}s for the Payment phase" && sleep $T
echo "A pays B"; send --private-key $PK_A $CIRCLE "settle(uint64,address)" $EP $B
echo "B pays C"; send --private-key $PK_B $CIRCLE "settle(uint64,address)" $EP $C
echo "exposure A/B/C: $(call $CIRCLE 'exposure(address)(uint256)' $A) $(call $CIRCLE 'exposure(address)(uint256)' $B) $(call $CIRCLE 'exposure(address)(uint256)' $C)"
echo "done"
