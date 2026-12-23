# Chrome Web Store listing

Copy each part into the matching field in the Developer Dashboard.

## Store listing

**Title:** ContextBridge (taken from the package)

**Description**

```
Running out of messages in one AI assistant, or want a second opinion from another? ContextBridge stores your conversation and lets you pick it up somewhere else without explaining everything again.

HOW IT WORKS
1. Open a conversation and click the Capsule button beside the message box.
2. Click Save Current Conversation. Everything is read from the beginning.
3. Go to a different assistant, open Capsule and select what you need. A prepared prompt appears for you to check and send.

WHAT YOU GET
• A summary of your goal, decisions, requirements and next step
• The original messages, word for word, with code and tables
• A dashboard where you can search, edit, export and delete
• Earlier items stay with your profile and are hidden until you ask for them

YOUR DATA
• Nothing is kept until you press the button, and nothing is sent for you
• Everything stays in your browser by default
• An optional summary feature uses your own Google Gemini API key. It is off until you add one, and then it shares that conversation with Google.

The full list of supported websites: https://capsule-pied-alpha.vercel.app/supported.html

ContextBridge is an independent project and is not affiliated with the companies whose websites it supports.
```

**Category:** Productivity (choose "Tools" or "Workflow & Planning" if the list is split further)
**Language:** English
**Store icon:** `icon-128.png`
**Screenshots:** `screenshot-1` to `screenshot-4` (1280x800)
**Small promo tile:** `promo-440x280.png`
**Homepage URL:** https://capsule-pied-alpha.vercel.app
**Support URL:** https://github.com/DurgaManohar-15/Capsule/issues

## Privacy

**Single purpose**

```
ContextBridge lets a user save an AI chat they choose and continue it in another AI service.
```

**Permission justification: storage**

```
Stores the chats the user chose to save, their profile name and settings in the browser.
```

**Permission justification: unlimitedStorage**

```
Saved chats contain full transcripts and can exceed the default 10 MB limit of chrome.storage.local.
```

**Permission justification: host permissions**

```
The AI chat sites are needed to show the Capsule button, read the open chat when the user clicks Save, and put the chosen prompt in the message box. The prompt is never submitted automatically. capsule-pied-alpha.vercel.app is the extension's own dashboard, where the user views, edits and deletes saved chats. generativelanguage.googleapis.com is contacted only if the user adds their own Gemini API key for the optional summary.
```

**Remote code:** No, I am not using remote code.

**Data usage: tick these**

- Personally identifiable information (the Gmail address used as a profile name)
- Authentication information (the optional Gemini API key)
- Personal communications (the content of saved chats)
- Website content (text and code in saved chats)

Leave the others unticked. Then tick all three certification statements; they are true for this version.

**Privacy policy URL:** https://capsule-pied-alpha.vercel.app/privacy.html

## Test instructions

```
No account is needed.
1. Open any chat on chatgpt.com, gemini.google.com or claude.ai.
2. Click the Capsule button next to the message box, then Save Current Conversation.
3. Open a new chat on another of these sites, click Capsule and choose the saved chat. The prompt appears in the message box and is not sent.
4. Click the extension icon, then Dashboard. Choose "Continue without signing in" to see the saved chat.
```

## Keywords

Google rejected version 1.0.0 (Yellow Argon) for listing AI names. Never list more than five brands or repeat a word more than five times in the summary or description. The list belongs on `/supported.html`.

## Updating later

Raise `version` in `apps/extension/public/manifest.json`, run `npm run build:extension`, zip the contents of `apps/extension/dist` and upload it as a new package on the same item.
