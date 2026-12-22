/**
 * The light that runs around the page while a chat is being read. Lightning crackles along
 * the edges on a canvas; the moving glow behind it is plain CSS, so it stays smooth while
 * the page is busy scrolling. It never blocks clicks.
 */
const HOST_ID = 'contextbridge-scan-root';
const FRAME_MS = 45;
const DONE_MS = 1100;
/** Short chats are read almost instantly; keep the light on long enough to be seen. */
const MIN_VISIBLE_MS = 1400;

export interface ScanOverlay {
  setCount(messages: number): void;
  setStage(text: string): void;
  finish(succeeded: boolean): void;
}

const CSS = `
  :host { all: initial; }
  .cb-scan { position: fixed; inset: 0; z-index: 2147483645; pointer-events: none; overflow: hidden;
    contain: strict; animation: cb-in 260ms ease-out; transition: opacity 420ms ease;
    font-family: 'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif; }
  .cb-scan.cb-out { opacity: 0; }
  .cb-halo { position: absolute; inset: 0; animation: cb-breathe 1.6s ease-in-out infinite alternate;
    box-shadow: inset 0 0 26px 3px rgba(56, 213, 255, .55), inset 0 0 90px 10px rgba(46, 107, 255, .32); }
  .cb-ring { position: absolute; inset: 0; padding: 4px; overflow: hidden;
    -webkit-mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
    mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
  .cb-ring::before { content: ''; position: absolute; left: 50%; top: 50%; width: 200vmax; height: 200vmax;
    margin: -100vmax 0 0 -100vmax; animation: cb-spin 2.6s linear infinite;
    background: conic-gradient(#1b4dff 0 8%, #38d5ff 20%, #ffffff 24%, #38d5ff 27%, #1b4dff 40% 58%,
      #38d5ff 70%, #ffffff 74%, #38d5ff 77%, #1b4dff 90%); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  .cb-chip { position: absolute; left: 50%; bottom: 32px; transform: translateX(-50%); display: flex;
    align-items: center; gap: 10px; padding: 10px 18px 10px 14px; border-radius: 999px; white-space: nowrap;
    background: #071226; color: #eaf6ff; font-size: 13px; font-weight: 600;
    border: 1px solid rgba(56, 213, 255, .5); box-shadow: 0 8px 30px rgba(7, 18, 38, .45), 0 0 22px rgba(56, 213, 255, .3); }
  .cb-chip svg { color: #ffd84d; animation: cb-flicker 1.1s steps(1) infinite; }
  .cb-count { color: #7fe3ff; font-variant-numeric: tabular-nums; }
  .cb-count:empty { display: none; }
  .cb-done .cb-ring::before { animation: none; background: #2fe08b; }
  .cb-done .cb-halo { animation: none; box-shadow: inset 0 0 60px 6px rgba(47, 224, 139, .5); }
  .cb-done .cb-chip { border-color: #2fe08b; }
  .cb-done .cb-chip svg { color: #2fe08b; animation: none; }
  @keyframes cb-in { from { opacity: 0; } }
  @keyframes cb-spin { to { transform: rotate(1turn); } }
  @keyframes cb-breathe { from { opacity: .55; } to { opacity: 1; } }
  @keyframes cb-flicker { 0%, 62%, 76% { opacity: 1; } 58%, 70% { opacity: .35; } }
  @media (prefers-reduced-motion: reduce) {
    .cb-scan, .cb-halo, .cb-ring::before, .cb-chip svg { animation: none; }
  }
`;

const BOLT_PATH = 'M13 2 4 14h6l-1 8 9-12h-6l1-8z';
const CHECK_PATH = 'M4.5 12.5 10 18 20 6.5';

