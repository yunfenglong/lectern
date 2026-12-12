/** Reset, typography, focus, forms and the four-level button system. */
export const base = `
* { box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: var(--space-5); }
body { min-height: 100dvh; margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.55 var(--font-sans); -webkit-font-smoothing: antialiased; }
a { color: var(--accent); text-underline-offset: 3px; }
p { margin: 0 0 var(--space-4); text-wrap: pretty; }
h1, h2, h3 { font-weight: 650; line-height: 1.2; text-wrap: balance; }
h1 { font-size: clamp(1.55rem, 2.6vw, 1.875rem); letter-spacing: -.02em; margin: var(--space-2) 0 var(--space-3); }
h2 { font-size: 1.18rem; letter-spacing: -.015em; margin: 0 0 var(--space-2); }
h3 { font-size: 1.05rem; margin: 0 0 var(--space-1); }
strong { font-weight: 600; }
code, pre { font-family: var(--font-mono); }
pre { overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; line-height: 1.6; }
button, input, select, textarea { font: inherit; }
button, a, input, select, textarea, summary { transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
.sr-only, .platform-choice { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.skip { position: absolute; left: var(--space-4); top: -5rem; z-index: 10; background: var(--surface); color: var(--ink); padding: var(--space-3) var(--space-4); border: 1px solid var(--line-strong); border-radius: var(--radius-sm); }
.skip:focus { top: var(--space-4); }
.muted { font-size: 14px; color: var(--muted); }
.small { font-size: 12px; }
.help { font-size: 12px; color: var(--muted); margin: var(--space-2) 0 var(--space-3); }
.inline { display: inline; }
form { margin: 0; }

/* Buttons: primary, secondary, write (changes data), danger (destructive). */
.button, button { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); min-height: 38px; padding: 8px 14px; border: 1px solid var(--accent); border-radius: var(--radius-sm); background: var(--accent); color: var(--on-accent); font-weight: 600; font-size: 14px; text-decoration: none; cursor: pointer; }
.button:hover, button:hover { filter: brightness(.93); }
.button:active, button:active { transform: translateY(1px); }
button.secondary, .button.secondary { background: var(--surface); color: var(--ink); border-color: var(--line-strong); }
button.secondary:hover, .button.secondary:hover { background: var(--surface-2); filter: none; }
button.write, .button.write { background: var(--surface); color: var(--write); border-color: var(--write); }
button.write:hover, .button.write:hover { background: var(--write-soft); filter: none; }
button.danger, .button.danger, .disconnect button { background: var(--surface); color: var(--danger); border-color: var(--danger); }
button.danger:hover, .button.danger:hover, .disconnect button:hover { background: var(--danger); color: var(--surface); filter: none; }
button:disabled { opacity: .55; cursor: not-allowed; transform: none; filter: none; }
.actions { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-5); }

/* Forms */
label { display: block; font-size: 14px; font-weight: 500; margin: var(--space-4) 0 var(--space-2); }
input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), select, textarea { display: block; width: 100%; min-width: 0; margin-top: var(--space-2); padding: 8px 10px; min-height: 38px; border: 1px solid var(--line-strong); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font-weight: 400; }
input::placeholder { color: var(--muted); opacity: .8; }
input:hover, select:hover, textarea:hover { border-color: var(--muted); }
input[readonly] { background: var(--surface-2); }
input[type="checkbox"] { accent-color: var(--accent); margin: 3px 0 0; width: 18px; height: 18px; flex-shrink: 0; }
.check, label:has(input[type="checkbox"]) { display: flex; align-items: flex-start; gap: var(--space-3); font-size: 13px; font-weight: 400; line-height: 1.6; }
.check span, .check small { display: block; }
.check small { color: var(--muted); margin-top: 3px; }
fieldset:not(.platform-workbench) { border: 1px solid var(--line); border-radius: var(--radius-sm); margin: var(--space-5) 0; padding: var(--space-3) var(--space-4); min-width: 0; background: var(--surface-2); }
legend { font-size: 12px; font-weight: 600; padding: 0 var(--space-2); }
fieldset p { font-size: 13px; color: var(--muted); margin: var(--space-2) 0; }
.fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 var(--space-5); }
details { margin: var(--space-4) 0; }
summary { cursor: pointer; font-size: 14px; font-weight: 600; min-height: 32px; padding: var(--space-1) 0; }
summary::marker { color: var(--accent); }
details > form { margin-top: var(--space-3); }
details p { margin-top: var(--space-3); font-size: 14px; }

@media (pointer: coarse) {
  button, .button, select, input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]) { min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  *, *:before, *:after { transition: none !important; animation: none !important; }
}
`;
