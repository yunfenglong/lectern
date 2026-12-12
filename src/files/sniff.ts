export type FileKind =
  | "pdf"
  | "image"
  | "docx"
  | "pptx"
  | "xlsx"
  | "zip"
  | "text"
  | "html"
  | "binary";

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((value, i) => bytes[offset + i] === value);

/** The image MIME type proven by magic bytes, never the platform's header alone. */
export function imageType(bytes: Uint8Array): string | undefined {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  )
    return "image/webp";
  return undefined;
}

const textTypes =
  /^(?:text\/(?:plain|markdown|csv|tab-separated-values|x-[\w.+-]+)|application\/(?:json|xml|x-yaml|yaml|x-ipynb\+json))$/i;
const textExtensions =
  /\.(?:txt|md|markdown|csv|tsv|json|xml|ya?ml|ipynb|py|java|c|h|cpp|hpp|cs|js|mjs|ts|tsx|jsx|go|rs|rb|php|sql|r|m|swift|kt|scala|sh|tex|bib|log)$/i;

function utf8(bytes: Uint8Array) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
    return /[\u0000-\u0008\u000E-\u001F]/u.test(text) ? undefined : text;
  } catch {
    return undefined;
  }
}

/** Classify by content first; names and declared types only refine ZIP and text containers. */
export function sniff(bytes: Uint8Array, name: string, declared: string) {
  const mime = declared.split(";")[0]!.trim().toLowerCase();
  const lower = name.toLowerCase();
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]))
    return { kind: "pdf" as const, mime: "application/pdf" };
  const image = imageType(bytes);
  if (image) return { kind: "image" as const, mime: image };
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    if (lower.endsWith(".docx") || mime.includes("wordprocessingml"))
      return {
        kind: "docx" as const,
        mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      };
    if (lower.endsWith(".pptx") || mime.includes("presentationml"))
      return {
        kind: "pptx" as const,
        mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      };
    if (lower.endsWith(".xlsx") || mime.includes("spreadsheetml"))
      return {
        kind: "xlsx" as const,
        mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      };
    return { kind: "zip" as const, mime: mime || "application/zip" };
  }
  if (/html/.test(mime) || /\.html?$/.test(lower))
    return { kind: "html" as const, mime: "text/html" };
  if (
    (textTypes.test(mime) || textExtensions.test(lower)) &&
    utf8(bytes.subarray(0, 64 * 1024)) !== undefined
  )
    return {
      kind: "text" as const,
      mime: textTypes.test(mime) ? mime : "text/plain",
    };
  return { kind: "binary" as const, mime: mime || "application/octet-stream" };
}

export function decodeText(bytes: Uint8Array) {
  return utf8(bytes);
}
