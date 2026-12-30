// SPDX-License-Identifier: GPL-3.0-or-later
/** Protocol decoders attached to a recording, and what they found. */
import {
  AnnotationIndex, EDGE_BUDGET, annotationTexts, getDecoder, listDecoders, rowForClass, displayRows,
  sharedDecodeClient, validateStack,
} from '../decode/index.js';
import type { ChannelEdges, DecodeResult, DecoderInfo } from '../decode/index.js';
import type { SampleStore } from '../data/types.js';
import { levelAt } from '../files/captureIO.js';

export interface DecoderSetup {
  decoder: string;
  /** Position in the decoder's pin list -> channel. */
  pins: Record<number, number>;
  options: Record<string, string | number>;
}

export interface Finding { start: number; end: number; texts: string[] }

export interface Lane { title: string; channel: number; findings: Finding[]; longest: number }

export interface Attached extends DecoderSetup {
  id: number;
  name: string;
  state: 'waiting' | 'working' | 'done' | 'failed';
  message: string;
  lanes: Lane[];
}

const client = sharedDecodeClient({
  pyodideIndexURL: new URL('./pyodide/', document.baseURI).href,
  decodersURL: new URL('./decoders/decoders.zip', document.baseURI).href,
});
export const warmUp = (): Promise<number> => client.warmup();

const COMMON = ['i2c', 'uart', 'spi', 'onewire_link', 'pwm', 'can', 'ws281x_direct', 'ir_nec', 'swd', 'jtag', 'usb_signalling', 'i2s'];

/** Decoders that read pins directly, everyday ones first. */
export const choices = listDecoders()
  .filter((d) => d.inputs.length === 1 && d.inputs[0] === 'logic')
  .sort((a, b) => order(a.id) - order(b.id) || a.name.localeCompare(b.name));
function order(id: string): number { const i = COMMON.indexOf(id); return i < 0 ? COMMON.length : i; }

export const pinsOf = (d: DecoderInfo): DecoderInfo['channels'] => [...d.channels, ...d.optional_channels];

const words = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const ALIASES: Record<string, string[]> = { cs: ['cs', 'ss', 'nss'], clk: ['clk', 'sck', 'sclk'], swclk: ['swclk', 'clk'], swdio: ['swdio', 'dio'] };

/** Guess the wiring from the channel names; needed pins without a match take free channels. */
export function suggest(id: string, names: readonly string[], channels: readonly number[]): DecoderSetup {
  const info = getDecoder(id);
  const pins: Record<number, number> = {};
  const free = [...channels];
  const take = (pin: number, ch: number): void => { pins[pin] = ch; free.splice(free.indexOf(ch), 1); };
  pinsOf(info).forEach((p, i) => {
    const wanted = ALIASES[p.id] ?? [p.id];
    const hit = free.find((c) => words(names[c] ?? '').some((w) => wanted.includes(w)));
    if (hit !== undefined) take(i, hit);
  });
  info.channels.forEach((_, i) => { if (pins[i] === undefined && free.length) take(i, free[0]!); });
  if (id === 'uart' && Object.keys(pins).length === 0 && free.length) take(0, free[0]!);

  const options: DecoderSetup['options'] = {};
  for (const o of info.options) if (o.default !== null) options[o.id] = o.default;
  if (id === 'uart') options['format'] = 'ascii';
  return { decoder: id, pins, options };
}

export function problemsWith(s: DecoderSetup, channelCount: number): string[] {
  const used = Object.values(s.pins);
  const found = validateStack([{ id: s.decoder, channels: s.pins, options: s.options }], channelCount);
  if (new Set(used).size !== used.length) found.push('Two pins use the same channel.');
  return found;
}

/** Runs one decoder over the whole recording. `isCurrent` turns false when a newer one replaces it. */
export async function decode(a: Attached, store: SampleStore, isCurrent: () => boolean): Promise<void> {
  a.state = 'working';
  a.message = '';
  a.lanes = [];
  try {
    const channels: ChannelEdges[] = Array.from({ length: store.channelCount }, () => ({ edges: new Int32Array(0), initial: 0 }));
    let edges = 0;
    for (const c of Object.values(a.pins)) {
      if (c >= store.channelCount) throw new Error(`CH${c} is not in this recording.`);
      channels[c] = { edges: store.edges(c, 0, store.length), initial: levelAt(store, c, 0) };
      edges += channels[c]!.edges.length;
    }
    if (edges > EDGE_BUDGET) throw new Error('Too many changes to decode. Make a shorter recording.');
    const result = await client.decode({
      samplerate: store.samplerate, length: store.length, channels,
      stack: [{ id: a.decoder, channels: a.pins, options: a.options }],
    }, { timeoutMs: 60_000 });
    if (!isCurrent()) return;
    a.lanes = lanesOf(a, result);
    const found = a.lanes.reduce((n, l) => n + l.findings.length, 0);
    a.state = result.errors.length ? 'failed' : 'done';
    a.message = result.errors.length ? lastLine(result.errors[0]!) : found ? '' : 'Nothing found. Check the wiring and settings.';
  } catch (e) {
    if (!isCurrent()) return;
    a.state = 'failed';
    a.message = lastLine(e instanceof Error ? e.message : String(e));
  }
}

const lastLine = (s: string): string => s.trim().split('\n').pop()!;

function lanesOf(a: Attached, r: DecodeResult): Lane[] {
  const info = getDecoder(a.decoder);
  const rows = displayRows(info);
  const rowOf = rowForClass(info);
  const index = new AnnotationIndex(r);
  const { cls, start, end } = r.annotations;
  const byRow = new Map<number, Finding[]>();
  for (const i of index.query(0, 0, 2 ** 31 - 1)) {
    // A frame's start and stop bits only add noise next to the byte they wrap.
    if (a.decoder === 'uart' && /(start|stop|parity-ok)$/.test(info.annotations[cls[i]!]?.id ?? '')) continue;
    const row = Math.max(0, rowOf[cls[i]!] ?? 0);
    const texts = annotationTexts(r, i);
    if (!byRow.has(row)) byRow.set(row, []);
    byRow.get(row)!.push({ start: start[i]!, end: end[i]!, texts });
  }
  let kept = [...byRow.keys()].sort((x, y) => x - y);
  const readable = kept.filter((k) => !/bits?$/.test(rows[k]?.id ?? ''));
  if (readable.length) kept = readable;

  const pins = pinsOf(info);
  const first = Math.min(...Object.values(a.pins));
  return kept.slice(0, 4).map((k) => {
    const id = rows[k]?.id ?? '';
    const own = pins.findIndex((p, i) => a.pins[i] !== undefined && id.split('-')[0] === p.id);
    const findings = byRow.get(k)!;
    return {
      title: rows[k]?.desc ?? info.name,
      channel: own >= 0 ? a.pins[own]! : first,
      findings,
      longest: findings.reduce((m, f) => Math.max(m, f.end - f.start), 0),
    };
  });
}

/** Findings that overlap [from, to), by binary search on their start. */
export function visible(lane: Lane, from: number, to: number): Finding[] {
  const f = lane.findings;
  let lo = 0;
  let hi = f.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (f[m]!.start < from - lane.longest) lo = m + 1; else hi = m; }
  const out: Finding[] = [];
  for (; lo < f.length && f[lo]!.start < to; lo++) if (f[lo]!.end > from) out.push(f[lo]!);
  return out;
}
