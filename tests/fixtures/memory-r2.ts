/** Minimal in-memory R2 bucket covering the operations FileStore uses. */
interface Stored {
  data: Uint8Array;
  customMetadata?: Record<string, string>;
  httpMetadata?: R2HTTPMetadata;
  uploaded: Date;
}
async function bytesOf(value: unknown): Promise<Uint8Array> {
  if (value instanceof Uint8Array) return value.slice();
  if (value instanceof ArrayBuffer) return new Uint8Array(value.slice(0));
  if (value instanceof ReadableStream)
    return new Uint8Array(await new Response(value).arrayBuffer());
  if (typeof value === "string") return new TextEncoder().encode(value);
  throw new Error("unsupported value");
}
function body(item: Stored, key: string) {
  return {
    key,
    size: item.data.length,
    customMetadata: item.customMetadata,
    httpMetadata: item.httpMetadata,
    uploaded: item.uploaded,
    body: new Response(item.data.slice()).body!,
    arrayBuffer: async () => item.data.slice().buffer,
  };
}
export class MemoryR2 {
  objects = new Map<string, Stored>();
  partSizes: number[] = [];
  aborted = 0;
  private clock = 0;
  async put(key: string, value: unknown, options: R2PutOptions = {}) {
    this.objects.set(key, {
      data: await bytesOf(value),
      customMetadata: options.customMetadata as Record<string, string>,
      httpMetadata: options.httpMetadata as R2HTTPMetadata,
      uploaded: new Date(++this.clock),
    });
    return {} as R2Object;
  }
  async get(key: string) {
    const item = this.objects.get(key);
    return item ? body(item, key) : null;
  }
  async delete(keys: string | string[]) {
    for (const key of Array.isArray(keys) ? keys : [keys])
      this.objects.delete(key);
  }
  async list(options: R2ListOptions = {}) {
    const all = [...this.objects.entries()]
      .filter(([key]) => key.startsWith(options.prefix ?? ""))
      .sort(([a], [b]) => a.localeCompare(b));
    const start = Number(options.cursor ?? 0),
      limit = options.limit ?? 1000;
    const page = all.slice(start, start + limit);
    return {
      objects: page.map(([key, item]) => ({
        key,
        size: item.data.length,
        uploaded: item.uploaded,
        customMetadata: item.customMetadata,
      })),
      truncated: start + limit < all.length,
      cursor: String(start + limit),
      delimitedPrefixes: [],
    };
  }
  async createMultipartUpload(key: string, options: R2MultipartOptions = {}) {
    const parts = new Map<number, Uint8Array>();
    return {
      uploadPart: async (partNumber: number, value: unknown) => {
        const data = await bytesOf(value);
        this.partSizes.push(data.length);
        parts.set(partNumber, data);
        return { partNumber, etag: String(partNumber) };
      },
      complete: async (uploaded: { partNumber: number }[]) => {
        const chunks = uploaded.map((p) => parts.get(p.partNumber)!);
        const size = chunks.reduce((n, c) => n + c.length, 0);
        const data = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          data.set(chunk, offset);
          offset += chunk.length;
        }
        this.objects.set(key, {
          data,
          customMetadata: options.customMetadata as Record<string, string>,
          httpMetadata: options.httpMetadata as R2HTTPMetadata,
          uploaded: new Date(++this.clock),
        });
      },
      abort: async () => {
        this.aborted++;
      },
    };
  }
  asBucket() {
    return this as unknown as R2Bucket;
  }
}
