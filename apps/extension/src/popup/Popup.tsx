import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Layers,
  LogOut,
  MessageSquare,
  Trash2,
} from 'lucide-react';
import {
  detectPlatformFromUrl,
  isValidGmailAddress,
  SUPPORTED_PLATFORMS,
  type AIPlatform,
  type ContextCapsule,
} from '@contextbridge/shared';
import { buildCapturedCapsule } from '@/capture/create-capsule';
import type { ExtractionResult } from '@/content/adapters/types';
import {
  clearStoredCapsules,
  deleteStoredCapsule,
  getActiveGmail,
  getGeminiApiKey,
  getStoredCapsules,
  saveStoredCapsule,
  setActiveGmail,
  setGeminiApiKey,
} from '@/storage/chrome-storage';

const DEFAULT_DASHBOARD_URL = 'http://localhost:5173';

interface ExtractResponse {
  ok: boolean;
  result?: ExtractionResult;
  error?: string;
}

interface InsertResponse {
  ok: boolean;
  error?: string;
}

export function Popup() {
  const [activeTabId, setActiveTabId] = useState<number | null>(null);
  const [activePlatform, setActivePlatform] = useState<AIPlatform | null>(null);
  const [conversationTitle, setConversationTitle] = useState<string>('');
  const [usageLimitDetected, setUsageLimitDetected] = useState(false);
  const [capsules, setCapsules] = useState<ContextCapsule[]>([]);
  const [activeGmail, setActiveGmailState] = useState<string | null>(null);
  const [gmailDraft, setGmailDraft] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  useEffect(() => {
    void loadContext();
  }, []);

  async function loadContext() {
    const [gmail, savedKey] = await Promise.all([
      getActiveGmail(),
      getGeminiApiKey(),
    ]);
    setActiveGmailState(gmail);
    setGeminiKey(savedKey);
    const stored = await getStoredCapsules(gmail);
    setCapsules(stored);

    if (typeof chrome === 'undefined' || !chrome.tabs?.query) return;

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url) return;

    setActiveTabId(tab.id);
    const detected = detectPlatformFromUrl(tab.url);
    setActivePlatform(detected);
    setConversationTitle(tab.title ?? 'Active Conversation');

    if (detected && chrome.tabs.sendMessage) {
      try {
        const ping = (await chrome.tabs.sendMessage(tab.id, {
          type: 'PING_PLATFORM',
        })) as { title?: string; usageLimitDetected?: boolean } | undefined;
        if (ping?.title) setConversationTitle(ping.title);
        if (ping?.usageLimitDetected) setUsageLimitDetected(true);
      } catch {
        // Content script may not be injected on freshly opened tabs until reload
      }
    }
  }

  const handleSaveContext = async () => {
    if (!activePlatform || activeTabId === null) {
      setStatus({
        type: 'error',
        message: 'Open a ChatGPT, Gemini, or Claude conversation to save context.',
      });
      return;
    }

    setIsSaving(true);
    setStatus(null);

    try {
      const response = (await chrome.tabs.sendMessage(activeTabId, {
        type: 'EXTRACT_CONVERSATION',
      })) as ExtractResponse | undefined;

      if (!response || !response.ok || !response.result) {
        setStatus({
          type: 'error',
          message:
            response?.error ??
            'Could not capture conversation. Try refreshing the AI tab.',
        });
        return;
      }

      const capsule = buildCapturedCapsule(response.result);
      if (geminiKey && chrome.runtime?.sendMessage) {
        try {
          const enhanced = (await chrome.runtime.sendMessage({
            type: 'ENHANCE_WITH_GEMINI',
            title: capsule.title,
            messages: capsule.messages,
          })) as { enhancedPrompt?: string | null } | undefined;
          if (enhanced?.enhancedPrompt) {
            capsule.continuationPrompt = enhanced.enhancedPrompt;
          }
        } catch {
          // Keep rule-based prompt
        }
      }
      const updated = await saveStoredCapsule(capsule);
      setCapsules(updated);
      setStatus({
        type: 'success',
        message: `Saved "${capsule.title}" (${capsule.messageCount} messages) locally.`,
      });
    } catch {
      setStatus({
        type: 'error',
        message:
          'Unable to reach the page content script. Reload the AI tab and try again.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleContinueCapsule = async (capsule: ContextCapsule) => {
    if (!activePlatform || activeTabId === null) {
      await navigator.clipboard.writeText(capsule.continuationPrompt);
      setStatus({
        type: 'info',
        message: 'Copied continuation prompt to clipboard. Open an AI tab to paste.',
      });
      return;
    }

    setStatus(null);

    try {
      const response = (await chrome.tabs.sendMessage(activeTabId, {
        type: 'INSERT_PROMPT',
        prompt: capsule.continuationPrompt,
      })) as InsertResponse | undefined;

      if (!response || !response.ok) {
        setStatus({
          type: 'error',
          message:
            response?.error ??
            'Could not insert prompt into the page. Try reloading the AI tab.',
        });
        return;
      }

      const updatedCapsule: ContextCapsule = {
        ...capsule,
        lastUsedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const updated = await saveStoredCapsule(updatedCapsule);
      setCapsules(updated);

      const targetName = SUPPORTED_PLATFORMS[activePlatform].shortName;
      setStatus({
        type: 'success',
        message: `Inserted into ${targetName} input box. Review and submit when ready.`,
      });
    } catch {
      setStatus({
        type: 'error',
        message:
          'Unable to reach the AI tab. Reload the page and try again.',
      });
    }
  };

  const handleCopyPrompt = async (capsule: ContextCapsule) => {
    await navigator.clipboard.writeText(capsule.continuationPrompt);
    setStatus({
      type: 'success',
      message: `Copied continuation prompt for "${capsule.title}".`,
    });
  };

  const handleExportCapsule = (capsule: ContextCapsule) => {
    const blob = new Blob([JSON.stringify(capsule, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${capsule.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'capsule'}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenDashboard = () => {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url: DEFAULT_DASHBOARD_URL });
    } else {
      window.open(DEFAULT_DASHBOARD_URL, '_blank', 'noopener,noreferrer');
    }
  };

  const platformInfo = activePlatform ? SUPPORTED_PLATFORMS[activePlatform] : null;

  return (
    <div className="flex flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border bg-surface px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded bg-primary text-white">
            <Layers className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight">ContextBridge</span>
        </div>
        <button
          type="button"
          onClick={handleOpenDashboard}
          className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-xs font-medium text-muted transition-colors hover:text-foreground"
        >
          Dashboard
          <ExternalLink className="h-3 w-3" />
        </button>
      </header>

      <section className="border-b border-border bg-surface px-4 py-2.5">
        {activeGmail ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium text-foreground">{activeGmail}</span>
            <button
              type="button"
              onClick={async () => {
                await setActiveGmail(null);
                setActiveGmailState(null);
                setCapsules([]);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-foreground"
            >
              <LogOut className="h-3 w-3" />
              Sign out
            </button>
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!isValidGmailAddress(gmailDraft)) {
                setStatus({ type: 'error', message: 'Enter a valid @gmail.com address.' });
                return;
              }
              await setActiveGmail(gmailDraft);
              const normalized = gmailDraft.trim().toLowerCase();
              setActiveGmailState(normalized);
              setGmailDraft('');
              setCapsules(await getStoredCapsules(normalized));
              setStatus(null);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="email"
              value={gmailDraft}
              onChange={(e) => setGmailDraft(e.target.value)}
              placeholder="Sign in with @gmail.com"
              className="flex-1 rounded border border-border bg-background px-2 py-1 text-[11px] text-foreground outline-none focus:border-primary"
            />
            <button
              type="submit"
              className="rounded bg-primary px-2.5 py-1 text-[11px] font-medium text-white"
            >
              Sign in
            </button>
          </form>
        )}
      </section>

      <section className="border-b border-border bg-surface p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-muted">
            Current Platform
          </span>
          {platformInfo ? (
            <span className="inline-flex items-center gap-1.5 rounded border border-border px-2 py-0.5 text-xs font-medium">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: platformInfo.accentColor }}
              />
              {platformInfo.name}
            </span>
          ) : (
            <span className="text-xs text-muted">Not on a supported AI site</span>
          )}
        </div>

        <p className="mt-2 truncate text-xs font-medium text-foreground">
          {platformInfo
            ? conversationTitle || 'Untitled conversation'
            : 'Visit ChatGPT, Gemini, Claude, Copilot, Perplexity, DeepSeek, or Grok'}
        </p>

        {usageLimitDetected && (
          <div className="mt-2.5 flex items-start gap-2 rounded border border-warning/40 bg-warning/10 px-2.5 py-2 text-[11px] text-foreground">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            <span>Usage limit notice detected. Save your context now to continue elsewhere.</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleSaveContext}
          disabled={isSaving}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-md bg-primary px-3 py-2 text-xs font-medium text-white transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          {isSaving ? 'Capturing Context...' : 'Save Context'}
        </button>

        <p className="mt-2 text-[10px] leading-relaxed text-muted">
          Captures visible messages only when you click Save Context and stores them locally in your browser.
        </p>

        <div className="mt-2.5 border-t border-border pt-2">
          <button
            type="button"
            onClick={() => setShowKeyInput((prev) => !prev)}
            className="text-[11px] font-medium text-primary hover:underline"
          >
            {geminiKey ? 'Gemini AI Summary: Enabled (Edit Key)' : '+ Optional: Add Gemini API Key for AI Summary'}
          </button>
          {showKeyInput && (
            <div className="mt-1.5 flex items-center gap-1.5">
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder="Paste Gemini API key (stored locally)"
                className="flex-1 rounded border border-border bg-background px-2 py-1 text-[11px] text-foreground outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={async () => {
                  await setGeminiApiKey(geminiKey);
                  setShowKeyInput(false);
                  setStatus({
                    type: 'success',
                    message: geminiKey.trim()
                      ? 'Gemini API key saved locally.'
                      : 'Gemini API key cleared.',
                  });
                }}
                className="rounded bg-primary px-2.5 py-1 text-[11px] font-medium text-white"
              >
                Save
              </button>
            </div>
          )}
        </div>

        {status && (
          <div
            className={`mt-2 flex items-start gap-1.5 rounded border px-2.5 py-1.5 text-[11px] ${
              status.type === 'success'
                ? 'border-success/40 bg-success/10 text-foreground'
                : status.type === 'info'
                  ? 'border-primary/40 bg-primary/10 text-foreground'
                  : 'border-red-300 bg-red-50 text-red-700'
            }`}
          >
            {status.type === 'success' && (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
            )}
            <span>{status.message}</span>
          </div>
        )}
      </section>

      <section className="p-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-foreground">
            Saved Capsules ({capsules.length})
          </h2>
          {capsules.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                await clearStoredCapsules(activeGmail);
                setCapsules([]);
              }}
              className="text-[11px] text-muted hover:text-red-600"
            >
              Clear All
            </button>
          )}
        </div>

        {capsules.length === 0 ? (
          <div className="rounded-md border border-dashed border-border bg-surface px-3 py-5 text-center">
            <p className="text-xs font-medium text-foreground">No saved capsules</p>
            <p className="mt-1 text-[11px] text-muted">
              Saved conversations will appear here for one-click continuation.
            </p>
          </div>
        ) : (
          <ul className="max-h-60 space-y-2 overflow-y-auto">
            {capsules.slice(0, 6).map((capsule) => (
              <li
                key={capsule.id}
                className="rounded-md border border-border bg-surface p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-foreground">
                      {capsule.title}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted">
                      <MessageSquare className="h-3 w-3" />
                      {capsule.messageCount} msgs · {SUPPORTED_PLATFORMS[capsule.sourcePlatform].shortName}
                    </p>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => handleCopyPrompt(capsule)}
                      title="Copy Continuation Prompt"
                      className="rounded p-1 text-muted transition-colors hover:bg-background hover:text-foreground"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportCapsule(capsule)}
                      title="Export JSON"
                      className="rounded p-1 text-muted transition-colors hover:bg-background hover:text-foreground"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const remaining = await deleteStoredCapsule(capsule.id, activeGmail);
                        setCapsules(remaining);
                      }}
                      title="Delete Capsule"
                      className="rounded p-1 text-muted transition-colors hover:bg-background hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleContinueCapsule(capsule)}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded border border-border bg-background px-2.5 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary"
                >
                  {platformInfo
                    ? `Continue in ${platformInfo.shortName}`
                    : 'Copy Continuation Prompt'}
                  <ArrowRight className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
