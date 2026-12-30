// SPDX-License-Identifier: GPL-3.0-or-later
import { DEMO_PERIOD, sampleDemo } from './demoSignals.js';
import { PicoAnalyzer } from './analyzer.js';
import { encodeHalf } from './firmwareEncoder.js';
import type { BytePort } from './port.js';
import { SimulatedPort } from './simulatedPort.js';
import { PicoStream, type StreamEnd } from './stream.js';

function check(ok: boolean, what: string): void { if (!ok) throw new Error(what); }

function rng(seed: number): () => number {
  let x = seed;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x >>> 0; };
}

const widthOf = (channels: number): 1 | 2 | 4 => (channels <= 8 ? 1 : channels <= 16 ? 2 : 4);

function unpack(chunks: Uint8Array[], width: number): number[] {
  const all = chunks.flatMap((c) => [...c]);
  const out: number[] = [];
  for (let i = 0; i < all.length; i += width) {
    let v = 0;
    for (let b = 0; b < width; b++) v += all[i + b]! * 2 ** (8 * b);
    out.push(v);
  }
  return out;
}

function same(got: number[], want: ArrayLike<number>, what: string): void {
  check(got.length === want.length, `${what}: ${got.length} samples, expected ${want.length}`);
  for (let i = 0; i < got.length; i++) check(got[i] === want[i], `${what}: sample ${i} is ${got[i]}, expected ${want[i]}`);
}

/** Bytes worked out by hand from the firmware's comments, so both halves cannot share a mistake. */
function knownBytes(): void {
  const run = (channels: number, bytes: number[]): { samples: number[]; end: StreamEnd | null } => {
    const chunks: Uint8Array[] = [];
    const s = new PicoStream(channels, widthOf(channels), (c) => chunks.push(c.slice()));
    s.feed(Uint8Array.from(bytes));
    return { samples: unpack(chunks, widthOf(channels)), end: s.end };
  };
  // 4 channels: value 1, then two more 1s and a 5, then 8 more 5s.
  same(run(4, [0x81, 0xa5, 0x30]).samples, [1, 1, 1, 5, ...Array(8).fill(5)], 'nibble bytes');
  same(run(4, [0x80, 0x7f]).samples, Array(641).fill(0), 'longest nibble run');
  // 16 channels: 0xABCD is 0x4D, 0x57, 0x02 in groups of seven bits.
  same(run(16, [0xcd, 0xd7, 0x82, 0x30, 0x4f]).samples, Array(34).fill(0xabcd), '16-channel bytes');
  same(run(8, [0xff, 0x81, 0x50]).samples, Array(65).fill(0xff), '8-channel long run');
  same(run(8, [0xff, 0x81, 0x7f]).samples, Array(1569).fill(0xff), '8-channel longest run');
  const done = run(8, [0xff, 0x81, 0x30, ...[...'$3+'].map((c) => c.charCodeAt(0))]).end;
  check(done?.kind === 'done' && done.bytesOk, 'byte count accepted');
  const short = run(8, [0xff, 0x81, ...[...'$3+'].map((c) => c.charCodeAt(0))]).end;
  check(short?.kind === 'done' && !short.bytesOk, 'missing byte noticed');
  check(run(8, [0xff, 0x81, 0x21, 0x21]).end?.kind === 'overflow', 'overflow noticed');
  check(run(8, [0xff, 0x05]).end?.kind === 'corrupt', 'corrupt byte noticed');
}

/** Random signals at every channel count, cut into awkward USB packets. */
function roundTrips(): void {
  for (let channels = 1; channels <= 21; channels++) {
    for (const calm of [1, 3, 40, 3000]) {
      const rand = rng(channels * 7919 + calm);
      const mask = 2 ** channels - 1;
      const want: number[] = [];
      const wire: number[] = [];
      for (let half = 0; half < 3; half++) {
        const s = new Uint32Array(4096);
        let v = rand() & mask;
        for (let i = 0; i < s.length; i++) { if (rand() % calm === 0) v = rand() & mask; s[i] = v; }
        want.push(...s);
        wire.push(...encodeHalf(s, channels));
      }
      const chunks: Uint8Array[] = [];
      const stream = new PicoStream(channels, widthOf(channels), (c) => chunks.push(c.slice()));
      const bytes = Uint8Array.from([...wire, ...[...`$${wire.length}+`].map((c) => c.charCodeAt(0))]);
      for (let o = 0; o < bytes.length;) { const n = 1 + (rand() % 64); stream.feed(bytes.subarray(o, o + n)); o += n; }
      same(unpack(chunks, widthOf(channels)), want, `${channels} channels, calm ${calm}`);
      check(stream.end?.kind === 'done' && stream.end.bytesOk, `${channels} channels: clean end`);
    }
  }
}

function demoIsContinuous(): void {
  const rate = 4e6;
  const whole = new Uint32Array(rate * DEMO_PERIOD * 2.5);
  sampleDemo(whole, 0, rate, 16);
  const parts = new Uint32Array(whole.length);
  for (let o = 0; o < parts.length; o += 7777) sampleDemo(parts.subarray(o, o + 7777), o, rate, 16);
  same([...parts], whole, 'demo in pieces');
  for (const r of [10e3, 24e6, 120e6]) sampleDemo(new Uint32Array(100_000), 12_345_678, r, 21);
}

async function driver(): Promise<void> {
  const pico = new PicoAnalyzer(new SimulatedPort(false), true);
  await pico.connect();
  check(pico.digital === 21, 'identifies 21 channels');
  for (const channels of [3, 8, 16, 21]) {
    const chunks: Uint8Array[] = [];
    const rec = await pico.record({ channels, rate: 1e6, samples: 50_001, onSamples: (c) => chunks.push(c.slice()) });
    const end = await rec.finished;
    check(end.kind === 'done' && end.bytesOk, `${channels} channels: ends cleanly`);
    const want = new Uint32Array(50_001);
    sampleDemo(want, 0, 1e6, channels);
    same(unpack(chunks, widthOf(channels)), want, `driver, ${channels} channels`);
  }
  let n = 0;
  const live = await pico.record({ channels: 8, rate: 1e6, samples: null, onSamples: (c) => { n += c.length; } });
  await new Promise((r) => setTimeout(r, 100));
  await live.stop();
  check(n > 0, 'continuous recording delivers and stops');
  await pico.record({ channels: 4, rate: 1e6, samples: 100, onSamples: () => {} }).then((r) => r.finished);
}

async function wrongDevice(): Promise<void> {
  const silent: BytePort = {
    open: async () => {}, close: async () => {}, write: async () => {}, onData: () => {}, onLost: () => {},
  };
  const err = await new PicoAnalyzer(silent, false).connect().then(() => '', (e: Error) => e.message);
  check(err.includes('not a logic analyzer'), 'explains a port that is not an analyzer');
}

export const picoTests: [string, () => void | Promise<void>][] = [
  ['known byte sequences', knownBytes],
  ['every channel count survives encode and decode', roundTrips],
  ['demo signals join up', demoIsContinuous],
  ['driver records from the simulated Pico', driver],
  ['wrong device is explained', wrongDevice],
];
