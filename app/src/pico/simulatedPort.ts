// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A pretend Pico. It answers the same commands and sends the same bytes as the firmware,
 * so trying the app without a board runs the same code as using one.
 */
import { sampleDemo } from './demoSignals.js';
import { encodeHalf } from './firmwareEncoder.js';
import type { BytePort } from './port.js';

export class SimulatedPort implements BytePort {
  onData: (bytes: Uint8Array) => void = () => {};
  onLost: (why: string) => void = () => {};
  private line = '';
  private mask = 0;
  private rate = 5000;
  private limit = 0;
  private run = 0;
  private plus = false;
  private running = false;

  /** `realTime: false` sends as fast as it can, for tests. */
  constructor(private readonly realTime = true) {}

  async open(): Promise<void> {}
  async close(): Promise<void> { this.run++; }

  async write(bytes: Uint8Array): Promise<void> {
    for (const b of bytes) this.char(String.fromCharCode(b));
  }

  private char(c: string): void {
    if (c === '+') { this.plus = this.running; return; }
    if (this.running) return;
    if (c === '*') { this.line = ''; this.mask = 0; return; }
    if (c !== '\n' && c !== '\r') { this.line += c; return; }
    const cmd = this.line;
    this.line = '';
    const n = Number(cmd.slice(1));
    switch (cmd[0]) {
      case 'i': this.say('SRPICO,A031D21,02'); break;
      case 'R': if (n >= 5000 && n <= 120_000_016) { this.rate = n; this.say('*'); } break;
      case 'L': this.limit = Math.max(16, Math.ceil(n / 4) * 4); this.say('*'); break;
      case 'D': {
        const bit = 1 << Number(cmd.slice(2));
        this.mask = cmd[1] === '1' ? this.mask | bit : this.mask & ~bit;
        this.say('*');
        break;
      }
      case 'A': this.say('*'); break;
      case 'F': void this.send(this.limit); break;
      case 'C': void this.send(Infinity); break;
    }
  }

  private say(s: string): void {
    setTimeout(() => this.onData(new TextEncoder().encode(s)), 0);
  }

  private async send(total: number): Promise<void> {
    const run = ++this.run;
    this.running = true;
    this.plus = false;
    const channels = 32 - Math.clz32(this.mask);
    // About 30 half buffers a second; a multiple of 8 because the 4-channel mode packs 8.
    const half = Math.max(16, Math.min(1 << 20, Math.ceil(this.rate / 30 / 8) * 8));
    const began = performance.now();
    let sent = 0;
    let bytes = 0;
    while (sent < total && !this.plus) {
      const s = new Uint32Array(Math.min(half, total - sent));
      sampleDemo(s, sent, this.rate, channels);
      const out = encodeHalf(s, channels);
      sent += s.length;
      const due = this.realTime ? began + (sent / this.rate) * 1000 - performance.now() : 0;
      await new Promise((r) => setTimeout(r, Math.max(0, due)));
      if (run !== this.run) { this.running = false; return; }
      bytes += out.length;
      this.onData(out);
    }
    this.running = false;
    this.say(`$${bytes}+`);
  }
}
