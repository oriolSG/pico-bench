// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the simulated Pico is "wired" to: a small sensor board with an I2C sensor, a
 * serial console, an SPI flash chip and a few loose signals. One pattern, repeated.
 */
export const DEMO_NAMES = [
  'SDA', 'SCL', 'Serial TX', 'Fan PWM', 'Flash CS', 'Flash CLK', 'Flash MOSI', 'Flash MISO',
  'Motor A', 'Motor B', 'Button', 'Data ready', 'Glitch', '1 kHz', 'Reset', '',
];
export const DEMO_TEXT = 'Hello from the bench\r\n';
export const DEMO_PERIOD = 0.01;

interface Change { t: number; bit: number; level: 0 | 1 }

function build(): { times: Float64Array; masks: Uint32Array } {
  const idle = [1, 1, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
  const changes: Change[] = [];
  const at = (t: number, bit: number, level: number): void => { changes.push({ t, bit, level: level ? 1 : 0 }); };

  // I2C, 100 kHz: point at register 0xF7 of device 0x76, then read three bytes back.
  let t = 0.4e-3;
  const q = 2.5e-6;
  const start = (): void => { at(t, 0, 1); at(t + q, 1, 1); at(t + 2 * q, 0, 0); at(t + 3 * q, 1, 0); t += 4 * q; };
  const byte = (v: number, ack: 0 | 1): void => {
    for (let i = 7; i >= -1; i--) {
      at(t, 0, i >= 0 ? (v >> i) & 1 : ack ^ 1);
      at(t + q, 1, 1); at(t + 3 * q, 1, 0); t += 4 * q;
    }
    t += 4 * q;
  };
  start(); byte(0x76 << 1, 1); byte(0xf7, 1);
  start(); byte((0x76 << 1) | 1, 1); byte(0x52, 1); byte(0x3a, 1); byte(0xc0, 0);
  at(t, 0, 0); at(t + q, 1, 1); at(t + 2 * q, 0, 1);

  // Serial, 115200 baud, 8N1.
  t = 3e-3;
  for (const c of DEMO_TEXT) {
    const bits = [0, ...Array.from({ length: 8 }, (_, i) => (c.charCodeAt(0) >> i) & 1), 1];
    for (const b of bits) { at(t, 2, b); t += 1 / 115200; }
  }

  // SPI mode 0, 500 kHz: the "read JEDEC ID" command and its three-byte answer.
  t = 7e-3;
  at(t, 4, 0); t += 4e-6;
  for (const [mosi, miso] of [[0x9f, 0xff], [0, 0xef], [0, 0x40], [0, 0x18]] as const) {
    for (let i = 7; i >= 0; i--) {
      at(t, 6, (mosi >> i) & 1); at(t, 7, (miso >> i) & 1);
      at(t + 1e-6, 5, 1); at(t + 2e-6, 5, 0); t += 2e-6;
    }
    t += 2e-6;
  }
  at(t + 2e-6, 6, 0); at(t + 2e-6, 7, 1); at(t + 4e-6, 4, 1);

  for (let i = 0; i < 100; i++) { at(i * 1e-4, 3, 1); at(i * 1e-4 + 3.5e-5, 3, 0); }
  for (let i = 0; i < 10; i++) {
    at(i * 1e-3, 8, 1); at(i * 1e-3 + 0.5e-3, 8, 0);
    at(i * 1e-3 + 0.25e-3, 9, 1); at(i * 1e-3 + 0.75e-3, 9, 0);
    at(i * 1e-3, 13, 1); at(i * 1e-3 + 0.5e-3, 13, 0);
  }
  at(5.2e-3, 10, 0); at(8.9e-3, 10, 1);
  at(0.2e-3, 11, 1); at(2.0e-3, 11, 0);
  at(6.1234e-3, 12, 0); at(6.1239e-3, 12, 1);

  changes.sort((a, b) => a.t - b.t);
  let mask = idle.reduce((m, l, i) => m | (l << i), 0);
  const times = [0];
  const masks = [mask];
  for (const c of changes) {
    mask = c.level ? mask | (1 << c.bit) : mask & ~(1 << c.bit);
    times.push(c.t);
    masks.push(mask);
  }
  return { times: Float64Array.from(times), masks: Uint32Array.from(masks) };
}

const demo = build();

/** Fill `out` with samples starting at sample number `first`. */
export function sampleDemo(out: Uint32Array, first: number, rate: number, channels: number): void {
  const keep = 2 ** channels - 1;
  // Whole samples per period, so that no rounding builds up between periods.
  const period = Math.round(rate * DEMO_PERIOD);
  const at = Array.from(demo.times, (t) => Math.min(period, Math.round(t * rate)));
  at.push(period);
  let k = 0;
  let base = Math.floor(first / period) * period;
  for (let i = 0; i < out.length;) {
    const end = Math.min(out.length, base + at[k + 1]! - first);
    if (end > i) { out.fill((demo.masks[k]! & keep) >>> 0, i, end); i = end; }
    if (++k === demo.masks.length) { k = 0; base += period; }
  }
}
