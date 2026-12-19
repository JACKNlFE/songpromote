import { hostname } from "node:os";
import { claimJob, heartbeat } from "@/lib/jobs";
import { log } from "@/lib/logger";
import { cleanupExpiredAudio, processJob } from "@/jobs/processor";

const workerId = process.env.WORKER_ID || `${hostname()}-${process.pid}`;

export async function runWorkerLoop(signal?: AbortSignal) {
  log("info", "worker started", { workerId });
  while (!signal?.aborted) {
    try {
      await cleanupExpiredAudio();
      const job = await claimJob(workerId);
      if (!job) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      const controller = new AbortController();
      const beat = setInterval(() => {
        heartbeat(job.id, workerId).catch(() => undefined);
      }, 15_000);
      const cancelWatch = setInterval(async () => {
        const { isCancelled } = await import("@/lib/jobs");
        if (await isCancelled(job.id)) controller.abort();
      }, 2000);
      try {
        await processJob(job, controller.signal);
      } catch (err) {
        const { finishJob } = await import("@/lib/jobs");
        const message = err instanceof Error ? err.message : "job failed";
        log("error", "job failed", { jobId: job.id, error: message });
        await finishJob(job.id, message.includes("cancelled") ? "cancelled" : "partial", { error: message });
      } finally {
        clearInterval(beat);
        clearInterval(cancelWatch);
      }
    } catch (err) {
      log("error", "worker loop error", { error: err instanceof Error ? err.message : "unknown" });
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

if (process.argv[1]?.includes("worker")) {
  runWorkerLoop().catch((err) => {
    log("error", "worker crashed", { error: err instanceof Error ? err.message : "unknown" });
    process.exit(1);
  });
}
