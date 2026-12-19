import { detectPlatformFromUrl } from '@contextbridge/shared';
import { getStoredCapsules, setActiveGmail } from '../storage/chrome-storage';
import { ChatGPTAdapter } from './adapters/chatgpt';
import { ClaudeAdapter } from './adapters/claude';
import { CopilotAdapter } from './adapters/copilot';
import { GeminiAdapter } from './adapters/gemini';
import { GenericWebAdapter } from './adapters/generic';
import type { PlatformAdapter } from './adapters/types';
import { captureFullConversationWithScroll } from './scroll-capture';
import { InPageCapsuleWidget } from './widget';

const ADAPTERS: PlatformAdapter[] = [
  new ChatGPTAdapter(),
  new GeminiAdapter(),
  new ClaudeAdapter(),
  new CopilotAdapter(),
  new GenericWebAdapter(),
];

function getActiveAdapter(): PlatformAdapter | null {
  const url = window.location.href;
  return ADAPTERS.find((adapter) => adapter.matchesUrl(url)) ?? null;
}

function isDashboardPage(): boolean {
  return window.location.origin === 'http://localhost:5173';
}

function initDashboardBridge(): void {
  const pushCapsules = async (email?: string) => {
    if (email) {
      await setActiveGmail(email);
    }
    const capsules = await getStoredCapsules(email);
    window.postMessage(
      { type: 'CONTEXTBRIDGE_EXT_CAPSULES_SYNC', capsules },
      window.location.origin,
    );
  };

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (event.data?.type === 'CONTEXTBRIDGE_DASHBOARD_READY') {
      void pushCapsules(
        typeof event.data?.email === 'string' ? event.data.email : undefined,
      );
    }
  });

  void pushCapsules();
}

function initInPageWidget(): void {
  if (isDashboardPage()) {
    initDashboardBridge();
    return;
  }

  const adapter = getActiveAdapter();
  if (!adapter || !document.body) return;

  const widget = new InPageCapsuleWidget(adapter);
  widget.mount();

  let rafId: number | null = null;
  const observer = new MutationObserver(() => {
    if (rafId !== null) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      widget.mount();
    });
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initInPageWidget, { once: true });
  } else {
    initInPageWidget();
  }
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const adapter = getActiveAdapter();

    if (message?.type === 'PING_PLATFORM') {
      sendResponse({
        platform: adapter?.platform ?? detectPlatformFromUrl(window.location.href),
        title: adapter ? adapter.getConversationTitle() : document.title,
        url: window.location.href,
        usageLimitDetected: adapter ? adapter.detectUsageLimit() : false,
      });
      return true;
    }

    if (message?.type === 'EXTRACT_CONVERSATION') {
      if (!adapter) {
        sendResponse({
          ok: false,
          error: 'This page does not have an active conversation extractor yet.',
        });
        return true;
      }

      void captureFullConversationWithScroll(adapter)
        .then((result) => {
          if (result.messages.length === 0) {
            sendResponse({
              ok: false,
              error:
                'No conversation messages were found on this page. Start or open a conversation first.',
            });
            return;
          }
          sendResponse({ ok: true, result });
        })
        .catch((err) => {
          sendResponse({
            ok: false,
            error:
              err instanceof Error
                ? err.message
                : 'Failed to extract conversation from the page.',
          });
        });
      return true;
    }

    if (message?.type === 'INSERT_PROMPT') {
      if (!adapter) {
        sendResponse({
          ok: false,
          error: 'Open a supported AI platform (ChatGPT, Gemini, or Claude) to insert a prompt.',
        });
        return true;
      }

      if (typeof message.prompt !== 'string' || message.prompt.trim().length === 0) {
        sendResponse({
          ok: false,
          error: 'This capsule has an empty continuation prompt.',
        });
        return true;
      }

      try {
        const inserted = adapter.insertPrompt(message.prompt);
        if (!inserted) {
          sendResponse({
            ok: false,
            error:
              'Could not find the input box on this page. Use Copy Prompt and paste manually.',
          });
          return true;
        }
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Failed to insert continuation prompt.',
        });
      }
      return true;
    }

    return false;
  });
}
