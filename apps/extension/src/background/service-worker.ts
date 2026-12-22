import { detectPlatformFromUrl, type ConversationMessage } from '@contextbridge/shared';
import { generateGeminiContinuationPrompt } from '../capture/gemini-enhancer';
import { getGeminiApiKey } from '../storage/chrome-storage';

// Session storage is closed to content scripts by default. The in-page widget needs it to
// know which profile a capsule belongs to.
void chrome.storage.session?.setAccessLevel?.({
  accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS',
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete' || !tab.url) return;
  const platform = detectPlatformFromUrl(tab.url);
  if (platform) {
    void chrome.action.setBadgeText({ tabId, text: 'CB' });
    void chrome.action.setBadgeBackgroundColor({ tabId, color: '#465FFF' });
  } else {
    void chrome.action.setBadgeText({ tabId, text: '' });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'ENHANCE_WITH_GEMINI') {
    const title = typeof message.title === 'string' ? message.title : 'Conversation';
    const messages = Array.isArray(message.messages)
      ? (message.messages as ConversationMessage[])
      : [];

    void (async () => {
      const apiKey = await getGeminiApiKey();
      if (!apiKey) {
        sendResponse({ enhancedPrompt: null });
        return;
      }
      const enhancedPrompt = await generateGeminiContinuationPrompt(apiKey, title, messages);
      sendResponse({ enhancedPrompt });
    })();
    return true;
  }
  return false;
});
