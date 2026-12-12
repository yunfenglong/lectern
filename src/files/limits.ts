const MiB = 1024 * 1024;
/** Largest file held in Worker memory; also the legacy inline limit when no file store is bound. */
export const BUFFER_MAX_BYTES = 16 * MiB;
/** Largest platform file streamed into the temporary file store. */
export const REMOTE_MAX_BYTES = 100 * MiB;
/** Automatic embedded MCP binary resource limits. */
export const INLINE_FILE_MAX_BYTES = 4 * MiB;
export const INLINE_BATCH_MAX_BYTES = 8 * MiB;
export const IMAGE_INLINE_MAX_BYTES = 1 * MiB;
export const IMAGE_INLINE_MAX_COUNT = 4;
export const TEXT_INLINE_MAX_BYTES = 512 * 1024;
/** Document text extraction limits. */
export const EXTRACT_MAX_BYTES = BUFFER_MAX_BYTES;
export const EXTRACT_MAX_PAGES = 200;
export const EXTRACT_MAX_TEXT_BYTES = 4 * MiB;
export const EXTRACT_PAGE_CHARS = 60_000;
export const OOXML_MAX_EXPANDED_BYTES = 48 * MiB;
export const OOXML_MAX_ENTRIES = 2_000;
/** Temporary file store lifetimes and per-account quota. */
export const LINK_TTL_SECONDS = 600;
export const STORED_TTL_SECONDS = 24 * 3600;
export const STORE_MAX_OBJECTS = 200;
export const STORE_MAX_BYTES = 1024 * MiB;
/** Remote file transfers may exceed the 15-second API timeout. */
export const FILE_TRANSFER_TIMEOUT_MS = 120_000;
