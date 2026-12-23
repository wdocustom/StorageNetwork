import { defineCloudflareConfig, getCloudflareContext } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";

// Next.js cache (ISR pages with `revalidate`, unstable_cache) is stored in R2.
// The memory queue re-renders stale pages via the WORKER_SELF_REFERENCE
// service binding — fine at this traffic level, no Durable Objects needed.
//
// Cache interception answers prerendered pages (home, plans, tote racks,
// rentals…) from R2 before the ~55 MB app is loaded. Without it, a cold
// server took 1.5–2 s to return a page that was already built.
//
// Interception waits for the queue, and the memory queue waits for the page
// to be re-rendered: whoever opened an expired page (/rentals expires every
// 5 minutes) sat through that render. Here it runs after the response. The
// short delay matters: the render can share this server's one thread, and
// loading the app on it would hold up the reply that's about to go out.
const REFRESH_DELAY_MS = 250;
const backgroundQueue: typeof memoryQueue = Object.create(memoryQueue, {
  send: {
    value: async (message: Parameters<typeof memoryQueue.send>[0]) => {
      getCloudflareContext().ctx.waitUntil(
        new Promise((resolve) => setTimeout(resolve, REFRESH_DELAY_MS)).then(() => memoryQueue.send(message)),
      );
    },
  },
});

export default defineCloudflareConfig({
  incrementalCache: r2IncrementalCache,
  queue: backgroundQueue,
  enableCacheInterception: true,
});
