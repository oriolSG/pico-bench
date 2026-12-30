// SPDX-License-Identifier: GPL-3.0-or-later
import { createSampleStore, runFastSuite } from './data/index.js';
import { rulerLabel, time } from './app/format.js';
import { pulseAt, tally } from './app/pulse.js';
import { rulerStep, View } from './app/view.js';
import { picoTests } from './pico/selftest.js';

function equal(got: unknown, want: unknown, what: string): void {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
}

function viewMaths(): void {
  const v = new View();
  v.length = 100_000;
  v.resize(1000);
  v.showAll();
  equal([v.start, v.scale], [0, 100], 'whole recording');
  const under = v.toSample(300);
  v.zoom(300, 8);
  equal(Math.abs(v.toSample(300) - under) < 1e-6, true, 'zoom keeps the point under the pointer');
  v.pan(1e9);
  equal(Math.round(v.end), 100_000, 'cannot pan past the end');
  v.zoom(0, 1e12);
  equal(v.scale, 1 / 60, 'closest zoom');
  v.zoom(500, 1e-12);
  equal([v.start, v.scale], [0, 100], 'widest zoom is the whole recording');
  equal(rulerStep(1e-6, 110), 2e-4, 'ruler step');
  equal([rulerLabel(0.00045, 5e-5), time(0.000999999999), time(2.5e-6)], ['450 µs', '1 ms', '2.5 µs'], 'labels');
}

function measuring(): void {
  const s = createSampleStore(4, 1000);
  // Channel 0: 5 low, then a repeating 3 high / 7 low.
  s.append(Uint8Array.from({ length: 105 }, (_, i) => (i >= 5 && (i - 5) % 10 < 3 ? 1 : 0)));
  equal(pulseAt(s, 0, 16), { level: 1, start: 15, end: 18, next: 25 }, 'high pulse');
  equal(pulseAt(s, 0, 20), { level: 0, start: 18, end: 25, next: 28 }, 'low pulse');
  equal(pulseAt(s, 0, 2), null, 'cut off by the start');
  equal(pulseAt(s, 1, 50), null, 'quiet channel');
  equal(tally(s, 0, 0, 105), { rising: 10, falling: 10, hz: 100 }, 'tally from a rise');
  equal(tally(s, 0, 16, 60), { rising: 4, falling: 5, hz: 100 }, 'tally from a fall');
}

function storage(): void {
  const bad = runFastSuite(() => {}).filter((r) => !r.pass);
  if (bad.length) throw new Error(bad.map((r) => `${r.name}: ${r.detail}`).join('\n'));
}

export const tests = [
  ...picoTests,
  ['view and ruler', viewMaths],
  ['pulse width and edge counting', measuring],
  ['sample storage and trigger (from logicweb)', storage],
] as const;
