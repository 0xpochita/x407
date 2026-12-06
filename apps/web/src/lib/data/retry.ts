import { EngineError } from "./engine";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Retry a READ that failed on a flaky upstream (RPC, mirror node, ENS). Never wrap a write in this:
 * a repeated write could pay or log twice. Errors the engine raised on purpose (bad input, 4xx, 503 config) are not retried.
 */
export async function retryRead<T>(fn: () => Promise<T>, { attempts = 2, delayMs = 400 }: { attempts?: number; delayMs?: number } = {}): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof EngineError || i + 1 >= attempts) throw e;
      await sleep(delayMs + Math.random() * 200);
    }
  }
}
