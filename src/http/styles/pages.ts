/** Shared page shells and responsive layouts. */
export const pages = `
.site-header { display: flex; align-items: center; gap: var(--space-4); min-height: 62px; padding: 0 max(var(--space-5), calc((100vw - 1376px) / 2)); background: var(--surface); border-bottom: 1px solid var(--line); }
.brand { display: inline-flex; align-items: center; gap: 10px; color: var(--ink); text-decoration: none; font-size: 15px; font-weight: 700; letter-spacing: -.02em; }
.brand-mark { display: block; flex-shrink: 0; width: 32px; height: 32px; padding: 4px; border-radius: 8px; background: var(--accent); }
.brand-mark .material-art { color: var(--on-accent); }
.header-note { font-size: 11px; font-weight: 600; line-height: 1.6; color: var(--accent); background: var(--accent-soft); border-radius: 4px; padding: 2px 7px; }
main { max-width: 1120px; margin: 0 auto; padding: var(--space-7) var(--space-5); }
.site-footer { max-width: 1120px; padding: var(--space-2) var(--space-5) var(--space-5); margin: auto; display: flex; justify-content: flex-end; }
.service-info { margin: 0; width: min(100%, 420px); }
.service-info > summary { color: var(--muted); font-size: 12px; min-height: 36px; padding: 8px 0; text-align: right; }
.service-info > div { padding: var(--space-4); border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
.service-info p { font-size: 12px; margin: 0 0 var(--space-3); }
.service-info nav { display: flex; gap: var(--space-4); flex-wrap: wrap; }
.service-info nav a { font-size: 12px; }

.workspace-page { background: var(--surface); }
.workspace-page main { max-width: none; padding: 0; }
.workspace-shell { display: grid; grid-template-columns: 204px minmax(0, 1fr); min-height: calc(100dvh - 62px); }
.workspace-sidebar { display: flex; flex-direction: column; align-self: start; position: sticky; top: 0; min-height: calc(100dvh - 62px); background: var(--sidebar); color: var(--sidebar-ink); padding: var(--space-5) var(--space-4); }
.workspace-account { display: flex; align-items: center; gap: var(--space-3); padding: 0 4px var(--space-5); margin-bottom: var(--space-4); border-bottom: 1px solid var(--sidebar-border); min-width: 0; }
.workspace-account small, .workspace-account strong { display: block; }
.workspace-account small { color: var(--sidebar-muted); font-size: 11px; }
.workspace-account strong { font-size: 13px; overflow-wrap: anywhere; }
.account-avatar { display: grid; flex: 0 0 34px; place-items: center; height: 34px; background: var(--sidebar-active); color: var(--sidebar-ink); border: 1px solid var(--sidebar-border); border-radius: 8px; font-size: 13px; font-weight: 700; }
.workspace-nav { display: grid; gap: var(--space-1); }
.workspace-nav a, .workspace-help { display: flex; align-items: center; color: var(--sidebar-muted); text-decoration: none; padding: 10px 14px; line-height: 1.3; min-height: 44px; }
.workspace-nav a .material-art { width: 17px; height: 17px; color: inherit; flex: none; }
.workspace-nav a { gap: 10px; font-size: 13px; font-weight: 600; border-left: 3px solid transparent; }
.workspace-sidebar a:focus-visible { outline-color: var(--sidebar-indicator); }
.workspace-nav a:hover, .workspace-help:hover { background: var(--sidebar-active); color: var(--sidebar-ink); }

.workspace-shell:not(:has(.workspace-panel:target)) .workspace-nav a[href="#platforms"],
.workspace-shell:has(#platforms:target) .workspace-nav a[href="#platforms"],
.workspace-shell:has(#courses:target) .workspace-nav a[href="#courses"],
.workspace-shell:has(#clients:target) .workspace-nav a[href="#clients"],
.workspace-shell:has(#sign-in:target) .workspace-nav a[href="#sign-in"] { background: var(--sidebar-active); border-left: 3px solid var(--sidebar-indicator); color: var(--sidebar-ink); }
.workspace-help { justify-content: space-between; margin-top: auto; font-size: 12px; }
.mobile-privacy { display: none; }
.workspace-help span { font-size: 14px; }
.workspace-content { min-width: 0; width: 100%; max-width: 1240px; margin-inline: auto; padding: var(--space-6) clamp(24px, 3.5vw, 56px) var(--space-7); }
.page-heading { display: flex; justify-content: space-between; align-items: center; gap: var(--space-5); margin: 0 0 var(--space-5); }
.page-heading h1 { margin: 0 0 var(--space-1); }
.page-heading p, .panel-heading p { margin: 0; color: var(--muted); font-size: 14px; }
.workspace-panel { display: none; scroll-margin-top: 160px; }
.workspace-panel:focus-visible { outline: none; }
.workspace-panel:focus-visible h1 { border-left: 3px solid var(--focus); padding-left: 10px; }
.workspace-panel:target, .workspace-panels:not(:has(> .workspace-panel:target)) > #platforms { display: block; }
.panel-heading { margin-bottom: var(--space-4); }
.panel-heading h1 { margin: 0 0 var(--space-1); }
.panel-heading-action { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--space-3); }
.workspace-panel > .paper-panel, .client-file { border-top: 1px solid var(--line); padding: var(--space-5) 0; }

.platform-workbench { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: 0; padding: 0; margin: 0; min-width: 0; }
.platform-slot { display: contents; }
.platform-slot > label { grid-row: 1; }
.platform-slot[data-platform="ed"] > label { grid-column: 1; }
.platform-slot[data-platform="moodle"] > label { grid-column: 2; }
.platform-slot[data-platform="ontrack"] > label { grid-column: 3; }
.platform-heading { display: grid; grid-template-rows: 1fr auto; justify-items: start; align-items: start; gap: 6px; margin: 0; padding: 14px 12px; border-bottom: 1px solid var(--line); cursor: pointer; }
.platform-heading:hover { background: var(--surface-2); }
.platform-choice:checked + .platform-slot > .platform-heading { border-bottom: 3px solid var(--accent); padding-bottom: 12px; background: var(--surface-2); }
.platform-heading .status { margin-inline-start: 36px; }
.platform-choice:focus-visible + .platform-slot > .platform-heading { outline: 3px solid var(--focus); outline-offset: 3px; }
.platform-name { display: flex; align-items: center; gap: var(--space-3); min-width: 0; }
.platform-name strong { font-size: 14px; }
.platform-description { display: block; font-size: 12px; font-weight: 400; color: var(--muted); }
.platform-icon { display: block; flex: 0 0 36px; width: 36px; height: 36px; padding: 5px; border-radius: 8px; background: var(--accent-soft); }
.platform-name .platform-icon { width: 24px; height: 24px; flex-basis: 24px; padding: 0; background: transparent; }
.platform-sheet { display: none; grid-column: 1 / -1; grid-row: 2; padding: var(--space-5) 0; min-width: 0; }
.platform-choice:checked + .platform-slot > .platform-sheet { display: block; }

.platform-body { max-width: 650px; }
.platform-body > form { margin-bottom: var(--space-4); }
.platform-body > details { border-top: 1px solid var(--line); padding: var(--space-2) 0; margin: 0; }
.platform-body > :first-child { border-top: 0; padding-top: 0; }
.platform-body > details[open] { padding-bottom: var(--space-4); }
.platform-body > details[open]:last-child { padding-bottom: 0; }
.platform-body .disconnect { margin-top: var(--space-2); }
.disconnect > summary { color: var(--danger); }

.course-table { overflow-x: auto; border-block: 1px solid var(--line); }
.course-table table { width: 100%; border-collapse: collapse; font-size: 13px; }
.course-table :is(th, td) { padding: var(--space-3) var(--space-4); text-align: left; }
.course-table thead { background: var(--surface-2); color: var(--muted); }
.course-table tbody tr { border-top: 1px solid var(--line); }
.course-table tbody th { font-weight: 600; min-width: 160px; }
.course-table tbody th small { display: block; color: var(--muted); font-weight: 400; }
.course-table td:last-child { text-align: right; }
.course-platforms { display: flex; flex-wrap: wrap; gap: var(--space-1); }
.course-mapping { margin-top: var(--space-4); }
.course-mapping > details:first-child { margin-top: 0; }
.course-mapping > details:last-child { margin-bottom: 0; }
.device-row { padding: 16px 0; border-top: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); flex-wrap: wrap; }
.device-row p { margin: 4px 0 0; color: var(--muted); font-size: 13px; }

.welcome-workbench { display: grid; grid-template-columns: minmax(0, 1.12fr) minmax(0, .88fr); gap: var(--space-5); align-items: stretch; }
.welcome-intro { padding: clamp(24px, 4vw, 52px); border-radius: var(--radius); background: var(--sidebar); color: var(--sidebar-ink); }
.welcome-intro h1 { margin-top: 0; font-size: clamp(2rem, 4.7vw, 3.35rem); max-width: 12ch; }
.welcome-intro p { color: var(--sidebar-muted); max-width: 35ch; margin: var(--space-4) 0 var(--space-5); }
.welcome-intro .button { background: var(--sidebar-ink); color: var(--sidebar); border-color: var(--sidebar-ink); }
.welcome-sheet { padding: var(--space-5); }
.welcome-sheet h2 { margin: 0 0 var(--space-4); }
.setup-list { counter-reset: setup; list-style: none; margin: 0; padding: 0; }
.setup-list li { counter-increment: setup; display: flex; align-items: start; gap: var(--space-3); padding: var(--space-3) 0; }
.setup-list li + li { border-top: 1px solid var(--line); }
.setup-list li::before { content: counter(setup); display: grid; place-items: center; flex: 0 0 25px; height: 25px; border-radius: 50%; background: var(--accent-soft); color: var(--accent); font-size: 12px; font-weight: 700; }
.setup-list strong { font-size: 14px; }
.setup-list p, .welcome-device p { margin: 2px 0 0; color: var(--muted); font-size: 13px; }
.welcome-platforms { margin: var(--space-6) 0 var(--space-5); }
.welcome-platforms h2 { margin-bottom: var(--space-4); }
.welcome-platform-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-3); }
.welcome-device { display: flex; gap: var(--space-3); align-items: center; padding: var(--space-4); border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }

.auth-layout { display: grid; grid-template-columns: minmax(0, .7fr) minmax(0, 1.3fr); gap: var(--space-6); align-items: start; max-width: 940px; margin-inline: auto; }
.auth-intro { padding: var(--space-5) var(--space-5) var(--space-5) 0; }
.auth-intro h1 { margin-top: 0; }
.auth-intro > p { color: var(--muted); font-size: 14px; max-width: 35ch; }
.auth-intro p.small { font-size: 12px; }
.journey { list-style: none; padding: 0; margin: var(--space-5) 0; }
.journey li { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-3); color: var(--muted); font-size: 13px; border: 1px solid transparent; border-radius: var(--radius-sm); }
.step-dot { display: grid; place-items: center; flex-shrink: 0; width: 26px; height: 26px; border: 1px solid var(--line-strong); border-radius: 50%; background: var(--surface); font-size: 12px; font-weight: 600; }
.journey .current { color: var(--accent); background: var(--accent-soft); border-color: var(--line); }
.journey .current .step-dot { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.journey strong, .journey small { display: block; }
.journey strong { font-size: 13px; }
.auth-panel { min-width: 0; padding: var(--space-5); }
.auth-panel > p { color: var(--muted); font-size: 14px; }
.auth-panel form > button:not(.secondary) { width: 100%; margin-top: var(--space-4); }
.auth-panel .alternative { padding-top: var(--space-4); margin-top: var(--space-5); border-top: 1px solid var(--line); }
.authorization { max-width: 740px; margin-inline: auto; }
.authorization .auth-panel { margin-top: var(--space-5); }
.authorization dd { margin: 0 0 var(--space-4); overflow-wrap: anywhere; font-size: 13px; color: var(--muted); }
.permission-list { margin: var(--space-4) 0; border: 1px solid var(--line); border-radius: var(--radius); }
.permission-list > div { padding: var(--space-3) var(--space-4); }
.permission-list > div + div { border-top: 1px solid var(--line); }
.permission-list dt { font-weight: 650; font-size: 14px; }
.permission-list dd { margin: var(--space-1) 0 0; }

.legal-page { max-width: 1080px; margin-inline: auto; padding: var(--space-6); }
.legal-page h2 { margin-top: var(--space-6); }
.legal-page p, .legal-page dd { font-size: 14px; line-height: 1.75; overflow-wrap: anywhere; }
.legal-page .callout h2 { margin-top: 0; }
.section-nav { display: flex; flex-wrap: wrap; gap: var(--space-1); border-bottom: 1px solid var(--line); margin-bottom: var(--space-5); }
.section-nav a { padding: 10px 12px; border-bottom: 2px solid transparent; margin-bottom: -1px; text-decoration: none; color: var(--muted); font-size: 13px; font-weight: 600; }
.section-nav a:hover { color: var(--ink); background: var(--surface-2); }
.section-nav a[aria-current] { color: var(--accent); border-bottom-color: var(--accent); }
.legal-table { overflow-x: auto; }
.legal-table table { width: 100%; border-collapse: collapse; font-size: 13px; }
.legal-table th, .legal-table td { padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
.legal-table th:first-child { width: 30%; }
.legal-controls dt { font-weight: 600; margin-top: var(--space-4); }
.legal-controls dd { margin: var(--space-2) 0 var(--space-4); }

.legal-layout { display: grid; grid-template-columns: 215px minmax(0, 1fr); gap: 36px; }
.contents { display: grid; align-self: start; position: sticky; top: 24px; max-height: calc(100dvh - 48px); overflow: auto; padding-right: 16px; border-right: 1px solid var(--line); font-size: 13px; }
.contents strong { margin-bottom: 8px; }
.contents a { text-decoration: none; padding-block: 6px; color: var(--muted); }
.contents a:hover { text-decoration: underline; color: var(--ink); }
.legal-copy { min-width: 0; }
.legal-copy > :first-child { margin-top: 0; }
.legal-copy h2:target { text-decoration: underline; text-underline-offset: 5px; }
.feedback { color: var(--ok); background: var(--ok-soft); padding: 10px 14px; border-left: 3px solid currentColor; }
.confirm-action { margin: 0; max-width: 300px; }
.confirm-action summary { color: var(--danger); font-size: 13px; padding-block: 10px; }
.confirm-action[open] { text-align: left; }
.confirm-action p { margin: 0 0 10px; font-size: 13px; }
.course-table .confirm-action { margin-left: auto; }
.advanced { border-top: 1px solid var(--line); margin: 0; padding: 8px 0; }
.advanced:first-of-type { margin-top: 20px; }
.advanced summary { font-size: 13px; }
.prefill { display: flex; gap: 12px; align-items: end; flex-wrap: wrap; padding-bottom: 18px; border-bottom: 1px solid var(--line); }
.prefill label { flex: 1 1 260px; min-width: 0; margin: 0; }
.fields label { min-width: 0; }
.invalid-hint { display: none; }
input:user-invalid, select:user-invalid { outline: 2px solid var(--danger); outline-offset: 1px; }
input:user-invalid + .invalid-hint { display: block; color: var(--danger); margin-top: 6px; }
@media (max-width: 1050px) {
  .platform-name { align-items: flex-start; }
  .platform-heading { padding-inline: 6px; }
}
@media (max-width: 850px) {
  .legal-layout { display: block; }
  .contents { position: static; max-height: none; border-right: 0; border-bottom: 1px solid var(--line); padding-bottom: 14px; margin-bottom: 20px; }
  .workspace-shell { grid-template-columns: minmax(0, 1fr); }
  .workspace-sidebar { z-index: 2; min-height: 0; padding: var(--space-2) var(--space-5); }
  .workspace-account { margin: 0; padding: var(--space-1) 0 var(--space-2); border: 0; }
  .account-avatar { flex-basis: 30px; height: 30px; }
  .workspace-nav { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .workspace-nav a { justify-content: center; padding: var(--space-2) var(--space-1); text-align: center; }
  .workspace-help { display: none; }
  .workspace-content .mobile-privacy { display: inline; }
}
@media (max-width: 600px) {
  .site-header, main, .site-footer, .workspace-content, .workspace-sidebar { padding-inline: var(--space-4); }
  main, .workspace-content { padding-block: var(--space-5); }
  .workspace-nav { gap: 2px; }
  .workspace-nav a .material-art { display: none; }
  .workspace-nav a { font-size: 12px; }

  .platform-heading { padding: 10px 4px 14px; }
  .platform-name { flex-direction: column; gap: var(--space-1); }
  .platform-name strong { font-size: 12px; }
  .platform-description { display: none; }
  .workspace-sidebar { position: static; }
  .platform-heading .status { margin: 0; font-size: 11px; }
  .platform-heading .status::before { display: none; }
  .auth-panel, .legal-page { padding: var(--space-4); }
  .welcome-workbench, .welcome-platform-grid, .fields, .notice-grid, .auth-layout { grid-template-columns: minmax(0, 1fr); }
  .welcome-workbench, .auth-layout { gap: var(--space-4); }
  .auth-intro { padding: 0; }
  .auth-intro > p { max-width: none; }
  .journey { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-1); margin: var(--space-4) 0; }
  .journey li { align-items: flex-start; padding: var(--space-2); flex-direction: column; gap: var(--space-1); }
  .journey small { display: none; }
  .client-file-heading { align-items: flex-start; flex-wrap: wrap; }
  .client-facts { grid-template-columns: minmax(0, 1fr); gap: var(--space-4); }
  .mfa-meta { flex-wrap: wrap; }
  .legal-table th, .legal-table td { padding: var(--space-3) var(--space-2); }
}
`;
