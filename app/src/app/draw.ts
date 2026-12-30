// SPDX-License-Identifier: GPL-3.0-or-later
/** Everything painted on a canvas: signals, decoded values, ruler and overview. */
import { GAP_BIT, type SampleStore } from '../data/types.js';
import { levelAt } from '../files/captureIO.js';
import { visible, type Lane } from './decoding.js';
import { rulerLabel, time } from './format.js';
import { rulerStep, type View } from './view.js';

export interface Palette { ground: string; ink: string; soft: string; line: string; accent: string; decoders: string[] }

export interface Row { channel: number; top: number; height: number; colour: string; lanes: { lane: Lane; colour: string; top: number }[]; traceTop: number }

export const LANE = 22;
export interface Span { from: number; to: number }
export const FONT = '12px "Cascadia Mono", ui-monospace, Consolas, monospace';

export function fitCanvas(c: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(width * dpr);
  const h = Math.round(height * dpr);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  c.style.height = `${height}px`;
  const g = c.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, width, height);
  return g;
}

export function paintSignals(g: CanvasRenderingContext2D, o: {
  store: SampleStore; view: View; rows: Row[]; height: number; palette: Palette;
  zero: number; trigger: number | null; measure: Span | null; pulse: (Span & { channel: number }) | null;
}): void {
  const { store, view, palette } = o;
  const from = Math.max(0, Math.floor(view.start));
  const to = Math.min(store.length, Math.ceil(view.end) + 1);

  g.fillStyle = palette.line;
  forMarks(store, view, o.zero, (x) => g.fillRect(Math.round(x), 0, 1, o.height));

  for (const row of o.rows) {
    g.fillStyle = palette.line;
    g.fillRect(0, row.top + row.height - 1, view.width, 1);
    if (o.pulse?.channel === row.channel) {
      g.fillStyle = row.colour;
      g.globalAlpha = 0.14;
      g.fillRect(view.toX(o.pulse.from), row.traceTop + 2, view.toX(o.pulse.to) - view.toX(o.pulse.from), row.top + row.height - row.traceTop - 5);
      g.globalAlpha = 1;
    }
    if (to > from) paintTrace(g, store, view, row, from, to, palette);
    for (const l of row.lanes) paintLane(g, view, l.lane, l.top, l.colour, palette);
  }

  if (o.trigger !== null) {
    g.fillStyle = palette.accent;
    g.fillRect(Math.round(view.toX(o.trigger)), 0, 2, o.height);
  }
  if (o.measure) {
    const a = view.toX(Math.min(o.measure.from, o.measure.to));
    const b = view.toX(Math.max(o.measure.from, o.measure.to));
    g.fillStyle = palette.accent;
    g.globalAlpha = 0.1;
    g.fillRect(a, 0, b - a, o.height);
    g.globalAlpha = 1;
    g.fillRect(Math.round(a), 0, 1, o.height);
    g.fillRect(Math.round(b), 0, 1, o.height);
  }
}

function paintTrace(g: CanvasRenderingContext2D, store: SampleStore, view: View, row: Row, from: number, to: number, palette: Palette): void {
  const pad = Math.max(5, (row.top + row.height - row.traceTop) * 0.2);
  const high = Math.round(row.traceTop + pad);
  const low = Math.round(row.top + row.height - pad - 2);
  const x0 = view.toX(from);
  const x1 = Math.min(view.width, view.toX(to));

  const flat = (a: number, b: number, level: number): void => {
    if (level) {
      g.globalAlpha = 0.13;
      g.fillRect(a, high, b - a, low - high);
      g.globalAlpha = 1;
    }
    g.fillRect(a, level ? high : low, b - a, 2);
  };
  g.fillStyle = row.colour;

  if (view.scale < 1) {
    // Fewer samples than pixels: draw each change exactly where it happened.
    let x = x0;
    let level: number = levelAt(store, row.channel, from);
    for (const e of store.edges(row.channel, from, to)) {
      if (e <= from) continue;
      const ex = view.toX(e);
      flat(x, ex, level);
      g.fillRect(ex, high, 1.5, low - high + 2);
      x = ex;
      level ^= 1;
    }
    flat(x, x1, level);
    return;
  }

  const bins = Math.max(1, Math.round(x1 - x0));
  const { packed } = store.query(row.channel, from, to, bins);
  const px = (x1 - x0) / bins;
  let i = 0;
  while (i < bins) {
    const kind = packed[i]! & GAP_BIT ? 3 : packed[i]! & 4 ? 2 : packed[i]! & 1;
    let j = i + 1;
    while (j < bins && (packed[j]! & GAP_BIT ? 3 : packed[j]! & 4 ? 2 : packed[j]! & 1) === kind) j++;
    const a = x0 + i * px;
    const b = x0 + j * px;
    if (kind === 2) g.fillRect(a, high, Math.max(1, b - a), low - high + 2);
    else if (kind === 3) { g.fillStyle = palette.soft; g.fillRect(a, (high + low) / 2, b - a, 1); g.fillStyle = row.colour; }
    else flat(a, b, kind);
    i = j;
  }
}

