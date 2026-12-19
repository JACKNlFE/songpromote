import { parseBuffer } from "music-metadata";
import { env, num } from "./env";

export type ValidatedAudio = {
  mime: "audio/mpeg" | "audio/wav";
  ext: "mp3" | "wav";
  durationSec: number;
  bytes: number;
};

function detectType(buf: Buffer): "mp3" | "wav" | null {
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WAVE") {
    return "wav";
  }
  if (buf.length >= 3 && buf.subarray(0, 3).toString("ascii") === "ID3") return "mp3";
  if (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return "mp3";
  return null;
}

export async function validateAudio(buf: Buffer): Promise<ValidatedAudio> {
  const maxMb = num(env().MAX_UPLOAD_MB, 20);
  if (buf.length > maxMb * 1024 * 1024) {
    throw new Error(`File exceeds ${maxMb} MB limit`);
  }
  const kind = detectType(buf);
  if (!kind) throw new Error("Only MP3 and WAV uploads are accepted");
  const meta = await parseBuffer(buf, { mimeType: kind === "wav" ? "audio/wav" : "audio/mpeg" });
  const durationSec = meta.format.duration ?? 0;
  if (!durationSec || durationSec <= 0) throw new Error("Could not determine audio duration");
  if (durationSec > 10 * 60) throw new Error("Audio longer than 10 minutes is not accepted");
  return {
    mime: kind === "wav" ? "audio/wav" : "audio/mpeg",
    ext: kind,
    durationSec,
    bytes: buf.length,
  };
}
