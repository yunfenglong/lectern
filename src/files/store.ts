import { createHash } from "node:crypto";
import { SuiteError } from "../errors.ts";
import { randomToken } from "../auth/crypto.ts";
import { CredentialScanner } from "./scan.ts";
import type { OutputBoundary } from "../security/output.ts";
import {
  LINK_TTL_SECONDS,
  REMOTE_MAX_BYTES,
  STORED_TTL_SECONDS,
  STORE_MAX_BYTES,
  STORE_MAX_OBJECTS,
} from "./limits.ts";

/** The OAuth grant a stored file belongs to; every read re-checks it. */
export interface FileOwner {
  account: string;
  client_id: string;
  grant_id: string;
}
export interface StoredFile {
  owner_tag: string;
  id: string;
  name: string;
  mime_type: string;
  bytes: number;
  sha256: string;
  expires_at: number;
}
export interface FileStoreEnv {
  FILE_STORE?: R2Bucket;
  CREDENTIALS_KEY: string;
}
interface Metadata {
  v: string;
  account: string;
  client_id: string;
  grant_id: string;
  platform: string;
  name: string;
  mime: string;
  /** Empty for multipart uploads; the object size is authoritative. */
  sha256: string;
  expires_at: string;
}

const PREFIX = "files/v1/";
const PART_BYTES = 8 * 1024 * 1024;
const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((v) => v.toString(16).padStart(2, "0")).join("");
const encoder = new TextEncoder();
const keyCache = new Map<string, Promise<CryptoKey>>();

/** A purpose-bound HMAC key derived from the deployment credential key. */
function linkKey(secret: string) {
  let key = keyCache.get(secret);
  if (!key) {
    key = (async () => {
      const base = await crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
      const derived = await crypto.subtle.sign(
        "HMAC",
        base,
        encoder.encode("lectern:file-links:v1"),
      );
      return crypto.subtle.importKey(
        "raw",
        derived,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"],
      );
    })();
    keyCache.set(secret, key);
  }
  return key;
}
async function hmac(secret: string, value: string) {
  return hex(
    await crypto.subtle.sign("HMAC", await linkKey(secret), encoder.encode(value)),
  );
}
/** Unlinkable per-account object prefix; account IDs never appear in links. */
export async function ownerTag(secret: string, account: string) {
  return (await hmac(secret, `owner\n${account}`)).slice(0, 32);
}
function signedValue(owner_tag: string, id: string, exp: number, m: Metadata) {
  return ["link", owner_tag, id, exp, m.account, m.client_id, m.grant_id].join(
    "\n",
  );
}
function safeName(name: string) {
  return (
    name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200).trim() || "file"
  );
}
const unavailable = () =>
  new SuiteError(
    "FILE_STORE_UNAVAILABLE",
    "Temporary file storage is not configured for this deployment.",
    503,
  );

