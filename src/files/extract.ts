import pdf2md from "@opendocsg/pdf2md";
import { unzipSync } from "fflate";
import { parse } from "node-html-parser";
import { SuiteError } from "../errors.ts";
import {
  EXTRACT_MAX_BYTES,
  EXTRACT_MAX_PAGES,
  EXTRACT_MAX_TEXT_BYTES,
  EXTRACT_PAGE_CHARS,
  OOXML_MAX_ENTRIES,
  OOXML_MAX_EXPANDED_BYTES,
} from "./limits.ts";
import { decodeText, type FileKind } from "./sniff.ts";

export const PDF_CONVERTER = "@opendocsg/pdf2md@0.2.7";
export const PAGE_BREAK = "<!-- PAGE_BREAK -->";

export function cleanText(value: string) {
  return value
    .replace(/\x1B\[[0-?]*[ -/]*[@-~]/gu, "")
    .replace(/\r\n?/gu, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/gu, "")
    .trim();
}

const tooLarge = (label: string) =>
  new SuiteError(
    "FILE_TOO_LARGE",
    `${label} text exceeds ${EXTRACT_MAX_TEXT_BYTES / 1024 / 1024} MiB.`,
  );
function boundedText(text: string, label: string) {
  if (new TextEncoder().encode(text).length > EXTRACT_MAX_TEXT_BYTES)
    throw tooLarge(label);
  return text;
}

/** Convert a PDF with the pinned OnTrack converter; scanned pages remain image-only. */
export async function pdfMarkdown(
  bytes: Uint8Array,
  label = "PDF",
): Promise<{ body: string; pages: number }> {
  let pages = 0;
  let document:
    | {
        cleanup?: (keepFonts?: boolean) => Promise<void>;
        destroy?: () => Promise<void>;
      }
    | undefined;
  try {
    const body = cleanText(
      await pdf2md(bytes.slice(), {
        documentParsed(value) {
          document = value;
          pages = value.numPages;
          if (pages < 1 || pages > EXTRACT_MAX_PAGES)
            throw new SuiteError(
              "FILE_TOO_LARGE",
              `${label}s are limited to ${EXTRACT_MAX_PAGES} pages.`,
            );
        },
      }),
    );
    if (!body)
      throw new SuiteError(
        "UPSTREAM_CONTRACT_ERROR",
        `${label} contains no extractable text.`,
        502,
      );
    return { body: boundedText(body, label), pages };
  } catch (error) {
    if (error instanceof SuiteError) throw error;
    throw new SuiteError(
      "UPSTREAM_CONTRACT_ERROR",
      "This file could not be converted to text.",
      502,
    );
  } finally {
    await document?.cleanup?.(false).catch(() => {});
    await document?.destroy?.().catch(() => {});
  }
}

const entities: Record<string, string> = {
  lt: "<",
  gt: ">",
  amp: "&",
  quot: '"',
  apos: "'",
};
function xmlText(value: string) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref[0] === "#") {
      const code =
        ref[1]?.toLowerCase() === "x"
          ? parseInt(ref.slice(2), 16)
          : parseInt(ref.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    }
    return entities[ref.toLowerCase()] ?? whole;
  });
}
/** Text runs of each paragraph element, e.g. w:p/w:t or a:p/a:t. */
function paragraphs(xml: string, paragraph: string, run: string) {
  const out: string[] = [];
  const blocks = xml.match(
    new RegExp(`<${paragraph}(?:\\s[^>]*)?>[\\s\\S]*?</${paragraph}>`, "g"),
  );
  for (const block of blocks ?? []) {
    const text = block
      .replace(/<w:tab\/>|<a:tab\/>/g, "<t>\t</t>")
      .replace(/<w:br\/>|<a:br\/>/g, "<t>\n</t>")
      .match(new RegExp(`<(?:${run}|t)(?:\\s[^>]*)?>([\\s\\S]*?)</(?:${run}|t)>`, "g"))
      ?.map((v) => xmlText(v.replace(/<[^>]+>/g, "")))
      .join("");
    const heading = /<w:pStyle w:val="(?:Heading|heading)(\d)"/.exec(block);
    if (text?.trim())
      out.push(
        heading ? `${"#".repeat(Math.min(6, Number(heading[1])))} ${text}` : text,
      );
  }
  return out;
}