function paintLane(g: CanvasRenderingContext2D, view: View, lane: Lane, top: number, colour: string, palette: Palette): void {
  const y = top + 3;
  const h = LANE - 5;
  g.font = FONT;
  g.textBaseline = 'middle';
  let blockFrom = -1;
  let blockTo = -1;
  const block = (): void => {
    if (blockFrom < 0) return;
    g.fillStyle = colour;
    g.globalAlpha = 0.55;
    g.fillRect(blockFrom, y + h / 2 - 3, Math.max(1.5, blockTo - blockFrom), 6);
    g.globalAlpha = 1;
    blockFrom = -1;
  };
  for (const f of visible(lane, view.start, view.end)) {
    const a = Math.max(-2, view.toX(f.start));
    const b = Math.min(view.width + 2, Math.max(view.toX(f.end), a + 1));
    const text = b - a < 12 ? undefined : f.texts.find((t) => g.measureText(t).width <= b - a - 8);
    if (text === undefined) {
      // Too narrow to read at this zoom: neighbours join into one solid bar.
      if (blockFrom >= 0 && a - blockTo > 2) block();
      if (blockFrom < 0) blockFrom = a;
      blockTo = Math.max(blockTo, b);
      continue;
    }
    block();
    g.fillStyle = colour;
    g.globalAlpha = 0.16;
    g.fillRect(a, y, b - a - 1, h);
    g.globalAlpha = 1;
    g.fillRect(a, y, 2, h);
    g.fillStyle = palette.ink;
    g.fillText(text, a + 6, y + h / 2 + 0.5);
  }
  block();
}

function forMarks(store: SampleStore, view: View, zero: number, each: (x: number, seconds: number, step: number) => void): void {
  if (store.length === 0) return;
  const perPixel = view.scale / store.samplerate;
  const step = rulerStep(perPixel, 110);
  const first = Math.ceil((view.start - zero) / store.samplerate / step - 1e-9);
  for (let k = first; k * step < (view.end - zero) / store.samplerate; k++) {
    each(view.toX(k * step * store.samplerate + zero), k * step, step);
  }
}

export function paintRuler(g: CanvasRenderingContext2D, o: { store: SampleStore; view: View; zero: number; palette: Palette; height: number; measure: Span | null }): void {
  g.font = FONT;
  g.textBaseline = 'middle';
  forMarks(o.store, o.view, o.zero, (x, seconds, step) => {
    g.fillStyle = o.palette.line;
    g.fillRect(Math.round(x), 0, 1, o.height);
    g.fillStyle = o.palette.soft;
    g.fillText(rulerLabel(seconds, step), x + 6, o.height / 2);
  });
  if (!o.measure) return;
  const a = o.view.toX(Math.min(o.measure.from, o.measure.to));
  const b = o.view.toX(Math.max(o.measure.from, o.measure.to));
  const text = time(Math.abs(o.measure.to - o.measure.from) / o.store.samplerate);
  const w = g.measureText(text).width + 14;
  const x = Math.max(0, Math.min(o.view.width - w, (a + b) / 2 - w / 2));
  g.fillStyle = o.palette.accent;
  g.fillRect(a, o.height - 3, b - a, 3);
  g.fillRect(x, 4, w, o.height - 8);
  g.fillStyle = o.palette.ground;
  g.fillText(text, x + 7, o.height / 2 + 0.5);
}

/** The whole recording in one strip: a dot row per channel wherever it changes. */
export function paintOverview(g: CanvasRenderingContext2D, o: { store: SampleStore; view: View; channels: number[]; colours: string[]; width: number; height: number; palette: Palette }): void {
  const { store, view, width, height } = o;
  if (store.length === 0) return;
  const bins = Math.max(1, Math.min(Math.floor(width), store.length));
  const each = (height - 8) / o.channels.length;
  o.channels.forEach((c, r) => {
    const { packed } = store.query(c, 0, store.length, bins);
    g.fillStyle = o.colours[r]!;
    g.globalAlpha = 0.7;
    for (let i = 0; i < bins; i++) {
      if (packed[i]! & 4) g.fillRect((i * width) / bins, 4 + r * each, Math.max(1, width / bins), Math.max(1, each - 1));
    }
    g.globalAlpha = 1;
  });
  const a = (view.start / store.length) * width;
  const w = Math.max(4, ((view.end - view.start) / store.length) * width);
  g.fillStyle = o.palette.accent;
  g.globalAlpha = 0.12;
  g.fillRect(a, 0, w, height);
  g.globalAlpha = 1;
  g.fillRect(a, 0, 2, height);
  g.fillRect(Math.min(width, a + w) - 2, 0, 2, height);
}
