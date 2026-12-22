# Architecture

## Flow

```
AI site ── adapter ── scroll capture ── capsule engine ── chrome.storage.session
                                                               │
                                       dashboard bridge (two-way, same browser)
                                                               │
AI site ◄── transfer ◄── extension copy ◄──────────── dashboard (IndexedDB)
                                                               │
                                               optional sync: FastAPI ── Supabase
```

## Shared engine (`packages/shared`)

| File | Job |
|---|---|
| `engine/text.ts` | Sentences, code fences, shortening, word matching, token estimate |
| `engine/topics.ts` | Splits a chat into topics, marks them active / completed / unresolved, detects the category |
| `engine/summarizer.ts` | The 12-section summary. Prefers the active topic and recent messages, keeps some early facts |
| `engine/continuation.ts` | The handoff prompt. Quotes the last exchange word for word and shrinks in steps to `maxChars` |
| `engine/quality.ts` | Context quality report |
| `validation/capsule.ts` | Import checks. Copies only known fields with the right type |

The engine is deterministic and calls no external service. `ContextSummary.category`, `topics`,
`openQuestions` and `ContextCapsule.capture` are optional, so `schemaVersion` stays 1 and old capsules
and exports keep working.

## Extension (`apps/extension`)

**Adapters.** `adapters/base.ts` holds shared behaviour. Each site file holds only its selectors and how to
find messages. When a site changes: update its fixture in `current-layouts.test.ts`, then its adapter.

**Capture.** `scroll-capture.ts` scrolls up until no older messages load, then down in overlapping steps.
`merge-messages.ts` joins the steps by the site's ids or, where there are none, by lining up the overlap.
Status is `complete` only if both ends were reached, no step was disconnected and the site marks authors.

**Transfer.** `insertTextIntoInput` uses the route each editor understands, keeps the user's draft and never
submits. `transfer.ts` reads the input box back and uses the clipboard if the text is not there.

**Storage.** One `chrome.storage.session` key per capsule: memory only (about 10 MB), erased when the browser
closes. Transcripts are never written to disk or to a website's origin. Settings such as the Gemini key stay in
`chrome.storage.local`.

**Session end in the dashboard.** `apps/dashboard/src/lib/browser-session.ts` erases IndexedDB when its session
cookie is gone or the extension reports a new browser session. It runs the next time the dashboard opens, so the
dashboard's copy stays on disk until then.

**Scan overlay.** `scan-overlay.ts` draws the lightning border while `captureAndSave` runs.

## Dashboard bridge messages

All are `window.postMessage` on the dashboard's own origin.

| Message | Direction | Meaning |
|---|---|---|
| `CONTEXTBRIDGE_DASHBOARD_HELLO` | page → extension | Asks for `EXT_READY` again |
| `CONTEXTBRIDGE_EXT_READY` `{profile}` | extension → page | The extension has started, and its chosen profile. With one, the dashboard skips the sign-in screen |
| `CONTEXTBRIDGE_DASHBOARD_READY` `{email, local}` | page → extension | Who is signed in, or `local: true` when used without an account |
| `CONTEXTBRIDGE_EXT_CAPSULES_SYNC` `{capsules, deleted, browserSession}` | extension → page | That profile's capsules and deletions; repeated on every change |
| `CONTEXTBRIDGE_DASHBOARD_UPSERT` `{capsule}` | page → extension | An edit; applied only if newer |
| `CONTEXTBRIDGE_DASHBOARD_DELETE` `{ids}` | page → extension | Deletions |
| `CONTEXTBRIDGE_DASHBOARD_SIGNED_OUT` | page → extension | Forget the profile |

`apps/dashboard/src/lib/merge.ts` decides conflicts: the latest edit wins, and a deletion wins over any copy
not edited after it. Deletions travel both ways.

## API

| Endpoint | Notes |
|---|---|
| `GET /health` | No sign-in |
| `GET /api/capsules` | Signed-in user's capsules with full transcripts |
| `POST /api/capsules/sync` `{capsules}` | Returns `{syncedCount, capsules, skipped: [{id, reason}]}` |
| `DELETE /api/capsules/{id}` | 404 if not found or not owned |
| `POST /api/activity` | Unchanged |

`sync_capsule(jsonb)` in the database saves a capsule and its messages in one transaction, ignores older
copies, and runs with the caller's rights so row level security applies.
