# 04 - Riset ENS untuk hadiah "Best Integration of AI Agents with ENSv2" (x407)

Waktu riset (`date -u`): Thu Dec  3 06:23:15 UTC 2026
Mode: read-only (hanya baca halaman web; tidak ada login, form, transaksi, atau unduhan).

Catatan metode: semua halaman dibaca lewat WebFetch (ringkasan oleh model kecil, bukan raw page) dan WebSearch. Kutipan kode di bawah berasal dari ringkasan itu; sebelum dipakai di repo, cocokkan dengan halaman aslinya. Setiap fakta diberi URL sumber. Hal yang tidak bisa dibuktikan ditaruh di bagian "Belum terverifikasi" di akhir.

---

## 0. Ringkasan untuk keputusan desain (urut penting)

1. ENSv2 sudah LIVE di Ethereum mainnet sejak 2026-10-27 dan juga jalan di Sepolia (beta publik sejak 2026-08-12). Daftar kontrak resmi ada di halaman Deployments. Sumber: https://ens.domains/blog/post/ensv2-live-on-mainnet ; https://ens.domains/blog/post/ensv2-beta-public-testing ; https://docs.ens.domains/learn/deployments
2. Izin edit record di ENSv2 diatur oleh Enhanced Access Control (EAC) pada Permissioned Resolver: bisa dibatasi ke satu text key (mis. `x407.credit-limit`) dengan `grantSetterRoles`. TETAPI izin itu berlaku per instance resolver, BUKAN per nama. Siapa pun yang diberi hak itu bisa menulis key tersebut di semua nama yang dilayani resolver itu. Sumber: https://docs.ens.domains/ensv2/permissioned-resolver
3. Implikasi untuk "revoke saat default": kalau semua member circle memakai satu resolver, revoke hak clearing agent berarti revoke untuk semua member. Untuk revoke per member, tiap member perlu resolver instance sendiri (deploy murah via VerifiableFactory) atau kita menulis `status=defaulted` dan `limit=0` (ini inferensi saya, bukan klaim dokumentasi). Detail di bagian 2.5.
4. NameStone dilaporkan berhenti beroperasi pada 2026-08-03 (menurut situs namestone.com sendiri). Jangan jadikan dependensi. Sumber: https://namestone.com
5. Hedera: SLIP-44 coin type 3030; EVM chain id 295 (mainnet) / 296 (testnet) => ENSIP-11 coin type 2147483943 / 2147483944. Sumber di bagian 4.5.
6. Halaman hadiah ETHGlobal "Agentic Markets" tidak bisa dibaca (HTTP 403); snapshot pencarian menyebut ENS $5,000 dengan "Prize details coming soon". Syarat "registered" resmi belum terbaca. Sumber: https://ethglobal.com/events/agenticmarkets/prizes/ (lihat hasil WebSearch; fetch langsung 403).

---

## 1. Status ENSv2 sekarang

### 1.1 Mainnet vs Sepolia
- Mainnet: "Today, ENSv2 is live on Ethereum mainnet", 27 Oktober 2026. App dan Explorer baru, registry hierarkis, izin lebih granular, record sharing via linking. Nama v1 lama tetap jalan; upgrade lewat ENS App. Sumber: https://ens.domains/blog/post/ensv2-live-on-mainnet
- Sepolia: ENS App dan Explorer masuk public Beta 2026-08-12 bersama registry ENSv2 baru di Ethereum Sepolia. Sumber: https://ens.domains/blog/post/ensv2-beta-public-testing
- Halaman Deployments menyatakan kontrak ENSv1 di Sepolia masih ada tapi "no longer in use"; Universal Resolver dan app Sepolia memakai deployment ENSv2. Sumber: https://docs.ens.domains/learn/deployments
- Catatan inkonsistensi: halaman Deployments juga berkata "until the launch completes, resolution and registrations on Mainnet continue through the ENSv1 contracts". Itu kemungkinan teks lama sebelum 27 Okt; blog peluncuran lebih baru. Sumber kedua: https://discuss.ens.domains/t/executable-activate-ensv2/22483 (forum, hasil pencarian: kontrak ENSv2 sudah dideploy awal Oktober, lalu diaktifkan).
- ENS Labs membatalkan Namechain L2 dan memindahkan ENSv2 sepenuhnya ke Ethereum mainnet (Februari 2026). Sumber: https://www.theblock.co/post/388932/ens-labs-scraps-namechain-l2-shifts-ensv2-fully-ethereum-mainnet
- Versi minimum library untuk ENSv2: viem 2.35.0, ENSjs 4.2.3 (read) / 5.2.5+ (write stabil). Sumber: https://docs.ens.domains/web/ensv2-readiness

### 1.2 Alamat kontrak (dari halaman Deployments; JANGAN hard-code, baca ulang tiap sesi)
Sumber semua baris: https://docs.ens.domains/learn/deployments

