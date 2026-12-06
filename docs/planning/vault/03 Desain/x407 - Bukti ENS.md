---
aliases:
  - "Bukti ENS x407"
tags:
  - "x407"
  - "ens"
  - "bukti"
created: "2026-12-05"
updated: "2026-12-05"
---

# x407 — Bukti On-Chain ENSv2 Sepolia & ERC-8004

Kumpulan bukti terverifikasi di **Sepolia (ENSv2)** dan **Hedera Testnet (chain 296, ERC-8004)** untuk `README.md`, `SUBMISSION.md`, dan video demo. Tidak memuat rahasia apa pun.

## 1. Alamat & Kontrak Utama

| Komponen | Alamat / ID | Explorer |
|---|---|---|
| Owner ENSv2 (`X407_OWNER_ADDRESS`) | `0x2f2BeD4265E3b204781bF6d2c2DEE6FEe9E71708` | [Etherscan](https://sepolia.etherscan.io/address/0x2f2BeD4265E3b204781bF6d2c2DEE6FEe9E71708) |
| Agent ENSv2 (`X407_AGENT_ADDRESS`) | `0x59A56EbEF11F6Cbf16Ac104e059d9fCBb479D282` | [Etherscan](https://sepolia.etherscan.io/address/0x59A56EbEF11F6Cbf16Ac104e059d9fCBb479D282) |
| `OwnerResolver` (`x407.eth`, `agent.credit.x407.eth`) | `0x93CfF127750bE04c142E9e01CfD3364617Da0829` | [Etherscan](https://sepolia.etherscan.io/address/0x93CfF127750bE04c142E9e01CfD3364617Da0829) |
| `CreditResolver` (khusus subtree `credit.x407.eth`, `FROM_BLOCK=12276727`) | `0x913b234d4D091281f575EaA2114be08C57d8648b` | [Etherscan](https://sepolia.etherscan.io/address/0x913b234d4D091281f575EaA2114be08C57d8648b) |
| Subregistry `credit.x407.eth` | `0x8119466af61d09F50CE8A52d28CD4b2e6c157f8e` | [Etherscan](https://sepolia.etherscan.io/address/0x8119466af61d09F50CE8A52d28CD4b2e6c157f8e) |
| Akun Hedera x407 + EVM alias | `0.0.11747695` (`0x61799a8D2B25AEfb393dc149E71fE5bC794dEeDb`) | [HashScan](https://hashscan.io/testnet/account/0.0.11747695) |
| ERC-8004 `IdentityRegistry` (Hedera 296) | `0x8004A818BFB912233c491871b3d84c89A494BD9e` · **`agentId = 353`** | [HashScan](https://hashscan.io/testnet/address/0x8004A818BFB912233c491871b3d84c89A494BD9e) |

## 2. Halaman ENS App Sepolia (Resolve Live)

| Nama ENS | Peran | Link ENS App |
|---|---|---|
| `credit.x407.eth` | Parent biro kredit (pakai `CreditResolver`) | https://sepolia.app.ens.domains/credit.x407.eth |
| `agent.credit.x407.eth` | Profil agent x407 (ENSIP-25/26/28/31 + `hedera.account`) | https://sepolia.app.ens.domains/agent.credit.x407.eth |
| `nimbus.credit.x407.eth` | Subname marketplace (`0.0.11747707`, offer `hts-nft`, want `service`) | https://sepolia.app.ens.domains/nimbus.credit.x407.eth |
| `forge.credit.x407.eth` | Subname marketplace (`0.0.11747708`, offer `service`, want `hts-nft`) | https://sepolia.app.ens.domains/forge.credit.x407.eth |

## 3. Transaksi Registrasi Hirarki & Identitas x407

| Langkah | Jaringan | Tx Hash / Link |
|---|---|---|
| Deploy `CreditResolver` (`salt v1`, blok `12276727`) | Sepolia | [`0x879bb2d4...`](https://sepolia.etherscan.io/tx/0x879bb2d4ad4ad391b3fbb415e583bcec9026cee099d507da03dadbc2cb12dd0d) |
| Registrasi `x407.eth` (reveal, blok `12276736`) | Sepolia | [`0xc6df1f71...`](https://sepolia.etherscan.io/tx/0xc6df1f714a638f612f8eca4a27cd34262a6bda574c7370864b4716b0fa510c50) |
| Buat `credit.x407.eth` → `CreditResolver` (blok `12276739`) | Sepolia | [`0xc79feb3e...`](https://sepolia.etherscan.io/tx/0xc79feb3e66ecfff5e136785b25752fb0257c757831d3fadcd39a1285432d32b8) |
| Buat `agent.credit.x407.eth` → `OwnerResolver` (blok `12276742`) | Sepolia | [`0xf0c7feb5...`](https://sepolia.etherscan.io/tx/0xf0c7feb5141daeea634f84692da629eabaf800de62ccc4df6b986f735c6f59ab) |
| ENSIP-26 (`agent-context`, `agent-endpoint[web]=https://x407.app`, blok `12276746`) | Sepolia | [`0x8aeb8c50...`](https://sepolia.etherscan.io/tx/0x8aeb8c50c6e23d37b94ed760192e3c4e175d382347fd6b4d3deceecddd6aa2c5) |
| ERC-8004 `register()` → `agentId = 353` | Hedera 296 | [`0xac9d503a...`](https://hashscan.io/testnet/transaction/0xac9d503a54c68645ebbfdc503af8743ea05a99c76fdc49a15e60745d16ab342d) |
| ERC-8004 `setAgentURI(353, data:application/json;base64,...)` | Hedera 296 | [`0xee537026...`](https://hashscan.io/testnet/transaction/0xee537026d57032fa24a78f551a5fae0395b2a39311d6ff6d0e63bb97d7acaa3d) |
| ENSIP-25 `agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][353]=1` + `hedera.account=0.0.11747695` (blok `12276778`) | Sepolia | [`0x51c18a85...`](https://sepolia.etherscan.io/tx/0x51c18a85f416a6fa20ed872135750e4be7d7f28738860e9835dfae622c2156d6) |
| ENSIP-31 `payment-preference = 0x0001000002012800` (blok `12276802`) | Sepolia | [`0xfa3aad6f...`](https://sepolia.etherscan.io/tx/0xfa3aad6ff44f1c3952d43da2a1e1c42d56bd89ec0f8cdc0d331d9e89de75d508) |
| ENSIP-28 `accounts[296]` + `accounts[296][0x61799a8d2b25aefb393dc149e71fe5bc794deedb]` (consent EIP-712 terverifikasi `ecrecover`) | Sepolia | [`0xc13211d0...`](https://sepolia.etherscan.io/tx/0xc13211d0168d2b6ee076a8882e9cacfe9125e6a0aa150ef365f1ab2989dfcb90) |
| Update endpoint produksi ENSIP-26 (`agent-endpoint[web]=https://x407-live.vercel.app`, `agent-endpoint[mcp]=https://x407-live.vercel.app/api/mcp`) | Sepolia | [`0x9399c9c6...`](https://sepolia.etherscan.io/tx/0x9399c9c62a21e2814a56cddde7abc62f63c264ee7019eb704cc9bc4accc8686b) |

> Terverifikasi live: `POST https://x407-live.vercel.app/api/mcp` (`check_credit` & `find_offers`) dan `GET https://x407-live.vercel.app/api/market/matches` (`source: "live"`) aktif dan terbaca via `getAgentIdentity("agent.credit.x407.eth")`.

## 4. Bukti Enhanced Access Control (EAC) — A5

Agent (`0x59A56EbEF11F6Cbf16Ac104e059d9fCBb479D282`) diberi izin `ROLE_SET_TEXT` (`1 << 4 = 16`) lewat `grantSetterRoles` di `CreditResolver` (`0x913b234d4D091281f575EaA2114be08C57d8648b`) **hanya** pada 3 key kredit:

| Key | Tx Hash `grantSetterRoles` | Blok |
|---|---|---|
| `credit.limit` | [`0x617e4169...`](https://sepolia.etherscan.io/tx/0x617e416926e1684bb977a65cdd85d8fc665d7b73e4b016ca6da18676f174a357) | `12276743` |
| `credit.score` | [`0x86173dc7...`](https://sepolia.etherscan.io/tx/0x86173dc7f3f5d24b02846492f941ad59ed6e1498009fcc5a3f08e0d9febd6624) | `12276744` |
| `credit.status` | [`0xb9783ea7...`](https://sepolia.etherscan.io/tx/0xb9783ea75b08280b035b22888e6db93efe6b4807f9949ba68eb82abc87640ecf) | `12276745` |

Hasil uji `bun scripts/ens/demo-eac.ts` terhadap `CreditResolver` Sepolia:

```text
hasRoles(ROLE_SET_TEXT, "credit.limit") = true
hasRoles(ROLE_SET_TEXT, "credit.score") = true
hasRoles(ROLE_SET_TEXT, "credit.status") = true
hasRoles(ROLE_SET_TEXT, "hedera.account") = false
hasRoles(ROLE_SET_TEXT, "agent-context") = false
Simulated unauthorized write reverted with: ContractFunctionExecutionError: The contract function "setText" reverted.
Error: EACUnauthorizedAccountRoles(uint256 resource, uint256 roleBitmap, address account)
                                  (508267357745769313465470919932065328441032203707387694649948837961335691000, 16, 0x59A56EbEF11F6Cbf16Ac104e059d9fCBb479D282)
```

## 5. Subname Marketplace & E2E Sepolia

| Subname | Peran | Tx Subregistry / Credit / Listing (Sepolia) |
|---|---|---|
| `nimbus.credit.x407.eth` | Marketplace (`0.0.11747707`, `offer` NFT ↔ `want` inference) | [`0xbcaeca1d...`](https://sepolia.etherscan.io/tx/0xbcaeca1ded9db6b87d46a38e902db0144aa79016afb61f92d32c13d69e390922), [`0x812a12ff...`](https://sepolia.etherscan.io/tx/0x812a12ff38fac270211b9c1c16d4a76d4e364a3458ad8e0cb6bd5c9440d042ec), [`0xdf1a7181...`](https://sepolia.etherscan.io/tx/0xdf1a7181f7190b195b82abc9c4bb1ba2da2c376d197cb27f756fd2bf1b56a31c) |
| `forge.credit.x407.eth` | Marketplace (`0.0.11747708`, `offer` inference ↔ `want` NFT) | [`0xcbda2f04...`](https://sepolia.etherscan.io/tx/0xcbda2f041df0f368816f549ad3bc246a944f610a8d6677a7abbb6b0c3e3961cb), [`0x5208416d...`](https://sepolia.etherscan.io/tx/0x5208416d1ad7548458fca8dc53df5855e5ea5e352daaaa470cfa4e0a51b42878), [`0xd2cf688d...`](https://sepolia.etherscan.io/tx/0xd2cf688df9e89497947b99deda2d4326d86457a6612bbfc05cc52cf09ab57039) |
| `borrower.credit.x407.eth` | E2E kredit (limit `3 → 3.3`, score `50 → 55`) | [`0x97fcb40c...`](https://sepolia.etherscan.io/tx/0x97fcb40c286bb86e3a8f982918b617941699bf85e0cae4bb9640b882dde365c4), [`0xdca59db5...`](https://sepolia.etherscan.io/tx/0xdca59db56227ce18d23c55d78864e3d12c3c9ed593e5dd4a85f89d5def19cc00) |
| `test.credit.x407.eth` | E2E default + `prune` (`linkToRecord(..., 0n)`) | [`0xc77e99e3...`](https://sepolia.etherscan.io/tx/0xc77e99e34797714aae1e51f825e319cea3975191b1b97fe8bb921f703718c355), [`0xf3b59817...`](https://sepolia.etherscan.io/tx/0xf3b59817c578632191715d5b7534662e98931dcd115ab1c7c5d29009f2d5bc66) |

---

Back to [[x407 Hub]]
