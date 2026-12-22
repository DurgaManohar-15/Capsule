# Chrome Web Store listing

Copy each part into the matching field in the Developer Dashboard.

## Store listing

**Title:** ContextBridge (taken from the package)

**Description**

```
Hit a usage limit, or want a second opinion from another AI? ContextBridge saves your chat and lets you continue it in a different AI without explaining everything again.

HOW IT WORKS
1. Open a chat and click the Capsule button next to the message box.
2. Click Save Current Conversation. The whole chat is read from the start.
3. Open another AI, click Capsule and choose the chat. A ready-made prompt appears in the message box. You check it and send it yourself.

WHAT YOU GET
• A summary of the goal, decisions, requirements and next step
• The original messages, kept word for word with code and tables
• A dashboard to search, edit, export and delete your saved chats
• Earlier chats kept for your profile and hidden until you ask for them

WORKS WITH
ChatGPT, Google Gemini, Claude, Microsoft Copilot, Perplexity, DeepSeek and Grok. Poe, Mistral and Hugging Face are supported on a best-effort basis.

YOUR DATA
• Nothing is saved until you click Save
• Messages are never sent for you
• Chats are stored in your browser
• An optional Gemini summary uses your own API key and sends the chat to Google. It is off until you add a key.

ContextBridge is an independent project. It is not affiliated with or endorsed by the AI services named above.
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

## Updating later

Raise `version` in `apps/extension/public/manifest.json`, run `npm run build:extension`, zip the contents of `apps/extension/dist` and upload it as a new package on the same item.
