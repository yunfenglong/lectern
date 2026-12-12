import type { Platform } from "../domain/units.ts";

type Artwork =
  Platform | "brand" | "platforms" | "courses" | "clients" | "controls";
type Placement = "navigation" | "header" | "welcome" | "connection";

/** Original line icons, not the platforms' official trademarks.
 * Strokes use currentColor so light and dark themes share one drawing, and the
 * inline SVG fits the no-script, no-remote-assets page policy.
 */
export function artwork(kind: Artwork, _placement: Placement) {
  const drawings: Record<Artwork, string> = {
    platforms:
      '<rect x="12" y="12" width="29" height="29" rx="5"/><rect x="55" y="12" width="29" height="29" rx="5"/><rect x="12" y="55" width="29" height="29" rx="5"/><rect x="55" y="55" width="29" height="29" rx="5"/>',
    courses:
      '<path d="M76 12H28a10 10 0 0 0-10 10v52a10 10 0 0 0 10 10h48V12ZM18 74a10 10 0 0 1 10-10h48M36 30h22"/>',
    clients:
      '<rect x="10" y="14" width="76" height="52" rx="7"/><path d="M48 66v16M30 82h36M28 32l10 9-10 9M48 50h15"/>',
    controls:
      '<path d="M48 8 16 21v22q0 30 32 45 32-15 32-45V21ZM34 46l10 10 19-20"/>',
    brand: `<path d="M48 26C38 20 26 19 14 21v48c12-2 24-1 34 5 10-6 22-7 34-5V21c-12-2-24-1-34 5Z"/><path d="M48 26v48"/>`,
    ed: `<path d="M16 22h64a4 4 0 0 1 4 4v36a4 4 0 0 1-4 4H48L30 80V66h-14a4 4 0 0 1-4-4V26a4 4 0 0 1 4-4Z"/><path d="M28 38h40M28 50h24"/>`,
    moodle: `<path d="M48 16 12 32l36 16 36-16Z"/><path d="m12 48 36 16 36-16"/><path d="m12 64 36 16 36-16"/>`,
    ontrack: `<rect x="20" y="16" width="56" height="68" rx="6"/><path d="M38 16v-4h20v4"/><path d="m31 38 5 5 9-10M31 62l5 5 9-10M54 40h14M54 64h14"/>`,
  };
  return `<svg class="material-art" viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${drawings[kind]}</svg>`;
}
