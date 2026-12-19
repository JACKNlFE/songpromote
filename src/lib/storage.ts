import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "./env";

function r2Enabled() {
  const e = env();
  return Boolean(e.R2_ACCOUNT_ID && e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY && e.R2_BUCKET);
}

function r2() {
  const e = env();
  return new S3Client({
    region: "auto",
    endpoint: `https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: e.R2_ACCESS_KEY_ID!,
      secretAccessKey: e.R2_SECRET_ACCESS_KEY!,
    },
  });
}

function localRoot() {
  return path.join(process.cwd(), ".data", "uploads");
}

export async function putAudio(userId: string, bytes: Buffer, ext: string) {
  const key = `${userId}/${randomUUID()}.${ext}`;
  if (r2Enabled()) {
    await r2().send(
      new PutObjectCommand({
        Bucket: env().R2_BUCKET,
        Key: key,
        Body: bytes,
        ContentType: ext === "wav" ? "audio/wav" : "audio/mpeg",
      }),
    );
  } else {
    const full = path.join(localRoot(), key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, bytes);
  }
  return key;
}

export async function getAudio(key: string): Promise<Buffer> {
  if (r2Enabled()) {
    const out = await r2().send(new GetObjectCommand({ Bucket: env().R2_BUCKET, Key: key }));
    const arr = await out.Body?.transformToByteArray();
    if (!arr) throw new Error("Audio object missing");
    return Buffer.from(arr);
  }
  return readFile(path.join(localRoot(), key));
}

export async function deleteAudio(key: string) {
  if (r2Enabled()) {
    await r2().send(new DeleteObjectCommand({ Bucket: env().R2_BUCKET, Key: key }));
    return;
  }
  try {
    await unlink(path.join(localRoot(), key));
  } catch {
    // already gone
  }
}

export async function signedAudioUrl(key: string) {
  if (!r2Enabled()) return null;
  return getSignedUrl(r2(), new GetObjectCommand({ Bucket: env().R2_BUCKET, Key: key }), { expiresIn: 300 });
}

export function sha256(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}
