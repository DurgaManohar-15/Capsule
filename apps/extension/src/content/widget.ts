import { SUPPORTED_PLATFORMS, type ContextCapsule } from '@contextbridge/shared';
import {
  clearStoredCapsules,
  countHiddenCapsules,
  deleteStoredCapsule,
  getActiveGmail,
  getStoredCapsules,
  saveStoredCapsule,
} from '../storage/chrome-storage';
import type { PlatformAdapter } from './adapters/types';
import { captureAndSave, describeCapture } from './capture-session';
import { transferPrompt, TRANSFER_MESSAGES } from './transfer';

const TOP_HOST_ID = 'contextbridge-top-root';
const INLINE_HOST_ID = 'contextbridge-inline-root';

const SVG_NS = 'http://www.w3.org/2000/svg';
const CAPSULE_PATHS = [
  'm10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z',
  'm8.5 8.5 7 7',
];

/** Built node by node because some of these sites forbid HTML strings (Trusted Types). */
function capsuleIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const attributes: Record<string, string> = {
    width: '15',
    height: '15',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  };
  for (const [name, value] of Object.entries(attributes)) svg.setAttribute(name, value);
  for (const d of CAPSULE_PATHS) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

function span(text: string, className = ''): HTMLSpanElement {
  const el = document.createElement('span');
  if (className) el.className = className;
  el.textContent = text;
  return el;
}

function iconSpan(): HTMLSpanElement {
  const el = span('', 'cb-pill-icon');
  el.appendChild(capsuleIcon());
  return el;
}

const WIDGET_CSS = `
  :host {
    all: initial;
    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  }
  .cb-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 11px;
    border-radius: 9999px;
    border: 1px solid rgba(148, 163, 184, 0.35);
    background: #ffffff;
    color: #172033;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
    transition: border-color 150ms ease, transform 120ms ease;
  }
  .cb-pill:hover {
    border-color: #465FFF;
  }
  .cb-pill-icon {
    display: inline-flex;
    color: #465FFF;
  }
  .cb-inline-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    white-space: nowrap;
    gap: 5px;
    height: 32px;
    padding: 0 10px;
    border-radius: 9999px;
    border: 1px solid rgba(70, 95, 255, 0.45);
    background: rgba(70, 95, 255, 0.14);
    color: #465FFF;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    margin-right: 6px;
    transition: background 150ms ease, border-color 150ms ease;
  }
  .cb-pill:focus-visible,
  .cb-inline-btn:focus-visible,
  .cb-save-btn:focus-visible,
  .cb-close:focus-visible,
  .cb-item:focus-visible {
    outline: 2px solid #465FFF;
    outline-offset: 2px;
  }
  .cb-inline-btn:hover {
    background: rgba(70, 95, 255, 0.18);
    border-color: #465FFF;
  }
  .cb-popover {
    position: fixed;
    width: 310px;
    max-height: 380px;
    overflow-y: auto;
    border-radius: 10px;
    border: 1px solid #E2E8F0;
    background: #FFFFFF;
    color: #172033;
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
    padding: 12px;
    z-index: 2147483647;
  }
  .cb-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }
  .cb-title {
    font-size: 13px;
    font-weight: 600;
  }
  .cb-close {
    border: none;
    background: transparent;
    color: #64748B;
    cursor: pointer;
    font-size: 14px;
    padding: 2px 6px;
  }
  .cb-save-btn {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 8px 12px;
    border-radius: 6px;
    border: none;
    background: #465FFF;
    color: #FFFFFF;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
  }
  .cb-save-btn:hover {
    opacity: 0.94;
  }
  .cb-status {
    margin-top: 8px;
    padding: 6px 8px;
    border-radius: 6px;
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    font-size: 11px;
    color: #172033;
  }
  .cb-status.error {
    border-color: #FCA5A5;
    background: #FEF2F2;
    color: #B91C1C;
  }
  .cb-status.warning {
    border-color: #FCD34D;
    background: #FFFBEB;
    color: #92400E;
  }
  .cb-status.success {
    border-color: #86EFAC;
    background: #F0FDF4;
    color: #15803D;
  }
  .cb-section-label {
    margin: 12px 0 6px;
    font-size: 11px;
    font-weight: 600;
    color: #64748B;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .cb-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .cb-item {
    width: 100%;
    text-align: left;
    padding: 8px 10px;
    border-radius: 6px;
    border: 1px solid #E2E8F0;
    background: #F8FAFC;
    color: #172033;
    cursor: pointer;
    transition: border-color 120ms ease;
  }
  .cb-item:hover {
    border-color: #465FFF;
    background: #FFFFFF;
  }
  .cb-item-title {
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .cb-item-meta {
    margin-top: 2px;
    font-size: 11px;
    color: #64748B;
  }
  .cb-empty {
    font-size: 11px;
    color: #64748B;
    padding: 8px 0;
  }
`;

