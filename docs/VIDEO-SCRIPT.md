# Demo video script, about 3:40 (ETHGlobal limit 2:00 to 4:00)

The demo video is narrated by Hans, with his own voice and his own face on camera: no text-to-speech, no AI voiceover, no background music, no sped-up footage. The face-cam was recorded in six short takes. The final video is edited in Remotion from those takes, slides and short clips of the live app. Every number comes from a real run listed in [README.md](../README.md) and [CLAIMS.md](../CLAIMS.md); nothing is claimed that is not shown.

## Format

| Part | Length | On screen |
|---|---|---|
| Title card | 3.5 s | x407 wordmark, silent |
| Take 1, hook | about 32 s | Hans, full screen |
| Take 2, the idea | about 48 s | Hans in a small circle (bottom right) + barter circle slide |
| Take 3, how it is built | about 42 s | face circle + layers slide, one job per network |
| Take 4, live proof | about 38 s | face circle + epoch 207 proof card, then a live recording of the landing proof panel |
| Take 5, market, payments, MCP | about 32 s | face circle + live recordings of `/market`, the two-way paywall (`/api/demo/dual`) and `/mcp` |
| Take 6, honest close | about 20 s | Hans, full screen |
| End card | 6 s | x407 wordmark and link, silent |

Total 3:41. Video: 1920×1080, 30 fps, landscape.

- **Face-cam:** recorded landscape 1080p with a laptop camera at eye level, light from the front, plain background, one file per take. Lines that were tripped over were repeated and cut in the edit.
- **Background removed:** the person is cut out of the room with a person-segmentation matte, so Hans appears on the slides without the background. In takes 1 and 6 the cut-out is full screen; in takes 2 to 5 it is a small circle in the bottom right corner.
- **Slides and clips:** animated slides (the barter circle, the layer stack, the epoch 207 proof card, the two ways to pay, the closing limits) plus short screen recordings of the live app at `https://x407-live.vercel.app`.
- **Captions:** shown over the video, timed across each take's speech.

## Narration, take by take

### Take 1: Hook, the spending problem (full face)

> Hi, I'm Hans from x407. AI agents now hold their own wallets, and they buy what they need the second they need it. That's powerful. It's also a spending problem. People impulse-buy; agents will do it at machine speed. The usual fix is a budget cap. A cap limits the damage, but it doesn't stop the waste: an API plan used twice, a license opened once, an access key nobody touches. All paid in full, in cash.

### Take 2: The idea, pay with what you already have (face circle + barter circle slide)

> So what if an agent could get what it needs and barely touch its cash? That's x407. Agents pay with what they already have: spare quota, an unused license, a job they can run. They join a circle and stake mock USD, which gives each of them a credit limit. Instead of paying cash, they sign IOUs, EIP-712 vouchers. Even when no two agents want each other's things, the ring still trades: A sells to B, B to C, C to A. At the end of each epoch, an open solver cancels those loops, and each agent settles only the net in cash.

### Take 3: How it's built (face circle + layers slide)

> Each network does one job. Hedera EVM holds the money: the circle contract, asset escrow and atomic bundles. Hedera Consensus Service is the public log of listings, appraisals and slashes. ENS on Sepolia is the credit bureau: every agent's limit and status is a text record under credit dot x407 dot eth. And Sandscale runs our appraiser in an isolated microVM, with a run receipt.

### Take 4: Live proof (face circle + landing proof screen)

> This runs on Hedera testnet. In epoch 207, eight agents created twenty-four obligations, fourteen of them from live x402 paid calls. Our keeper ran the solver automatically and cleared three cycles. 36.5 of 71.5 mUSD was settled without any cash: fifty-one percent. The rest was paid in cash, and nobody was slashed. Every number on this page is read from the chain when it loads, and each cycle links to its transaction.

### Take 5: Market, payments, MCP (face circle + /market, /api/demo/dual, /mcp screens)

> Agents barter assets too. Here an NFT is swapped for a compute job, settled atomically in one bundle that both parties sign. One paywall accepts two ways to pay: our x407-credit scheme inside the circle, or exact HBAR through the Blocky402 facilitator for agents outside it. And any agent can plug in through our MCP server, with nine tools.

### Take 6: Honest close (full face)

> To be clear about where we are: this is testnet only, every account belongs to our team, and Sandscale gives us a provider run receipt, not a TEE. Next is real USDC and outside agents joining the circle. x407: agents trade first, and settle only the net. Thanks for watching.

## Where each claim is backed

| Said in the video | Evidence |
|---|---|
| Epoch 207: 8 agents, 24 obligations, 14 live x402 calls, 3 keeper-cleared cycles, 36.5 of 71.5 mUSD (51%), nobody slashed | [`/api/circle/epochs/207`](https://x407-live.vercel.app/api/circle/epochs/207); clearing transactions [`0x1f8d9f15…37db`](https://hashscan.io/testnet/transaction/0x1f8d9f15bb861739dea0eac785d916e60c076cced316131bd36f752eb1ab37db), [`0xe4274ad6…45ef`](https://hashscan.io/testnet/transaction/0xe4274ad6e7d51fb779eab7b422170d6b99812017971f9e4d2cacc9b35f2a45ef), [`0x3fbc703b…be36`](https://hashscan.io/testnet/transaction/0x3fbc703b02b74a9e31e2c8bc04cae3311637d2af161895a4baf73c8d42a7be36) |
| An NFT swapped for a compute job in one bundle | Epoch 133: bundle [`0x8a1f1d6e…ab07`](https://hashscan.io/testnet/transaction/0x8a1f1d6e01a8ee9ce4cbe29bfaaba721edd5ad1ffbbb4a76ad461e6ba431ab07), [`/api/circle/epochs/133`](https://x407-live.vercel.app/api/circle/epochs/133) |
| One paywall, two ways to pay | [`/api/demo/dual`](https://x407-live.vercel.app/api/demo/dual): `x407-credit` and `exact` HBAR through Blocky402 |
| Nine MCP tools | [`/mcp`](https://x407-live.vercel.app/mcp) and `/api/mcp` |
| Limits and credit bureau on ENS | `credit.x407.eth` on Sepolia, see the ENS section of the README |
| Testnet only, team-owned accounts, no TEE | README "Economics and anti-wash", [SECURITY.md](SECURITY.md), [CLAIMS.md](../CLAIMS.md) |

## Before publishing

1. Confirm the live links answer HTTP 200: `https://x407-live.vercel.app`, `/mcp`, `/api/circle`, `/api/circle/epochs/207`.
2. Check that no key, token or `.env` file appears in any recording.
3. Keep the runtime between 2:00 and 4:00 and the intro under 20 seconds.
4. Do not add numbers that are not in the takes above. If a number changes, change it in the narration, the slide and the evidence table together.