export class FileStore {
  private tag?: Promise<string>;
  constructor(
    private readonly bucket: R2Bucket,
    private readonly secret: string,
    private readonly issuer: string,
    readonly owner: FileOwner,
    readonly platform = "suite",
    private readonly now: () => number = Date.now,
  ) {}
  static from(
    env: FileStoreEnv,
    issuer: string,
    owner: FileOwner,
    platform?: string,
  ) {
    return env.FILE_STORE
      ? new FileStore(env.FILE_STORE, env.CREDENTIALS_KEY, issuer, owner, platform)
      : undefined;
  }
  withPlatform(platform: string) {
    return new FileStore(
      this.bucket,
      this.secret,
      this.issuer,
      this.owner,
      platform,
      this.now,
    );
  }
  private ownerTag() {
    return (this.tag ??= ownerTag(this.secret, this.owner.account));
  }
  private metadata(
    name: string,
    mime: string,
    sha256: string,
    expires: number,
  ): Metadata {
    return {
      v: "1",
      account: this.owner.account,
      client_id: this.owner.client_id,
      grant_id: this.owner.grant_id,
      platform: this.platform,
      name: encodeURIComponent(safeName(name)),
      mime,
      sha256,
      expires_at: String(expires),
    };
  }
  private httpMetadata(name: string, mime: string): R2HTTPMetadata {
    return {
      contentType: mime,
      contentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(safeName(name))}`,
      cacheControl: "private, no-store",
    };
  }
  /** Remove expired objects and evict the oldest until the new file fits the account quota. */
  private async makeRoom(bytes: number) {
    const prefix = `${PREFIX}${await this.ownerTag()}/`;
    const live: { key: string; size: number; uploaded: number }[] = [];
    const expired: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 5; page++) {
      const list = await this.bucket.list({
        prefix,
        cursor,
        limit: 1000,
        include: ["customMetadata"],
      });
      for (const object of list.objects) {
        const expires = Number(object.customMetadata?.expires_at);
        if (!(expires > this.now())) expired.push(object.key);
        else
          live.push({
            key: object.key,
            size: object.size,
            uploaded: object.uploaded.getTime(),
          });
      }
      if (!list.truncated) break;
      cursor = list.cursor;
    }
    live.sort((a, b) => a.uploaded - b.uploaded);
    let total = live.reduce((n, v) => n + v.size, 0);
    while (
      live.length &&
      (live.length + 1 > STORE_MAX_OBJECTS || total + bytes > STORE_MAX_BYTES)
    ) {
      const oldest = live.shift()!;
      expired.push(oldest.key);
      total -= oldest.size;
    }
    for (let i = 0; i < expired.length; i += 1000)
      await this.bucket.delete(expired.slice(i, i + 1000));
  }
  async put(
    data: Uint8Array,
    name: string,
    mime: string,
    sha256: string,
  ): Promise<StoredFile> {
    await this.makeRoom(data.length);
    const owner_tag = await this.ownerTag(),
      id = randomToken(),
      expires = this.now() + STORED_TTL_SECONDS * 1000;
    await this.bucket.put(`${PREFIX}${owner_tag}/${id}`, data, {
      httpMetadata: this.httpMetadata(name, mime),
      customMetadata: { ...this.metadata(name, mime, sha256, expires) },
      sha256,
    });
    return {
      owner_tag,
      id,
      name: safeName(name),
      mime_type: mime,
      bytes: data.length,
      sha256,
      expires_at: expires,
    };
  }
  /**
   * Stream a platform body into the store in fixed-size multipart parts so Worker memory
   * stays bounded. Bytes already read by the caller are written first.
   */
  async putStream(
    head: Uint8Array[],
    reader: ReadableStreamDefaultReader<Uint8Array>,
    name: string,
    mime: string,
    output: OutputBoundary,
    limit = REMOTE_MAX_BYTES,
    sizeHint = 0,
  ): Promise<StoredFile> {
    const owner_tag = await this.ownerTag(),
      id = randomToken(),
      key = `${PREFIX}${owner_tag}/${id}`,
      expires = this.now() + STORED_TTL_SECONDS * 1000;
    const hash = createHash("sha256"),
      scanner = new CredentialScanner(output);
    await this.makeRoom(Math.min(sizeHint, limit));
    const upload = await this.bucket.createMultipartUpload(key, {
      httpMetadata: this.httpMetadata(name, mime),
      customMetadata: { ...this.metadata(name, mime, "", expires) },
    });
    const parts: R2UploadedPart[] = [];
    let buffer = new Uint8Array(PART_BYTES),
      filled = 0,
      size = 0;
    const flush = async () => {
      if (!filled) return;
      parts.push(
        await upload.uploadPart(parts.length + 1, buffer.subarray(0, filled)),
      );
      buffer = new Uint8Array(PART_BYTES);
      filled = 0;
    };
    const append = async (chunk: Uint8Array) => {
      size += chunk.length;
      if (size > limit)
        throw new SuiteError(
          "FILE_TOO_LARGE",
          `Remote files are limited to ${limit / 1024 / 1024} MiB.`,
        );
      scanner.push(chunk);
      hash.update(chunk);
      for (let offset = 0; offset < chunk.length; ) {
        const take = Math.min(PART_BYTES - filled, chunk.length - offset);
        buffer.set(chunk.subarray(offset, offset + take), filled);
        filled += take;
        offset += take;
        if (filled === PART_BYTES) await flush();
      }
    };
    try {
      while (head.length) await append(head.shift()!);
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        await append(next.value);
      }
      await flush();
      const sha256 = hash.digest("hex");
      await upload.complete(parts);
      return {
        owner_tag,
        id,
        name: safeName(name),
        mime_type: mime,
        bytes: size,
        sha256,
        expires_at: expires,
      };
    } catch (error) {
      await reader.cancel().catch(() => {});
      await upload.abort().catch(() => {});
      await this.bucket.delete(key).catch(() => {});
      if (error instanceof SuiteError) throw error;
      throw new SuiteError(
        "FILE_STORE_UNAVAILABLE",
        "The file could not be stored temporarily. Retry later.",
        502,
      );
    }
  }
  /** A short-lived HTTPS link served by this Worker after live grant checks. */
  async link(file: StoredFile) {
    const exp = Math.floor(this.now() / 1000) + LINK_TTL_SECONDS;
    const m = this.metadata(file.name, file.mime_type, file.sha256, file.expires_at);
    const sig = await hmac(this.secret, signedValue(file.owner_tag, file.id, exp, m));
    return {
      url: `${this.issuer}/files/${file.owner_tag}/${file.id}?exp=${exp}&sig=${sig}`,
      expires_at: new Date(exp * 1000).toISOString(),
    };
  }
  /** Read a stored file for this exact account and client. */
  async read(owner_tag: string, id: string) {
    if (owner_tag !== (await this.ownerTag())) return null;
    const object = await this.bucket.get(`${PREFIX}${owner_tag}/${id}`);
    if (!object) return null;
    const m = object.customMetadata as unknown as Metadata | undefined;
    if (
      !m ||
      m.account !== this.owner.account ||
      m.client_id !== this.owner.client_id ||
      !(Number(m.expires_at) > this.now())
    ) {
      await object.body.cancel();
      return null;
    }
    return { object, file: storedFromMetadata(owner_tag, id, m, object.size) };
  }
  async purgeOne(file: StoredFile) {
    await this.bucket.delete(`${PREFIX}${file.owner_tag}/${file.id}`);
  }
  /** Delete this account's stored files, optionally only those from one platform. */
  async purge(platform?: string) {
    const prefix = `${PREFIX}${await this.ownerTag()}/`;
    let cursor: string | undefined;
    do {
      const list = await this.bucket.list({
        prefix,
        cursor,
        limit: 1000,
        include: ["customMetadata"],
      });
      const keys = list.objects
        .filter((o) => !platform || o.customMetadata?.platform === platform)
        .map((o) => o.key);
      if (keys.length) await this.bucket.delete(keys);
      cursor = list.truncated ? list.cursor : undefined;
    } while (cursor);
  }
}

function storedFromMetadata(
  owner_tag: string,
  id: string,
  m: Metadata,
  bytes: number,
): StoredFile {
  return {
    owner_tag,
    id,
    name: decodeURIComponent(m.name),
    mime_type: m.mime,
    bytes,
    sha256: m.sha256,
    expires_at: Number(m.expires_at),
  };
}

/**
 * Verify a signed file link. Returns the object and its owner; the caller must still
 * confirm the grant is live before streaming bytes.
 */
export async function openSignedFile(
  env: FileStoreEnv,
  path: string,
  params: URLSearchParams,
  now = Date.now(),
) {
  if (!env.FILE_STORE) throw unavailable();
  const match = /^\/files\/([a-f0-9]{32})\/([a-f0-9]{64})$/.exec(path);
  const exp = Number(params.get("exp")),
    sig = params.get("sig") ?? "";
  const denied = () =>
    new SuiteError("FILE_LINK_INVALID", "This file link is invalid or has expired.", 403);
  if (
    !match ||
    !/^[a-f0-9]{64}$/.test(sig) ||
    !Number.isSafeInteger(exp) ||
    exp * 1000 <= now ||
    exp * 1000 > now + (LINK_TTL_SECONDS + 60) * 1000
  )
    throw denied();
  const [, owner_tag, id] = match as unknown as [string, string, string];
  const object = await env.FILE_STORE.get(`${PREFIX}${owner_tag}/${id}`);
  if (!object) throw denied();
  const m = object.customMetadata as unknown as Metadata | undefined;
  const valid =
    !!m &&
    m.v === "1" &&
    Number(m.expires_at) > now &&
    (await ownerTag(env.CREDENTIALS_KEY, m.account)) === owner_tag &&
    (await crypto.subtle.verify(
      "HMAC",
      await linkKey(env.CREDENTIALS_KEY),
      hexBytes(sig),
      encoder.encode(signedValue(owner_tag, id, exp, m)),
    ));
  if (!valid) {
    await object.body.cancel();
    throw denied();
  }
  return {
    object,
    owner: { account: m.account, client_id: m.client_id, grant_id: m.grant_id },
    file: storedFromMetadata(owner_tag, id, m, object.size),
  };
}
function hexBytes(value: string) {
  const out = new Uint8Array(value.length / 2);
  for (let i = 0; i < out.length; i++)
    out[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return out;
}
