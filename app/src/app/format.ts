// SPDX-License-Identifier: GPL-3.0-or-later
/** Numbers as people read them on a bench. */
const TIME = [[1, 's'], [1e-3, 'ms'], [1e-6, 'µs'], [1e-9, 'ns']] as const;
const FREQ = [[1e6, 'MHz'], [1e3, 'kHz'], [1, 'Hz']] as const;

function scaled(v: number, units: readonly (readonly [number, string])[], digits: number): string {
  if (v === 0) return `0 ${units[0]![1]}`;
  // The tolerance keeps 999.9999 µs from missing the "ms" row through rounding.
  const [size, unit] = units.find(([s]) => Math.abs(v) >= s * 0.999999) ?? units[units.length - 1]!;
  return `${Number((v / size).toPrecision(digits))} ${unit}`;
}

export const time = (seconds: number, digits = 4): string => scaled(seconds, TIME, digits);
export const frequency = (hz: number, digits = 4): string => scaled(hz, FREQ, digits);
export const count = (n: number): string => n.toLocaleString('en-GB');

export function rate(perSecond: number): string {
  return perSecond >= 1e6 ? `${perSecond / 1e6} million/s` : `${perSecond / 1e3} thousand/s`;
}

/** A ruler label: every label in one ruler shares a unit and a number of decimals. */
export function rulerLabel(seconds: number, step: number): string {
  const [size, unit] = TIME.find(([s]) => step >= s * 0.999999) ?? TIME[3];
  const decimals = Math.max(0, -Math.floor(Math.log10(step / size) + 1e-9));
  const v = seconds / size;
  return `${(Math.abs(v) < 1e-9 ? 0 : v).toFixed(Math.min(decimals, 3))} ${unit}`;
}
