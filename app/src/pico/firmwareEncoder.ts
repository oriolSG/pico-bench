// SPDX-License-Identifier: GPL-3.0-or-later
// Follows send_slices_D4 and send_slices_1B/2B/4B in sigrok-pico's pico_sdk_sigrok.c,
// Copyright (C) Shawn Walker, GPL-3.0-or-later.
/**
 * The sending half of the protocol, for the simulated Pico and for tests. It keeps the
 * firmware's quirks: every half buffer restarts the encoding, and the 4-channel mode
 * sends its first eight samples one by one.
 */
export function encodeHalf(samples: Uint32Array, channels: number): Uint8Array {
  return channels <= 4 ? encodeNibbles(samples) : encodeSlices(samples, Math.ceil(channels / 7));
}

function encodeNibbles(s: Uint32Array): Uint8Array {
  const out: number[] = [];
  let last = 0;
  let i = 0;
  for (; i < Math.min(8, s.length); i++) out.push(0x80 | (last = s[i]! & 15));
  let run = 0;
  for (; i < s.length; i++) {
    if ((i & 7) === 0) while (run >= 640) { out.push(127); run -= 640; }
    const v = s[i]! & 15;
    if (v === last) { run++; continue; }
    if (run > 7) out.push((run >> 3) + 47);
    out.push(0x80 | ((run & 7) << 4) | v);
    run = 0;
    last = v;
  }
  while (run >= 640) { out.push(127); run -= 640; }
  if (run > 7) { out.push((run >> 3) + 47); run &= 7; }
  // One byte carries both a run and a sample, so a tail of n is a run of n - 1 plus one.
  if (run) out.push(0x80 | ((run - 1) << 4) | last);
  return Uint8Array.from(out);
}

function encodeSlices(s: Uint32Array, bytes: number): Uint8Array {
  const out: number[] = [];
  let last = -1;
  let run = 0;
  const flushRun = (): void => {
    while (run >= 1568) { out.push(127); run -= 1568; }
    if (run > 32) { out.push((run >> 5) + 78); run &= 31; }
    if (run) out.push(47 + run);
    run = 0;
  };
  for (let i = 0; i < s.length; i++) {
    const v = s[i]!;
    if (i > 0 && v === last) { run++; continue; }
    flushRun();
    for (let b = 0; b < bytes; b++) out.push(0x80 | ((v >>> (7 * b)) & 0x7f));
    last = v;
  }
  flushRun();
  return Uint8Array.from(out);
}