Sepolia (ENSv2):
| Kontrak | Alamat |
|---|---|
| RootRegistry | 0xb458d6a3a77919449d03e7a6903c26827c1ec43f |
| ETHRegistry | 0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4 |
| ETHRegistrar | 0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3 |
| VerifiableFactory | 0xda70306c98e97ece36f997a21368e53298572991 |
| PermissionedResolverImpl | 0x115eb53f0c60696633855f90b138178fb40b2b2c |
| UserRegistryImpl | 0x9bd8a88719068d09ecee662f36c0e3856708366a |
| UniversalResolverV2 | 0x24e1d8e068620b647ca097f961a61055f4f42d72 |
| UpgradableUniversalResolverProxy | 0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe (sama di mainnet dan Sepolia) |
| MockUSDC | 0x240b0316df57887dbbe58b586508b19e633a14aa |
| MockDAI | 0xf6fac8a58a0be13b9197f27c41b73162fe32572b |

Mainnet (ENSv2):
| Kontrak | Alamat |
|---|---|
| RootRegistry | 0x2553c09be6447beffdb86fa622ad41fb8f77a91e |
| ETHRegistry | 0xf60aba43e1f7f3dab1186ff03b561401c9df85e2 |
| ETHRegistrar | 0xd6d8369e55c94ae8afa714e6cf7ab5be54d5cc81 |
| VerifiableFactory | 0x77510ba162dfea3d8989e3f0928a691b345730d2 |
| PermissionedResolverImpl | 0x565b0f456a04ac9b48758190e90030623cff57c5 |
| UserRegistryImpl | 0xfaa23592aca10a6d8875b18ea86954e8eb6d8d72 |
| UniversalResolverV2 | 0x06fdd07f007adac667177b46ab2eb9a75132cfd5 |

Peringatan resmi: jangan hard-code alamat Universal Resolver atau resolver; alamat implementasi bisa digantikan, dan resolver per nama harus dicari saat tulis tanpa cache. Sumber: https://docs.ens.domains/ensv2/tutorial-app-developers ; https://docs.ens.domains/web/ensv2-readiness. Ini juga selaras dengan syarat "no hard-coded values".

### 1.3 Cara daftar nama di Sepolia (app, biaya, faucet)
- App/Explorer Sepolia: `sepolia.app.ens.domains` dan `sepolia.explorer.ens.domains`. Sumber: https://support.ens.domains/en/articles/8874786-official-ens-websites-apps-and-tools (hanya via cuplikan pencarian; halaman itu sendiri tidak menyebut Sepolia saat saya fetch) dan https://ens.domains/blog/post/ensv2-beta-public-testing (blog beta menyebut `manager.ens.dev`, `explorer.ens.dev`, dan `sepolia.app.ens.domains` untuk alur upgrade). URL final pasca-launch: belum pasti.
- App bisa register, renew, atur record, set primary name; Explorer bisa register, renew, kelola resolver dan subnames. Sumber: https://ens.domains/blog/post/ensv2-beta-public-testing
- Biaya bukan ETH: dibayar dengan stablecoin (USDC dan DAI). Di Sepolia diterima `MockUSDC` (fungsi `mint(address,uint256)` tanpa access control), USDC resmi testnet, dan test DAI. Perlu Sepolia ETH untuk gas dari "any public faucet" (dokumen tidak menyebut faucet tertentu). Sumber: https://docs.ens.domains/ensv2/tutorial-app-developers ; https://docs.ens.domains/web/ensv2-readiness ; https://ens.domains/blog/post/ensv2-beta-public-testing
- Alur registrasi (commit-reveal tetap ada): `isAvailable(label)` -> `getRegisterPrice(label, duration, paymentToken)` -> approve token -> `makeCommitment(...)` + `commit(commitment)` -> tunggu `MIN_COMMITMENT_AGE` (60 detik) -> `register(label, owner, secret, subregistry, resolver, duration, paymentToken, referrer)`. Sumber: https://docs.ens.domains/ensv2/eth-registrar
- Harga dasar per tahun di halaman itu: 3 karakter $640, 4 karakter $160, 5+ karakter $8. Halaman itu menyebut alamat USDC/DAI mainnet; apakah harga Sepolia sama: belum terverifikasi. Sumber: https://docs.ens.domains/ensv2/eth-registrar
- Registrasi nama dan pengaturan record adalah dua langkah terpisah; nama tanpa address record me-resolve ke `null`. Sumber: https://docs.ens.domains/ensv2/tutorial-app-developers
- Eligible upgrade di beta Sepolia: hanya nama .eth ENSv1 yang diregistrasi setelah kontrak Beta dideploy. Nama dari fase Alpha tidak ada di registry Beta. Sumber: https://ens.domains/blog/post/ensv2-beta-public-testing. Jadi untuk hackathon: daftar nama BARU langsung di v2.

