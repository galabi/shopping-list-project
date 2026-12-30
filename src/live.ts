import { RealtimeClient } from "@supabase/realtime-js";
import { CHANGED, channelOf } from "../shared/live.ts";

interface Settings {
  url: string;
  key: string;
}
interface Listener {
  /** Another page changed the list. */
  onChange: () => void;
  /** Whether changes are arriving. Something may have been missed while they were not. */
  onLive: (live: boolean) => void;
}

/** Listens until the returned function is called. Lost connections are restored by the library. */
export function subscribeToList({ url, key }: Settings, listId: string, page: string, listener: Listener) {
  const client = new RealtimeClient(`${url.replace(/^http/, "ws")}/realtime/v1`, { params: { apikey: key } });
  client
    .channel(channelOf(listId))
    .on("broadcast", { event: CHANGED }, ({ payload }) => {
      if (payload?.page !== page) listener.onChange();
    })
    .subscribe((status) => listener.onLive(status === "SUBSCRIBED"));
  return () => void client.disconnect();
}
