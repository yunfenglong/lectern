import { z } from "zod";
import { publicError } from "../errors.ts";
import { base64, isLearningFile, type LearningFile } from "../platforms/read/files.ts";
import { extractable, extractText, type TextExtract } from "./extract.ts";
import {
  BUFFER_MAX_BYTES,
  IMAGE_INLINE_MAX_BYTES,
  IMAGE_INLINE_MAX_COUNT,
  INLINE_BATCH_MAX_BYTES,
  INLINE_FILE_MAX_BYTES,
  TEXT_INLINE_MAX_BYTES,
} from "./limits.ts";
import { decodeText, sniff } from "./sniff.ts";
import type { FileStore, StoredFile } from "./store.ts";
import { deliveryProfile, type DeliveryProfile } from "./clients.ts";

export const deliveryModes = ["auto", "text", "inline", "link"] as const;
export type DeliveryMode = (typeof deliveryModes)[number];
export const deliverySchema = z
  .enum(deliveryModes)
  .default("auto")
  .describe(
    "auto: extracted text plus the best file form for its size; text: text only; inline: embed bytes up to 16 MiB; link: temporary download link.",
  );
export const textPageSchema = z
  .number()
  .int()
  .min(1)
  .max(10000)
  .default(1)
  .describe("First page, slide or sheet of extracted text to return.");

export type ContentBlock =
  | { type: "image"; data: string; mimeType: string }
  | {
      type: "resource";
      resource:
        | { uri: string; mimeType: string; blob: string }
        | { uri: string; mimeType: string; text: string };
    }
  | {
      type: "resource_link";
      uri: string;
      name: string;
      mimeType: string;
      size: number;
      description: string;
    };

export interface DeliveryOptions {
  mode?: DeliveryMode;
  /** Extract document text (single-file tools). */
  extract?: boolean;
  textPage?: number;
  store?: FileStore;
  /** Client-family defaults for `auto`; explicit modes take precedence. */
  profile?: DeliveryProfile;
}
type Delivery =
  | "image"
  | "embedded"
  | "embedded_text"
  | "link"
  | "metadata_only";
interface FileMetadata {
  name: string;
  mime_type: string;
  bytes: number;
  sha256: string;
  uri: string;
  delivery: Delivery;
  link?: { url: string; expires_at: string; stored_until: string };
  text?: TextExtract & { source: "untrusted_platform_content" };
  text_error?: { code: string; message: string };
  note?: string;
}

/**
 * Turn LearningFile values in a tool result into MCP content blocks. Every file keeps a
 * metadata entry in the structured result, so clients that ignore binary content still see
 * what exists, any extracted text and how to fetch the original.
 */
