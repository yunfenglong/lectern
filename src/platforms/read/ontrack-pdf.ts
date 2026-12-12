import { SuiteError } from "../../errors.ts";
import {
  PAGE_BREAK,
  PDF_CONVERTER,
  cleanText,
  pdfMarkdown,
} from "../../files/extract.ts";

// Match the pinned OnTrack converter and its limits; retain remote pagination.
export async function taskMarkdown(
  bytes: Uint8Array,
  title: string,
  start: number,
  count: number,
) {
  const { body, pages } = await pdfMarkdown(bytes, "Task sheet");
  if (start > pages)
    throw new SuiteError(
      "INVALID_INPUT",
      "The selected page is outside this task sheet.",
    );
  const end = Math.min(pages, start + count - 1);
  const markdown = `# ${cleanText(title).replace(/\s+/gu, " ")}\n\n${body
    .split(PAGE_BREAK)
    .slice(start - 1, end)
    .join(PAGE_BREAK)}\n`;
  if (new TextEncoder().encode(markdown).length > 4 * 1024 * 1024)
    throw new SuiteError("FILE_TOO_LARGE", "Task-sheet Markdown exceeds 4 MiB.");
  return {
    markdown,
    total_pages: pages,
    first_page: start,
    last_page: end,
    next_page: end < pages ? end + 1 : null,
    coverage: "extractable_text",
    converter: PDF_CONVERTER,
    reason:
      "Scanned pages and images require the PDF; this converter does not perform OCR.",
  };
}
