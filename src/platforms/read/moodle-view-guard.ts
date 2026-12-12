import { parse } from "node-html-parser";
import { SuiteError } from "../../errors.ts";

/**
 * Moodle marks an activity as viewed whenever its page is opened (mod/<type>/view.php
 * calls set_module_viewed). When the activity completes "on view", a read would change
 * the student's completion. Reads refuse those pages unless Moodle shows that opening
 * them cannot change completion; anything Lectern cannot confirm is refused too.
 */
export type ViewVerdict = "allow" | "check_page" | "refuse";

const requestUrl = (input: RequestInfo | URL) =>
  new URL(input instanceof Request ? input.url : String(input));

/** undefined: not an activity page. null: an activity page without a course module ID. */
export function guardedActivity(
  site: string,
  input: RequestInfo | URL,
): number | null | undefined {
  const url = requestUrl(input);
  const base = new URL(site);
  if (url.origin !== base.origin) return undefined;
  const prefix = base.pathname.replace(/\/+$/, "");
  if (!url.pathname.startsWith(`${prefix}/mod/`)) return undefined;
  const path = url.pathname.slice(prefix.length);
  if (
    !/^\/mod\/[a-z][a-z0-9_]*\/view\.php$/.test(path) &&
    path !== "/mod/book/tool/print/index.php"
  )
    return undefined;
  const id = url.searchParams.get("id");
  return id && /^[1-9]\d{0,17}$/.test(id) ? Number(id) : null;
}

/** Decide from one cm entry of core_courseformat_get_state. */
export function stateVerdict(
  cm: Record<string, unknown> | undefined,
): ViewVerdict {
  if (!cm) return "refuse";
  // Moodle denies the page itself, so no view is recorded.
  if (cm.uservisible === false) return "allow";
  if (cm.istrackeduser === false) return "allow";
  if (cm.istrackeduser !== true) return "refuse";
  // Moodle only exports completionstate when completion is enabled for the activity.
  if (cm.completionstate === undefined || cm.completionstate === null)
    return "allow";
  if (cm.isoverallcomplete === true) return "allow";
  if (
    cm.isoverallcomplete === undefined &&
    (cm.completionstate === 1 || cm.completionstate === 2)
  )
    return "allow";
  return "check_page";
}

/**
 * Manual completion is the only incomplete state that viewing cannot change. The course
 * page marks it with language-independent attributes; anything else is refused.
 */
export function pageVerdict(html: string, cmid: number): "allow" | "refuse" {
  const root = parse(html);
  const item =
    root.querySelector(`#module-${cmid}`) ??
    root.querySelector(`[data-for="cmitem"][data-id="${cmid}"]`);
  if (!item) return "refuse";
  const manual = item.querySelector(
    '[data-action="toggle-manual-completion"], form.togglecompletion',
  );
  const automatic = item
    .querySelectorAll("[class]")
    .some((node) =>
      /(?:^|\s)(?:automatic-completion[\w-]*|autocompletion)(?:\s|$)/.test(
        node.getAttribute("class") ?? "",
      ),
    );
  return manual && !automatic ? "allow" : "refuse";
}

export const viewPending = () =>
  new SuiteError(
    "ACTIVITY_OPEN_ON_MOODLE",
    "Opening this Moodle activity would count as viewing it and could mark it complete. Open it on Moodle yourself, then try again.",
    409,
  );
export const viewUnknown = () =>
  new SuiteError(
    "ACTIVITY_OPEN_ON_MOODLE",
    "Lectern could not confirm that opening this Moodle activity leaves its completion unchanged. Open it on Moodle yourself, then try again.",
    409,
  );

type CourseState = Map<number, Record<string, unknown>>;

export class MoodleViewGuard {
  private readonly states = new Map<number, Promise<CourseState | undefined>>();
  private readonly pages = new Map<number, Promise<string | undefined>>();
  private readonly allowed = new Set<number>();
  constructor(
    private readonly site: string,
    private readonly fetchImpl: typeof fetch,
    private readonly sesskey: () => string,
    private readonly boundCourses: () => number[],
    private readonly enrolledCourses: () => Promise<number[]>,
  ) {}

