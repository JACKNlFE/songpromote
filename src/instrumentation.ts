export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.WORKER_INLINE !== "true") return;
  const { runWorkerLoop } = await import("./worker/index");
  void runWorkerLoop();
}
