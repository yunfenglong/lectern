# Draft upstream issue: activity reads can complete "view" activities

Status: **draft, not submitted.** Target: https://github.com/bunizao/moodle-cli/issues. Reviewed against pin `170340706d9ad7120ad42cb2aef4e212e4f23aae` (0.11.1). Remove this header before filing.

---

**Title:** Reading an activity opens `mod/<type>/view.php` and can mark "complete on view" activities as done

### Summary

Several read commands fetch an activity's own page to get its details or files. Opening `mod/<type>/view.php` makes Moodle log `course_module_viewed` and call `completion_info::set_module_viewed()`, so any activity set to "Students must view this activity to complete it" is marked complete for the signed-in student. A read therefore changes the student's progress, and their teacher's completion reports, without the student opening the activity.

### Where it happens

In `src/moodle-client-core.ts`:

- `getResource()` requests `RESOURCE_VIEW_PATH` (`/mod/resource/view.php?id=…`) and follows the redirect to the file.
- `getPage()`, `getFolder()` and `getLink()` call `getActivityPage()` on `mod/page`, `mod/folder` and `mod/url` (with `forceview=1`).
- `getAssignment()` and `getQuiz()` read `mod/assign/view.php` and `mod/quiz/view.php`.
- `getLabel()` reads `mod/label/view.php`.
- `redirectedActivity()` opens `mod/<plugin>/view.php` for non-standard modules to follow aliases.

`getActivity()` reaches these through `readActivity()`, and file downloads of resources use the same view URL as their `file_entries[].url`.

On the Moodle side, for example, `mod/resource/view.php` calls `resource_view()` in `mod/resource/lib.php`, which triggers the event and `set_module_viewed()` before sending the file. The other core modules follow the same pattern (`page_view()`, `folder_view()`, `url_view()`, `assign->set_module_viewed()` and so on).

### Why the obvious alternatives don't work over a cookie session

`core_course_get_contents` and `core_course_get_course_module` return file URLs without a view, but they are not AJAX-enabled, so a browser-session client receives `servicenotavailable`. `pluginfile.php` itself does not record a view, but its URL for a resource is only known from those services or from the view page.

### What a client can safely check

`core_courseformat_get_state` is AJAX-enabled and returns, per course module, `istrackeduser`, `completionstate` and (Moodle 4.3+) `isoverallcomplete`. The course page (`course/view.php`, which records only a course view) marks manual completion with `data-action="toggle-manual-completion"` and automatic completion with `automatic-completion-*` classes, independent of language. The pending automatic condition (view, submit, grade…) is only described in localized text.

### Proposal

1. Add an opt-in guard, for example `MoodleClientOptions.viewPolicy: "allow" | "refuse-pending"`, defaulting to the current behaviour. With `refuse-pending`, before requesting any `mod/*/view.php` the client checks `core_courseformat_get_state` and throws a typed error (for example `errorcode: "viewcompletionpending"`) unless completion is untracked, disabled, already complete, or pending only as manual completion.
2. Prefer view-free sources where they exist: when `core_course_get_contents` is available (token sessions), build resource `file_entries` from its `contents[].fileurl` rather than from `mod/resource/view.php`.
3. Document in the README that reading activity details, and downloading resources, counts as viewing the activity in Moodle.

### Context

A downstream integration that embeds this client now applies the check in (1) around its fetch implementation and refuses conservatively when the state is unknown. Having it upstream would protect CLI users too and let the check use the client's existing course-state cache.

### Environment

- moodle-cli 0.11.1 (`170340706d9ad7120ad42cb2aef4e212e4f23aae`)
- Behaviour confirmed by reading Moodle core source (`mod/*/view.php`, `mod/resource/lib.php`, `lib/completionlib.php`); not reproduced against a live site.