### 1.4 Model registry-per-name
- Tiap nama punya optional resolver dan/atau subregistry; nama = satu label di dalam satu registry; nama penuh dirakit dengan jalan naik hierarki. Interface `IRegistry`: `getSubregistry(label)`, `getResolver(label)`, `getParent()`. Sumber: https://docs.ens.domains/ensv2/registry-hierarchy
- Tidak semua nama harus punya registry; hanya jika punya subnames. Sumber: https://docs.ens.domains/ensv2/registry-hierarchy (blog arsitektur menyebut "every ENS name has its own registry", jadi frasa itu perlu dibaca sebagai "bisa punya"). Sumber blog: https://ens.domains/blog/post/ensv2-architecture
- Resolusi: Universal Resolver mulai dari root, turun satu label, mengingat resolver non-nol terdalam; nama tanpa resolver diwarisi dari ancestor terdekat. Sumber: https://docs.ens.domains/ensv2/universal-resolver-v2 ; https://docs.ens.domains/ensv2/tutorial-app-developers
- Mengganti subregistry satu nama = mengganti seluruh subtree; satu subregistry bisa dipakai banyak nama (aliasing). Sumber: https://docs.ens.domains/ensv2/registry-hierarchy
- Jika parent kedaluwarsa, subtree-nya tidak bisa diakses. Sumber: https://ens.domains/blog/post/ensv2-architecture
- Token nama = ERC-1155 singleton (satu owner per token). Token ID berubah saat roles berubah, jadi cache pakai labelhash, bukan token ID. Sumber: https://docs.ens.domains/ensv2/erc1155-singleton ; https://docs.ens.domains/ensv2/tutorial-app-developers

### 1.5 Beda dari v1 yang penting
Sumber: https://docs.ens.domains/ensv2/overview (kecuali dinyatakan lain)
- NameWrapper diganti Enhanced Access Control (role-based); fuses diganti roles. Fuse v1 sekali bakar; role v2 bisa dicabut selama admin role dipegang. Sumber: https://docs.ens.domains/ensv2/enhanced-access-control
- Grace period 90 hari -> 28 hari.
- Tiap akun punya Permissioned Resolver proxy sendiri, bukan satu Public Resolver bersama.
- Setter Permissioned Resolver memakai DNS-encoded name, bukan namehash (Public Resolver v1 masih namehash). Sumber: https://docs.ens.domains/web/ensv2-readiness
- Biaya registrasi/renew dalam stablecoin, bukan ETH. Sumber: https://docs.ens.domains/web/ensv2-readiness
- Migrasi v1 -> v2: nama v1 otomatis direservasi di registry v2, owner memindahkan token ke migration controller. Subname v1 non-emancipated tidak bisa dimigrasi lewat controller; harus diregistrasi ulang di v2. Sumber: https://docs.ens.domains/ensv2/migration

---

## 2. Enhanced Access Control (EAC): delegasi hak edit record

### 2.1 Konsep (sumber: https://docs.ens.domains/ensv2/enhanced-access-control)
- Resource = objek yang dikontrol (`uint256`). Registry menurunkan resource dari labelhash; resolver dari namehash + tipe record. `ROOT_RESOURCE` = `0x0` = kunci master (role yang diberikan di sana berlaku untuk semua resource).
- Role selalu terikat resource; saat cek role di sebuah nama, kontrak melihat resource nama itu DAN `ROOT_RESOURCE`.
- Tiap role punya admin role. Batas: 64 role per resource (32 regular + 32 admin), maksimum 15 pemegang per role per resource.
- Bitmap: role regular di 128 bit bawah, admin di 128 bit atas; satu nybble (4 bit) per role.
- Fungsi: `grantRoles(resource, roleBitmap, account)`, `revokeRoles(resource, roleBitmap, account)`, `grantRootRoles(roleBitmap, account)`, `revokeRootRoles(roleBitmap, account)`. Pemanggil harus pegang admin role untuk setiap role yang diberi/dicabut. `grantRoles/revokeRoles` revert kalau resource = `ROOT_RESOURCE`.
- View: `roles(resource, account)`, `roleCount(resource)`, `hasRoles(resource, roleBitmap, account)`, `hasRootRoles(...)`, `hasAssignees`, `getAssigneeCount`. Event: `EACRolesChanged(resource, account, oldRoleBitmap, newRoleBitmap)` (berguna untuk demo live).

### 2.2 Role di Permissioned Resolver (sumber: https://docs.ens.domains/ensv2/permissioned-resolver)
| Role | Nilai | Scope |
|---|---|---|
| `ROLE_SET_ADDRESS` | `1 << 0` | root atau coin type |
| `ROLE_SET_TEXT` | `1 << 4` | root atau text key |
| `ROLE_SET_CONTENTHASH` | `1 << 8` | root |
| `ROLE_SET_ABI` | `1 << 12` | root atau content type |
| `ROLE_SET_INTERFACE` | `1 << 16` | root atau interface ID |
| `ROLE_SET_NAME` | `1 << 20` | root |
| `ROLE_SET_DATA` | `1 << 24` | root atau data key |
| `ROLE_LINK` | `1 << 28` | root |
| `ROLE_CAN_NAME` | `1 << 120` | root |
| `ROLE_UPGRADE` | `1 << 124` | root |

Admin role = `role << 128`. Resource per record: text/data key = `keccak256(bytes(key))`; coin/content type = `keccak256(abi.encode(value))`; interface ID = `keccak256(abi.encodePacked(interfaceId))`. Resource hanya bergantung pada argumen setter, bukan nama.

