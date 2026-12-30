import { channelOf, CHANGED } from "../shared/live.ts";

/**
 * Sends "changed" to the phones that have the list open. The message carries no products: each phone
 * fetches the list itself, so a forged message can only cause an extra fetch.
 */
export function announcer(url: string, secretKey: string) {
  return async function announce(listId: string, page: string | null): Promise<void> {
    const response = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: secretKey, "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ topic: channelOf(listId), event: CHANGED, payload: { page } }] }),
      // The person who made the change waits for this, so it must not take long.
      signal: AbortSignal.timeout(1_500),
    });
    if (!response.ok) throw new Error(`Broadcast: ${response.status}`);
  };
}
