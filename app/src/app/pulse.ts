// SPDX-License-Identifier: GPL-3.0-or-later
import type { SampleStore } from '../data/types.js';
import { levelAt } from '../files/captureIO.js';

export interface Pulse {
  level: 0 | 1;
  start: number;
  end: number;
  /** Where the next pulse of the same level begins, if the recording has one. */
  next: number | null;
}

const LOOK_LIMIT = 2_000_000;

/** The unbroken stretch of high or low around `sample`; null if it runs past the search. */
export function pulseAt(store: SampleStore, channel: number, sample: number): Pulse | null {
  if (sample < 0 || sample >= store.length) return null;
  let start = -1;
  let end = -1;
  let next: number | null = null;
  for (let reach = 256; ; reach *= 8) {
    const from = Math.max(0, sample - reach);
    const to = Math.min(store.length, sample + reach * 2);
    start = end = -1;
    next = null;
    for (const e of store.edges(channel, from, to)) {
      if (e <= sample) start = e;
      else if (end < 0) end = e;
      else { next = e; break; }
    }
    if (start >= 0 && end >= 0 && next !== null) break;
    if ((from === 0 && to === store.length) || reach > LOOK_LIMIT) break;
  }
  // A pulse cut off by either end of the recording has no known width.
  return start > 0 && end >= 0 ? { level: levelAt(store, channel, sample), start, end, next } : null;
}

export interface Tally { rising: number; falling: number; hz: number | null }

/** Edges between two samples, and the average frequency of the whole cycles among them. */
export function tally(store: SampleStore, channel: number, from: number, to: number): Tally {
  const a = Math.max(0, Math.floor(from));
  const edges = store.edges(channel, a, Math.min(store.length, Math.ceil(to)));
  if (edges.length === 0) return { rising: 0, falling: 0, hz: null };
  const firstRises = levelAt(store, channel, edges[0]!) === 1;
  const first = Math.ceil(edges.length / 2);
  const second = edges.length - first;
  const cycles = first - 1;
  const hz = cycles > 0 ? (cycles * store.samplerate) / (edges[cycles * 2]! - edges[0]!) : null;
  return firstRises ? { rising: first, falling: second, hz } : { rising: second, falling: first, hz };
}
