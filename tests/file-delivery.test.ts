import { createHash } from "node:crypto";
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { deliverFiles } from "../src/files/delivery.ts";
import { clientFamily, deliveryProfile } from "../src/files/clients.ts";
import { extractText } from "../src/files/extract.ts";
import {
  BUFFER_MAX_BYTES,
  INLINE_FILE_MAX_BYTES,
  LINK_TTL_SECONDS,
} from "../src/files/limits.ts";
import { scanForCredentials } from "../src/files/scan.ts";
import { fileScope } from "../src/files/scope.ts";
import { sniff } from "../src/files/sniff.ts";
import { FileStore, openSignedFile, ownerTag } from "../src/files/store.ts";
import {
  RECORD_BYTES,
  SEALED_RECORD_BYTES,
  fileKey,
  newNoncePrefix,
  openAll,
  sealAll,
  sealedSize,
} from "../src/files/sealed.ts";
import {
  learningFile,
  learningFileFromResponse,
} from "../src/platforms/read/files.ts";
import { OutputBoundary } from "../src/security/output.ts";
import { MemoryR2 } from "./fixtures/memory-r2.ts";
import { key, taskSheetPdf } from "./support.ts";

const enc = (v: string) => new TextEncoder().encode(v);
const owner = { account: "a".repeat(64), client_id: "client-a", grant_id: "grant-a" };
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const issuer = "https://suite.example";
function store(bucket = new MemoryR2(), who = owner, now?: () => number) {
  return new FileStore(bucket.asBucket(), key, issuer, who, "moodle", now);
}
const file = (bytes: Uint8Array, name: string, type = "application/octet-stream") =>
  learningFile(bytes, name, type, new OutputBoundary());
function docx(paragraphs: string[]) {
  const body = paragraphs
    .map((p, i) =>
      i === 0
        ? `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>${p}</w:t></w:r></w:p>`
        : `<w:p><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`,
    )
    .join("");
  return zipSync({
    "[Content_Types].xml": enc("<Types/>"),
    "word/document.xml": enc(`<w:document><w:body>${body}</w:body></w:document>`),
  });
}

