import { env, num } from "./env";

export const PRICING = {
  astraInputPerM: 8,
  astraOutputPerM: 40,
  astraAudioTokensPerMinute: 1200,
  terraInputPerM: 1,
  terraOutputPerM: 5,
};

export function serpUsdPerSearch(): number {
  return num(env().SERPAPI_USD_PER_SEARCH, 0.025);
}

export function estimateAudioUsd(durationSec: number): number {
  const minutes = Math.max(durationSec, 1) / 60;
  const audioTokens = minutes * PRICING.astraAudioTokensPerMinute;
  const promptTokens = 2500;
  const outputTokens = 2500;
  return (
    ((audioTokens + promptTokens) / 1_000_000) * PRICING.astraInputPerM +
    (outputTokens / 1_000_000) * PRICING.astraOutputPerM
  );
}

export function estimateTextUsd(
  model: "astra" | "terra",
  inputTokens: number,
  outputTokens: number,
): number {
  if (model === "astra") {
    return (inputTokens / 1_000_000) * PRICING.astraInputPerM + (outputTokens / 1_000_000) * PRICING.astraOutputPerM;
  }
  return (inputTokens / 1_000_000) * PRICING.terraInputPerM + (outputTokens / 1_000_000) * PRICING.terraOutputPerM;
}

export function actualOpenAiUsd(
  model: string,
  usage?: { input_tokens?: number; output_tokens?: number } | null,
): number | null {
  if (!usage) return null;
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  if (model.includes("terra")) return estimateTextUsd("terra", input, output);
  return estimateTextUsd("astra", input, output);
}

export type JobCaps = {
  maxUsd: number;
  maxQueries: number;
  maxCandidates: number;
  maxFetches: number;
  maxMinutes: number;
};

export function capsForDepth(depth: "quick" | "standard" | "deep", approvedDeep = false): JobCaps {
  const e = env();
  if (depth === "quick") {
    return { maxUsd: Math.min(1.25, num(e.DEFAULT_MAX_JOB_USD, 3)), maxQueries: 10, maxCandidates: 30, maxFetches: 40, maxMinutes: 8 };
  }
  if (depth === "deep") {
    if (!approvedDeep) {
      throw new Error("Deep research requires explicit approval of higher cost and caps");
    }
    return {
      maxUsd: Math.max(num(e.DEFAULT_MAX_JOB_USD, 3), 6),
      maxQueries: 40,
      maxCandidates: 120,
      maxFetches: 160,
      maxMinutes: 20,
    };
  }
  return {
    maxUsd: num(e.DEFAULT_MAX_JOB_USD, 3),
    maxQueries: num(e.DEFAULT_MAX_SEARCH_QUERIES, 25),
    maxCandidates: num(e.DEFAULT_MAX_CANDIDATES, 80),
    maxFetches: num(e.DEFAULT_MAX_PAGE_FETCHES, 100),
    maxMinutes: num(e.DEFAULT_MAX_JOB_MINUTES, 12),
  };
}