export function startScanOverlay(): ScanOverlay {
  document.getElementById(HOST_ID)?.remove();
  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = CSS;

  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '') => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    return el;
  };
  const root = make('div', 'cb-scan');
  const canvas = make('canvas');
  const chip = make('div', 'cb-chip');
  chip.setAttribute('role', 'status');
  const { svg, path } = icon();
  const stage = make('span');
  stage.textContent = 'Reading your chat';
  const count = make('span', 'cb-count');
  // The number changes many times a second; screen readers only hear the stage.
  count.setAttribute('aria-hidden', 'true');
  chip.append(svg, stage, count);
  root.append(make('div', 'cb-halo'), make('div', 'cb-ring'), canvas, chip);
  shadow.append(style, root);
  document.documentElement.appendChild(host);

  const stopLightning = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ? () => {}
    : animateLightning(canvas);

  const started = Date.now();
  const remove = () => {
    stopLightning();
    root.classList.add('cb-out');
    setTimeout(() => host.remove(), 450);
  };

  return {
    setCount(messages) {
      count.textContent = `${messages} ${messages === 1 ? 'message' : 'messages'}`;
    },
    setStage(text) {
      stage.textContent = text;
    },
    finish(succeeded) {
      if (!succeeded) {
        remove();
        return;
      }
      setTimeout(showDone, Math.max(0, MIN_VISIBLE_MS - (Date.now() - started)));
    },
  };

  function showDone(): void {
    stopLightning();
    root.classList.add('cb-done');
    path.setAttribute('d', CHECK_PATH);
    svg.setAttribute('fill', 'none');
    stage.textContent = 'Capsule saved';
    setTimeout(remove, DONE_MS);
  }
}

function icon(): { svg: SVGSVGElement; path: SVGPathElement } {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const attributes = {
    width: '16', height: '16', viewBox: '0 0 24 24', fill: 'currentColor', stroke: 'currentColor',
    'stroke-width': '2.4', 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'aria-hidden': 'true',
  };
  for (const [name, value] of Object.entries(attributes)) svg.setAttribute(name, value);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', BOLT_PATH);
  svg.appendChild(path);
  return { svg, path };
}

/** Draws jagged arcs that race around the window's edge. Returns a stop function. */
function animateLightning(canvas: HTMLCanvasElement): () => void {
  const context = canvas.getContext?.('2d');
  if (!context) return () => {};

  const started = performance.now();
  const draw = () => {
    const width = (canvas.width = window.innerWidth);
    const height = (canvas.height = window.innerHeight);
    const perimeter = 2 * (width + height);
    const elapsed = (performance.now() - started) / 1000;
    context.lineJoin = 'round';

    for (let i = 0; i < 4; i++) {
      // Opposite pairs, each pair at its own speed.
      const head = (elapsed * (0.3 + (i % 2) * 0.12) + i / 4) * perimeter;
      const length = perimeter * (0.1 + Math.random() * 0.06);
      const bolt = jagged(head, length, width, height);
      stroke(context, bolt, 7, 'rgba(56, 160, 255, .28)');
      stroke(context, bolt, 3, 'rgba(90, 220, 255, .8)');
      stroke(context, bolt, 1.2, '#ffffff');

      if (Math.random() < 0.55) {
        // A short fork that reaches into the page.
        const start = head + Math.random() * length;
        const fork: [number, number][] = [];
        const reach = 24 + Math.random() * 46;
        for (let step = 0; step <= 5; step++) {
          fork.push(
            onEdge(start + step * 9 + jitter(8), 4 + (reach * step) / 5, width, height),
          );
        }
        stroke(context, fork, 3, 'rgba(70, 190, 255, .4)');
        stroke(context, fork, 1, 'rgba(235, 250, 255, .95)');
      }
    }
  };

  draw();
  const timer = setInterval(draw, FRAME_MS);
  return () => {
    clearInterval(timer);
    context.clearRect(0, 0, canvas.width, canvas.height);
  };
}

const jitter = (amount: number) => (Math.random() - 0.5) * 2 * amount;

function jagged(start: number, length: number, width: number, height: number): [number, number][] {
  const points: [number, number][] = [];
  for (let at = 0; at <= length; at += 16) {
    // Calm at both ends, wild in the middle.
    const strength = Math.sin((Math.PI * at) / length);
    points.push(onEdge(start + at, 5 + Math.random() * 15 * strength, width, height));
  }
  return points;
}

/** Point `distance` along the window's edge, clockwise from the top left, `inset` inside. */
function onEdge(distance: number, inset: number, width: number, height: number): [number, number] {
  const perimeter = 2 * (width + height);
  let d = ((distance % perimeter) + perimeter) % perimeter;
  if (d < width) return [d, inset];
  d -= width;
  if (d < height) return [width - inset, d];
  d -= height;
  if (d < width) return [width - d, height - inset];
  return [inset, height - (d - width)];
}

function stroke(
  context: CanvasRenderingContext2D,
  points: [number, number][],
  lineWidth: number,
  color: string,
): void {
  context.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
  context.lineWidth = lineWidth;
  context.strokeStyle = color;
  context.stroke();
}
