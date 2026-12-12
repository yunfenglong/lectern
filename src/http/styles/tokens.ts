/** Design tokens. Components read only these variables; dark mode overrides them here. */
export const tokens = `
:root {
  color-scheme: light dark;
  --bg: #f4f3ef;
  --surface: #fffefa;
  --surface-2: #f6f5f1;
  --ink: #25241f;
  --muted: #5e5b52;
  --line: #dfdcd3;
  --line-strong: #918d81;
  --accent: #36352e;
  --on-accent: #fffefa;
  --accent-soft: #eeece4;
  --danger: #9e332c;
  --danger-soft: #f9ece8;
  --warn: #80540d;
  --warn-soft: #f7eeda;
  --ok: #365c43;
  --ok-soft: #e9f0e7;
  --write: #5b4b38;
  --write-soft: #f1ebe0;
  --focus: #7b613e;
  --sidebar: #282722;
  --sidebar-active: #3b3931;
  --sidebar-ink: #fffdf5;
  --sidebar-muted: #d2cec1;
  --sidebar-border: #555146;
  --sidebar-indicator: #c9b58e;
  --radius: 4px;
  --radius-sm: 3px;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;
  --space-7: 48px;
  --font-sans: system-ui, -apple-system, "Segoe UI", "Helvetica Neue", sans-serif;
  --font-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #1a1916;
    --surface: #23221e;
    --surface-2: #292721;
    --ink: #f3efe4;
    --muted: #c4bfb1;
    --line: #413e34;
    --line-strong: #80796b;
    --accent: #e0d4ba;
    --on-accent: #29261f;
    --accent-soft: #353227;
    --danger: #ffaaa0;
    --danger-soft: #432a25;
    --warn: #eac17f;
    --warn-soft: #3d3220;
    --ok: #b2d4b3;
    --ok-soft: #28392a;
    --write: #ddc3a1;
    --write-soft: #403428;
    --sidebar: #201f1b;
    --sidebar-active: #38352d;
    --sidebar-border: #4d483d;
    --focus: #e6c995;
  }
}
`;
