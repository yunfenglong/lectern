import { describe, expect, it } from "vitest";
import {
  guardedActivity,
  MoodleViewGuard,
  pageVerdict,
  stateVerdict,
} from "../src/platforms/read/moodle-view-guard.ts";

const site = "https://moodle.example.edu";

describe("Moodle view completion guard", () => {
  it("recognises every activity page that records a view", () => {
    expect(guardedActivity(site, `${site}/mod/resource/view.php?id=12`)).toBe(
      12,
    );
    expect(guardedActivity(site, `${site}/mod/hvp/view.php?id=3&x=1`)).toBe(3);
    expect(
      guardedActivity(site, `${site}/mod/book/tool/print/index.php?id=4`),
    ).toBe(4);
    expect(guardedActivity(site, `${site}/mod/forum/view.php?f=9`)).toBeNull();
    expect(guardedActivity(site, `${site}/mod/page/view.php?id=0`)).toBeNull();
    expect(
      guardedActivity(site, `${site}/course/view.php?id=202`),
    ).toBeUndefined();
    expect(
      guardedActivity(
        site,
        `${site}/pluginfile.php/1/mod_resource/content/0/a.pdf`,
      ),
    ).toBeUndefined();
    expect(
      guardedActivity(site, `${site}/mod/quiz/review.php?attempt=5`),
    ).toBeUndefined();
    expect(
      guardedActivity(`${site}/moodle`, `${site}/moodle/mod/url/view.php?id=7`),
    ).toBe(7);
  });

  it("allows only states where opening cannot change completion", () => {
    expect(stateVerdict(undefined)).toBe("refuse");
    expect(stateVerdict({ id: 1 })).toBe("refuse");
    expect(stateVerdict({ id: 1, uservisible: false })).toBe("allow");
    expect(stateVerdict({ id: 1, istrackeduser: false })).toBe("allow");
    expect(stateVerdict({ id: 1, istrackeduser: true })).toBe("allow");
    expect(
      stateVerdict({
        id: 1,
        istrackeduser: true,
        completionstate: 1,
        isoverallcomplete: true,
      }),
    ).toBe("allow");
    expect(
      stateVerdict({ id: 1, istrackeduser: true, completionstate: 2 }),
    ).toBe("allow");
    expect(
      stateVerdict({ id: 1, istrackeduser: true, completionstate: 3 }),
    ).toBe("check_page");
    expect(
      stateVerdict({
        id: 1,
        istrackeduser: true,
        completionstate: 1,
        isoverallcomplete: false,
      }),
    ).toBe("check_page");
    expect(
      stateVerdict({ id: 1, istrackeduser: true, completionstate: 0 }),
    ).toBe("check_page");
  });

  it("allows an incomplete activity only when the course page shows manual completion", () => {
    const item = (body: string) =>
      `<ul><li class="activity" id="module-5" data-for="cmitem" data-id="5">${body}</li></ul>`;
    expect(
      pageVerdict(
        item(
          '<button data-action="toggle-manual-completion">Mark as done</button>',
        ),
        5,
      ),
    ).toBe("allow");
    expect(pageVerdict(item('<form class="togglecompletion"></form>'), 5)).toBe(
      "allow",
    );
    expect(
      pageVerdict(
        item(
          '<div class="automatic-completion-conditions"><span>Vista</span></div>',
        ),
        5,
      ),
    ).toBe("refuse");
    expect(pageVerdict(item('<span class="autocompletion"></span>'), 5)).toBe(
      "refuse",
    );
    expect(pageVerdict(item(""), 5)).toBe("refuse");
    expect(
      pageVerdict(
        item('<button data-action="toggle-manual-completion"></button>'),
        6,
      ),
    ).toBe("refuse");
  });

  it("searches bound courses first and refuses when Moodle cannot answer", async () => {
    const asked: number[][] = [];
    let answer = true;
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      expect(url.pathname).toBe("/lib/ajax/service.php");
      expect(url.searchParams.get("sesskey")).toBe("key");
      const calls = JSON.parse(String(init?.body)) as Array<{
        args: { courseid: number };
      }>;
      asked.push(calls.map((c) => c.args.courseid));
      if (!answer) return new Response("busy", { status: 503 });
      return Response.json(
        calls.map((c, index) => ({
          index,
          error: false,
          data: JSON.stringify({
            cm:
              c.args.courseid === 300
                ? [{ id: 31, istrackeduser: true }]
                : [{ id: 11, istrackeduser: true, completionstate: 0 }],
          }),
        })),
      );
    };
    const guard = new MoodleViewGuard(
      site,
      fetchImpl,
      () => "key",
      () => [100],
      async () => [100, 300],
    );
    await expect(guard.check(31)).resolves.toBeUndefined();
    expect(asked).toEqual([[100], [300]]);
    await expect(guard.check(31)).resolves.toBeUndefined();
    expect(asked).toHaveLength(2);
    await expect(guard.check(null)).rejects.toMatchObject({
      code: "ACTIVITY_OPEN_ON_MOODLE",
    });
    await expect(guard.check(99)).rejects.toMatchObject({
      code: "ACTIVITY_OPEN_ON_MOODLE",
    });
    answer = false;
    const fresh = new MoodleViewGuard(
      site,
      fetchImpl,
      () => "key",
      () => [100],
      async () => [100],
    );
    await expect(fresh.check(11)).rejects.toMatchObject({
      code: "ACTIVITY_OPEN_ON_MOODLE",
      message: expect.stringContaining("could not confirm"),
    });
  });

  it("refuses an incomplete automatic activity after reading the course page", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/course/view.php") {
        expect(url.searchParams.get("id")).toBe("100");
        return new Response(
          '<li id="module-11"><div class="automatic-completion-conditions"></div></li>',
        );
      }
      return Response.json([
        {
          index: 0,
          error: false,
          data: { cm: [{ id: 11, istrackeduser: true, completionstate: 0 }] },
        },
      ]);
    };
    const guard = new MoodleViewGuard(
      site,
      fetchImpl,
      () => "key",
      () => [100],
      async () => [],
    );
    await expect(guard.check(11)).rejects.toMatchObject({
      code: "ACTIVITY_OPEN_ON_MOODLE",
      message: expect.stringContaining("would count as viewing"),
    });
  });
});
