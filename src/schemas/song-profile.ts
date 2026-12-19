import { z } from "zod";

export const AUDIO_PROMPT_VERSION = "audio-profile-v1";

export const AUDIO_SYSTEM_PROMPT = `Listen to the actual audio as a deeply knowledgeable music curator, music supervisor and culturally informed listener. Separate audible observations from interpretation. Describe genre and microgenre, mood, energy, emotional progression, vocal delivery, instrumentation, production, texture, listening contexts, audiovisual aesthetics, subcultures, related cultural scenes and potential listener appeal. Identify adjacent styles and search-friendly phrases a curator might use. Comparable artists are stylistic hypotheses, not claims of actual influence or endorsement. Suggest useful approximate song sections with timestamps if supported. Identify negative fits and uncertainty. Do not invent current trends, demographics, track facts, playlist names or contacts. Return the specified JSON profile.`;

const confidence = z.enum(["low", "medium", "high"]);

export const songProfileSchema = z.object({
  primaryGenres: z.array(z.string()).default([]),
  secondaryGenres: z.array(z.string()).default([]),
  microgenres: z.array(z.string()).default([]),
  moods: z
    .array(
      z.object({
        label: z.string(),
        intensity: z.number().min(0).max(1),
        reason: z.string(),
      }),
    )
    .default([]),
  energy: z.object({
    label: z.string(),
    confidence,
  }),
  vocals: z.array(z.string()).default([]),
  production: z.array(z.string()).default([]),
  aesthetics: z.array(z.string()).default([]),
  listeningContexts: z.array(z.string()).default([]),
  culturalAssociations: z
    .array(
      z.object({
        label: z.string(),
        basis: z.enum(["audible", "interpretation"]),
        confidence,
      }),
    )
    .default([]),
  similarArtists: z.array(z.string()).default([]),
  sections: z
    .array(
      z.object({
        startSec: z.number(),
        endSec: z.number(),
        reason: z.string(),
        confidence,
      }),
    )
    .default([]),
  searchTerms: z.array(z.string()).default([]),
  negativeFitTerms: z.array(z.string()).default([]),
  uncertainties: z.array(z.string()).default([]),
});

export type SongProfile = z.infer<typeof songProfileSchema>;

export const songProfileJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "primaryGenres",
    "secondaryGenres",
    "microgenres",
    "moods",
    "energy",
    "vocals",
    "production",
    "aesthetics",
    "listeningContexts",
    "culturalAssociations",
    "similarArtists",
    "sections",
    "searchTerms",
    "negativeFitTerms",
    "uncertainties",
  ],
  properties: {
    primaryGenres: { type: "array", items: { type: "string" } },
    secondaryGenres: { type: "array", items: { type: "string" } },
    microgenres: { type: "array", items: { type: "string" } },
    moods: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "intensity", "reason"],
        properties: {
          label: { type: "string" },
          intensity: { type: "number" },
          reason: { type: "string" },
        },
      },
    },
    energy: {
      type: "object",
      additionalProperties: false,
      required: ["label", "confidence"],
      properties: {
        label: { type: "string" },
        confidence: { type: "string", enum: ["low", "medium", "high"] },
      },
    },
    vocals: { type: "array", items: { type: "string" } },
    production: { type: "array", items: { type: "string" } },
    aesthetics: { type: "array", items: { type: "string" } },
    listeningContexts: { type: "array", items: { type: "string" } },
    culturalAssociations: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "basis", "confidence"],
        properties: {
          label: { type: "string" },
          basis: { type: "string", enum: ["audible", "interpretation"] },
          confidence: { type: "string", enum: ["low", "medium", "high"] },
        },
      },
    },
    similarArtists: { type: "array", items: { type: "string" } },
    sections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["startSec", "endSec", "reason", "confidence"],
        properties: {
          startSec: { type: "number" },
          endSec: { type: "number" },
          reason: { type: "string" },
          confidence: { type: "string", enum: ["low", "medium", "high"] },
        },
      },
    },
    searchTerms: { type: "array", items: { type: "string" } },
    negativeFitTerms: { type: "array", items: { type: "string" } },
    uncertainties: { type: "array", items: { type: "string" } },
  },
} as const;
