// The swarm, in a worker: the page's main thread never runs a frame of it.
import { runSwarm, type SwarmMsg } from "./swarm";

let handle: ((m: SwarmMsg) => void) | null = null;
self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.type === "init") handle = runSwarm(m.canvas as OffscreenCanvas, m);
  else handle?.(m as SwarmMsg);
};
