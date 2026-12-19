import { describe, expect, it } from "vitest";
import { validateAudio } from "@/lib/audio";

describe("upload validation", () => {
  it("rejects non-audio bytes", async () => {
    await expect(validateAudio(Buffer.from("not audio"))).rejects.toThrow(/MP3 and WAV/);
  });
});
