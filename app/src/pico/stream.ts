// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Decoder for the sample stream sent by the sigrok-pico firmware.
 *
 * Written from the firmware source (pico_sdk_sigrok.c, GPL-3.0-or-later). Two encodings,
 * chosen by how many digital channels are on:
 *
 *   1-4 channels   0x80 | run << 4 | value   repeat the last value `run` times (0-7),
 *                                            then one sample of `value`
 *                  0x30-0x7F                 repeat the last value (byte - 47) * 8 times
 *
 *   5-21 channels  one byte per 7 channels, bit 7 set, lowest channels first
 *                  0x30-0x4F                 repeat the last sample byte - 47 times (1-32)
 *                  0x50-0x7F                 repeat it (byte - 78) * 32 times (64-1568)
 *
 * Both end with "$<bytes sent>+". A '!' means the Pico ran out of memory because USB
 * could not keep up.
 */

export type StreamEnd =
  | { kind: 'done'; bytesOk: boolean }
  | { kind: 'overflow' }
  | { kind: 'corrupt'; byte: number };

const FLUSH_BYTES = 1 << 16;

export class PicoStream {
  end: StreamEnd | null = null;
  /** Samples decoded so far. */
  samples = 0;
  private received = 0;
  private last = 0;
  private partial = 0;
  private partialBytes = 0;
  private tail: string | null = null;
  private readonly nibble: boolean;
  private readonly slice: number;
  private readonly out: Uint8Array;
  private fill = 0;

  constructor(
    channels: number,
    /** Bytes per sample handed to `emit`: 1, 2 or 4. */
    private readonly width: 1 | 2 | 4,
    private readonly emit: (chunk: Uint8Array) => void,
  ) {
    this.nibble = channels <= 4;
    this.slice = Math.ceil(channels / 7);
    this.out = new Uint8Array(FLUSH_BYTES);
  }

  feed(bytes: Uint8Array): void {
    for (let i = 0; i < bytes.length && !this.end; i++) this.byte(bytes[i]!);
    this.flush();
  }

  private byte(b: number): void {
    if (this.tail !== null) {
      if (b === 0x2b) {
        this.end = { kind: 'done', bytesOk: Number(this.tail) === this.received };
      } else if (b >= 0x30 && b <= 0x39 && this.tail.length < 12) {
        this.tail += String.fromCharCode(b);
      } else {
        this.end = { kind: 'corrupt', byte: b };
      }
      return;
    }
    if (b >= 0x80) {
      this.received++;
      if (this.nibble) {
        const run = (b >> 4) & 7;
        if (run) this.repeat(run);
        this.last = b & 15;
        this.repeat(1);
        return;
      }
      this.partial |= (b & 0x7f) << (7 * this.partialBytes);
      if (++this.partialBytes === this.slice) {
        this.last = this.partial;
        this.partial = 0;
        this.partialBytes = 0;
        this.repeat(1);
      }
      return;
    }
    if (b >= 0x30 && this.partialBytes === 0) {
      this.received++;
      this.repeat(this.nibble ? (b - 47) * 8 : b <= 79 ? b - 47 : (b - 78) * 32);
      return;
    }
    if (b === 0x24 && this.partialBytes === 0) this.tail = '';
    else this.end = b === 0x21 ? { kind: 'overflow' } : { kind: 'corrupt', byte: b };
  }

  private repeat(n: number): void {
    this.samples += n;
    const { width, out, last } = this;
    while (n > 0) {
      const room = (out.length - this.fill) / width;
      const take = Math.min(n, room);
      const end = this.fill + take * width;
      if (width === 1) out.fill(last, this.fill, end);
      else {
        for (let o = this.fill; o < end; o += width) {
          out[o] = last;
          out[o + 1] = last >>> 8;
          if (width === 4) { out[o + 2] = last >>> 16; out[o + 3] = last >>> 24; }
        }
      }
      this.fill = end;
      n -= take;
      if (this.fill === out.length) this.flush();
    }
  }

  private flush(): void {
    if (this.fill === 0) return;
    this.emit(this.out.subarray(0, this.fill));
    this.fill = 0;
  }
}