### 2.3 Cara memberi hak edit hanya key tertentu + cabut (dari dokumentasi; cocokkan dengan halaman asli)
Grant satu text key ke sebuah alamat (contoh dokumen untuk key `avatar`; ganti dengan key kita):
```ts
const setter = encodeFunctionData({
  abi: permissionedResolverAbi,
  functionName: 'setText',
  args: ['0x', 'avatar', ''],   // hanya selector + key yang dipakai; name/value diabaikan
})
await wallet.writeContract({
  address: resolverAddress,
  abi: permissionedResolverAbi,
  functionName: 'grantSetterRoles',
  args: [setter, dappAddress],
})
```
Key lain revert dengan `EACUnauthorizedAccountRoles`. Untuk semua text key: `grantRootRoles(1n << 4n, address)`.

Cabut hak per key:
```ts
const ROLE_SET_TEXT = 1n << 4n
const resource = BigInt(keccak256(toHex('avatar')))
await wallet.writeContract({
  address: resolverAddress, abi: permissionedResolverAbi,
  functionName: 'revokeRoles', args: [resource, ROLE_SET_TEXT, dappAddress],
})
```
Cabut resolver-wide: `revokeRootRoles(ROLE_SET_TEXT, address)`. `grantRoles()` generik dinonaktifkan di resolver ini (revert `EACCannotGrantRoles`). Mengunci permanen suatu tipe record = cabut semua role dan admin-nya (tidak bisa dibalik).
Sumber kode: https://docs.ens.domains/ensv2/permissioned-resolver ; contoh agen (payment agent BTC-only, status-bot avatar-only) juga di https://ens.domains/blog/post/exploring-subnames-ensv2

Menulis record sebagai agent (viem): setter menerima nama DNS-encoded:
```ts
import { parseAbi, toHex } from 'viem'
import { normalize, packetToBytes } from 'viem/ens'
const abi = parseAbi(['function setText(bytes name, string key, string value)'])
const dnsName = toHex(packetToBytes(normalize('member1.circle.x407.eth')))
// wallet.writeContract({ address: <resolver live>, abi, functionName: 'setText', args: [dnsName, key, value] })
```
Sumber: https://docs.ens.domains/ensv2/tutorial-app-developers. Batch: `multicall`. Alamat resolver harus dicari live per nama.

### 2.4 Role di Permissioned Registry / UserRegistry (sumber: https://docs.ens.domains/ensv2/permissioned-registry)
`ROLE_REGISTRAR` (`1<<0`, root), `ROLE_REGISTER_RESERVED` (`1<<4`), `ROLE_SET_PARENT` (`1<<8`), `ROLE_UNREGISTER` (`1<<12`, root/nama), `ROLE_RENEW` (`1<<16`), `ROLE_SET_SUBREGISTRY` (`1<<20`), `ROLE_SET_RESOLVER` (`1<<24`), `ROLE_CAN_TRANSFER_ADMIN` (admin-only, `(1<<28)<<128`), `ROLE_SET_URI` (`1<<36`), `ROLE_UPGRADE` (`1<<124`). Admin role pada NAMA hanya bisa ditetapkan saat registrasi; boleh dicabut belakangan. `register(label, owner, registry, resolver, roleBitmap, expiry)`; `unregister(anyId)` butuh `ROLE_UNREGISTER`; `renew(anyId, newExpiry)`; `setSubregistry(anyId, registry)`.
Root role bisa membuat operator tetap bisa ganti resolver, ganti child registry, unregister, atau upgrade walau nama sudah jadi token ("Operator retained control"). Sumber: https://docs.ens.domains/ensv2/subnames

