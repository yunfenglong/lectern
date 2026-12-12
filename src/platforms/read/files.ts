import { SuiteError } from "../../errors.ts";
import { OutputBoundary } from "../../security/output.ts";
import { BUFFER_MAX_BYTES, REMOTE_MAX_BYTES } from "../../files/limits.ts";
import { scanForCredentials } from "../../files/scan.ts";
import { currentFileStore } from "../../files/scope.ts";
import type { StoredFile } from "../../files/store.ts";

const generatedFiles = new WeakSet<object>();
/** Largest file read into Worker memory. Larger Ed/Moodle files stream to the file store. */
export const MAX_FILE_BYTES = BUFFER_MAX_BYTES;
export interface LearningFile {
  kind: "learning_file";
  name: string;
  mime_type: string;
  bytes: number;
  sha256: string;
  uri: string;
  /** In-memory bytes (at most MAX_FILE_BYTES). */
  data?: Uint8Array;
  /** Already streamed to the temporary file store. */
  stored?: StoredFile;
}
export function base64(bytes: Uint8Array) {
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 0x8000)
    parts.push(
      String.fromCharCode.apply(
        null,
        bytes.subarray(offset, offset + 0x8000) as unknown as number[],
      ),
    );
  return btoa(parts.join(""));
}
const incomplete = () =>
  new SuiteError(
    "FILE_INCOMPLETE",
    "The platform returned an incomplete file. Retry the download.",
    502,
  );
const tooLarge = (limit: number) =>
  new SuiteError(
    "FILE_TOO_LARGE",
    limit > MAX_FILE_BYTES
      ? `Remote files are limited to ${limit / 1024 / 1024} MiB.`
      : "This file exceeds the remote download limit.",
  );
function checkResponse(response: Response) {
  if (!response.ok)
    throw new SuiteError(
      "FILE_UNAVAILABLE",
      "The platform could not return this file.",
      502,
    );
  if (response.status === 206 || response.headers.has("content-range"))
    throw new SuiteError(
      "FILE_INCOMPLETE",
      "The platform returned only part of this file. Retry the download.",
      502,
    );
}
function declaredLength(response: Response) {
  const encoding = response.headers.get("content-encoding");
  const length = Number(response.headers.get("content-length"));
  return response.headers.has("content-length") &&
    Number.isSafeInteger(length) &&
    length >= 0 &&
    (!encoding || encoding.toLowerCase() === "identity")
    ? length
    : undefined;
}
function join(chunks: Uint8Array[], size: number) {
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
export async function responseBytes(
  response: Response,
  limit = MAX_FILE_BYTES,
) {
  try {
    checkResponse(response);
  } catch (error) {
    await response.body?.cancel();
    throw error;
  }
  const length = Number(response.headers.get("content-length"));
  if (length > limit) {
    await response.body?.cancel();
    throw tooLarge(limit);
  }
  const reader = response.body?.getReader();
  if (!reader && length > 0) throw incomplete();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > limit) {
      await reader.cancel();
      throw tooLarge(limit);
    }
    chunks.push(chunk.value);
  }
  const expected = declaredLength(response);
  if (expected !== undefined && size !== expected) throw incomplete();
  return join(chunks, size);
}
function cleanName(name: string) {
  return (
    name
      .replaceAll("\\", "/")
      .split("/")
      .at(-1)
      ?.replace(/[\u0000-\u001f\u007f]/g, "")
      .trim() || "file"
  );
}
const cleanType = (mimeType: string) =>
  mimeType.split(";")[0]?.trim().toLowerCase() || "application/octet-stream";
function register(file: LearningFile) {
  generatedFiles.add(file);
  return file;
}
export async function learningFile(
  bytes: Uint8Array,
  name: string,
  mimeType: string,
  output: OutputBoundary,
): Promise<LearningFile> {
  if (bytes.length > MAX_FILE_BYTES)
    throw new SuiteError(
      "FILE_TOO_LARGE",
      "Files held in memory are limited to 16 MiB each.",
    );
  // Never turn a login page or a session-bearing response into a downloadable artifact.
  scanForCredentials(bytes, output);
  const safeName = cleanName(name);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const sha256 = [...hash].map((v) => v.toString(16).padStart(2, "0")).join("");
  return register({
    kind: "learning_file",
    name: safeName,
    mime_type: cleanType(mimeType),
    bytes: bytes.length,
    sha256,
    uri: `lectern-file://inline/${sha256}/${encodeURIComponent(safeName)}`,
    data: bytes,
  });
}

/**
 * Read a platform file. Files up to MAX_FILE_BYTES stay in memory; larger files stream
 * into the temporary file store (when configured) up to REMOTE_MAX_BYTES.
 */
export async function learningFileFromResponse(
  response: Response,
  name: string,
  mimeType: string,
  output: OutputBoundary,
): Promise<LearningFile> {
  const store = currentFileStore();
  const limit = store ? REMOTE_MAX_BYTES : MAX_FILE_BYTES;
  try {
    checkResponse(response);
  } catch (error) {
    await response.body?.cancel();
    throw error;
  }
  const length = Number(response.headers.get("content-length"));
  if (length > limit) {
    await response.body?.cancel();
    throw tooLarge(limit);
  }
  const reader = response.body?.getReader();
  if (!reader && length > 0) throw incomplete();
  if (!reader) return learningFile(new Uint8Array(), name, mimeType, output);
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done)
      return finish(join(chunks, size), response, name, mimeType, output);
    size += chunk.value.length;
    chunks.push(chunk.value);
    if (size > MAX_FILE_BYTES) break;
  }
  if (!store) {
    await reader.cancel();
    throw tooLarge(MAX_FILE_BYTES);
  }
  const safeName = cleanName(name),
    type = cleanType(mimeType);
  const stored = await store.putStream(
    chunks,
    reader,
    safeName,
    type,
    output,
    limit,
    declaredLength(response) ?? 0,
  );
  const expected = declaredLength(response);
  if (expected !== undefined && stored.bytes !== expected) {
    await store.purgeOne(stored);
    throw incomplete();
  }
  return register({
    kind: "learning_file",
    name: safeName,
    mime_type: type,
    bytes: stored.bytes,
    sha256: stored.sha256,
    uri: `lectern-file://stored/${stored.owner_tag}/${stored.id}/${encodeURIComponent(safeName)}`,
    stored,
  });
}
function finish(
  bytes: Uint8Array,
  response: Response,
  name: string,
  mimeType: string,
  output: OutputBoundary,
) {
  const expected = declaredLength(response);
  if (expected !== undefined && bytes.length !== expected) throw incomplete();
  return learningFile(bytes, name, mimeType, output);
}

/** Bytes a batch holds in memory; streamed files are delivered as links and count as zero. */
export const heldBytes = (file: LearningFile) => (file.data ? file.bytes : 0);

export function isLearningFile(value: unknown): value is LearningFile {
  return !!value && typeof value === "object" && generatedFiles.has(value);
}
