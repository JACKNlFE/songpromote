/**
 * Opt-in live smoke test. Requires DATABASE_URL, OPENAI_API_KEY, SERPAPI_API_KEY.
 * Does not invent research results. Skips when keys are missing.
 */
async function main() {
  const missing = ["DATABASE_URL", "OPENAI_API_KEY", "SERPAPI_API_KEY"].filter((k) => !process.env[k]);
  if (missing.length) {
    console.log(`Skipping live smoke test; missing ${missing.join(", ")}`);
    return;
  }
  const base = process.env.APP_BASE_URL ?? "http://localhost:3000";
  const res = await fetch(`${base}/api/settings/providers`);
  console.log("providers status", res.status);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