### 2.5 Implikasi ke rencana circle (INFERENSI saya dari fakta di atas; belum diuji on-chain)
- Opsi A (paling sederhana): satu Permissioned Resolver di `circle.x407.eth`; subname hanya sebagai resolver record (tanpa token, "Option 1" di https://docs.ens.domains/ensv2/subnames). Clearing agent diberi `grantSetterRoles` per key (`x407.credit-limit`, `x407.status`). Kekurangan: hak itu berlaku di SEMUA member; revoke = revoke clearing agent untuk semua. "Revoke on default" paling aman diwujudkan sebagai tulis `status=defaulted`/`limit=0` oleh clearing agent (tetap on-chain, terbaca live).
- Opsi B (revoke nyata per member): subname sebagai token di UserRegistry (Option 2), resolver instance per member (docs: "Group of names: Point those names at a separate resolver instance and grant the role there"). Clearing agent diberi setter role di resolver member itu; saat default, `revokeRoles(...)` pada resolver member tersebut. Operator circle mempertahankan root role registry (`ROLE_SET_RESOLVER`, `ROLE_UNREGISTER`) agar bisa menimpa owner atau unregister. Sumber pola: https://docs.ens.domains/ensv2/subnames (bagian "Delegating Record Updates", "Choosing an Approach").
- Belum diuji: apakah root-held admin role cukup bagi circle untuk mencabut role name-scoped milik member (halaman EAC: admin holder boleh revoke; `_getRevokableRoles` bisa membatasi di Permissioned Registry). Uji di Sepolia sebelum mengandalkan.
- Soal "manage an agent fleet as a subtree": ganti `setSubregistry` untuk memindahkan seluruh subtree sekaligus, dan satu subregistry bisa di-alias ke beberapa nama. Sumber: https://docs.ens.domains/ensv2/registry-hierarchy

---

## 3. Subname skala besar: ENSv2 vs offchain/L2

### 3.1 Opsi native ENSv2 (sumber utama: https://docs.ens.domains/ensv2/subnames ; https://ens.domains/blog/post/exploring-subnames-ensv2)
1. Resolver records: satu Permissioned Resolver di parent; setter menerima nama kedalaman berapa pun, jadi `alice.wallet.eth` ada begitu record ditulis. Tanpa token. Nama dengan record sendiri tidak fallback per-field ke default. `linkToRecord(name, 0)` memutus link; record bisa dibagi antar nama.
2. UserRegistry: tiap subname = token ERC-1155 dengan owner, expiry, roles, resolver sendiri. Langkah: deploy UserRegistry via VerifiableFactory (`deployProxy(implementation, salt, data)`; event `ProxyDeployed`), `setSubregistry(anyId, subregistry)` di registry parent, lalu `register(label, owner, registry, resolver, roleBitmap, expiry)`. Sumber: https://docs.ens.domains/ensv2/verifiable-factory ; https://docs.ens.domains/ensv2/tutorial-contract-developers
3. Reserved entries: owner `address(0)` + roleBitmap 0; untuk routing/holding label.
4. Registrar contract otomatis: beri `ROLE_REGISTRAR` (dan `ROLE_RENEW`) di `ROOT_RESOURCE` registry. Tutorial `SimpleSubnameRegistrar` (edukasi, belum diaudit). Sumber: https://docs.ens.domains/ensv2/tutorial-contract-developers
- Biaya: dokumen tidak memberi angka. Registrasi subname = gas saja kecuali registrar kita memungut fee; blog: kontrak bisa dideploy "cheaply, as often as needed" lewat Verifiable Factory. Sumber: https://ens.domains/blog/post/exploring-subnames-ensv2. Biaya gas Sepolia aktual: belum diukur.
- Enumerasi anak: tidak ada fungsi list; pakai event (`SubregistryUpdated`, `LabelRegistered`, `TokenResource`, `ProxyDeployed`, `Linked`). Sumber: https://docs.ens.domains/ensv2/indexing

### 3.2 Offchain / L2
- CCIP-Read: Universal Resolver mengarahkan klien ke gateway CCIP-Read untuk data offchain/L2; verifikasi dilakukan on-chain. Sumber: https://docs.ens.domains/ensv2/tutorial-app-developers ; https://docs.ens.domains/ensv2/universal-resolver-v2
- Offchain subnames hidup di database terpusat, tidak muncul sebagai NFT di wallet, tapi resolve data yang sama. Daftar penyedia di docs: Durin (L2), Namespace (offchain, `namespace.ninja`), contoh open-source `gskril/ens-offchain-registrar`. Sumber: https://docs.ens.domains/web/subdomains
- Durin: README menyebut registry factory di Arbitrum, Base, Celo, Linea, Optimism, Polygon, Scroll, Worldchain (+ testnet); resolusi L1 bisa Sepolia atau Mainnet; L2Registry menyimpan subname sebagai ERC721 plus address/text records; "experimental... frequent breaking changes". Kompatibilitas ENSv2: tidak disebut. Sumber: https://github.com/namestonehq/durin. Hedera tidak ada di daftar L2 itu.
- NameStone: situs resminya menyatakan berhenti beroperasi 2026-08-03 ("That's a wrap"); pencarian web tidak menemukan sumber independen. Sumber: https://namestone.com ; (hasil pencarian tidak menguatkan: https://hackmd.io/2wA9ioCZSxugIWJ5a-NILw.md hanya bicara transfer pengetahuan operasi). Jangan pakai.
- ENSIP-20 "Wildcard Writing" (Draft): standar tulis subdomain offchain; belum final. Sumber: https://docs.ens.domains/ensip/20

### 3.3 Apa yang dihitung "registered" untuk hadiah
- Teks hadiah dari Anda: "Names must be registered on Sepolia or mainnet". Halaman resmi Agentic Markets: 403 saat saya fetch; cuplikan pencarian menyebut ENS $5,000 dan "Prize details coming soon". Sumber: https://ethglobal.com/events/agenticmarkets/prizes/ (via WebSearch).
- Halaman hadiah ENS ETHGlobal New York 2026 (event lain) tidak memuat syarat registrasi Sepolia/mainnet; hanya "functional (no hard-coded values)", video/live demo, dan ENS bukan "cosmetic add-on". Sumber: https://ethglobal.vercel.app/events/newyork2026/prizes/ens
- Definisi resmi "registered" untuk subname: tidak ditemukan. Inferensi saya: parent .eth terdaftar on-chain di Sepolia/mainnet + subname on-chain (resolver record atau token UserRegistry) paling aman karena terlihat di Explorer dan resolve lewat UR tanpa gateway; subname offchain mungkin ditolak. Konfirmasi ke ENS di booth/Discord.

---

## 4. ENSIP dan standar terkait (nomor dan judul diverifikasi dari indeks)

### 4.1 Indeks (sumber: https://docs.ens.domains/ensip)
| ENSIP | Judul | Status |
|---|---|---|
| 5 | Text Records | Final |
| 9 | Multichain Address resolution | Final |
| 10 | Wildcard Resolution | Final |
| 11 | EVM compatible Chain Address Resolution | Final |
| 19 | Multichain Primary Names | Final |
| 20 | Wildcard Writing | Draft |
| 24 | Arbitrary Data Resolution | Draft |
| 25 | AI Agent Registry ENS Name Verification | Draft |
| 26 | Agent Text Records | Draft |
| 27 | Node Classification and Metadata | Draft |
| 28 | ENS Name Owned Accounts | Draft |
| 31 | Payment Preferences | Draft |
Catatan: judul di blog lama untuk ENSIP-25 adalah "Verifiable AI Agent Identity with ENS" (https://ens.domains/blog/post/ensip-25); judul spec di docs: "AI Agent Registry ENS Name Verification". Forum punya thread "ENSIP-27: Agent Card Schema (/.well-known/agent.json)" (https://discuss.ens.domains/t/ensip-27-agent-card-schema-well-known-agent-json/22130) padahal docs memberi ENSIP-27 judul lain (https://docs.ens.domains/ensip/27). Anggap nomor ENSIP-27 untuk agent card belum resmi.

### 4.2 ENSIP-25: link name <-> agent registry (ERC-8004) (sumber: https://docs.ens.domains/ensip/25)
- Status Draft; penulis premm.eth, raffy.eth, workemon.eth, ses.eth; dibuat 2025-10-02.
- Key text record: `agent-registration[<registry>][<agentId>]`. `<registry>` = alamat interoperable ERC-7930; `<agentId>` = string tanpa `[` atau `]`. Nilai harus non-kosong (disarankan `"1"`); klien tidak boleh bergantung pada nilai spesifik.
- Verifikasi: bangun key dari entry registry, resolve text record di nama klaim; non-kosong = verified; kosong/hilang = gagal. Hanya dua arah yang dianggap sah (registry harus menyebut nama DAN nama punya record). Sumber arah-ganda: https://ens.domains/blog/post/ensip-25
- Contoh resmi: registry ERC-8004 mainnet `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`; encoding ERC-7930 `0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432`; key agen 167: `agent-registration[0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432][167]`.
- Keamanan: jika nama berpindah tangan, record verifikasi lama bisa basi.
- ERC-8004 (Draft): file registrasi punya `services` (daftar `{name, endpoint, version}` termasuk layanan bernama `ENS`, contoh endpoint `vitalik.eth`) dan `registrations` (`agentId`, `agentRegistry` format `{namespace}:{chainId}:{identityRegistry}`); contoh juga memuat `x402Support`. Sumber: https://eips.ethereum.org/EIPS/eip-8004
- Registry ERC-8004 resmi: IdentityRegistry mainnet `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`; testnet (termasuk Ethereum Sepolia dan Hedera Testnet) `0x8004A818BFB912233c491871b3d84c89A494BD9e`; ReputationRegistry mainnet `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63`, testnet `0x8004B663056A597Dffe9eCcC1965A193B7388713`; ValidationRegistry belum ada alamat. Sumber: https://github.com/erc-8004/erc-8004-contracts. Catatan: DeepWiki menampilkan baris Hedera Testnet (chain 296) dengan alamat berbeda (terpotong di hasil pencarian: 0x4c74ebd7..., 0xc565edcb..., 0x18df085d...), jadi alamat di Hedera harus dicek di HashScan. Sumber: https://deepwiki.com/erc-8004/erc-8004-contracts

### 4.3 ENSIP-26: Agent Text Records (sumber: https://docs.ens.domains/ensip/26)
- Draft; penulis premm.eth, justghadi.eth; dibuat 2025-05-17; memperluas ENSIP-5.
- Key `agent-context` (teks bebas/Markdown/YAML/JSON; titik masuk deskripsi agen) dan `agent-endpoint[<protocol>]` (URL, boleh `ipfs://`). Nilai protocol: `mcp`, `a2a`, `web` (selaras layanan ERC-8004). Contoh: `agent-endpoint[mcp]` = `https://token-swap.mcp`. Spec tidak menyebut OASF.
- Konvensi key custom: "prefix things with your app or protocol" (mis. `com.discord`, `org.reddit`), tidak ada key agen di halaman records. Sumber: https://docs.ens.domains/web/records. Jadi key x407 sendiri sebaiknya berprefix, mis. `io.x407.credit-limit` (nama contoh saya, bukan standar).
- Catatan: tidak ada standar ENS untuk "credit limit/status"; itu key custom kita.

### 4.4 ENSIP-31: Payment Preferences (sumber: https://docs.ens.domains/ensip/31)
- Draft; penulis premm.eth, workemon.eth; dibuat 2026-09-10.
- Record key: `payment-preference`, disimpan di node nama itu sendiri sebagai data record ENSIP-24 (bukan text record biasa). Nilai: gabungan tanpa pemisah entri ERC-7930 (token = alamat kontrak + chain; native = chain identifier dengan address length 0). Urutan = preferensi chain untuk aset yang sama; tidak meranking antar aset. Satu entri malformed = seluruh record diabaikan.
- Tidak menyebut CAIP-19 maupun x402.
- ENSIP-24: getter `data(bytes32 node, string key)` (selector `0xecbfada3`); status Draft. Sumber: https://docs.ens.domains/ensip/24. Apakah Permissioned Resolver di Sepolia mengimplementasikan `data()`: ada role `ROLE_SET_DATA` (jadi kemungkinan ya), tapi dukungan klien (viem) untuk `data()`: belum terverifikasi.

### 4.5 Multichain address, coin type, Hedera
- ENSIP-9: `addr(bytes32 node, uint coinType)`; coinType = indeks SLIP-44; alamat disimpan dalam format biner native. Sumber: https://docs.ens.domains/ensip/9
- ENSIP-11 (EVM chain): `coinType = (0x80000000 | chainId) >>> 0`. Sumber: https://docs.ens.domains/ensip/11
- ENSIP-19: `chainId = 0` = default EVM (`0x80000000`); jika alamat spesifik-chain tidak ada, `addr(node, coinType)` harus mengembalikan nilai `addr(node, 0x80000000)`. Sumber: https://docs.ens.domains/ensip/19
- SLIP-44: "Hedera HBAR" = coin type 3030 (hex 0xBD6). Sumber: https://raw.githubusercontent.com/satoshilabs/slips/master/slip-0044.md
- Hedera EVM chain id: mainnet 295, testnet 296. Sumber: https://docs.hedera.com/hedera/core-concepts/smart-contracts/json-rpc-relay
- Hasil hitung saya (ENSIP-11, hex dicek dengan python): chain 295 -> 2147483943 (0x80000127); chain 296 -> 2147483944 (0x80000128).
- Encoding ERC-7930 (CAIP-350 eip155: chainType `0x0000`, chain reference = big-endian minimal tanpa leading zero; sumber aturan: https://namespaces.chainagnostic.org/eip155/caip350 dan https://eips.ethereum.org/EIPS/eip-7930). Hasil hitung saya untuk registry ERC-8004 testnet di Hedera Testnet: `0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e`; untuk Ethereum Sepolia: `0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e`. Ini hitungan sendiri (belum dicocokkan dengan alat), jadi verifikasi dengan decoder sebelum dipakai di key ENSIP-25.
- Untuk viem: `getEnsAddress({ name, coinType })` dengan `toCoinType(chainId)` dari `viem/ens`; klien harus L1 (mainnet/Sepolia) dan `coinType` wajib diberikan. Sumber: https://viem.sh/docs/ens/actions/getEnsAddress ; https://docs.ens.domains/web/ensv2-readiness
- Cara ENS menyimpan akun Hedera native (format `0.0.x`) di coin type 3030: tidak ada spesifikasi yang saya temukan. Untuk alamat EVM-nya pakai coin type ENSIP-11 (2147483944 di testnet). Account ID `0.0.x` sebaiknya disimpan di text record custom (rekomendasi saya, bukan standar).

---

## 5. Library dan cara baca record live (tanpa hard-code)

- viem >= 2.35.0 untuk ENSv2; Universal Resolver sama di mainnet dan Sepolia, cukup `chain: sepolia`; tidak perlu konfigurasi alamat. `getEnsText`, `getEnsAddress`, `getEnsAvatar`, `getEnsName`, `getEnsResolver`. Sumber: https://docs.ens.domains/web/ensv2-readiness ; https://docs.ens.domains/ensv2/tutorial-app-developers
- Contoh baca live (dari halaman viem):
```ts
import { createPublicClient, http } from 'viem'
import { sepolia } from 'viem/chains'
import { normalize } from 'viem/ens'
const client = createPublicClient({ chain: sepolia, transport: http() })
const limit = await client.getEnsText({ name: normalize('member1.circle.x407.eth'), key: 'io.x407.credit-limit' })
// string | null; null = tidak ada record
```
Parameter opsional: `gatewayUrls` (CCIP-Read), `strict`, `blockNumber/blockTag`. Sumber: https://viem.sh/docs/ens/actions/getEnsText (halaman viem tidak menyebut ENSv2; versi minimum dari halaman readiness).
- Cek kesiapan library: `ur.integration-tests.eth` harus resolve ke `0x2222...2222` (kalau `0x1111...1111`, library lama), dan `test.offchaindemo.eth` ke `0x779981590E7Ccc0CFAe8040Ce7151324747cDb97` (uji CCIP-Read). Sumber: https://docs.ens.domains/web/ensv2-readiness
- ENSjs: versi 5.2.5+ menyediakan write v2 lewat `@ensdomains/ensjs/wallet/v2` (aksi `setRecords` yang mem-batch). Sumber: https://docs.ens.domains/ensv2/tutorial-app-developers. Namun README repo mencantumkan `setRecords` di `wallet/v1` dan hanya menyebut `wallet/v2` sebagai "v2-specific writes" tanpa daftar fungsi. Sumber: https://github.com/ensdomains/ensjs. Konflik: cek versi terpasang. Pakai `addEnsContracts(sepolia)` dengan `createPublicClient`; mendukung chain 1 dan 11155111.
- Pembacaan peran untuk demo: panggil view `roles(resource, account)` / `hasRoles(...)` pada resolver, atau dengarkan `EACRolesChanged`. Sumber: https://docs.ens.domains/ensv2/enhanced-access-control
- Anti hard-code: cari resolver nama saat transaksi (`getEnsResolver`), jangan cache token ID (`findTokenId(label)`), cari subregistry sebelum menulis subname. Sumber: https://docs.ens.domains/web/ensv2-readiness

---

## 6. Contoh pemenang/peserta ETHGlobal (opsional; semua dari cuplikan WebSearch karena ethglobal.com/showcase memberi 403 saat di-fetch)
- ACL (juara 1 kategori "Best ENS Integration for AI Agents" menurut cuplikan): agen di bawah wildcard subname `*.acl.eth`, record berisi capabilities, peer ID, agregat reputasi, evaluator commitment; tanpa nilai hard-coded. https://ethglobal.com/showcase/acl-6hwos
- atlas (menang kategori itu menurut cuplikan; cuplikan menyebut event "ETHGlobal Lisbon 2026", belum dicek): subname per mini app dari `atlas-apps.eth`; `mutuallyVerified` hanya true bila record ENS, registry on-chain, dan token cocok, dibaca on-chain tiap resolve. https://ethglobal.com/showcase/atlas-pmtqo
- AgentIndex: peringkat 2 di track ENS New York 2026 (cuplikan). https://ethglobal.com/showcase/agentindex-psxxo
- skillname: peringkat 3 di Open Agents (cuplikan). https://ethglobal.com/showcase/skillname-32dra
- Alpha Ledger (Open Agents): subname agen di bawah `agentic.eth` di Sepolia via registrar kustom yang membungkus NameWrapper (v1). https://ethglobal.com/showcase/alpha-ledger-f6wuf
- A2A (Cannes 2026, klaim sendiri): tiap agen = subname ENS dengan 12 text key, rating ditulis balik ke record. https://github.com/hgunduzoglu/A2A
- CCP / Bound Protocol (Cannes 2026, Hedera x Ledger x ENS, klaim sendiri, arsip): subname untuk fleet operator, text record untuk discovery sertifikat. https://github.com/iamnotdou/ccp (relevan: kombinasi Hedera + ENS sudah pernah dicoba)
- Halaman hadiah ENS New York 2026 mendefinisikan target: nama agen, resolve alamat, metadata di text records, agent registry. https://ethglobal.vercel.app/events/newyork2026/prizes/ens

---

## Belum terverifikasi
- Syarat resmi hadiah ENS di ETHGlobal Agentic Markets (halaman 403; cuplikan: "Prize details coming soon"), termasuk definisi "registered" untuk subname (on-chain vs offchain) dan apakah subname Sepolia cukup.
- URL final app/explorer Sepolia pasca-launch (blog beta: `manager.ens.dev`, `explorer.ens.dev`; cuplikan support: `sepolia.app.ens.domains`, `sepolia.explorer.ens.domains`).
- Apakah harga registrasi Sepolia sama dengan tabel $8/$160/$640; biaya gas Sepolia dan angka biaya subname; faucet Sepolia ETH yang direkomendasikan ENS (docs hanya bilang "any public faucet").
- Apakah teks di halaman Deployments soal "launch belum selesai" sudah basi (blog menyatakan live sejak 2026-10-27).
- Apakah admin role di root registry cukup bagi operator circle untuk mencabut role name-scoped milik member (perlu uji Sepolia); apakah Explorer UI mendukung `grantSetterRoles` (tidak dicek).
- Nama fungsi ENSjs v2 write (konflik tutorial vs README); apakah viem membaca record `data()` ENSIP-24; dukungan viem untuk chain Hedera di `viem/chains`.
- Alamat IdentityRegistry ERC-8004 di Hedera Testnet (README resmi vs DeepWiki bertentangan; belum dicek di HashScan); status dan versi alamat apakah proxy.
- Hitungan encoding ERC-7930 untuk Hedera (hasil kalkulasi saya) dan coin type 2147483943/2147483944 (aritmetika saya dari rumus ENSIP-11).
- Cara penyimpanan akun Hedera native (`0.0.x`) di coin type 3030: tidak ada spesifikasi ditemukan.
- NameStone berhenti (satu sumber: situsnya sendiri; pengumuman X tidak terbaca); Durin kompatibel ENSv2 (README tidak menyebut); Durin/Namespace mendukung Sepolia ENSv2: tidak dicek.
- Status ENSIP-27 (judul docs vs judul thread forum berbeda).
- Detail pemenang ETHGlobal (semua dari cuplikan pencarian; halaman showcase 403; peringkat dan event bisa keliru).
- Semua kutipan dari WebFetch adalah ringkasan model kecil; kode dan nilai alamat perlu dicocokkan dengan halaman asli sebelum dipakai (alamat kontrak khususnya, salin dari https://docs.ens.domains/learn/deployments saat build).
