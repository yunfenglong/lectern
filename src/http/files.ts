import type { Config, Env } from "../config.ts";
import { stateCall } from "../auth/client.ts";
import { READ_SCOPE } from "../auth/state.ts";
import { SuiteError } from "../errors.ts";
import { openSignedFile } from "../files/store.ts";

// Types served under their own name; everything else downloads as opaque bytes.
const servedTypes =
  /^(?:application\/pdf|image\/(?:png|jpeg|gif|webp)|text\/plain|application\/zip|application\/vnd\.openxmlformats-officedocument\.[\w.]+)$/;

/** Stream a temporary file after verifying the signed link and the live OAuth grant. */
export async function signedFile(request: Request, env: Env, _config: Config) {
  if (request.method !== "GET" && request.method !== "HEAD")
    throw new SuiteError("METHOD_NOT_ALLOWED", "Use GET.", 405);
  const url = new URL(request.url);
  const { object, owner, file } = await openSignedFile(
    env,
    url.pathname,
    url.searchParams,
  );
  try {
    await stateCall(env, owner.account, "/authorize", {
      grant_id: owner.grant_id,
      client_id: owner.client_id,
      scopes: [READ_SCOPE],
    });
  } catch {
    await object.body.cancel();
    throw new SuiteError(
      "FILE_LINK_INVALID",
      "This file link is invalid or has expired.",
      403,
    );
  }
  const headers = new Headers({
    "content-type": servedTypes.test(file.mime_type)
      ? file.mime_type
      : "application/octet-stream",
    "content-length": String(object.size),
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    "cache-control": "private, no-store",
    "content-security-policy": "default-src 'none'; sandbox",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cross-origin-resource-policy": "same-origin",
  });
  if (file.sha256) headers.set("x-file-sha256", file.sha256);
  if (request.method === "HEAD") {
    await object.body.cancel();
    return new Response(null, { headers });
  }
  return new Response(object.body, { headers });
}
