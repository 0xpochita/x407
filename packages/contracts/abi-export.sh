#!/usr/bin/env bash
# Writes abi/<Contract>.json from the Foundry build output. Run after `forge build`.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p abi
node -e '
const fs=require("fs"),path=require("path");
const names=["X407Circle","MockUSD","AssetEscrow","X407Bundles","AccessGrantRegistry","MockAsset721","MockAsset1155","MockAssetToken"];
for(const n of names){
  const hit=fs.readdirSync("out").map(d=>path.join("out",d,n+".json")).find(f=>fs.existsSync(f));
  if(!hit) throw new Error("missing build output for "+n);
  fs.writeFileSync("abi/"+n+".json",JSON.stringify(JSON.parse(fs.readFileSync(hit)).abi,null,2)+"\n");
}'
ls abi
