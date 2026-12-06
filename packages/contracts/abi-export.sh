#!/usr/bin/env bash
# Writes abi/<Contract>.json from the Foundry build output. Run after `forge build`.
# abi/X407Circle.json (the live circle) is exported by `X407Circle` below; the circle with auto-settle (not deployed
# yet) is the separate contract X407CircleV2.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p abi
node -e '
const fs=require("fs"),path=require("path");
const find=(n)=>{const hit=fs.readdirSync("out").map(d=>path.join("out",d,n+".json")).find(f=>fs.existsSync(f));if(!hit)throw new Error("missing build output for "+n);return JSON.parse(fs.readFileSync(hit)).abi;};
const write=(file,abi)=>fs.writeFileSync("abi/"+file+".json",JSON.stringify(abi,null,2)+"\n");
for(const n of ["X407Circle","MockUSD","AssetEscrow","X407Bundles","AccessGrantRegistry","MockAsset721","MockAsset1155","MockAssetToken","MockOwnable","X407Deals","OwnershipEscrow","X407CircleV2"]) write(n,find(n));
'
ls abi
