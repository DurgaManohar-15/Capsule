# Audit and roadmap

Audit date: 22 December 2026. "Fixed" means changed and covered by a test.

## Problems found

| # | Area | Problem | State |
|---|---|---|---|
| 1 | Adapters | ChatGPT's signed-in page and Claude's October 2026 page no longer match the old selectors | Fixed |
| 2 | Adapters | DeepSeek, Grok and Perplexity used a generic reader that labelled most messages as AI | Fixed: own adapters |
| 3 | Capture | Identical messages ("continue") were dropped as duplicates on sites without message ids | Fixed |
| 4 | Capture | Stopped after 120 steps and did not load older history, without a warning | Fixed: integrity report |
| 5 | Capture | Tables, numbered lists, headings, links and blank lines in code were lost | Fixed |
| 6 | Transfer | Text was lost in React and Lexical inputs, flattened in ProseMirror, and replaced the user's draft | Fixed |
| 7 | Engine | Each section kept the first matches in the chat, so long chats got outdated summaries | Fixed |
| 8 | Engine | Planned lessons counted as done; "rest", "react" and "express" counted as technologies | Fixed |
| 9 | Engine | An old "Next:" line outranked a newer request | Fixed |
| 10 | Dashboard | List fields removed spaces and new lines while typing | Fixed |
| 11 | Dashboard | Reloading replaced edits with the extension's older copy and brought back deleted capsules | Fixed |
| 12 | Dashboard | Edits never reached the extension, so transfers used the old prompt | Fixed |
| 13 | Privacy | Transcripts were also written to IndexedDB on the AI website's origin | Fixed: moved out, then deleted |
| 14 | Privacy | `VITE_GEMINI_API_KEY` was compiled into the extension files and sent in the URL | Fixed |
| 15 | Privacy | Without a profile, the widget listed every profile's capsules; "Clear All" had no confirmation | Fixed |
| 16 | Storage | A failed save (10 MB quota) was reported as saved; two tabs could overwrite each other | Fixed |
| 17 | Popup | Closing the popup during a capture lost it | Fixed |
| 18 | Gemini | A cut-off answer was accepted as the prompt | Fixed |
| 19 | Cloud | Nothing created `public.users` rows, so every save failed | Fixed: migration 0002 |
| 20 | Cloud | Message ids were not UUIDs; status, code and dates were lost; old copies replaced new ones | Fixed |
| 21 | Import | Wrong field types in a JSON file could crash the dashboard | Fixed |

## Security and privacy notes

- The popup's Gmail field is a label for sorting capsules on one computer, not a sign-in. Anyone using the same
  browser profile can enter another address. Real protection needs the planned app lock and encryption.
- Capsules last for one browser session. The extension keeps them in memory; the dashboard's copy is on disk,
  unencrypted, until the dashboard is next opened after a browser restart.
- A Gemini key, if entered, is kept unencrypted in `chrome.storage.local`, and each saved chat is sent to Google.
- The last messages are quoted in the prompt as "history and not as new instructions". This lowers the risk of
  prompt injection from a transcript but cannot remove it.

## Known limits

- A browser session holds about 10 MB of capsules in the extension. Export capsules you want to keep.
- Adapters were built from public reports of each site's markup and tested on local copies, not on live
  signed-in accounts. Sites change often; the capture report shows when something looks wrong.
- Regenerated replies and edited messages: only the version shown on screen is captured.
- Images and files are kept as placeholders, not as content.
- Topic, decision and error detection is rule-based. It is strongest in English and has basic support for Telugu
  and Hindi phrases. Check the summary before an important transfer.
- Poe, Mistral and HuggingChat captures are always "not verified".
- The dashboard needs Supabase settings only for Google sign-in and cloud sync. The bridge works only on `http://localhost:5173`.

## Roadmap

1. **Phase 1: make the existing features work.** Done (this change).
2. **Phase 2: Smart Transfer.** Preview and edit before inserting, destination formats, size warning per site,
   transfer history.
3. **Phase 3: Context Memory Vault.**
4. **Phase 4: Project Continuity Mode.**
5. **Phase 5: search results with excerpts and jump-to-message, optional semantic search, compare and merge.**
6. **Phase 6: folders, tags, version history, restore, bulk import/export, analytics.**
7. **Phase 7: encryption, app lock, sensitive-data detection and redaction, API rate limiting and paging.**