export async function deliverFiles(value: unknown, options: DeliveryOptions = {}) {
  const mode = options.mode ?? "auto";
  const profile = options.profile ?? deliveryProfile();
  // Profiles only change auto delivery, and only where a link can replace an embed.
  const embedBinary = mode !== "auto" || profile.embedBinary || !options.store;
  const content: ContentBlock[] = [];
  let inlineBytes = 0,
    images = 0;
  // Without a store, keep the legacy 16 MiB embedded batch so no file loses its only route.
  const budget =
    mode === "inline" || !options.store ? BUFFER_MAX_BYTES : INLINE_BATCH_MAX_BYTES;
  const fits = (bytes: number) => inlineBytes + bytes <= budget;

  async function link(
    file: LearningFile,
    meta: FileMetadata,
    stored?: StoredFile,
  ) {
    const store = options.store!;
    stored ??=
      file.stored ?? (await store.put(file.data!, file.name, file.mime_type, file.sha256));
    const uri = `lectern-file://stored/${stored.owner_tag}/${stored.id}/${encodeURIComponent(stored.name)}`;
    const signed = await store.link(stored);
    meta.uri = uri;
    meta.delivery = "link";
    meta.link = {
      ...signed,
      stored_until: new Date(stored.expires_at).toISOString(),
    };
    content.push({
      type: "resource_link",
      uri,
      name: stored.name,
      mimeType: stored.mime_type,
      size: stored.bytes,
      description: `Temporary copy until ${meta.link.stored_until}. Read this resource URI, or download ${signed.url} before ${signed.expires_at}.`,
    });
  }
  function embed(file: LearningFile, meta: FileMetadata, mimeType: string) {
    inlineBytes += file.bytes;
    meta.delivery = "embedded";
    content.push({
      type: "resource",
      resource: { uri: file.uri, mimeType, blob: base64(file.data!) },
    });
  }

  async function deliver(file: LearningFile): Promise<FileMetadata> {
    const meta: FileMetadata = {
      name: file.name,
      mime_type: file.mime_type,
      bytes: file.bytes,
      sha256: file.sha256,
      uri: file.uri,
      delivery: "metadata_only",
    };
    if (!file.data) {
      // Streamed straight to the store: too large for memory, embedding or extraction.
      if (options.store && file.stored) await link(file, meta, file.stored);
      if (options.extract)
        meta.note = "Text extraction is limited to files of 16 MiB or less.";
      return meta;
    }
    const kind = sniff(file.data, file.name, file.mime_type);
    meta.mime_type = kind.kind === "binary" || kind.kind === "zip" ? meta.mime_type : kind.mime;
    const smallText =
      kind.kind === "text" &&
      file.bytes <= TEXT_INLINE_MAX_BYTES &&
      !(mode === "auto" && profile.structuredText);
    let extracted = false;
    if (
      mode !== "inline" &&
      (options.extract ||
        mode === "text" ||
        (mode === "auto" && profile.structuredText && kind.kind === "text")) &&
      extractable(kind.kind) &&
      !smallText
    ) {
      try {
        meta.text = {
          ...(await extractText(file.data, kind.kind, options.textPage ?? 1)),
          source: "untrusted_platform_content",
        };
        extracted = true;
      } catch (error) {
        const { code, message } = publicError(error);
        meta.text_error = { code, message };
      }
    }
    if (mode === "link") {
      if (options.store) await link(file, meta);
      else {
        meta.note = "Temporary file storage is not configured; the file is embedded instead.";
        embed(file, meta, meta.mime_type);
      }
      return meta;
    }
    if (
      kind.kind === "image" &&
      mode !== "text" &&
      (mode !== "auto" || profile.images) &&
      file.bytes <= IMAGE_INLINE_MAX_BYTES &&
      images < IMAGE_INLINE_MAX_COUNT &&
      fits(file.bytes)
    ) {
      images++;
      inlineBytes += file.bytes;
      meta.delivery = "image";
      content.push({ type: "image", data: base64(file.data), mimeType: kind.mime });
      return meta;
    }
    if (smallText && fits(file.bytes)) {
      const text = decodeText(file.data);
      if (text !== undefined) {
        inlineBytes += file.bytes;
        meta.delivery = "embedded_text";
        content.push({
          type: "resource",
          resource: { uri: file.uri, mimeType: kind.mime, text },
        });
        return meta;
      }
    }
    if (mode === "inline") {
      if (fits(file.bytes)) embed(file, meta, meta.mime_type);
      else if (options.store) await link(file, meta);
      else meta.note = "This response already embeds the maximum number of bytes.";
      return meta;
    }
    if (mode === "text") {
      if (options.store) await link(file, meta);
      if (!extracted && !meta.text_error)
        meta.note = "Text is not available for this file type.";
      return meta;
    }
    // auto
    if (
      !extracted &&
      embedBinary &&
      file.bytes <= INLINE_FILE_MAX_BYTES &&
      fits(file.bytes)
    ) {
      embed(file, meta, meta.mime_type);
      return meta;
    }
    if (options.store) await link(file, meta);
    else if (fits(file.bytes)) embed(file, meta, meta.mime_type);
    else meta.note = "Retry this file alone or use delivery \"text\".";
    return meta;
  }

  async function visit(v: unknown): Promise<unknown> {
    if (isLearningFile(v)) return deliver(v);
    if (Array.isArray(v)) {
      const out = [];
      for (const item of v) out.push(await visit(item));
      return out;
    }
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, item] of Object.entries(v)) out[k] = await visit(item);
      return out;
    }
    return v;
  }
  return { metadata: await visit(value), content };
}
