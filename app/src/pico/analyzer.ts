// SPDX-License-Identifier: GPL-3.0-or-later
/** Drives a Pico running sigrok-pico: identify, configure, record, stop. */
import { bytesPerSampleForChannels, channelWidthForProbes } from '../types.js';
import type { BytePort } from './port.js';
import { PicoStream, type StreamEnd } from './stream.js';

/** Rates that divide the firmware's 120 MHz clock exactly. */
export const RATES = [
  10e3, 20e3, 50e3, 100e3, 200e3, 500e3, 1e6, 2e6, 4e6, 5e6, 8e6, 10e6, 12e6, 20e6, 24e6, 40e6, 60e6, 120e6,
] as const;

/** Sample memory of the original Pico (RP2040). A Pico 2 has about twice as much. */
const MEMORY_BYTES = 220_000;

/** Samples the Pico can hold, so that USB speed stops mattering. */
export function samplesInMemory(channels: number): number {
  const bytes = channels <= 4 ? 0.5 : channels <= 8 ? 1 : channels <= 16 ? 2 : 4;
  return Math.floor(MEMORY_BYTES / bytes);
}

export interface RecordOptions {
  /** Channels 0..channels-1 are recorded: the firmware needs an unbroken run from 0. */
  channels: number;
  rate: number;
  /** null records until stop(). */
  samples: number | null;
  onSamples(chunk: Uint8Array): void;
}

export interface Recording {
  /** Settles when the Pico has sent everything, or stopped by itself. */
  finished: Promise<StreamEnd>;
  stop(): Promise<void>;
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const text = (s: string): Uint8Array => new TextEncoder().encode(s);

export class PicoAnalyzer {
  digital = 0;
  onLost: (why: string) => void = () => {};
  private reply = '';
  private stream: PicoStream | null = null;
  private finish: ((e: StreamEnd) => void) | null = null;
  private fail: ((e: Error) => void) | null = null;
  /** After an overflow the firmware sleeps for three seconds and answers nothing. */
  private silentUntil = 0;

  constructor(private readonly port: BytePort, readonly simulated: boolean) {
    port.onData = (b) => this.receive(b);
    port.onLost = (why) => {
      this.fail?.(new Error(`Connection to the Pico was lost: ${why}`));
      this.fail = this.finish = this.stream = null;
      this.onLost(why);
    };
  }

  async connect(): Promise<void> {
    await this.port.open();
    try {
      await this.idle();
      let id = '';
      // The first answer can be swallowed while USB settles, so ask twice.
      for (let i = 0; i < 2 && !id; i++) id = await this.ask('i', /SRPICO,A\d{3}D\d\d,\d\d/, 600).catch(() => '');
      const m = /D(\d\d),/.exec(id);
      if (!m) {
        throw new Error('That port is not a logic analyzer. Pick the other Pico in the list, or load the sigrok-pico firmware onto this one.');
      }
      this.digital = Number(m[1]);
    } catch (e) {
      await this.port.close();
      throw e;
    }
  }

  async disconnect(): Promise<void> {
    await this.port.close();
  }

  async record(o: RecordOptions): Promise<Recording> {
    if (this.stream) throw new Error('A recording is already running.');
    if (o.channels < 1 || o.channels > this.digital) throw new Error(`This Pico has ${this.digital} channels, not ${o.channels}.`);
    await this.idle();
    for (let c = 0; c < this.digital; c++) {
      await this.set(`D${c < o.channels ? 1 : 0}${String(c).padStart(2, '0')}`);
    }
    for (let a = 0; a < 3; a++) await this.set(`A0${a}`);
    await this.set(`R${o.rate}`);
    await this.set(`L${o.samples ?? 1_000_000}`);

    const width = bytesPerSampleForChannels(channelWidthForProbes(o.channels)) as 1 | 2 | 4;
    // The firmware rounds the length up, so trim to what was asked for.
    let left = (o.samples ?? Infinity) * width;
    this.stream = new PicoStream(o.channels, width, (chunk) => {
      if (left <= 0) return;
      o.onSamples(chunk.length <= left ? chunk : chunk.subarray(0, left));
      left -= chunk.length;
    });
    const finished = new Promise<StreamEnd>((resolve, reject) => {
      this.finish = resolve;
      this.fail = reject;
    });
    finished.catch(() => {});
    await this.port.write(text(o.samples === null ? 'C\n' : 'F\n'));

    return {
      finished,
      stop: async () => {
        if (!this.stream) return;
        await this.port.write(text('+'));
        // It still has to send what it holds. Do not wait for ever on a hung Pico.
        await Promise.race([finished, wait(4000)]);
        if (this.stream) this.settle({ kind: 'done', bytesOk: false });
      },
    };
  }

  private receive(bytes: Uint8Array): void {
    if (!this.stream) {
      this.reply = (this.reply + String.fromCharCode(...bytes.subarray(0, 256))).slice(-256);
      return;
    }
    this.stream.feed(bytes);
    if (this.stream.end) this.settle(this.stream.end);
  }

  private settle(end: StreamEnd): void {
    const done = this.finish;
    this.stream = this.finish = this.fail = null;
    if (end.kind === 'overflow' && !this.simulated) this.silentUntil = performance.now() + 3300;
    done?.(end);
  }

  /** Stop whatever is running and forget old answers. */
  private async idle(): Promise<void> {
    await wait(Math.max(0, this.silentUntil - performance.now()));
    await this.port.write(text('+'));
    await this.port.write(text('*'));
    await wait(40);
    this.reply = '';
  }

  private async set(command: string): Promise<void> {
    await this.ask(command, /\*/, 1000).catch(() => {
      throw new Error(`The Pico did not accept the setting "${command}". Unplug it, plug it in and connect again.`);
    });
  }

  private async ask(command: string, want: RegExp, timeoutMs: number): Promise<string> {
    this.reply = '';
    await this.port.write(text(`${command}\n`));
    const until = performance.now() + timeoutMs;
    while (performance.now() < until) {
      if (want.test(this.reply)) return this.reply;
      await wait(1);
    }
    throw new Error(`no answer to ${command}`);
  }
}
