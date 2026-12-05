// Create the x407 HCS topic (submit key = x407 key). Prints topic id + HashScan link.
import { TopicCreateTransaction } from "@hiero-ledger/sdk";
import { clientFor, key } from "./_secrets.mjs";
const c = clientFor("x407");
const res = await new TopicCreateTransaction().setTopicMemo("x407 credit ledger").setSubmitKey(key("x407").publicKey).execute(c);
const rc = await res.getReceipt(c);
console.log("topic", rc.topicId.toString(), res.transactionId.toString());
console.log(`https://hashscan.io/testnet/topic/${rc.topicId}`);
c.close(); process.exit(0);