  async check(cmid: number | null): Promise<void> {
    if (cmid === null) throw viewUnknown();
    if (this.allowed.has(cmid)) return;
    const found = await this.locate(cmid);
    if (!found) throw viewUnknown();
    const verdict = stateVerdict(found.cm);
    if (verdict === "refuse") throw viewUnknown();
    if (verdict === "check_page") {
      const html = await this.coursePage(found.course);
      if (html === undefined) throw viewUnknown();
      if (pageVerdict(html, cmid) !== "allow") throw viewPending();
    }
    this.allowed.add(cmid);
  }

  private async locate(cmid: number) {
    const bound = [...new Set(this.boundCourses())];
    const hit = await this.search(bound, cmid);
    if (hit) return hit;
    let enrolled: number[];
    try {
      enrolled = await this.enrolledCourses();
    } catch {
      return undefined;
    }
    return this.search(
      enrolled.filter((id) => !bound.includes(id)),
      cmid,
    );
  }

  private async search(courses: number[], cmid: number) {
    const missing = courses.filter((id) => !this.states.has(id));
    if (missing.length) {
      const batch = this.fetchStates(missing);
      for (const [index, id] of missing.entries())
        this.states.set(
          id,
          batch.then((all) => all?.[index]),
        );
    }
    for (const course of courses) {
      const state = await this.states.get(course);
      const cm = state?.get(cmid);
      if (cm) return { course, cm };
    }
    return undefined;
  }

  private async fetchStates(
    courses: number[],
  ): Promise<Array<CourseState | undefined> | undefined> {
    try {
      const response = await this.fetchImpl(
        `${this.site}/lib/ajax/service.php?sesskey=${encodeURIComponent(this.sesskey())}&info=core_courseformat_get_state`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            courses.map((courseid, index) => ({
              index,
              methodname: "core_courseformat_get_state",
              args: { courseid },
            })),
          ),
        },
      );
      if (!response.ok) {
        await response.body?.cancel();
        return undefined;
      }
      const body = (await response.json()) as unknown;
      if (!Array.isArray(body)) return undefined;
      const results: Array<CourseState | undefined> = Array(courses.length);
      for (const [position, item] of body.entries()) {
        if (!item || typeof item !== "object") continue;
        const entry = item as Record<string, unknown>;
        const index = typeof entry.index === "number" ? entry.index : position;
        if (entry.error || index < 0 || index >= courses.length) continue;
        results[index] = courseState(entry.data);
      }
      return results;
    } catch (error) {
      if (
        error instanceof SuiteError &&
        error.code === "PLATFORM_SESSION_EXPIRED"
      )
        throw error;
      return undefined;
    }
  }

  private coursePage(course: number) {
    let page = this.pages.get(course);
    if (!page) {
      page = (async () => {
        try {
          const response = await this.fetchImpl(
            `${this.site}/course/view.php?id=${course}`,
          );
          if (!response.ok) {
            await response.body?.cancel();
            return undefined;
          }
          return await response.text();
        } catch (error) {
          if (
            error instanceof SuiteError &&
            error.code === "PLATFORM_SESSION_EXPIRED"
          )
            throw error;
          return undefined;
        }
      })();
      this.pages.set(course, page);
    }
    return page;
  }
}

function courseState(value: unknown): CourseState | undefined {
  let data = value;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return undefined;
    }
  }
  if (!data || typeof data !== "object") return undefined;
  const cms = (data as Record<string, unknown>).cm;
  if (!Array.isArray(cms)) return undefined;
  const state: CourseState = new Map();
  for (const cm of cms)
    if (cm && typeof cm === "object") {
      const id = Number((cm as Record<string, unknown>).id);
      if (Number.isSafeInteger(id) && id > 0)
        state.set(id, cm as Record<string, unknown>);
    }
  return state;
}
