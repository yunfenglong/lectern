import {
  ResourceTemplate,
  type McpServer,
} from "@modelcontextprotocol/sdk/server/mcp.js";
import { SuiteError } from "../../errors.ts";
import { BUFFER_MAX_BYTES } from "../../files/limits.ts";
import type { FileStore } from "../../files/store.ts";
import { base64 } from "../../platforms/read/files.ts";

/** Temporary files stored for this account and client; never listed, only read by URI. */
export function registerFileResources(server: McpServer, store: FileStore) {
  server.registerResource(
    "lectern_file",
    new ResourceTemplate("lectern-file://stored/{owner}/{id}/{name}", {
      list: undefined,
    }),
    {
      description:
        "A temporary copy of a course file returned by a file tool. Available to the same client for up to 24 hours.",
    },
    async (uri, variables) => {
      const owner = String(variables.owner ?? ""),
        id = String(variables.id ?? "");
      const found =
        /^[a-f0-9]{32}$/.test(owner) && /^[a-f0-9]{64}$/.test(id)
          ? await store.read(owner, id)
          : null;
      if (!found)
        throw new SuiteError(
          "FILE_NOT_FOUND",
          "This temporary file has expired or belongs to another client. Request the file again.",
          404,
        );
      if (found.file.bytes > BUFFER_MAX_BYTES) {
        await found.object.body.cancel();
        const link = await store.link(found.file);
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: "text/plain",
              text: `${found.file.name} (${found.file.bytes} bytes) is too large to return through MCP. Download it before ${link.expires_at}: ${link.url}`,
            },
          ],
        };
      }
      const bytes = new Uint8Array(await found.object.arrayBuffer());
      return {
        contents: [
          { uri: uri.href, mimeType: found.file.mime_type, blob: base64(bytes) },
        ],
      };
    },
  );
}
