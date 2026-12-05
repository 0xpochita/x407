import { checkCircleVoucher, registerVoucher } from "@x407/sdk/barter";
import { type PublicClient, type WalletClient } from "viem";
import type { VoucherVerifier } from "./seller.js";

/** On-chain checks and registration are the authority; a callback stub must never be used in production. */
export function createCircleVerifier(client: PublicClient, relayer: WalletClient): VoucherVerifier {
  return async (payment, terms) => {
    const checked = await checkCircleVoucher(client, payment, terms);
    if (!checked.ok) return checked;
    const { circle, voucher, signature } = checked;
    const hash = await registerVoucher(relayer, circle, voucher, signature);
    const receipt = await client.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") return { ok: false, reason: "registration reverted" };
    return { ok: true, transactionHash: hash };
  };
}
