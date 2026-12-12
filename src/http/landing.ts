import {
  verificationFields,
  retentionFields,
  retentionChoices,
} from "./sign-in-fields.ts";
import { z } from "zod";
import { EdClient } from "../../vendor/ed/client.js";
import type { Config, Env } from "../config.ts";
import type { Platform, Unit } from "../domain/units.ts";
import { COURSE_CODE_PATTERN } from "../domain/units.ts";
import { AccountService } from "../accounts/service.ts";
import type { Discovery } from "../accounts/courses.ts";
import {
  type Device,
  browserSession,
  requireBrowser,
  checkCsrf,
  SESSION_COOKIE,
} from "../auth/login.ts";
import { globalCall, stateCall } from "../auth/client.ts";
import { digest } from "../auth/crypto.ts";
import { connectionSchema, type Grant } from "../auth/state.ts";
import { brokerCall } from "../platforms/broker.ts";
import { platformFetch } from "../platforms/network.ts";
import { platformBaseLink } from "../platforms/base-link.ts";
import {
  USAGE_VERSION,
  usageNotice,
  usageLabel,
  termsApproval,
  type UsageAcceptance,
} from "../domain/usage.ts";
import { SuiteError } from "../errors.ts";
import { escapeHtml as e, html, cookie } from "./common.ts";
const platformSchema = z.enum(["ed", "moodle", "ontrack"]);
export { page } from "./ui.ts";
import { page, noticeDisclosure } from "./ui.ts";
import { artwork } from "./artwork.ts";
import { clientAccess } from "./client-access.ts";
const platforms = [
  { id: "ed", name: "Ed Discussion", description: "Discussions & lessons" },
  {
    id: "moodle",
    name: "Moodle",
    description: "Materials, deadlines & grades",
  },
  { id: "ontrack", name: "OnTrack", description: "Tasks & project progress" },
] as const;

const platformStatusLabels: Record<string, string> = {
  connected: "Connected",
  not_connected: "Not connected",
  unavailable: "Unavailable",
  expired: "Sign-in needed",
  error: "Needs attention",
  reauthentication_required: "Sign-in needed",
};

function platformStatus(state: string) {
  const tone =
    state === "connected"
      ? " connected"
      : state === "not_connected"
        ? ""
        : " attention";
  return `<span class="status${tone}">${e(platformStatusLabels[state] ?? "Needs attention")}</span>`;
}

const feedback = new Map([
  ["/account/end-session", "Device signed out."],
  ["/account/ed", "Ed connected."],
  ["/account/platform", "Platform connected."],
  ["/account/discover", "Course search complete. Review the results below."],
  ["/account/bind", "Course link saved."],
  ["/account/unbind", "Course unlinked."],
  ["/account/revoke", "Client access revoked."],
  ["/account/disconnect", "Platform disconnected."],
  ["/account/forget-login", "Saved sign-in removed."],
]);
const feedbackCookie = "__Host-lectern-feedback";

async function deviceList(
  request: Request,
  env: Env,
  owner: string,
  csrf: string,
) {
  const current = await digest(
    `session:${await digest(cookie(request, SESSION_COOKIE))}`,
  );
  const devices = await globalCall<Device[]>(env, "/devices", { owner });
  const time = (ms: number) =>
    new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";
  return `<section class="paper-panel"><h2>Signed-in devices</h2>
    <p class="muted">Each browser session appears separately. Signing out ends access to Lectern in that browser. Platform connections and MCP client permissions stay active.</p>
    ${devices
      .sort((a, b) => Number(b.id === current) - Number(a.id === current))
      .map((device) => {
        const here = device.id === current;
        return `<div class="device-row"><div><strong>${e(device.label)}</strong> ${here ? '<span class="badge ok">This browser</span>' : ""}
        <p>${device.remembered ? "Remembered · 30 days" : "Standard · 7 days"}</p>
        <p>Signed in ${time(device.started)}<br>Expires ${time(device.expires_at)}</p></div>
        ${here ? `<form method="post" action="/account/logout">${hidden(csrf)}<button class="secondary">Sign out</button></form>` : `<details class="confirm-action"><summary>Sign out device</summary><p>End this browser session now?</p><form method="post" action="/account/end-session">${hidden(csrf)}<input type="hidden" name="device_id" value="${e(device.id)}"><button class="danger">Confirm sign out</button></form></details>`}
      </div>`;
      })
      .join("")}</section>`;
}