export class InPageCapsuleWidget {
  private adapter: PlatformAdapter;
  private popoverOpen = false;
  private popoverAnchor: 'top' | 'inline' = 'top';
  private isCapturing = false;
  private statusText: { type: 'success' | 'warning' | 'error'; text: string } | null = null;
  private popoverHost: HTMLElement | null = null;
  private saveLabel: HTMLElement | null = null;
  private renderId = 0;
  private capturedCount = 0;
  private confirmingClear = false;

  constructor(adapter: PlatformAdapter) {
    this.adapter = adapter;
  }

  mount(): void {
    this.mountTopPill();
    this.mountInlineComposerButton();
  }

  private mountTopPill(): void {
    if (document.getElementById(TOP_HOST_ID)) return;

    const host = document.createElement('div');
    host.id = TOP_HOST_ID;
    host.style.position = 'fixed';
    host.style.top = '10px';
    host.style.right = '175px';
    host.style.zIndex = '2147483640';

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = WIDGET_CSS;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cb-pill';
    btn.title = 'ContextBridge — Save or Paste Context Capsule';
    btn.append(iconSpan(), span('Capsule'));
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      void this.togglePopover('top');
    });

    shadow.appendChild(style);
    shadow.appendChild(btn);
    document.body.appendChild(host);
  }

  mountInlineComposerButton(): void {
    if (document.getElementById(INLINE_HOST_ID)) return;
    const anchor = this.adapter.getComposerAnchor?.();
    if (!anchor) return;

    const host = document.createElement('span');
    host.id = INLINE_HOST_ID;
    host.style.display = 'inline-flex';
    host.style.alignItems = 'center';

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = WIDGET_CSS;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cb-inline-btn';
    btn.title = 'ContextBridge Capsule — Save or Paste Context';
    btn.append(iconSpan(), span('Capsule'));
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      void this.togglePopover('inline');
    });

    shadow.appendChild(style);
    shadow.appendChild(btn);

    if (anchor.insertBefore && anchor.insertBefore.parentElement === anchor.container) {
      anchor.container.insertBefore(host, anchor.insertBefore);
    } else {
      anchor.container.appendChild(host);
    }
  }

  private async togglePopover(source: 'top' | 'inline'): Promise<void> {
    if (this.popoverOpen && this.popoverAnchor === source) {
      this.closePopover();
      return;
    }
    this.popoverOpen = true;
    this.popoverAnchor = source;
    this.statusText = null;
    this.confirmingClear = false;
    await this.renderPopover();
  }

  private closePopover(): void {
    this.popoverOpen = false;
    this.popoverHost?.remove();
    this.popoverHost = null;
  }

  private captureLabel(): string {
    if (!this.isCapturing) return 'Save Current Conversation';
    return this.capturedCount > 0
      ? `Capturing... ${this.capturedCount} messages`
      : 'Capturing full chat from start...';
  }

  /** Runs a storage action, shows any error, then redraws. */
  private async run(action: () => Promise<unknown>): Promise<void> {
    try {
      await action();
    } catch (err) {
      this.statusText = {
        type: 'error',
        text: err instanceof Error ? err.message : 'Something went wrong.',
      };
    }
    await this.renderPopover();
  }

  private async renderPopover(): Promise<void> {
    const renderId = ++this.renderId;

    const host = document.createElement('div');
    host.id = 'contextbridge-popover-root';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = WIDGET_CSS;

    const panel = document.createElement('div');
    panel.className = 'cb-popover';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'ContextBridge capsules');
    panel.addEventListener('keydown', (e) => {
      // Keys typed here must not trigger the website's own shortcuts.
      e.stopPropagation();
      if (e.key === 'Escape') this.closePopover();
    });

    if (this.popoverAnchor === 'top') {
      panel.style.top = '52px';
      panel.style.right = '20px';
    } else {
      const inlineRect = document
        .getElementById(INLINE_HOST_ID)
        ?.getBoundingClientRect();
      if (inlineRect) {
        panel.style.bottom = `${Math.max(16, window.innerHeight - inlineRect.top + 8)}px`;
        panel.style.right = `${Math.max(16, window.innerWidth - inlineRect.right)}px`;
      } else {
        panel.style.bottom = '84px';
        panel.style.right = '24px';
      }
    }

    const header = document.createElement('div');
    header.className = 'cb-header';
    header.appendChild(span('ContextBridge Capsule', 'cb-title'));
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cb-close';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.addEventListener('click', () => this.closePopover());
    header.appendChild(closeBtn);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'cb-save-btn';
    saveBtn.disabled = this.isCapturing;
    const saveLabel = span(this.captureLabel());
    saveBtn.append(capsuleIcon(), saveLabel);
    this.saveLabel = saveLabel;
    saveBtn.addEventListener('click', () => void this.handleSaveCurrent());

    panel.appendChild(header);
    panel.appendChild(saveBtn);

    if (this.statusText) {
      const statusEl = document.createElement('div');
      statusEl.className = `cb-status ${this.statusText.type}`;
      statusEl.setAttribute('role', 'status');
      statusEl.textContent = this.statusText.text;
      panel.appendChild(statusEl);
    }

    const activeEmail = await getActiveGmail();
    const labelRow = document.createElement('div');
    labelRow.style.display = 'flex';
    labelRow.style.alignItems = 'center';
    labelRow.style.justifyContent = 'space-between';
    labelRow.style.margin = '12px 0 6px';

    const label = document.createElement('div');
    label.className = 'cb-section-label';
    label.style.margin = '0';
    label.textContent = activeEmail ? `Capsules (${activeEmail})` : 'Paste Capsule into Query Bar';
    labelRow.appendChild(label);

    const capsules = await getStoredCapsules(activeEmail);
    if (capsules.length > 0) {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'cb-close';
      clearBtn.style.fontSize = '11px';
      clearBtn.textContent = this.confirmingClear
        ? `Delete all ${capsules.length}?`
        : 'Clear All';
      if (this.confirmingClear) clearBtn.style.color = '#B91C1C';
      clearBtn.addEventListener('click', () => {
        if (!this.confirmingClear) {
          this.confirmingClear = true;
          void this.renderPopover();
          return;
        }
        this.confirmingClear = false;
        void this.run(() => clearStoredCapsules(activeEmail));
      });
      labelRow.appendChild(clearBtn);
    }
    panel.appendChild(labelRow);

    if (capsules.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'cb-empty';
      empty.textContent = 'No saved capsules yet. Click Save Current Conversation above.';
      panel.appendChild(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'cb-list';
      capsules.slice(0, 6).forEach((capsule) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.alignItems = 'stretch';
        row.style.gap = '4px';

        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'cb-item';
        item.style.flex = '1';
        item.style.minWidth = '0';
        const platformName = SUPPORTED_PLATFORMS[capsule.sourcePlatform]?.shortName ?? capsule.sourcePlatform;
        const title = document.createElement('div');
        title.className = 'cb-item-title';
        title.textContent = capsule.title;
        const meta = document.createElement('div');
        meta.className = 'cb-item-meta';
        meta.textContent = `${capsule.messageCount} msgs · ${platformName} · Click to paste`;
        item.append(title, meta);
        item.addEventListener('click', () => void this.handlePasteCapsule(capsule));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'cb-close';
        delBtn.title = 'Delete this capsule';
        delBtn.setAttribute('aria-label', `Delete ${capsule.title}`);
        delBtn.textContent = '🗑';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          void this.run(() => deleteStoredCapsule(capsule.id, activeEmail));
        });

        row.appendChild(item);
        row.appendChild(delBtn);
        list.appendChild(row);
      });
      panel.appendChild(list);
    }

    const hidden = await countHiddenCapsules(activeEmail);
    if (hidden > 0) {
      const note = document.createElement('div');
      note.className = 'cb-empty';
      note.textContent = `${hidden} more ${hidden === 1 ? 'capsule belongs' : 'capsules belong'} to another profile. Choose the profile in the extension popup to see ${hidden === 1 ? 'it' : 'them'}.`;
      panel.appendChild(note);
    }

    // A newer render, or a close, may have happened while storage was being read.
    if (renderId !== this.renderId || !this.popoverOpen) return;
    this.popoverHost?.remove();
    shadow.appendChild(style);
    shadow.appendChild(panel);
    document.body.appendChild(host);
    this.popoverHost = host;
  }

  private async handleSaveCurrent(): Promise<void> {
    if (this.isCapturing) return;
    this.isCapturing = true;
    this.capturedCount = 0;
    this.statusText = null;
    await this.renderPopover();

    try {
      const saved = await captureAndSave(this.adapter, {
        onProgress: (count) => {
          this.capturedCount = count;
          if (this.saveLabel) this.saveLabel.textContent = this.captureLabel();
        },
      });
      this.statusText = {
        type: saved.capsule.capture?.status === 'complete' ? 'success' : 'warning',
        text: describeCapture(saved),
      };
    } catch (err) {
      this.statusText = {
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save conversation.',
      };
    } finally {
      this.isCapturing = false;
      await this.renderPopover();
    }
  }

  private async handlePasteCapsule(capsule: ContextCapsule): Promise<void> {
    const result = await transferPrompt(this.adapter, capsule.continuationPrompt);
    if (result === 'failed') {
      this.statusText = { type: 'error', text: TRANSFER_MESSAGES[result] };
      await this.renderPopover();
      return;
    }
    const now = new Date().toISOString();
    try {
      await saveStoredCapsule({ ...capsule, lastUsedAt: now, updatedAt: now });
    } catch {
      // The transfer worked; only the "last used" date could not be stored.
    }
    if (result === 'inserted') {
      this.closePopover();
      return;
    }
    this.statusText = { type: 'warning', text: TRANSFER_MESSAGES[result] };
    await this.renderPopover();
  }
}