/** Unpack only the XML parts a converter needs; declared sizes bound inflated output. */
function ooxml(bytes: Uint8Array, wanted: (name: string) => boolean) {
  let entries = 0,
    expanded = 0;
  const invalid = () =>
    new SuiteError(
      "UPSTREAM_CONTRACT_ERROR",
      "This Office document could not be read.",
      502,
    );
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter(file) {
        if (++entries > OOXML_MAX_ENTRIES)
          throw new SuiteError(
            "FILE_TOO_LARGE",
            "This Office document has too many parts.",
          );
        if (!wanted(file.name)) return false;
        expanded += file.originalSize;
        if (expanded > OOXML_MAX_EXPANDED_BYTES)
          throw new SuiteError(
            "FILE_TOO_LARGE",
            "This Office document expands beyond the extraction limit.",
          );
        return true;
      },
    });
  } catch (error) {
    if (error instanceof SuiteError) throw error;
    throw invalid();
  }
  const decoder = new TextDecoder();
  return Object.fromEntries(
    Object.entries(files).map(([name, data]) => [name, decoder.decode(data)]),
  );
}
const numbered = (prefix: string, suffix: string) => (name: string) =>
  name.startsWith(prefix) && name.endsWith(suffix)
    ? Number(name.slice(prefix.length, -suffix.length))
    : NaN;

function docxPages(bytes: Uint8Array) {
  const xml = ooxml(bytes, (n) => n === "word/document.xml")["word/document.xml"];
  if (!xml)
    throw new SuiteError(
      "UPSTREAM_CONTRACT_ERROR",
      "This Word document has no main body.",
      502,
    );
  return chunk(paragraphs(xml, "w:p", "w:t"));
}
function pptxPages(bytes: Uint8Array) {
  const slide = numbered("ppt/slides/slide", ".xml"),
    notes = numbered("ppt/notesSlides/notesSlide", ".xml");
  const parts = ooxml(
    bytes,
    (n) => Number.isInteger(slide(n)) || Number.isInteger(notes(n)),
  );
  const slides = Object.keys(parts)
    .filter((n) => Number.isInteger(slide(n)))
    .sort((a, b) => slide(a) - slide(b));
  if (slides.length > EXTRACT_MAX_PAGES)
    throw new SuiteError(
      "FILE_TOO_LARGE",
      `Presentations are limited to ${EXTRACT_MAX_PAGES} slides.`,
    );
  return slides.map((name) => {
    const n = slide(name);
    const body = paragraphs(parts[name]!, "a:p", "a:t").join("\n");
    const note = parts[`ppt/notesSlides/notesSlide${n}.xml`];
    const noteText = note
      ? paragraphs(note, "a:p", "a:t")
          .filter((v) => !/^\d+$/.test(v.trim()))
          .join("\n")
      : "";
    return `## Slide ${n}\n\n${body}${noteText ? `\n\nNotes:\n${noteText}` : ""}`;
  });
}
function xlsxPages(bytes: Uint8Array) {
  const sheet = numbered("xl/worksheets/sheet", ".xml");
  const parts = ooxml(
    bytes,
    (n) =>
      n === "xl/sharedStrings.xml" ||
      n === "xl/workbook.xml" ||
      Number.isInteger(sheet(n)),
  );
  const shared = (parts["xl/sharedStrings.xml"]?.match(/<si>[\s\S]*?<\/si>/g) ?? []).map(
    (si) =>
      (si.match(/<t(?:\s[^>]*)?>[\s\S]*?<\/t>/g) ?? [])
        .map((t) => xmlText(t.replace(/<[^>]+>/g, "")))
        .join(""),
  );
  const names = [
    ...(parts["xl/workbook.xml"] ?? "").matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g),
  ].map((m) => xmlText(m[1]!));
  const sheets = Object.keys(parts)
    .filter((n) => Number.isInteger(sheet(n)))
    .sort((a, b) => sheet(a) - sheet(b));
  if (sheets.length > EXTRACT_MAX_PAGES)
    throw new SuiteError(
      "FILE_TOO_LARGE",
      `Workbooks are limited to ${EXTRACT_MAX_PAGES} sheets.`,
    );
  return sheets.map((name, index) => {
    const rows = (parts[name]!.match(/<row\b[\s\S]*?<\/row>/g) ?? []).map((row) =>
      (row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) ?? [])
        .map((cell) => {
          const type = /\bt="(\w+)"/.exec(cell)?.[1];
          const value = /<v>([\s\S]*?)<\/v>/.exec(cell)?.[1];
          const inline = /<is>([\s\S]*?)<\/is>/.exec(cell)?.[1];
          const text =
            type === "s"
              ? (shared[Number(value)] ?? "")
              : inline !== undefined
                ? inline.replace(/<[^>]+>/g, "")
                : (value ?? "");
          return xmlText(text).replace(/[\t\n]+/g, " ");
        })
        .join("\t"),
    );
    const title =
      names.length === sheets.length ? names[index] : `Sheet ${sheet(name)}`;
    return `## ${title}\n\n${rows.join("\n")}`;
  });
}

