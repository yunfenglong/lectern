import { SuiteError } from "../errors.ts";
import type { OutputBoundary } from "../security/output.ts";

const WINDOW = 1024 * 1024;
const OVERLAP = 64 * 1024;
const refused = () =>
  new SuiteError(
    "FILE_CONTAINS_CREDENTIALS",
    "This file contains credential material and cannot be returned.",
    403,
  );

/**
 * Detect session or credential material without decoding a whole binary file at once.
 * Windows overlap so a remembered secret split across chunks is still found.
 */
export class CredentialScanner {
  private tail = new Uint8Array();
  private readonly decoder = new TextDecoder();
  constructor(private readonly output: OutputBoundary) {}
  push(chunk: Uint8Array) {
    for (let offset = 0; offset < chunk.length; offset += WINDOW) {
      const part = chunk.subarray(offset, offset + WINDOW);
      const joined = new Uint8Array(this.tail.length + part.length);
      joined.set(this.tail);
      joined.set(part, this.tail.length);
      const text = this.decoder.decode(joined);
      if (this.output.redact(text) !== text) throw refused();
      this.tail = joined.slice(Math.max(0, joined.length - OVERLAP));
    }
  }
}

export function scanForCredentials(bytes: Uint8Array, output: OutputBoundary) {
  new CredentialScanner(output).push(bytes);
}
