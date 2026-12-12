import { tokens } from "./styles/tokens.ts";
import { base } from "./styles/base.ts";
import { components } from "./styles/components.ts";
import { pages } from "./styles/pages.ts";

/** Shared, CSS-only design system. No remote fonts, scripts or image assets. */
export const css = [tokens, base, components, pages].join("");