/** Split unpaginated text into pages at paragraph boundaries. */
function chunk(blocks: string[]) {
  const pages: string[] = [];
  let current = "";
  for (const block of blocks) {
    if (current && current.length + block.length + 2 > EXTRACT_PAGE_CHARS) {
      pages.push(current);
      current = "";
    }
    current += (current ? "\n\n" : "") + block;
  }
  if (current) pages.push(current);
  return pages;
}

export interface TextExtract {
  format: "markdown" | "text";
  text: string;
  first_page: number;
  last_page: number;
  total_pages: number;
  next_page: number | null;
  truncated: boolean;
  coverage: "extractable_text";
  converter: string;
  note: string;
}

export function extractable(kind: FileKind) {
  return ["pdf", "docx", "pptx", "xlsx", "text", "html"].includes(kind);
}

/** Extract text pages and return one bounded window starting at `start` (1-based). */
export async function extractText(
  bytes: Uint8Array,
  kind: FileKind,
  start = 1,
): Promise<TextExtract> {
  if (bytes.length > EXTRACT_MAX_BYTES)
    throw new SuiteError(
      "FILE_TOO_LARGE",
      "This file is too large for text extraction. Use the original file.",
    );
  let pages: string[];
  let converter = "lectern-ooxml";
  let format: TextExtract["format"] = "markdown";
  let note =
    "Text only: images, charts, equations and layout are not included.";
  if (kind === "pdf") {
    pages = (await pdfMarkdown(bytes)).body.split(PAGE_BREAK).map(cleanText);
    converter = PDF_CONVERTER;
    note =
      "Scanned pages and images require the original PDF; this converter does not perform OCR.";
  } else if (kind === "docx") pages = docxPages(bytes);
  else if (kind === "pptx") pages = pptxPages(bytes);
  else if (kind === "xlsx") pages = xlsxPages(bytes);
  else if (kind === "html") {
    pages = chunk(
      parse(new TextDecoder().decode(bytes))
        .structuredText.split(/\n{2,}/)
        .filter(Boolean),
    );
    converter = "node-html-parser";
    format = "text";
  } else if (kind === "text") {
    const text = decodeText(bytes);
    if (text === undefined)
      throw new SuiteError(
        "UPSTREAM_CONTRACT_ERROR",
        "This file is not valid UTF-8 text.",
        502,
      );
    pages = chunk(text.split(/\n{2,}/));
    converter = "utf-8";
    format = "text";
    note = "Complete text in pages.";
  } else
    throw new SuiteError(
      "INVALID_INPUT",
      "Text extraction is not available for this file type.",
    );
  pages = pages.map(cleanText);
  boundedText(pages.join("\n\n"), "Document");
  if (!pages.some(Boolean))
    throw new SuiteError(
      "UPSTREAM_CONTRACT_ERROR",
      "This file contains no extractable text.",
      502,
    );
  if (start > pages.length)
    throw new SuiteError(
      "INVALID_INPUT",
      "The selected page is outside this file.",
    );
  const selected: string[] = [];
  let used = 0,
    index = start - 1,
    truncated = false;
  while (index < pages.length) {
    const page = pages[index]!;
    if (selected.length && used + page.length > EXTRACT_PAGE_CHARS) break;
    if (page.length > EXTRACT_PAGE_CHARS) {
      selected.push(page.slice(0, EXTRACT_PAGE_CHARS));
      truncated = true;
      index++;
      break;
    }
    selected.push(page);
    used += page.length;
    index++;
  }
  return {
    format,
    text: selected.join(`\n\n${PAGE_BREAK}\n\n`),
    first_page: start,
    last_page: index,
    total_pages: pages.length,
    next_page: index < pages.length ? index + 1 : null,
    truncated,
    coverage: "extractable_text",
    converter,
    note,
  };
}
