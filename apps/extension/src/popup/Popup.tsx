import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Pill,
  Zap,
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
import {
  countHiddenCapsules,
  deleteStoredCapsule,
  deleteStoredCapsules,
  getActiveGmail,
  getGeminiApiKey,
  getStoredCapsules,
  saveStoredCapsule,
  splitBySession,
  setActiveGmail,
  setGeminiApiKey,
} from '@/storage/chrome-storage';

const DEFAULT_DASHBOARD_URL = 'http://localhost:5173';

interface PageResponse {
  ok: boolean;
  message?: string;
  error?: string;
  complete?: boolean;
}

export function Popup() {
  const [activeTabId, setActiveTabId] = useState<number | null>(null);
  const [activePlatform, setActivePlatform] = useState<AIPlatform | null>(null);
  const [conversationTitle, setConversationTitle] = useState<string>('');
  const [usageLimitDetected, setUsageLimitDetected] = useState(false);
  const [capsules, setCurrent] = useState<ContextCapsule[]>([]);
  const [previous, setPrevious] = useState<ContextCapsule[]>([]);
  const [showPrevious, setShowPrevious] = useState(false);
  const [activeGmail, setActiveGmailState] = useState<string | null>(null);
  const [gmailDraft, setGmailDraft] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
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
    await refreshCapsules(gmail);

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

  async function setCapsules(all: ContextCapsule[]) {
    const split = await splitBySession(all);
    setCurrent(split.current);
    setPrevious(split.previous);
  }

  async function refreshCapsules(gmail: string | null) {
    await setCapsules(await getStoredCapsules(gmail));
    setHiddenCount(await countHiddenCapsules(gmail));
  }

  const handleSaveContext = async () => {
    if (!activePlatform || activeTabId === null) {
      setStatus({
        type: 'error',
        message: 'Open a supported AI chat to save its context.',
      });
      return;
    }

    setIsSaving(true);
    setStatus(null);

    try {
      // The page does the work and saves it, so closing this popup does not lose the capture.
      const response = (await chrome.tabs.sendMessage(activeTabId, {
        type: 'CAPTURE_AND_SAVE',
      })) as PageResponse | undefined;
      await refreshCapsules(activeGmail);
      setStatus(
        response?.ok
          ? { type: response.complete ? 'success' : 'info', message: response.message ?? 'Saved.' }
          : {
              type: 'error',
              message: response?.error ?? 'Could not capture the chat. Refresh the AI tab and retry.',
            },
      );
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
      })) as PageResponse | undefined;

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
      await setCapsules(updated);

      setStatus({ type: 'success', message: response.message ?? 'Prompt inserted.' });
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
    anchor.download = `${capsule.title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-') || 'capsule'}.json`;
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

  const renderCapsule = (capsule: ContextCapsule) => (
    <li
      key={capsule.id}
      className="rounded-xl border border-border bg-surface p-3 transition-colors hover:border-spark/60"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold text-foreground">
            {capsule.title}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted">
            <MessageSquare className="h-3 w-3" />
            {capsule.messageCount} messages, {SUPPORTED_PLATFORMS[capsule.sourcePlatform]?.shortName ?? capsule.sourcePlatform}
          </p>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => handleCopyPrompt(capsule)}
            title="Copy Continuation Prompt" aria-label="Copy Continuation Prompt"
            className="rounded p-1 text-muted transition-colors hover:bg-background hover:text-foreground"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleExportCapsule(capsule)}
            title="Export JSON" aria-label="Export JSON"
            className="rounded p-1 text-muted transition-colors hover:bg-background hover:text-foreground"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={async () => {
              const remaining = await deleteStoredCapsule(capsule.id, activeGmail);
              await setCapsules(remaining);
            }}
            title="Delete Capsule" aria-label="Delete Capsule"
            className="rounded p-1 text-muted transition-colors hover:bg-background hover:text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={() => handleContinueCapsule(capsule)}
        className="mt-2.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-spark hover:text-spark"
      >
        {platformInfo
          ? `Continue in ${platformInfo.shortName}`
          : 'Copy Continuation Prompt'}
        <ArrowRight className="h-3 w-3" />
      </button>
    </li>
  );

  return (
    <div className="flex flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border bg-surface px-4 py-3">
        <div className="flex items-center gap-2">
          <Pill className="h-[18px] w-[18px] text-spark" aria-hidden="true" />
          <span className="text-[15px] font-bold">ContextBridge</span>
        </div>
        <button
          type="button"
          onClick={handleOpenDashboard}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-foreground transition-colors hover:border-spark"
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
                await refreshCapsules(null);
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
              await refreshCapsules(normalized);
              setStatus(null);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="email"
              value={gmailDraft}
              onChange={(e) => setGmailDraft(e.target.value)}
              placeholder="Your @gmail.com profile"
              aria-label="Gmail profile"
              className="flex-1 rounded border border-border bg-background px-2 py-1 text-[11px] text-foreground outline-none focus:border-primary"
            />
            <button
              type="submit"
              className="rounded bg-primary px-2.5 py-1 text-[11px] font-medium text-white"
            >
              Use profile
            </button>
          </form>
        )}
      </section>

      <section className="border-b border-border bg-surface p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted">Open in this tab</span>
          {platformInfo ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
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

        <p className="mt-1.5 truncate text-[13px] font-semibold text-foreground">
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
          className="save-button mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-3 text-[13px] font-semibold text-white disabled:cursor-progress"
        >
          <Zap className="h-4 w-4 fill-current text-bolt" aria-hidden="true" />
          {isSaving ? 'Reading the chat...' : 'Save this chat'}
        </button>

        <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
          Reads the whole chat from the start. You can close this popup while it runs.{' '}
          {activeGmail
            ? 'Capsules are kept for your profile until you delete them.'
            : 'Add your Gmail above to keep capsules after you close the browser.'}
        </p>

        <div className="mt-2.5 border-t border-border pt-2">
          <button
            type="button"
            onClick={() => setShowKeyInput((prev) => !prev)}
            className="text-left text-xs font-semibold text-spark hover:underline"
          >
            {geminiKey ? 'Gemini AI Summary: Enabled (Edit Key)' : '+ Optional: Gemini API key (sends the chat to Google when you save)'}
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
                  : 'border-danger/40 bg-danger/10 text-danger'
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
          <h2 className="text-[13px] font-bold text-foreground">
            This session ({capsules.length})
          </h2>
          {capsules.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="rounded-md px-2 py-1 text-xs font-semibold text-muted hover:bg-danger/10 hover:text-danger"
            >
              Clear All
            </button>
          )}
        </div>
        {confirmClear && capsules.length > 0 && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
            {capsules.length === 1 ? 'Delete this capsule?' : `Delete these ${capsules.length} capsules?`}
            <span className="flex gap-1.5">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmClear(false)}
                className="h-7 rounded-md border border-border bg-surface px-2.5 text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmClear(false);
                  await deleteStoredCapsules(capsules.map((c) => c.id), activeGmail);
                  await refreshCapsules(activeGmail);
                }}
                className="h-7 rounded-md bg-danger-solid px-2.5 text-white"
              >
                Delete all
              </button>
            </span>
          </div>
        )}

        {capsules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface px-3 py-6 text-center">
            <p className="text-xs font-medium text-foreground">Nothing saved in this session</p>
            <p className="mt-1 text-[11px] text-muted">
              Saved conversations will appear here for one-click continuation.
            </p>
          </div>
        ) : (
          <ul className="max-h-64 space-y-2 overflow-y-auto">
            {capsules.map(renderCapsule)}
          </ul>
        )}
        {previous.length > 0 && (
          <>
            <button
              type="button"
              aria-expanded={showPrevious}
              onClick={() => setShowPrevious((shown) => !shown)}
              className="mt-3 text-xs font-semibold text-spark hover:underline"
            >
              {showPrevious ? 'Hide' : 'Show'} {previous.length} previous
            </button>
            {showPrevious && (
              <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto">{previous.map(renderCapsule)}</ul>
            )}
          </>
        )}
        {hiddenCount > 0 && (
          <p className="mt-2 text-[11px] text-muted">
            {hiddenCount} more {hiddenCount === 1 ? 'capsule belongs' : 'capsules belong'} to another
            profile. Enter that Gmail address above to see {hiddenCount === 1 ? 'it' : 'them'}.
          </p>
        )}
      </section>
    </div>
  );
}
