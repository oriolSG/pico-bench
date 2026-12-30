// SPDX-License-Identifier: GPL-3.0-or-later
/** Which part of the recording is on screen. All positions are samples or CSS pixels. */
export class View {
  start = 0;
  /** Samples per CSS pixel. */
  scale = 1;
  width = 1;
  length = 0;

  toX(sample: number): number { return (sample - this.start) / this.scale; }
  toSample(x: number): number { return this.start + x * this.scale; }
  get end(): number { return this.start + this.width * this.scale; }

  resize(width: number): void {
    const wasWhole = this.isWhole;
    this.width = Math.max(1, width);
    if (wasWhole) this.showAll(); else this.clamp();
  }

  get isWhole(): boolean { return this.scale >= this.widest * 0.999; }
  private get widest(): number { return Math.max(1, this.length) / this.width; }

  showAll(): void { this.show(0, Math.max(1, this.length)); }

  show(from: number, to: number): void {
    this.scale = Math.max(1e-9, (to - from) / this.width);
    this.start = from;
    this.clamp();
  }

  /** factor > 1 zooms in; the sample under x stays where it is. */
  zoom(x: number, factor: number): void {
    const anchor = this.toSample(x);
    this.scale /= factor;
    this.clampScale();
    this.start = anchor - x * this.scale;
    this.clamp();
  }

  pan(pixels: number): void { this.start += pixels * this.scale; this.clamp(); }

  centre(sample: number): void { this.start = sample - (this.width * this.scale) / 2; this.clamp(); }

  private clampScale(): void {
    // At most 60 px for one sample, at least the whole recording.
    this.scale = Math.min(this.widest, Math.max(1 / 60, this.scale));
  }

  private clamp(): void {
    this.clampScale();
    this.start = Math.max(0, Math.min(this.start, this.length - this.width * this.scale));
  }
}

/** Round step for ruler marks at least `minPixels` apart: 1, 2 or 5 times a power of ten. */
export function rulerStep(secondsPerPixel: number, minPixels: number): number {
  const least = secondsPerPixel * minPixels;
  const power = 10 ** Math.floor(Math.log10(least));
  for (const m of [1, 2, 5]) if (m * power >= least * 0.999999) return m * power;
  return 10 * power;
}
