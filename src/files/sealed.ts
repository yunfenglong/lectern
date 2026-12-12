import { SuiteError } from "../errors.ts";

/**
 * Per-account authenticated encryption for stored course files.
 *
 * Objects are sequences of AES-256-GCM records of 64 KiB plaintext. Each record's IV is an
 * object nonce prefix plus its index, and its additional data binds the object ID, index and
 * whether it is the final record, so records cannot be reordered, swapped between objects or
 * truncated without detection.
 */
export const RECORD_BYTES = 64 * 1024;
export const TAG_BYTES = 16;
export const SEALED_RECORD_BYTES = RECORD_BYTES + TAG_BYTES;
export const SEALING = "aes-256-gcm-64k-v1";

const encoder = new TextEncoder();
const keys = new Map<string, Promise<CryptoKey>>();

/** A file-store key derived from the deployment credential key for one account. */
export function fileKey(secret: string, account: string) {
  const cacheKey = `${secret.length}:${account}:${secret}`;
  let key = keys.get(cacheKey);
  if (!key) {
    if (keys.size > 256) keys.clear();
    key = (async () => {
      const base = await crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
      const raw = await crypto.subtle.sign(
        "HMAC",
        base,
        encoder.encode(`lectern:file-store:v1\n${account}`),
      );
      return crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
        "encrypt",
        "decrypt",
      ]);
    })();
    keys.set(cacheKey, key);
  }
  return key;
}

export function newNoncePrefix() {
  return [...crypto.getRandomValues(new Uint8Array(8))]
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
}
function iv(prefix: string, index: number) {
  if (!/^[a-f0-9]{16}$/.test(prefix) || index >= 2 ** 32) throw corrupt();
  const out = new Uint8Array(12);
  for (let i = 0; i < 8; i++) out[i] = parseInt(prefix.slice(i * 2, i * 2 + 2), 16);
  new DataView(out.buffer).setUint32(8, index);
  return out;
}
const aad = (id: string, index: number, final: boolean) =>
  encoder.encode(`lectern-file\n${id}\n${index}\n${final ? 1 : 0}`);
const corrupt = () =>
  new SuiteError(
    "FILE_STORE_UNAVAILABLE",
    "The stored file could not be decrypted. Request the file again.",
    502,
  );

export function sealedSize(plain: number) {
  return plain + Math.max(1, Math.ceil(plain / RECORD_BYTES)) * TAG_BYTES;
}
export function plainSize(sealed: number) {
  return sealed - Math.max(1, Math.ceil(sealed / SEALED_RECORD_BYTES)) * TAG_BYTES;
}

export class Sealer {
  private index = 0;
  constructor(
    private readonly key: CryptoKey,
    private readonly prefix: string,
    private readonly id: string,
  ) {}
  async seal(plain: Uint8Array, final: boolean) {
    const index = this.index++;
    return new Uint8Array(
      await crypto.subtle.encrypt(
        {
          name: "AES-GCM",
          iv: iv(this.prefix, index),
          additionalData: aad(this.id, index, final),
        },
        this.key,
        plain,
      ),
    );
  }
}

export async function sealAll(
  key: CryptoKey,
  prefix: string,
  id: string,
  data: Uint8Array,
) {
  const sealer = new Sealer(key, prefix, id);
  const out = new Uint8Array(sealedSize(data.length));
  let offset = 0,
    position = 0;
  do {
    const part = data.subarray(position, position + RECORD_BYTES);
    position += part.length;
    const sealed = await sealer.seal(part, position >= data.length);
    out.set(sealed, offset);
    offset += sealed.length;
  } while (position < data.length);
  return out;
}

async function open(
  key: CryptoKey,
  prefix: string,
  id: string,
  index: number,
  sealed: Uint8Array,
  final: boolean,
) {
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: iv(prefix, index), additionalData: aad(id, index, final) },
        key,
        sealed,
      ),
    );
  } catch {
    throw corrupt();
  }
}

/** Decrypt a stored body as a stream; the last record must be the sealed final record. */
export function openStream(
  body: ReadableStream<Uint8Array>,
  key: CryptoKey,
  prefix: string,
  id: string,
) {
  let buffer = new Uint8Array(0),
    index = 0;
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      async transform(chunk, controller) {
        const joined = new Uint8Array(buffer.length + chunk.length);
        joined.set(buffer);
        joined.set(chunk, buffer.length);
        let offset = 0;
        // Keep the last complete record until the end: it may be the final one.
        while (joined.length - offset > SEALED_RECORD_BYTES) {
          controller.enqueue(
            await open(
              key,
              prefix,
              id,
              index++,
              joined.subarray(offset, offset + SEALED_RECORD_BYTES),
              false,
            ),
          );
          offset += SEALED_RECORD_BYTES;
        }
        buffer = joined.slice(offset);
      },
      async flush(controller) {
        if (buffer.length < TAG_BYTES) throw corrupt();
        controller.enqueue(await open(key, prefix, id, index, buffer, true));
      },
    }),
  );
}

export async function openAll(
  key: CryptoKey,
  prefix: string,
  id: string,
  sealed: Uint8Array,
) {
  return new Uint8Array(
    await new Response(
      openStream(new Response(sealed).body!, key, prefix, id),
    ).arrayBuffer(),
  );
}
