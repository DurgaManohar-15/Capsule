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
const ICONS = {
  capsule: ['m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z', 'm8.5 8.5 7 7'],
  bolt: ['M13 2 4 14h6l-1 8 9-12h-6l1-8z'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v5', 'M14 11v5'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
} as const;

/** Built node by node because some of these sites forbid HTML strings (Trusted Types). */
function icon(name: keyof typeof ICONS, size = 15): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const attributes: Record<string, string> = {
    width: String(size),
    height: String(size),
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  };
  for (const [key, value] of Object.entries(attributes)) svg.setAttribute(key, value);
  for (const d of ICONS[name]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(className: string, onClick: (event: MouseEvent) => void, label = '') {
  const node = el('button', className, label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

/** AI sites switch themes on their own, so go by the text colour the page really uses. */
function pageIsDark(): boolean {
  const [r, g, b] = (getComputedStyle(document.body).color.match(/[\d.]+/g) ?? []).map(Number);
  if (r === undefined) return false;
  return (r * 299 + g * 587 + b * 114) / 1000 > 140;
}

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const WIDGET_CSS = `
  :host { all: initial; }
  .cb-root {
    --panel: #ffffff; --raised: #f3f6fb; --line: #dbe3ef; --text: #0b1730; --soft: #55657f;
    --blue: #1f4fff; --spark: #0098c9; --danger: #c4243b; --danger-bg: #fdecef;
    --ok: #0b7a4b; --ok-bg: #e5f8ef; --warn: #8a5200; --warn-bg: #fff4dc;
    font-family: 'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif;
    color: var(--text); font-size: 13px; line-height: 1.4;
  }
  .cb-root.cb-dark {
    --panel: #0c1528; --raised: #15213a; --line: #263653; --text: #eaf1fc; --soft: #9badc9;
    --blue: #3f6bff; --spark: #4fd8ff; --danger: #ff8a9a; --danger-bg: #3a1520;
    --ok: #5fe3a6; --ok-bg: #0e2f24; --warn: #ffcf70; --warn-bg: #33260b;
  }
  button { font: inherit; color: inherit; cursor: pointer; }
  button:focus-visible { outline: 2px solid var(--spark); outline-offset: 2px; }
  .cb-pill {
    display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 14px 0 11px;
    border-radius: 999px; border: 1px solid var(--line); background: var(--panel);
    font-weight: 600; white-space: nowrap; box-shadow: 0 2px 10px rgba(5, 15, 40, .16);
    transition: border-color 150ms ease, box-shadow 150ms ease;
  }
  .cb-pill svg { color: var(--spark); }
  .cb-pill:hover { border-color: var(--spark); box-shadow: 0 0 0 3px rgba(56, 213, 255, .2); }
  .cb-inline .cb-pill { height: 32px; margin-right: 6px; box-shadow: none; }
  .cb-popover {
    position: fixed; width: 336px; max-height: min(520px, calc(100vh - 80px)); display: flex;
    flex-direction: column; box-sizing: border-box; border-radius: 16px; border: 1px solid var(--line);
    background: var(--panel); box-shadow: 0 20px 60px rgba(3, 10, 30, .34); overflow: hidden;
    z-index: 2147483646; animation: cb-pop 160ms cubic-bezier(.2, .9, .3, 1.2);
  }
  .cb-popover.cb-still { animation: none; }
  @keyframes cb-pop { from { opacity: 0; transform: translateY(-6px) scale(.98); } }
  .cb-header { display: flex; align-items: center; gap: 8px; padding: 14px 10px 12px 16px; }
  .cb-header svg { color: var(--spark); }
  .cb-title { flex: 1; font-size: 14px; font-weight: 700; }
  .cb-icon-btn {
    display: inline-grid; place-items: center; width: 32px; height: 32px; flex: none; padding: 0;
    border: 0; border-radius: 8px; background: transparent; color: var(--soft);
  }
  .cb-icon-btn svg { color: inherit; }
  .cb-icon-btn:hover { background: var(--raised); color: var(--text); }
  .cb-icon-btn.cb-delete:hover { background: var(--danger-bg); color: var(--danger); }
  .cb-top { padding: 0 16px 14px; }
  .cb-save-btn {
    position: relative; width: 100%; display: flex; align-items: center; justify-content: center;
    gap: 8px; height: 42px; border: 0; border-radius: 11px; overflow: hidden;
    background: var(--blue); color: #fff; font-weight: 650;
  }
  .cb-save-btn svg { color: #ffd84d; }
  .cb-save-btn::after {
    content: ''; position: absolute; inset: 0; transform: translateX(-100%);
    background: linear-gradient(105deg, transparent 35%, rgba(160, 235, 255, .5) 50%, transparent 65%);
  }
  .cb-save-btn:hover::after { transition: transform 600ms ease; transform: translateX(100%); }
  .cb-save-btn:disabled { cursor: progress; }
  .cb-save-btn:disabled::after { animation: cb-sweep 1.1s linear infinite; }
  @keyframes cb-sweep { to { transform: translateX(100%); } }
  .cb-status { margin-top: 10px; padding: 9px 11px; border-radius: 9px; font-size: 12px; overflow-wrap: anywhere; }
  .cb-status.success { background: var(--ok-bg); color: var(--ok); }
  .cb-status.warning { background: var(--warn-bg); color: var(--warn); }
  .cb-status.error { background: var(--danger-bg); color: var(--danger); }
  .cb-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 40px;
    padding: 4px 10px 4px 16px; border-top: 1px solid var(--line); font-size: 12px; color: var(--soft);
  }
  .cb-bar strong { color: var(--text); font-weight: 650; }
  .cb-text-btn { padding: 6px 8px; border: 0; border-radius: 7px; background: transparent; color: var(--soft); font-size: 12px; font-weight: 600; }
  .cb-text-btn:hover { background: var(--danger-bg); color: var(--danger); }
  .cb-confirm { background: var(--danger-bg); color: var(--danger); font-weight: 600; }
  .cb-confirm .cb-actions { display: flex; gap: 6px; }
  .cb-confirm button { height: 30px; padding: 0 11px; border-radius: 8px; font-size: 12px; font-weight: 650; }
  .cb-confirm .cb-cancel { border: 1px solid var(--line); background: var(--panel); color: var(--text); }
  .cb-confirm .cb-clear-yes { border: 0; background: #c4243b; color: #fff; }
  .cb-list { overflow-y: auto; padding: 0 8px 8px; scrollbar-width: thin; }
  .cb-row { display: flex; align-items: center; border-radius: 10px; }
  .cb-row:hover { background: var(--raised); }
  .cb-item { flex: 1; min-width: 0; text-align: left; padding: 9px 8px; border: 0; border-radius: 10px; background: transparent; }
  .cb-item-title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cb-item-meta { display: flex; align-items: center; gap: 6px; margin-top: 2px; font-size: 12px; color: var(--soft); }
  .cb-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
  .cb-paste { margin-left: auto; color: var(--spark); font-weight: 650; opacity: 0; }
  .cb-row:hover .cb-paste, .cb-item:focus-visible .cb-paste { opacity: 1; }
  .cb-empty { padding: 4px 16px 18px; color: var(--soft); font-size: 12px; }
  .cb-foot { padding: 9px 16px; border-top: 1px solid var(--line); color: var(--soft); font-size: 11.5px; }
  @media (prefers-reduced-motion: reduce) {
    .cb-popover, .cb-save-btn::after { animation: none !important; transition: none !important; }
  }
`;

/** Shadow root with the widget's styles, so the website's CSS cannot reach it. */
function shadowRoot(host: HTMLElement, className = ''): HTMLElement {
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = WIDGET_CSS;
  const root = el('div', `cb-root ${className} ${pageIsDark() ? 'cb-dark' : ''}`.trim());
  shadow.append(style, root);
  return root;
}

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
    // Follow the site when the user switches between light and dark.
    const dark = pageIsDark();
    for (const id of [TOP_HOST_ID, INLINE_HOST_ID]) {
      document.getElementById(id)?.shadowRoot?.querySelector('.cb-root')?.classList.toggle('cb-dark', dark);
    }
  }

  private mountTopPill(): void {
    if (document.getElementById(TOP_HOST_ID)) return;

    const host = document.createElement('div');
    host.id = TOP_HOST_ID;
    host.style.position = 'fixed';
    host.style.top = '10px';
    host.style.right = '175px';
    host.style.zIndex = '2147483640';

    shadowRoot(host).appendChild(this.pill('top'));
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

    shadowRoot(host, 'cb-inline').appendChild(this.pill('inline'));

    if (anchor.insertBefore && anchor.insertBefore.parentElement === anchor.container) {
      anchor.container.insertBefore(host, anchor.insertBefore);
    } else {
      anchor.container.appendChild(host);
    }
  }

  private pill(source: 'top' | 'inline'): HTMLButtonElement {
    const pill = button('cb-pill', (e) => {
      e.preventDefault();
      e.stopPropagation();
      void this.togglePopover(source);
    });
    pill.title = 'ContextBridge: save this chat or paste a capsule';
    pill.append(icon('capsule'), el('span', '', 'Capsule'));
    return pill;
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
    return this.capturedCount > 0 ? `Reading ${this.capturedCount} messages` : 'Reading your chat';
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
    const activeEmail = await getActiveGmail();
    const [capsules, hidden] = await Promise.all([
      getStoredCapsules(activeEmail),
      countHiddenCapsules(activeEmail),
    ]);
    // A newer render, or a close, may have happened while storage was being read.
    if (renderId !== this.renderId || !this.popoverOpen) return;

    const host = document.createElement('div');
    host.id = 'contextbridge-popover-root';
    const root = shadowRoot(host);

    const panel = el('div', this.popoverHost ? 'cb-popover cb-still' : 'cb-popover');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'ContextBridge capsules');
    panel.addEventListener('keydown', (e) => {
      // Keys typed here must not trigger the website's own shortcuts.
      e.stopPropagation();
      if (e.key === 'Escape') this.closePopover();
    });
    this.position(panel);

    const header = el('div', 'cb-header');
    const close = button('cb-icon-btn', () => this.closePopover());
    close.setAttribute('aria-label', 'Close');
    close.appendChild(icon('close', 16));
    header.append(icon('capsule', 17), el('span', 'cb-title', 'ContextBridge'), close);

    const top = el('div', 'cb-top');
    const save = button('cb-save-btn', () => void this.handleSaveCurrent());
    save.disabled = this.isCapturing;
    this.saveLabel = el('span', '', this.captureLabel());
    save.append(icon('bolt', 16), this.saveLabel);
    top.appendChild(save);
    if (this.statusText) {
      const status = el('div', `cb-status ${this.statusText.type}`, this.statusText.text);
      status.setAttribute('role', 'status');
      top.appendChild(status);
    }

    panel.append(header, top, this.listBar(capsules.length, activeEmail));
    if (capsules.length === 0) {
      panel.appendChild(el('div', 'cb-empty', 'Saved chats appear here, ready to paste into any AI.'));
    } else {
      const list = el('div', 'cb-list');
      list.append(...capsules.map((capsule) => this.capsuleRow(capsule, activeEmail)));
      panel.appendChild(list);
    }

    const notes = ['Capsules are erased when you close the browser.'];
    if (hidden > 0) {
      notes.push(`${hidden} more ${hidden === 1 ? 'belongs' : 'belong'} to another profile. Switch profile in the extension popup.`);
    }
    panel.appendChild(el('div', 'cb-foot', notes.join(' ')));

    this.popoverHost?.remove();
    root.appendChild(panel);
    document.body.appendChild(host);
    this.popoverHost = host;
    if (this.confirmingClear) root.querySelector<HTMLButtonElement>('.cb-cancel')?.focus();
  }

  private position(panel: HTMLElement): void {
    const pill = document
      .getElementById(this.popoverAnchor === 'top' ? TOP_HOST_ID : INLINE_HOST_ID)
      ?.getBoundingClientRect();
    if (this.popoverAnchor === 'top') {
      panel.style.top = '54px';
      panel.style.right = '20px';
      return;
    }
    const above = pill ? window.innerHeight - pill.top + 8 : 84;
    const right = pill ? window.innerWidth - pill.right : 24;
    panel.style.bottom = `${Math.max(16, above)}px`;
    panel.style.right = `${Math.min(Math.max(16, right), Math.max(16, window.innerWidth - 352))}px`;
    panel.style.maxHeight = `min(520px, calc(100vh - ${Math.max(16, above) + 16}px))`;
  }

  /** The line above the list. Clear All turns it into a question with two plain buttons. */
  private listBar(count: number, activeEmail: string | null): HTMLElement {
    if (this.confirmingClear && count > 0) {
      const bar = el('div', 'cb-bar cb-confirm');
      const actions = el('div', 'cb-actions');
      actions.append(
        button('cb-cancel', () => {
          this.confirmingClear = false;
          void this.renderPopover();
        }, 'Cancel'),
        button('cb-clear-yes', () => {
          this.confirmingClear = false;
          this.statusText = null;
          void this.run(() => clearStoredCapsules(activeEmail));
        }, 'Delete all'),
      );
      bar.append(el('span', '', `Delete ${count === 1 ? 'this capsule' : `all ${count} capsules`}?`), actions);
      return bar;
    }

    const bar = el('div', 'cb-bar');
    const label = el('span');
    label.append(el('strong', '', count === 1 ? '1 capsule' : `${count} capsules`));
    if (activeEmail) label.append(` for ${activeEmail}`);
    bar.appendChild(label);
    if (count > 0) {
      bar.appendChild(
        button('cb-text-btn', () => {
          this.confirmingClear = true;
          void this.renderPopover();
        }, 'Clear All'),
      );
    }
    return bar;
  }

  private capsuleRow(capsule: ContextCapsule, activeEmail: string | null): HTMLElement {
    const platform = SUPPORTED_PLATFORMS[capsule.sourcePlatform];
    const row = el('div', 'cb-row');

    const item = button('cb-item', () => void this.handlePasteCapsule(capsule));
    item.title = `Paste "${capsule.title}" into the input box`;
    const meta = el('div', 'cb-item-meta');
    const dot = el('span', 'cb-dot');
    dot.style.background = platform?.accentColor ?? '#64748b';
    meta.append(
      dot,
      `${platform?.shortName ?? capsule.sourcePlatform}, ${capsule.messageCount} messages, ${timeOf(capsule.createdAt)}`,
      el('span', 'cb-paste', 'Paste'),
    );
    item.append(el('div', 'cb-item-title', capsule.title), meta);

    const remove = button('cb-icon-btn cb-delete', () =>
      void this.run(() => deleteStoredCapsule(capsule.id, activeEmail)),
    );
    remove.setAttribute('aria-label', `Delete ${capsule.title}`);
    remove.appendChild(icon('trash', 16));

    row.append(item, remove);
    return row;
  }

  private async handleSaveCurrent(): Promise<void> {
    if (this.isCapturing) return;
    this.isCapturing = true;
    this.capturedCount = 0;
    this.confirmingClear = false;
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