describe("file classification and extraction", () => {
  it("classifies by content before names or platform headers", () => {
    expect(sniff(taskSheetPdf(), "x.bin", "text/html").kind).toBe("pdf");
    expect(sniff(png, "photo.txt", "text/plain")).toEqual({ kind: "image", mime: "image/png" });
    expect(sniff(docx(["A"]), "spec.docx", "application/octet-stream").kind).toBe("docx");
    expect(sniff(enc("a,b\n1,2"), "data.csv", "text/csv").kind).toBe("text");
    expect(sniff(new Uint8Array([0, 1, 2]), "data.csv", "text/csv").kind).toBe("binary");
  });
  it("extracts Word, PowerPoint and Excel text with headings, notes and sheet names", async () => {
    const word = await extractText(docx(["Overview", "Fish &amp; chips"]), "docx");
    expect(word.text).toBe("# Overview\n\nFish & chips");
    const slides = zipSync({
      "ppt/slides/slide2.xml": enc("<p:sld><a:p><a:r><a:t>Second</a:t></a:r></a:p></p:sld>"),
      "ppt/slides/slide1.xml": enc("<p:sld><a:p><a:r><a:t>First</a:t></a:r></a:p></p:sld>"),
      "ppt/notesSlides/notesSlide1.xml": enc("<a:p><a:r><a:t>Speaker note</a:t></a:r></a:p><a:p><a:r><a:t>1</a:t></a:r></a:p>"),
    });
    const deck = await extractText(slides, "pptx");
    expect(deck.total_pages).toBe(2);
    expect(deck.text).toContain("## Slide 1\n\nFirst\n\nNotes:\nSpeaker note");
    expect(deck.text.indexOf("Slide 1")).toBeLessThan(deck.text.indexOf("Slide 2"));
    const book = zipSync({
      "xl/workbook.xml": enc('<workbook><sheets><sheet name="Marks" r:id="rId1"/></sheets></workbook>'),
      "xl/sharedStrings.xml": enc("<sst><si><t>Name</t></si><si><t>Ada</t></si></sst>"),
      "xl/worksheets/sheet1.xml": enc('<sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Score</t></is></c></row><row><c r="A2" t="s"><v>1</v></c><c r="B2"><v>95</v></c></row></sheetData>'),
    });
    expect((await extractText(book, "xlsx")).text).toBe("## Marks\n\nName\tScore\nAda\t95");
  });
  it("pages long documents and continues from text_page", async () => {
    const paragraphs = Array.from({ length: 30 }, (_, i) => `${i}:${"x".repeat(5000)}`);
    const first = await extractText(docx(paragraphs), "docx");
    expect(first.total_pages).toBeGreaterThan(1);
    expect(first.next_page).toBe(2);
    const second = await extractText(docx(paragraphs), "docx", 2);
    expect(second.first_page).toBe(2);
    expect(second.text).not.toMatch(/(?:^|\n)0:x/);
    await expect(extractText(docx(["a"]), "docx", 5)).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
  it("bounds inflated Office parts by their declared sizes", async () => {
    const bomb = zipSync({ "word/document.xml": new Uint8Array(60 * 1024 * 1024) });
    await expect(extractText(bomb, "docx")).rejects.toMatchObject({ code: "FILE_TOO_LARGE" });
  });
  it("finds a remembered secret split across scan windows", () => {
    const output = new OutputBoundary();
    output.remember("a-real-session-secret");
    const bytes = new Uint8Array(1024 * 1024 + 20);
    bytes.set(enc("a-real-session-secret"), 1024 * 1024 - 10);
    expect(() => scanForCredentials(bytes, output)).toThrow(
      expect.objectContaining({ code: "FILE_CONTAINS_CREDENTIALS" }),
    );
  });
});

describe("MCP file delivery", () => {
  it("uses image, text and embedded content without a store, keeping the legacy 16 MiB route", async () => {
    const result = await deliverFiles(
      {
        image: await file(png, "chart.png", "application/octet-stream"),
        notes: await file(enc("# Notes"), "notes.md", "text/markdown"),
        sheet: await file(taskSheetPdf(), "task.pdf", "application/pdf"),
        big: await file(new Uint8Array(INLINE_FILE_MAX_BYTES + 1), "big.bin"),
      },
      { extract: true },
    );
    expect(result.content.map((c) => c.type)).toEqual(["image", "resource", "resource", "resource"]);
    expect(result.content[0]).toMatchObject({ mimeType: "image/png" });
    expect((result.content[1] as any).resource.text).toBe("# Notes");
    const meta = result.metadata as any;
    expect(meta.notes.delivery).toBe("embedded_text");
    expect(meta.sheet.text.text).toContain("Read-only task instructions");
    expect(meta.sheet.text.source).toBe("untrusted_platform_content");
    expect(meta.sheet.delivery).toBe("embedded");
    expect(meta.big.delivery).toBe("embedded");
  });
  it("links large and extracted files when a store is configured", async () => {
    const bucket = new MemoryR2();
    const result = await deliverFiles(
      {
        sheet: await file(taskSheetPdf(), "task.pdf", "application/pdf"),
        big: await file(new Uint8Array(INLINE_FILE_MAX_BYTES + 1), "big.bin"),
        small: await file(new Uint8Array([1, 2, 3]), "small.bin"),
      },
      { extract: true, store: store(bucket) },
    );
    expect(result.content.map((c) => c.type)).toEqual(["resource_link", "resource_link", "resource"]);
    const meta = result.metadata as any;
    expect(meta.sheet.text.text).toContain("Read-only task instructions");
    expect(meta.big.delivery).toBe("link");
    expect(meta.big.uri).toMatch(/^lectern-file:\/\/stored\/[a-f0-9]{32}\/[a-f0-9]{64}\/big\.bin$/);
    expect(meta.big.link.url).toMatch(/^https:\/\/suite\.example\/files\/[a-f0-9]{32}\/[a-f0-9]{64}\?exp=\d+&sig=[a-f0-9]{64}$/);
    expect(JSON.stringify(result)).not.toContain(owner.account);
    expect(bucket.objects.size).toBe(2);
  });
  it("honours text, inline and link delivery modes", async () => {
    const zip = () => file(zipSync({ "a.txt": enc("a") }), "bundle.zip", "application/zip");
    const text = await deliverFiles({ f: await zip() }, { mode: "text", store: store() });
    expect((text.metadata as any).f.delivery).toBe("link");
    expect((text.metadata as any).f.note).toMatch(/Text is not available/);
    const inline = await deliverFiles(
      { f: await file(new Uint8Array(INLINE_FILE_MAX_BYTES + 1), "big.bin") },
      { mode: "inline", store: store() },
    );
    expect(inline.content[0]?.type).toBe("resource");
    const link = await deliverFiles({ f: await zip() }, { mode: "link", store: store() });
    expect(link.content[0]?.type).toBe("resource_link");
    const noStore = await deliverFiles({ f: await zip() }, { mode: "link" });
    expect(noStore.content[0]?.type).toBe("resource");
    expect((noStore.metadata as any).f.note).toMatch(/not configured/);
  });
  it("caps automatic embedding per response", async () => {
    const files = await Promise.all(
      [1, 2, 3].map((i) => file(new Uint8Array(INLINE_FILE_MAX_BYTES - i), `${i}.bin`)),
    );
    const result = await deliverFiles({ files }, { store: store() });
    expect(result.content.map((c) => c.type)).toEqual(["resource", "resource", "resource_link"]);
  });
});

describe("sealed file records", () => {
  it("round-trips empty, partial and exact-record files and rejects tampering", async () => {
    const k = await fileKey(key, owner.account);
    for (const size of [0, 5, RECORD_BYTES, RECORD_BYTES * 2 + 7]) {
      const data = new Uint8Array(size).map((_, i) => i % 13);
      const nonce = newNoncePrefix();
      const sealed = await sealAll(k, nonce, "id-1", data);
      expect(sealed.length).toBe(sealedSize(size));
      expect(await openAll(k, nonce, "id-1", sealed)).toEqual(data);
    }
    const nonce = newNoncePrefix();
    const data = new Uint8Array(RECORD_BYTES * 2 + 7);
    const sealed = await sealAll(k, nonce, "id-1", data);
    const flipped = sealed.slice();
    flipped[10] = flipped[10]! ^ 1;
    await expect(openAll(k, nonce, "id-1", flipped)).rejects.toMatchObject({ code: "FILE_STORE_UNAVAILABLE" });
    // Dropping the final record, or moving records to another object, is detected.
    await expect(
      openAll(k, nonce, "id-1", sealed.subarray(0, 2 * SEALED_RECORD_BYTES)),
    ).rejects.toMatchObject({ code: "FILE_STORE_UNAVAILABLE" });
    await expect(openAll(k, nonce, "id-2", sealed)).rejects.toMatchObject({ code: "FILE_STORE_UNAVAILABLE" });
    const otherAccount = await fileKey(key, "b".repeat(64));
    await expect(openAll(otherAccount, nonce, "id-1", sealed)).rejects.toMatchObject({ code: "FILE_STORE_UNAVAILABLE" });
  });
});

describe("temporary file store", () => {
  it("signs links bound to the account, client and grant and rejects tampering or expiry", async () => {
    const bucket = new MemoryR2();
    const s = store(bucket);
    const stored = await s.put(enc("hello"), "a.txt", "text/plain", "0".repeat(64));
    const link = new URL((await s.link(stored)).url);
    const env = { FILE_STORE: bucket.asBucket(), CREDENTIALS_KEY: key };
    const opened = await openSignedFile(env, link.pathname, link.searchParams);
    expect(opened.owner).toEqual(owner);
    expect(await new Response(opened.body()).text()).toBe("hello");
    const tampered = new URLSearchParams(link.searchParams);
    tampered.set("exp", String(Number(tampered.get("exp")) - 1));
    await expect(openSignedFile(env, link.pathname, tampered)).rejects.toMatchObject({ code: "FILE_LINK_INVALID" });
    await expect(
      openSignedFile(env, link.pathname, link.searchParams, Date.now() + (LINK_TTL_SECONDS + 1) * 1000),
    ).rejects.toMatchObject({ code: "FILE_LINK_INVALID" });
    // Re-signing with another account's metadata does not verify.
    const meta = bucket.objects.values().next().value!.customMetadata!;
    meta.account = "b".repeat(64);
    await expect(openSignedFile(env, link.pathname, link.searchParams)).rejects.toMatchObject({ code: "FILE_LINK_INVALID" });
  });
  it("reads only for the same account and client and purges by platform", async () => {
    const bucket = new MemoryR2();
    const stored = await store(bucket).put(enc("x"), "a.bin", "application/octet-stream", "");
    expect(await store(bucket).read(stored.owner_tag, stored.id)).not.toBeNull();
    expect(await store(bucket, { ...owner, client_id: "other" }).read(stored.owner_tag, stored.id)).toBeNull();
    expect(await store(bucket, { ...owner, account: "b".repeat(64) }).read(stored.owner_tag, stored.id)).toBeNull();
    await store(bucket).withPlatform("ed").put(enc("y"), "b.bin", "application/octet-stream", "");
    await store(bucket).purge("moodle");
    expect([...bucket.objects.values()].map((v) => v.customMetadata!.platform)).toEqual(["ed"]);
    expect(stored.owner_tag).toBe(await ownerTag(key, owner.account));
  });
  it("evicts expired and oldest files to stay within the account quota", async () => {
    const bucket = new MemoryR2();
    let now = Date.now();
    const s = store(bucket, owner, () => now);
    await s.put(enc("old"), "old.bin", "application/octet-stream", "");
    now += 25 * 3600 * 1000;
    await s.put(enc("new"), "new.bin", "application/octet-stream", "");
    expect(bucket.objects.size).toBe(1);
  });
  it("streams large responses into fixed-size parts with a correct hash", async () => {
    const bucket = new MemoryR2();
    const bytes = new Uint8Array(BUFFER_MAX_BYTES + 3 * 1024 * 1024).map((_, i) => i % 251);
    const result = await fileScope.run({ store: store(bucket) }, () =>
      learningFileFromResponse(
        new Response(bytes, { headers: { "content-length": String(bytes.length) } }),
        "lecture.mp4",
        "video/mp4",
        new OutputBoundary(),
      ),
    );
    expect(result.data).toBeUndefined();
    expect(result.stored?.bytes).toBe(bytes.length);
    expect(result.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(bucket.partSizes.slice(0, -1).every((n) => n === 128 * SEALED_RECORD_BYTES)).toBe(true);
    const sealed = [...bucket.objects.values()][0]!;
    expect(sealed.data.length).toBe(sealedSize(bytes.length));
    expect(Buffer.from(sealed.data).includes(Buffer.from(bytes.subarray(0, 4096)))).toBe(false);
    const readBack = await store(bucket).read(result.stored!.owner_tag, result.stored!.id);
    expect(createHash("sha256").update(await readBack!.bytes()).digest("hex")).toBe(result.sha256);
    const delivered = await deliverFiles({ file: result }, { store: store(bucket), extract: true });
    expect(delivered.content[0]?.type).toBe("resource_link");
    expect((delivered.metadata as any).file.note).toMatch(/16 MiB/);
  });
  it("refuses large streams without a store and aborts uploads carrying credentials", async () => {
    const big = () => new Response(new Uint8Array(BUFFER_MAX_BYTES + 1));
    await expect(
      learningFileFromResponse(big(), "a.bin", "application/octet-stream", new OutputBoundary()),
    ).rejects.toMatchObject({ code: "FILE_TOO_LARGE" });
    const bucket = new MemoryR2();
    const output = new OutputBoundary();
    output.remember("a-real-session-secret");
    const bytes = new Uint8Array(BUFFER_MAX_BYTES + 1024);
    bytes.set(enc("a-real-session-secret"), BUFFER_MAX_BYTES + 10);
    await expect(
      fileScope.run({ store: store(bucket) }, () =>
        learningFileFromResponse(new Response(bytes), "a.bin", "application/octet-stream", output),
      ),
    ).rejects.toMatchObject({ code: "FILE_CONTAINS_CREDENTIALS" });
    expect(bucket.aborted).toBe(1);
    expect(bucket.objects.size).toBe(0);
  });
});

describe("client delivery profiles", () => {
  it("identifies client families from redirect URIs, metadata URLs and names", () => {
    expect(clientFamily({ redirect_uri: "https://claude.ai/api/mcp/auth_callback" })).toBe("claude");
    expect(clientFamily({ redirect_uri: "http://localhost:3118/callback", client_name: "Claude Code" })).toBe("claude");
    expect(clientFamily({ redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect" })).toBe("chatgpt");
    expect(clientFamily({ redirect_uri: "http://127.0.0.1:33418", client_name: "Visual Studio Code" })).toBe("vscode");
    expect(clientFamily({ redirect_uri: "cursor://anysphere.cursor-retrieval/oauth/callback" })).toBe("cursor");
    expect(clientFamily({ client_id: "https://evil.example/claude.json", client_name: "Some client" })).toBe("other");
    expect(clientFamily({ redirect_uri: "https://claude.ai.evil.example/cb" })).toBe("other");
  });
  it("keeps text first for ChatGPT and links binaries only when a store exists", async () => {
    const chatgpt = deliveryProfile("chatgpt");
    const files = async () => ({
      notes: await file(enc("# Notes"), "notes.md", "text/markdown"),
      small: await file(new Uint8Array([1, 2, 3]), "small.bin"),
    });
    const linked = await deliverFiles(await files(), { store: store(), profile: chatgpt });
    const meta = linked.metadata as any;
    expect(meta.notes.text.text).toBe("# Notes");
    expect(meta.notes.delivery).toBe("link");
    expect(meta.small.delivery).toBe("link");
    expect(linked.content.every((c) => c.type === "resource_link")).toBe(true);
    // Without a store the original stays reachable as an embedded resource.
    const embedded = await deliverFiles(await files(), { profile: chatgpt });
    expect((embedded.metadata as any).small.delivery).toBe("embedded");
    // An explicit mode overrides the profile; Claude keeps embedded text resources.
    const inline = await deliverFiles(await files(), { store: store(), profile: chatgpt, mode: "inline" });
    expect(inline.content.map((c) => c.type)).toEqual(["resource", "resource"]);
    const claude = await deliverFiles(await files(), { store: store(), profile: deliveryProfile("claude") });
    expect((claude.metadata as any).notes.delivery).toBe("embedded_text");
    expect((claude.metadata as any).small.delivery).toBe("embedded");
  });
});