function workspaceNavigation(account: string) {
  return `<aside class="workspace-sidebar">
    <div class="workspace-account"><span class="account-avatar" aria-hidden="true">${e(Array.from(account)[0]?.toUpperCase() ?? "")}</span><span><small>Signed in as</small><strong>${e(account)}</strong></span></div>
    <nav class="workspace-nav" aria-label="Workspace">
      <a href="#platforms">${artwork("platforms", "navigation")}Platforms</a>
      <a href="#courses">${artwork("courses", "navigation")}Courses</a>
      <a href="#clients">${artwork("clients", "navigation")}Client access</a>
      <a href="#sign-in">${artwork("controls", "navigation")}Data controls</a>
    </nav>
    <a class="workspace-help" href="/privacy">Privacy &amp; credential handling <span aria-hidden="true">↗</span></a>
  </aside>`;
}

function courseTable(units: Unit[], csrf: string) {
  if (!units.length)
    return '<div class="empty"><h3>No linked courses</h3><p>Find enrolled courses to review and confirm your first link.</p></div>';
  return `<div class="course-table" role="region" aria-label="Linked courses" tabindex="0"><table>
    <thead><tr><th scope="col">Course</th><th scope="col">Teaching period</th><th scope="col">Platforms</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
    <tbody>${units
      .map((unit) => {
        const sources = [
          unit.ed_course_id ? "Ed" : "",
          unit.moodle_course_id ? "Moodle" : "",
          unit.ontrack_project_id ? "OnTrack" : "",
        ].filter(Boolean);
        return `<tr><th scope="row">${e(unit.name)}<small>${e(unit.code)} · ${e(unit.campus)}</small></th><td>${unit.year} · ${e(unit.teaching_period)}</td><td><div class="course-platforms">${sources.map((source) => `<span class="badge">${source}</span>`).join("")}</div></td><td><details class="confirm-action"><summary>Unlink</summary><p>Remove the link for ${e(unit.code)}? Course content stays on the platforms.</p><form method="post" action="/account/unbind">${hidden(csrf)}<input type="hidden" name="key" value="${e(unit.key)}"><button class="danger" aria-label="Unlink course ${e(unit.name)}">Confirm unlink</button></form></details></td></tr>`;
      })
      .join("")}</tbody>
  </table></div>`;
}

