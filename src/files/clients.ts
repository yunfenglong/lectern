/**
 * Delivery preferences per MCP client family, in support priority order:
 * Claude (web, desktop, Claude Code) > ChatGPT > VS Code / Cursor.
 *
 * Detection uses the OAuth client's registered redirect URI, client ID metadata URL and
 * name. These are self-asserted by the client, so they only tune presentation; they never
 * grant access or relax a limit.
 */
export type ClientFamily = "claude" | "chatgpt" | "vscode" | "cursor" | "other";
export const clientPriority: readonly ClientFamily[] = [
  "claude",
  "chatgpt",
  "vscode",
  "cursor",
  "other",
];

export interface DeliveryProfile {
  family: ClientFamily;
  /** Return small images as MCP image content. */
  images: boolean;
  /** Embed binary originals automatically (otherwise link them when a store exists). */
  embedBinary: boolean;
  /** Put small text files in the structured result instead of an embedded text resource. */
  structuredText: boolean;
}

const profiles: Record<ClientFamily, Omit<DeliveryProfile, "family">> = {
  // Claude clients pass images and embedded resources to the model.
  claude: { images: true, embedBinary: true, structuredText: false },
  // ChatGPT reads structuredContent and text first; binaries go by link.
  chatgpt: { images: true, embedBinary: false, structuredText: true },
  vscode: { images: true, embedBinary: true, structuredText: false },
  cursor: { images: true, embedBinary: true, structuredText: false },
  other: { images: true, embedBinary: true, structuredText: false },
};

const hostRules: [RegExp, ClientFamily][] = [
  [/(^|\.)claude\.(ai|com)$/, "claude"],
  [/(^|\.)anthropic\.com$/, "claude"],
  [/(^|\.)chatgpt\.com$/, "chatgpt"],
  [/(^|\.)(chat\.)?openai\.com$/, "chatgpt"],
  [/(^|\.)vscode\.dev$/, "vscode"],
  [/(^|\.)cursor\.(com|sh)$/, "cursor"],
];
const nameRules: [RegExp, ClientFamily][] = [
  [/\bclaude\b/i, "claude"],
  [/chatgpt|openai/i, "chatgpt"],
  [/visual studio code|\bvs ?code\b|copilot/i, "vscode"],
  [/\bcursor\b/i, "cursor"],
];

function family(value: string | undefined): ClientFamily | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "cursor:") return "cursor";
    if (url.protocol === "vscode:" || url.protocol === "vscode-insiders:")
      return "vscode";
    const host = url.hostname.toLowerCase();
    return hostRules.find(([rule]) => rule.test(host))?.[1];
  } catch {
    return undefined;
  }
}

export function clientFamily(client: {
  client_id?: string;
  client_name?: string;
  redirect_uri?: string;
}): ClientFamily {
  return (
    family(client.redirect_uri) ??
    family(client.client_id) ??
    nameRules.find(([rule]) => rule.test(client.client_name ?? ""))?.[1] ??
    "other"
  );
}

export function deliveryProfile(family: ClientFamily = "other"): DeliveryProfile {
  return { family, ...profiles[family] };
}
