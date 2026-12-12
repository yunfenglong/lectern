/** Shared components: surfaces, status, badges, callouts, errors, notices. Flat, border-based. */
export const components = `
.notice-update .paper-panel, .auth-panel, .legal-page, .error-page, .welcome-sheet { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: none; }
.paper-panel { padding: var(--space-5); }
.eyebrow { font-size: 12px; font-weight: 650; color: var(--muted); }

/* Status + badges */
.status { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }
.status::before { content: ""; flex-shrink: 0; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.status.connected { color: var(--ok); }
.status.attention { color: var(--warn); }
.badge { display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--line-strong); background: var(--surface-2); color: var(--muted); font-size: 11px; font-weight: 600; line-height: 1.6; white-space: nowrap; }
.badge.ok { color: var(--ok); background: var(--ok-soft); border-color: transparent; }
.badge.warn { color: var(--warn); background: var(--warn-soft); border-color: transparent; }
.badge.write { color: var(--write); background: var(--write-soft); border-color: transparent; }
.badge.danger { color: var(--danger); background: var(--danger-soft); border-color: transparent; }

/* Messages */
.callout, .error, .notice-warn { border: 1px solid var(--line); border-left: 4px solid var(--warn); border-radius: var(--radius-sm); background: var(--warn-soft); padding: var(--space-3) var(--space-4); margin: var(--space-4) 0 var(--space-5); font-size: 14px; }
.callout h2 { margin-top: 0; }
.error { border-left-color: var(--danger); background: var(--danger-soft); color: var(--ink); }
.error p { margin: 0; font-size: 14px; }
.error-code { display: block; font: 12px/1.6 var(--font-mono); overflow-wrap: anywhere; margin-top: var(--space-2); color: var(--muted); }
.error-page { max-width: 620px; margin: var(--space-5) auto; padding: var(--space-5); }
.error-page h1 { font-size: 2rem; }
.empty { padding: var(--space-5) 0; border-top: 1px solid var(--line); }
.empty h3 { font-size: 1.25rem; }
.empty p { font-size: 14px; color: var(--muted); margin: var(--space-1) 0 0; }

/* Rows and records */
.client-file-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); }
.client-file-heading h3 { min-width: 0; overflow-wrap: anywhere; margin: 0; font-size: 1.25rem; }
.client-file-heading form { flex-shrink: 0; }
.client-file-heading button { font-size: 13px; min-height: 40px; padding: 8px 14px; }
.client-facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-5); margin: var(--space-5) 0; }
.client-facts dt, .connection-record dt, .authorization dt { font-size: 12px; font-weight: 600; color: var(--muted); margin-bottom: var(--space-1); }
.client-facts dd { margin: 0; font-size: 14px; overflow-wrap: anywhere; }
.client-facts time { font-variant-numeric: tabular-nums; }
.client-permissions { grid-column: 1 / -1; }
.client-permissions ul { margin: 0; padding-left: var(--space-5); }
.client-permissions li + li { margin-top: var(--space-1); }
.client-details { border-top: 1px solid var(--line); }
.client-details summary { font-size: 13px; }
.client-details .connection-record { margin-bottom: 0; }
.client-details code { font-size: 12px; }
.connection-record { margin: 0 0 var(--space-5); }
.connection-record dt { margin-top: var(--space-4); }
.connection-record dd { font-size: 14px; margin: var(--space-1) 0 0; overflow-wrap: anywhere; }
.mfa-meta { display: flex; justify-content: space-between; gap: var(--space-3); border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface-2); padding: var(--space-3); color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.method { border-bottom: 1px solid var(--line); padding: var(--space-4) 0; margin: 0; }
.method .optional { float: right; color: var(--muted); font-size: 12px; font-weight: 400; }
.method p { color: var(--muted); }
.method button { width: 100%; }
.method .code { font: 20px/1.5 var(--font-mono); letter-spacing: .3em; }
.cancel .secondary { margin-top: var(--space-4); }

/* Usage notice */
.notice { margin: var(--space-6) 0 var(--space-4); padding: var(--space-5); border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface-2); }
.notice h2 { font-size: 1.25rem; }
.notice-intro { color: var(--muted); max-width: 680px; font-size: 14px; }
.notice-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-5) var(--space-6); }
.notice-grid h3 { font: 600 13px/1.5 var(--font-sans); margin-bottom: var(--space-1); }
.notice-grid p { font-size: 13px; color: var(--muted); margin: 0; }
.notice > p:not(.notice-intro) { font-size: 13px; margin-top: var(--space-5); }
.notice-note { padding-top: var(--space-4); border-top: 1px solid var(--line); color: var(--muted); }
.notice-file { border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); margin: var(--space-5) 0 0; scroll-margin-top: var(--space-5); }
.notice-file > summary { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-3) var(--space-4); list-style: none; font-size: 13px; }
.notice-file > summary::-webkit-details-marker { display: none; }
.notice-file > summary:after { content: "+"; margin-left: auto; font-size: 20px; font-weight: 400; color: var(--muted); }
.notice-file[open] > summary:after { content: "\\2212"; }
.notice-file small { display: block; font-size: 12px; font-weight: 400; color: var(--muted); margin-top: 2px; }
.notice-file-icon { display: block; width: 18px; height: 22px; flex-shrink: 0; border: 2px solid var(--accent); border-radius: 3px; background: repeating-linear-gradient(0deg, transparent 0 4px, var(--accent) 4px 5px) center 6px / 8px 12px no-repeat; }
.notice-file .notice { scroll-margin-top: var(--space-5); margin: 0; border: 0; border-top: 1px solid var(--line); border-radius: 0 0 var(--radius) var(--radius); }
.auth-panel > .notice-file { margin: 0 0 var(--space-5); }
.auth-panel .notice-file .notice-grid { grid-template-columns: minmax(0, 1fr); }

.material-art { display: block; width: 100%; height: 100%; overflow: visible; color: var(--accent); }
`;