function hidden(csrf: string, ticket?: string) {
  return `<input type="hidden" name="csrf" value="${e(csrf)}">${ticket ? `<input type="hidden" name="ticket" value="${e(ticket)}">` : ""}`;
}
function removalControls(csrf: string, grants: Grant[]) {
  return `<section class="notice"><h2>Prefer to remove access?</h2><p>You can remove access without accepting the updated notice or terms. <a href="/data-controls">See what each action removes</a>.</p>${grants
    .filter((g) => !g.revoked && g.expires_at > Date.now())
    .map(
      (g) =>
        `<details class="confirm-action"><summary>Revoke ${e(g.client_name)}</summary><p>Stop future requests from this client?</p><form method="post" action="/account/revoke">${hidden(csrf)}<input type="hidden" name="grant_id" value="${e(g.id)}"><button class="danger">Confirm revocation</button></form></details>`,
    )
    .join(
      "",
    )}<form method="post" action="/account/forget-login">${hidden(csrf)}<label><input type="checkbox" name="confirm" value="yes" required> Remove shared saved sign-in; keep platform sessions</label><button class="danger">Remove saved sign-in</button></form><form method="post" action="/account/disconnect">${hidden(csrf)}<label>Platform to disconnect<select name="platform"><option value="ed">Ed</option><option value="moodle">Moodle</option><option value="ontrack">OnTrack</option></select></label><label><input type="checkbox" name="confirm" value="yes" required> Delete this platform's stored access</label><button class="danger">Disconnect platform</button></form><form method="post" action="/account/logout">${hidden(csrf)}<button class="secondary">Sign out</button></form></section>`;
}
interface Ticket {
  account: string;
  platform: Platform;
}
async function checkTicket(
  env: Env,
  ticket: string,
  account: string,
  take = false,
): Promise<Ticket | null> {
  if (!ticket) return null;
  if (!/^[a-f0-9]{64}$/.test(ticket))
    throw new SuiteError(
      "INVALID_CONNECTION",
      "Open a new connection link.",
      403,
    );
  const v = await globalCall<Ticket | null>(env, "/ephemeral/get", {
    key: `connect:${await digest(ticket)}`,
    take,
  });
  if (!v || v.account !== account)
    throw new SuiteError(
      "ACCOUNT_MISMATCH",
      "Sign in with the same account used by your MCP client, or open a new connection link.",
      403,
    );
  return v;
}
export async function landing(request: Request, env: Env, config: Config) {
  if (request.method !== "GET")
    throw new SuiteError("METHOD_NOT_ALLOWED", "Use GET.", 405);
  const session = await browserSession(request, env),
    url = new URL(request.url);
  if (!session)
    return html(
      page(
        `<section class="welcome-workbench" aria-labelledby="welcome-title">
          <div class="welcome-intro"><h1 id="welcome-title">Connect your learning platforms</h1><p>Bring courses from Ed, Moodle and OnTrack into the MCP client you authorize.</p>
            <a class="button" href="/login?return_to=${e(encodeURIComponent(url.pathname === "/" ? "/landing" : url.pathname + url.search))}">Sign in <span aria-hidden="true">→</span></a>
          </div>
          <div class="welcome-sheet"><h2>Get started</h2><ol class="setup-list">
            <li><div><strong>Sign in</strong><p>Use your SSO or Ed account.</p></div></li>
            <li><div><strong>Connect platforms</strong><p>Find your enrollments and link the courses that belong together.</p></div></li>
            <li><div><strong>Authorize your MCP client</strong><p>Review the data and actions it requests before granting access.</p></div></li>
          </ol></div>
        </section>
        <section class="welcome-platforms" aria-labelledby="supported-platforms"><h2 id="supported-platforms">Supported platforms</h2>
          <div class="welcome-platform-grid">${platforms.map(({ id, name, description }) => `<div class="welcome-device"><span class="platform-icon">${artwork(id, "welcome")}</span><div><strong>${name}</strong><p>${description}</p></div></div>`).join("")}</div>
        </section>${noticeDisclosure()}`,
        "Connect your learning platforms",
        "welcome-page",
      ),
    );
  const accepted = await stateCall<UsageAcceptance | null>(
    env,
    session.profile.id,
    "/usage",
  );
  if (
    accepted?.version !== USAGE_VERSION ||
    accepted.terms_version !== USAGE_VERSION
  ) {
    const { grants } = await stateCall<{ grants: Grant[] }>(
      env,
      session.profile.id,
      "/grants",
    );
    return html(
      page(
        `<div class="notice-update"><header class="page-heading"><div><h1>Review updated terms and privacy notice</h1><p>Review the current terms and notice to continue using your workspace.</p></div></header>${usageNotice}<form class="paper-panel" method="post" action="/account/usage">${hidden(session.csrf)}<input type="hidden" name="version" value="${USAGE_VERSION}"><input type="hidden" name="ticket" value="${e(url.searchParams.get("ticket") ?? "")}"><label><input type="checkbox" name="confirm" value="yes" required> ${usageLabel}</label>${termsApproval}<button>Accept and continue</button></form>${removalControls(session.csrf, grants)}</div>`,
        "Review updated terms and privacy notice",
      ),
    );
  }
  const ticket = url.searchParams.get("ticket") ?? "",
    context = await checkTicket(env, ticket, session.profile.id),
    service = new AccountService(env, session.profile, config);
  const units = (
    await stateCall<{ units: Unit[] }>(env, session.profile.id, "/units")
  ).units;
  const discovery = await stateCall<Discovery | null>(
    env,
    session.profile.id,
    "/discovery/get",
  );
  const grants = (
    await stateCall<{ grants: Grant[] }>(env, session.profile.id, "/grants")
  ).grants;
  const status = (await service.status()) as any;
  const savedSignInSchema = z
    .object({
      username: z.string().min(1).max(200),
      base_link: z.string().transform(platformBaseLink).nullable(),
    })
    .nullable();
  let savedSignIn: z.infer<typeof savedSignInSchema> | undefined;
  try {
    savedSignIn = savedSignInSchema.parse(
      await brokerCall(env, session.profile.id, "/v1/sign-in-metadata"),
    );
  } catch {
    // Account controls remain available when the broker cannot be reached.
  }
  const signInRecord = savedSignIn
    ? `<dl class="connection-record"><div><dt>SSO username</dt><dd>${e(savedSignIn.username)}</dd></div><div><dt>SSO base link</dt><dd>${savedSignIn.base_link ? `<a href="${e(savedSignIn.base_link)}" target="_blank" rel="noopener">${e(savedSignIn.base_link)}</a>` : "Not available for this saved sign-in"}</dd></div></dl>`
    : `<p class="muted">${savedSignIn === null ? "No shared sign-in saved." : "Saved sign-in details are currently unavailable."}</p>`;
  const fields = hidden(session.csrf, ticket);
  const states = {
    ed: status.ed.status,
    moodle: status.platforms.moodle?.status ?? "unavailable",
    ontrack: status.platforms.ontrack?.status ?? "unavailable",
  };
  const edConnected = states.ed === "connected";
  const activeGrants = grants.filter(
    (grant) => !grant.revoked && grant.expires_at > Date.now(),
  );
  const hasConnection = platforms.some(({ id }) => states[id] === "connected");
  const selectedPlatform =
    context?.platform ??
    platforms.find(({ id }) =>
      ["expired", "error", "reauthentication_required"].includes(states[id]),
    )?.id ??
    platforms.find(({ id }) => states[id] === "connected")?.id ??
    "ed";
  const card = (
    { id, name, description }: (typeof platforms)[number],
    body: string,
  ) => {
    const state = states[id];
    const indicator = platformStatus(state);
    return `<input class="platform-choice" type="radio" name="workspace-platform" id="choose-${id}" aria-controls="platform-${id}"${selectedPlatform === id ? " checked" : ""}>
      <div class="platform-slot" data-platform="${id}">
        <label class="platform-heading" for="choose-${id}">
          <span class="platform-name"><span class="platform-icon">${artwork(id, "connection")}</span><span><strong>${name}</strong><span class="platform-description">${description}</span></span></span>
          ${indicator}
        </label>
        <section class="platform-sheet" id="platform-${id}" aria-labelledby="title-${id}">
          <h2 class="sr-only" id="title-${id}">${name}</h2>
          <div class="platform-body">${body}${state === "connected" ? `<details class="disconnect"><summary>Disconnect ${name}</summary><p class="muted">Remove this platform’s stored session and renewal data.</p><form method="post" action="/account/disconnect">${hidden(session.csrf)}<input type="hidden" name="platform" value="${id}"><label><input type="checkbox" name="confirm" value="yes" required> I want to disconnect ${name}</label><button class="danger">Disconnect ${name}</button></form></details>` : ""}</div>
        </section>
      </div>`;
  };
  const platformForm = (p: Platform) => {
    const savedSite = status.platforms[p]?.site_url ?? "";
    const baseField = `<label>${p === "moodle" ? "Moodle" : "OnTrack"} address<input name="base_link" type="url" pattern="[Hh][Tt][Tt][Pp][Ss]://.+" required maxlength="2048" placeholder="https://your-platform.example.edu" value="${e(savedSite)}"${savedSite ? " readonly" : ""}><small class="invalid-hint">Enter the full HTTPS address of your platform.</small></label><p class="muted">${savedSite ? "This is the address saved for your account. To use a different address, disconnect this platform first." : "Use the website address where you open this platform. We save it after verifying the connection."}</p>`;
    const sso = status.platforms.auth_modes?.includes("sso");
    const reuse =
      sso && status.platforms.has_sso
        ? `<form method="post" action="/account/platform">${fields}${baseField}<input type="hidden" name="platform" value="${p}"><input type="hidden" name="mode" value="reuse"><label><input name="confirm" type="checkbox" value="yes" required> Use my saved SSO account to connect ${p === "moodle" ? "Moodle" : "OnTrack"}</label><button>Connect with saved SSO</button></form>`
        : "";
    const connected = status.platforms[p]?.status === "connected";
    const form = `${reuse}${sso ? `<details ${!reuse && !connected ? "open" : ""}><summary>${reuse ? "Use different SSO sign-in details" : "Sign in with SSO"}</summary><form method="post" action="/account/platform">${fields}${baseField}<input type="hidden" name="platform" value="${p}"><input type="hidden" name="mode" value="sso"><label>SSO username<input name="username" autocomplete="username" required maxlength="200"></label><label>Password<input name="password" type="password" autocomplete="current-password" required maxlength="1000"></label><details class="advanced"><summary>Verification options</summary>${verificationFields}</details><details class="advanced"><summary>Save credentials for automatic sign-in</summary>${retentionFields}</details><label><input name="confirm" type="checkbox" value="yes" required> Connect this account</label><button>Connect ${p === "moodle" ? "Moodle" : "OnTrack"}</button></form></details>` : ""}<details><summary>Use an existing platform session</summary><p class="muted">Sign in to ${p === "moodle" ? "Moodle" : "OnTrack"} in your browser, then provide its session here. Session information stays outside the chat. It is verified and stored encrypted to allow future reads and session renewal. The deployment operator holds decryption keys. <a href="/privacy" target="_blank" rel="noopener">Review credential handling</a>.</p><form method="post" action="/account/platform">${fields}${baseField}<input type="hidden" name="platform" value="${p}"><input type="hidden" name="mode" value="session">${p === "moodle" ? `<label>Moodle session cookie<input name="cookie_value" type="password" autocomplete="off" required maxlength="16000"></label><label>Session cookie name<input name="cookie_name" value="MoodleSession" required maxlength="100" pattern="[A-Za-z0-9_-]+"></label>` : `<label>OnTrack username<input name="username" autocomplete="off" required maxlength="200"></label><label>OnTrack access token<input name="token" type="password" autocomplete="off" required maxlength="16000"></label>`}<label><input name="confirm" type="checkbox" value="yes" required> I approve access to this platform account</label><button>Verify and connect</button></form></details>`;
    return connected
      ? `<dl class="connection-record"><dt>Account</dt><dd>${e(status.platforms[p]?.display_name ?? "Verified platform account")}</dd><dt>Platform address</dt><dd>${e(savedSite)}</dd></dl><details class="reconnect"><summary>Reconnect ${p === "moodle" ? "Moodle" : "OnTrack"}</summary>${form}</details>`
      : form;
  };
  const edForm = `${edConnected ? `<dl class="connection-record"><dt>Account</dt><dd>${e(status.ed.display_name ?? "Your Ed account")}</dd></dl>` : ""}<details ${!edConnected || context?.platform === "ed" ? "open" : ""}><summary>${edConnected ? "Reconnect" : "Connect"} Ed</summary><form method="post" action="/account/ed">${fields}<label>Ed API token<input name="token" type="password" autocomplete="off" required maxlength="16000"></label><label><input name="confirm" type="checkbox" value="yes" required> I approve access to this Ed account</label><button>Verify and connect</button></form></details>`;
  const result = cookie(request, feedbackCookie);
  const message = feedback.get("/account/" + result);
  const fresh =
    discovery && discovery.expires_at > Date.now() ? discovery : null;
  const available = fresh?.courses.filter((course) => course.accessible) ?? [];
  const source = url.searchParams.get("source");
  const seed = available.find(
    (course) =>
      source === `${fresh?.expires_at}-${course.platform}-${course.id}`,
  );
  const prefill = available.length
    ? `<form class="prefill" method="get" action="#courses">
    <label>Start with an enrolled course<select name="source" required>
    <option value="">Choose a course</option>
    ${available.map((course) => `<option value="${fresh?.expires_at}-${course.platform}-${course.id}"${course === seed ? " selected" : ""}>${e(course.name)} · ${e(course.platform)} · ${e(course.year ?? "")} ${e(course.teaching_period ?? "")} · ${e(course.campus ?? "")} · ${course.id}</option>`).join("")}
    </select></label><button class="secondary">Fill course details</button></form>`
    : "";
  const options = (p: Platform) =>
    (fresh?.courses ?? [])
      .filter((c) => c.platform === p)
      .map(
        (c) =>
          `<option value="${c.id}"${seed === c ? " selected" : ""} ${c.accessible ? "" : "disabled"}>${e(c.name)} · ${c.id}${c.accessible ? "" : " · unavailable for this connection"}</option>`,
      )
      .join("");
  const mapping =
    fresh && available.length
      ? `<details${units.length && !source && result !== "discover" ? "" : " open"}><summary>Link a course across platforms</summary><p class="muted">Choose a course to fill in its details, or enter them below. Check the term and select only the platforms used by this course.</p>${prefill}${source && !seed ? '<p class="error" role="alert">This selection expired. Find enrolled courses again.</p>' : ""}<form method="post" action="/account/bind">${hidden(session.csrf)}<div class="fields"><label>Course code<input name="code" value="${e(seed?.code ?? "")}" placeholder="Course code" required maxlength="64" pattern="${e(COURSE_CODE_PATTERN)}"><small class="invalid-hint">Start with a letter or number. Use letters, numbers, dots, underscores, slashes or hyphens.</small></label><label>Course name<input name="name" value="${e(seed?.name ?? "")}" required maxlength="200"></label><label>Campus / location<input name="campus" value="${e(seed?.campus ?? "")}" placeholder="main or online" required maxlength="100"></label><label>Year<input name="year" value="${e(seed?.year ?? "")}" type="number" min="2020" max="2100" required><small class="invalid-hint">Enter a year from 2020 to 2100.</small></label><label>Teaching period<input name="teaching_period" value="${e(seed?.teaching_period ?? "")}" placeholder="S2" required maxlength="50"></label><label>Timezone<input name="timezone" placeholder="UTC or an IANA timezone" required><small class="invalid-hint">Enter a time zone such as Asia/Tokyo.</small></label><label>Ed course<select name="ed_course_id"><option value="">No Ed course</option>${options("ed")}</select></label><label>Moodle course<select name="moodle_course_id"><option value="">No Moodle course</option>${options("moodle")}</select></label><label>OnTrack project<select name="ontrack_project_id"><option value="">No OnTrack project</option>${options("ontrack")}</select></label></div><button>Save course link</button></form></details><details><summary>Review discovered courses</summary>${fresh.courses.map((c) => `<p>${e(c.platform)} / ${e(c.name)} <span class="muted">${e(c.code ?? "")} · ${e(c.year ?? "year unknown")} · ${e(c.teaching_period ?? "period unknown")} · ${e(c.campus ?? "campus unknown")}</span><br><small>${e(c.institution_basis)}</small></p>`).join("") || "<p>No courses found. Check your platform connections.</p>"}</details>`
      : fresh
        ? '<p role="status">No accessible courses found. Check your platform connections and search again.</p>'
        : discovery
          ? '<p role="status">Your course search expired. Find enrolled courses again before linking.</p>'
          : "";
  return html(
    page(
      `<div class="workspace-shell">
        ${workspaceNavigation(session.profile.name ?? session.profile.email ?? "Lectern user")}
        <div class="workspace-content">
          ${message ? `<p class="feedback" role="status">${message}</p>` : ""}
          ${context ? `<div class="callout" role="status">Your MCP client requested a connection to ${platforms.find(({ id }) => id === context.platform)?.name ?? e(context.platform)}. Connect that platform below, then return to your client.</div>` : ""}
          <div class="workspace-panels">
            <section class="workspace-panel" id="platforms" tabindex="-1" aria-labelledby="platforms-title">
              <header class="panel-heading"><h1 id="platforms-title">Platform connections</h1><p>${hasConnection ? 'Select a platform to manage access, or <a href="#courses">view course links</a>.' : "Choose a platform to connect first. You can add others later."}</p></header>
              <fieldset class="platform-workbench"><legend class="sr-only">Select a platform connection</legend>${platforms.map((platform) => card(platform, platform.id === "ed" ? edForm : platformForm(platform.id))).join("")}</fieldset>
            </section>
            <section class="workspace-panel" id="courses" tabindex="-1" aria-labelledby="courses-title">
              <header class="panel-heading panel-heading-action"><div><h1 id="courses-title">Course links</h1><p>Link your enrolled courses. Each course can use any combination.</p></div>
                ${hasConnection ? `<form method="post" action="/account/discover">${hidden(session.csrf)}<button>Find enrolled courses</button></form>` : '<a class="button" href="#platforms">Connect a platform</a>'}
              </header>
              ${units.length || hasConnection ? courseTable(units, session.csrf) : '<p class="empty">Connect a platform to find your enrolled courses.</p>'}
              ${mapping ? `<div class="paper-panel course-mapping">${mapping}</div>` : ""}
            </section>
            <section class="workspace-panel" id="clients" tabindex="-1" aria-labelledby="clients-title">
              <header class="panel-heading"><h1 id="clients-title">Client access</h1><p>Review permissions and revoke access for connected MCP clients.</p></header>
              ${activeGrants.map((grant) => clientAccess(grant, session.csrf)).join("") || '<div class="empty"><h3>No active clients</h3><p>Start the connection from your MCP client. You’ll review its permissions before granting access.</p></div>'}
            </section>
            <section class="workspace-panel" id="sign-in" tabindex="-1" aria-labelledby="data-title">
              <header class="panel-heading"><h1 id="data-title">Data controls</h1><p>Manage saved credentials and this browser session.</p></header>
              ${await deviceList(request, env, session.profile.id, session.csrf)}
              <section class="paper-panel"><h3>Saved sign-in</h3>${signInRecord}
                <details class="disconnect"><summary>Remove saved sign-in</summary><p class="muted">Delete the shared password, TOTP secret and SSO browser cookies. Existing platform sessions and their renewal cookies stay connected.</p><form method="post" action="/account/forget-login">${hidden(session.csrf)}<label><input type="checkbox" name="confirm" value="yes" required> I want to remove my saved sign-in</label><button class="danger">Remove saved sign-in</button></form></details>
                <p class="muted small"><a href="/data-controls">Compare all data removal options</a><span class="mobile-privacy"> · <a href="/privacy">Privacy notice</a></span></p>
              </section>

            </section>
          </div>
        </div>
      </div>`,
      "Workspace",
      "workspace-page",
    ),
    200,
    result
      ? {
          "set-cookie": `${feedbackCookie}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`,
        }
      : {},
  );
}
export async function accountAction(
  request: Request,
  env: Env,
  config: Config,
) {
  if (request.method !== "POST")
    throw new SuiteError("METHOD_NOT_ALLOWED", "Use POST.", 405);
  const session = await requireBrowser(request, env),
    form = await request.formData();
  checkCsrf(request, session, form.get("csrf"), config.issuer);
  const action = new URL(request.url).pathname,
    service = new AccountService(env, session.profile, config),
    ticket = String(form.get("ticket") ?? "");
  if (action === "/account/usage") {
    if (form.get("confirm") !== "yes" || form.get("terms_consent") !== "accept")
      throw new SuiteError("USAGE_REQUIRED", "Accept the usage notice.", 403);
    await stateCall(env, session.profile.id, "/usage/accept", {
      version: form.get("version"),
    });
    return new Response(null, {
      status: 303,
      headers: {
        location: `/landing${ticket ? `?ticket=${encodeURIComponent(ticket)}` : ""}`,
      },
    });
  }
  if (
    ![
      "/account/end-session",
      "/account/logout",
      "/account/revoke",
      "/account/disconnect",
      "/account/forget-login",
    ].includes(action)
  )
    await stateCall(env, session.profile.id, "/usage/check");
  const context = await checkTicket(env, ticket, session.profile.id);
  if (action === "/account/ed") {
    if (context && context.platform !== "ed")
      throw new SuiteError(
        "INVALID_CONNECTION",
        "Open the correct platform connection.",
        403,
      );
    if (form.get("confirm") !== "yes")
      throw new SuiteError("CONSENT_REQUIRED", "Approve this connection.");
    const token = z
      .string()
      .min(1)
      .max(16000)
      .refine((s) => !/[\r\n]/.test(s))
      .parse(form.get("token"));
    const api = new EdClient({
      token,
      apiBaseUrl: "https://edstem.org/api/",
      fetch: platformFetch("https://edstem.org"),
      maxRetries: 0,
    });
    let user: any;
    try {
      user = (await api.fetchUser()).user;
    } catch {
      throw new SuiteError(
        "ED_LOGIN_FAILED",
        "The Ed token could not be verified. Check the token and try again.",
        409,
      );
    }
    if (!Number.isSafeInteger(user.id) || user.id <= 0)
      throw new SuiteError(
        "ED_LOGIN_FAILED",
        "Ed did not return a verified account.",
        409,
      );
    if (ticket) await checkTicket(env, ticket, session.profile.id, true);
    await stateCall(
      env,
      session.profile.id,
      "/connection/put",
      connectionSchema.parse({
        token,
        profile_id: String(user.id),
        display_name: String(user.name ?? "").slice(0, 200),
      }),
    );
  } else if (action === "/account/platform") {
    const platform = z.enum(["moodle", "ontrack"]).parse(form.get("platform"));
    if (context && context.platform !== platform)
      throw new SuiteError(
        "INVALID_CONNECTION",
        "Open the correct platform connection.",
        403,
      );
    if (form.get("confirm") !== "yes")
      throw new SuiteError("CONSENT_REQUIRED", "Approve this connection.");
    const mode = z.enum(["sso", "reuse", "session"]).parse(form.get("mode"));
    const input =
      mode === "reuse"
        ? null
        : mode === "sso"
          ? {
              username: String(form.get("username") ?? ""),
              password: String(form.get("password") ?? ""),
              mfa_code: String(form.get("mfa_code") ?? ""),
              ...retentionChoices(form),
              ...(form.get("totp_secret")
                ? { totp_secret: String(form.get("totp_secret")) }
                : {}),
            }
          : platform === "moodle"
            ? {
                cookie_name: String(form.get("cookie_name") ?? "MoodleSession"),
                cookie_value: String(form.get("cookie_value") ?? ""),
              }
            : {
                username: String(form.get("username") ?? ""),
                token: String(form.get("token") ?? ""),
              };
    if (ticket) await checkTicket(env, ticket, session.profile.id, true);
    await brokerCall(env, session.profile.id, "/v1/connect", {
      platform,
      base_link: platformBaseLink(form.get("base_link")),
      mode: mode === "reuse" ? "sso" : mode,
      input,
    });
    await stateCall(env, session.profile.id, "/disconnect", { platform });
  } else if (action === "/account/forget-login") {
    if (form.get("confirm") !== "yes")
      throw new SuiteError(
        "CONSENT_REQUIRED",
        "Confirm removal of the saved sign-in.",
      );
    await brokerCall(env, session.profile.id, "/v1/forget-login");
  } else if (action === "/account/discover") await service.discover();
  else if (action === "/account/bind") {
    const discovery = await stateCall<Discovery | null>(
      env,
      session.profile.id,
      "/discovery/get",
    );
    const project = Number(form.get("ontrack_project_id"));
    const code = String(form.get("code") ?? "").toUpperCase(),
      year = Number(form.get("year")),
      campus = String(form.get("campus")),
      period = String(form.get("teaching_period"));
    const keyLabel = `${code}-${campus}-${year}-${period}`
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "-");
    const unit: Record<string, unknown> = {
      // A slash-containing code must not overwrite a different hyphenated code.
      key: code.includes("/")
        ? `${keyLabel.slice(0, 87)}-${(await digest(JSON.stringify([code, campus, year, period]))).slice(0, 12)}`
        : keyLabel,
      code,
      name: String(form.get("name") ?? ""),
      year,
      campus,
      teaching_period: period,
      timezone: String(form.get("timezone")),
    };
    for (const field of ["ed_course_id", "moodle_course_id"]) {
      const id = Number(form.get(field));
      if (id) unit[field] = id;
    }
    if (project) {
      unit.ontrack_project_id = project;
      unit.ontrack_unit_id = discovery?.courses.find(
        (c) => c.platform === "ontrack" && c.id === project,
      )?.unit_id;
    }
    await stateCall(env, session.profile.id, "/bind", unit);
  } else if (action === "/account/unbind")
    await service.unbind(z.string().min(1).max(100).parse(form.get("key")));
  else if (action === "/account/disconnect") {
    if (form.get("confirm") !== "yes")
      throw new SuiteError("CONSENT_REQUIRED", "Confirm the disconnect.");
    await service.disconnect(platformSchema.parse(form.get("platform")));
  } else if (action === "/account/revoke")
    await stateCall(env, session.profile.id, "/revoke", {
      grant_id: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .parse(form.get("grant_id")),
    });
  else if (action === "/account/end-session") {
    const id = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(form.get("device_id"));
    await globalCall(env, "/devices/revoke", { owner: session.profile.id, id });
  } else if (action === "/account/logout") {
    await globalCall(env, "/ephemeral/delete", {
      key: `session:${await digest(cookie(request, SESSION_COOKIE))}`,
    });
    return new Response(null, {
      status: 303,
      headers: {
        location: "/landing",
        "set-cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
      },
    });
  } else throw new SuiteError("NOT_FOUND", "Unknown account action.", 404);
  const section: Record<string, string> = {
    "/account/discover": "#courses",
    "/account/bind": "#courses",
    "/account/unbind": "#courses",
    "/account/revoke": "#clients",
    "/account/end-session": "#sign-in",
    "/account/forget-login": "#sign-in",
  };
  return new Response(null, {
    status: 303,
    headers: {
      location: `/landing${section[action] ?? ""}`,
      "set-cookie": `${feedbackCookie}=${action.slice("/account/".length)}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=30`,
    },
  });
}
