// SPDX-License-Identifier: GPL-3.0-or-later
import { createSampleStore, MAX_SOFTWARE_TRIGGER_PREFIX_BYTES, SoftwareTrigger } from '../data/index.js';
import type { SampleStore } from '../data/types.js';
import { getDecoder } from '../decode/index.js';
import { loadFiles, saveLwcap } from '../files/captureIO.js';
import { PicoAnalyzer, RATES, samplesInMemory, type Recording } from '../pico/analyzer.js';
import { DEMO_NAMES } from '../pico/demoSignals.js';
import { choosePort, serialAvailable, type BytePort } from '../pico/port.js';
import { SimulatedPort } from '../pico/simulatedPort.js';
import { bytesPerSampleForChannels, channelWidthForProbes } from '../types.js';
import { choices, decode, pinsOf, problemsWith, suggest, warmUp, type Attached, type DecoderSetup, type Finding, type Lane } from './decoding.js';
import { fitCanvas, LANE, paintOverview, paintRuler, paintSignals, type Palette, type Row, type Span } from './draw.js';
import { count, frequency, rate as rateText, time } from './format.js';
import { pulseAt, tally, type Pulse } from './pulse.js';
import { View } from './view.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

// ------------------------------------------------------------------ what is remembered

const CHANNELS = 21;
const MAX_FREE_RUN = 500_000_000;
const RULER = 30;
const TABLE_LIMIT = 2000;

type Kind = 'rising' | 'falling' | 'edge';
const settings = {
  seconds: 0.05 as number, // 0 = until stopped
  rate: 4e6 as number,
  shown: [0, 1, 2, 3, 4, 5, 6, 7],
  names: Array<string>(CHANNELS).fill(''),
  when: 'now' as 'now' | 'edge',
  channel: 0, kind: 'falling' as Kind, before: 10,
};
const KEY = 'benchtrace';
try {
  const old = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<typeof settings>;
  if ((RATES as readonly number[]).includes(old.rate ?? 0)) Object.assign(settings, old);
} catch { /* A damaged or blocked store only costs the remembered settings. */ }
function remember(): void { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* as above */ } }

let pico: PicoAnalyzer | null = null;
let store: SampleStore = createSampleStore(8, settings.rate);
let recorded = 0; // channels in the recording on screen
let names: string[] = settings.names;
let zero = 0;
let trigger: number | null = null;
let state: 'idle' | 'starting' | 'recording' | 'stopping' = 'idle';
let recording: Recording | null = null;
let decoders: Attached[] = [];
let nextId = 1;
let run = 0; // changes with every new recording, so late decoder results are dropped
const view = new View();
let rows: Row[] = [];
let measure: (Span & { channel: number | null }) | null = null;
let hover: { channel: number; pulse: Pulse } | null = null;

// ------------------------------------------------------------------ messages

let toastTimer = 0;
function say(message: string): void {
  $('toast').firstElementChild!.textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { $('toast').hidden = true; }, 12_000);
}
$('toast').lastElementChild!.addEventListener('click', () => { $('toast').hidden = true; });
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// ------------------------------------------------------------------ connecting

async function connect(port: BytePort, simulated: boolean): Promise<void> {
  if (state !== 'idle') return;
  await disconnect();
  const p = new PicoAnalyzer(port, simulated);
  p.onLost = () => { if (pico === p) { pico = null; renderTop(); say('The Pico was unplugged or reset. Connect it again to record.'); } };
  await p.connect();
  pico = p;
  renderTop();
}
async function disconnect(): Promise<void> {
  const old = pico;
  pico = null;
  if (old) await old.disconnect();
  renderTop();
}
async function connectReal(): Promise<void> {
  try { await connect(await choosePort(), false); }
  catch (e) { if (!(e instanceof DOMException && e.name === 'NotFoundError')) say(why(e)); }
}
/** The guided tour: a simulated Pico, a first recording and two decoders. */
async function demo(): Promise<void> {
  try {
    await connect(new SimulatedPort(), true);
    settings.shown = [0, 1, 2, 3, 4, 5, 6, 7];
    Object.assign(settings, { seconds: 0.05, rate: 4e6, when: 'now' });
    DEMO_NAMES.forEach((n, i) => { settings.names[i] ||= n; });
    renderTop();
    if (decoders.length === 0) for (const id of ['i2c', 'uart', 'spi']) attach(suggest(id, settings.names, settings.shown));
    await record();
  } catch (e) { say(why(e)); }
}
$('connect').addEventListener('click', () => void (pico ? disconnect() : connectReal()));
$('empty-connect').addEventListener('click', () => void connectReal());
$('empty-demo').addEventListener('click', () => void demo());
if (!serialAvailable()) {
  $('browser-note').textContent = 'This browser cannot talk to USB serial devices. To use a real Pico, open this page in Chrome or Edge on a computer.';
  $<HTMLButtonElement>('empty-connect').disabled = $<HTMLButtonElement>('connect').disabled = true;
}

// ------------------------------------------------------------------ recording

async function record(): Promise<void> {
  if (!pico || state !== 'idle') return;
  const { rate } = settings;
  const channels = Math.max(...settings.shown) + 1;
  const width = channelWidthForProbes(channels);
  const wanted = settings.seconds ? Math.round(settings.seconds * rate) : MAX_FREE_RUN;
  const armed = settings.when === 'edge';
  const target = createSampleStore(width, rate);
  let problem = '';

  state = 'starting';
  store = target;
  names = settings.names;
  recorded = channels;
  run++;
  zero = 0;
  trigger = measure = hover = null;
  for (const d of decoders) Object.assign(d, { lanes: [], message: '', state: 'waiting' });
  renderAll();

  // Watching for the start happens here, because the firmware has no trigger of its own.
  const before = Math.min(Math.floor((wanted * settings.before) / 100), Math.floor(MAX_SOFTWARE_TRIGGER_PREFIX_BYTES / bytesPerSampleForChannels(width)));
  const watcher = armed ? new SoftwareTrigger({
    config: { channels: width, conditions: [{ channel: settings.channel, kind: settings.kind }], preTriggerSamples: before, maxSamples: wanted, searchLimitSamples: Infinity },
    emit: (c) => target.append(c),
  }) : null;

  try {
    recording = await pico.record({
      channels, rate,
      samples: armed || !settings.seconds ? null : wanted,
      onSamples: (chunk) => {
        if (watcher) {
          watcher.feed(chunk);
          if (watcher.stats.triggerSampleIndex !== null) zero = trigger = watcher.stats.triggerSampleIndex;
          if (watcher.stats.complete) void stop();
        } else {
          const room = (wanted - target.length) * bytesPerSampleForChannels(width);
          target.append(chunk.length > room ? chunk.subarray(0, room) : chunk);
          if (target.length >= wanted && !settings.seconds) void stop();
        }
        view.length = Math.max(target.length, settings.seconds && !armed ? wanted : 0);
        view.showAll();
        dirty = true;
      },
    });
    state = 'recording';
    renderTop();
    const end = await recording.finished;
    if (end.kind === 'overflow') problem = `The Pico ran out of memory because USB could not keep up. You have the first ${time(target.length / rate)}. Use a slower rate, fewer channels or a shorter recording.`;
    else if (end.kind === 'corrupt') problem = 'Some data from the Pico was damaged on the way. The recording stops there. Try again, or use another cable or USB port.';
    else if (!end.bytesOk) problem = 'Some data from the Pico went missing, so times in this recording may be wrong. Record it again.';
    if (watcher && trigger === null && !problem) problem = `CH${settings.channel} never did that, so nothing was recorded.`;
  } catch (e) { problem = why(e); }

  recording = null;
  state = 'idle';
  view.length = target.length;
  view.showAll();
  renderAll();
  if (problem) say(problem);
  await decodeAll();
}

async function stop(): Promise<void> {
  if (state !== 'recording' || !recording) return;
  state = 'stopping';
  renderTop();
  await recording.stop().catch((e: unknown) => say(why(e)));
}
function toggleRecording(): void { if (state === 'idle') void record(); else void stop(); }
$('recipe').addEventListener('submit', (e) => { e.preventDefault(); toggleRecording(); });

// ------------------------------------------------------------------ the settings sentence

const LENGTHS = [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 5, 10, 30, 60];
const select = (id: string): HTMLSelectElement => $<HTMLSelectElement>(id);
select('length').append(...LENGTHS.map((s) => new Option(time(s), String(s))), new Option('as long as I like', '0'));
select('rate').append(...RATES.map((r) => new Option(rateText(r), String(r))));
function bind(id: string, set: (v: string) => void): void {
  select(id).addEventListener('change', (e) => { set((e.target as HTMLSelectElement).value); remember(); renderTop(); });
}
bind('length', (v) => { settings.seconds = Number(v); });
bind('rate', (v) => { settings.rate = Number(v); });
bind('when', (v) => { settings.when = v as 'now' | 'edge'; });
bind('t-channel', (v) => { settings.channel = Number(v); });
bind('t-kind', (v) => { settings.kind = v as Kind; });
bind('t-before', (v) => { settings.before = Number(v); });

function setShown(list: number[]): void {
  if (list.length === 0) return;
  settings.shown = list.sort((a, b) => a - b);
  if (!list.includes(settings.channel)) settings.channel = settings.shown[0]!;
  remember();
  renderAll();
}
$('pins-8').addEventListener('click', () => setShown([0, 1, 2, 3, 4, 5, 6, 7]));
$('pins-16').addEventListener('click', () => setShown(Array.from({ length: 16 }, (_, i) => i)));

/** "CH0-7" or "CH0-3, CH8" */
function listed(ch: readonly number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < ch.length; i++) {
    let j = i;
    while (ch[j + 1] === ch[j]! + 1) j++;
    parts.push(j > i ? `CH${ch[i]}-${ch[j]}` : `CH${ch[i]}`);
    i = j;
  }
  return parts.join(', ');
}
const named = (c: number): string => (names[c] ? `CH${c} ${names[c]}` : `CH${c}`);

function renderTop(): void {
  const busy = state !== 'idle';
  $('connect').textContent = pico ? 'Disconnect' : 'Connect a Pico';
  $<HTMLButtonElement>('connect').disabled = busy || (!pico && !serialAvailable());
  $('device').textContent = pico ? (pico.simulated ? 'Simulated Pico, made-up signals' : `Pico connected, ${pico.digital} channels`) : '';
  const button = $<HTMLButtonElement>('record');
  button.classList.toggle('on', busy);
  button.lastElementChild!.textContent = state === 'stopping' ? 'Stopping' : busy ? 'Stop' : 'Record';
  button.disabled = !pico || state === 'starting' || state === 'stopping';
  button.title = pico ? '' : 'Connect a Pico first';

  for (const s of $('recipe').querySelectorAll('select')) s.disabled = busy;
  $<HTMLButtonElement>('channels').disabled = busy;
  select('length').value = String(settings.seconds);
  select('rate').value = String(settings.rate);
  select('when').value = settings.when;
  $('trigger').hidden = settings.when === 'now';
  select('t-channel').replaceChildren(...settings.shown.map((c) => new Option(settings.names[c] ? `CH${c} ${settings.names[c]}` : `CH${c}`, String(c))));
  select('t-channel').value = String(settings.channel);
  select('t-kind').value = settings.kind;
  select('t-before').value = String(settings.before);
  $('channels').textContent = listed(settings.shown);

  const channels = Math.max(...settings.shown) + 1;
  const samples = settings.seconds * settings.rate;
  const inMemory = settings.when === 'now' && samples > 0 && samples <= samplesInMemory(channels);
  $('fit-note').textContent = state === 'recording' && settings.when === 'edge' && trigger === null ? `Waiting for CH${settings.channel}`
    : inMemory ? 'Fits in the Pico’s memory' : 'Sent live over USB: very busy signals can overflow';

  $('header-pins').replaceChildren(...([['CH0-7', 0, 8], ['CH8-15', 8, 8], ['AUX, 3.3 V max', 16, 5]] as const).map(([title, from, n]) =>
    el('fieldset', { className: 'connector' }, el('legend', {}, title), el('div', {}, ...Array.from({ length: n }, (_, i) => {
      const c = from + i;
      const on = settings.shown.includes(c);
      const b = el('button', { type: 'button', className: 'pin', title: c < 16 ? `CH${c}` : `CH${c}, marked ${c + 2} on the AUX header` }, String(c));
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', `Channel ${c}`);
      b.addEventListener('click', () => {
        setShown(on ? settings.shown.filter((x) => x !== c) : [...settings.shown, c]);
        ($('header-pins').querySelectorAll('.pin')[c] as HTMLElement).focus();
      });
      return b;
    })))));
  $<HTMLButtonElement>('save').disabled = busy || store.length === 0;
  $('empty').hidden = busy || store.length > 0 || pico !== null;
  $('overview').hidden = store.length === 0;
  $('summary').textContent = store.length ? `${time(store.length / store.samplerate)} recorded, ${count(store.length)} samples` : '';
}

// ------------------------------------------------------------------ rows and names

const palette = (): Palette => {
  const probe = getComputedStyle(document.body);
  // Canvas needs plain colours, so let the browser work out light or dark first.
  const c = (name: string): string => { swatch.style.color = `var(${name})`; return probeOf(swatch).color; };
  return { ground: probe.backgroundColor, ink: c('--ink'), soft: c('--soft'), line: c('--line'), accent: c('--accent'), decoders: ['--d1', '--d2', '--d3', '--d4', '--d5'].map(c) };
};
const swatch = el('i', { hidden: true });
document.body.append(swatch);
const probeOf = (e: HTMLElement): CSSStyleDeclaration => getComputedStyle(e);
let colours = palette();
const colourOf = (d: Attached): string => colours.decoders[(d.id - 1) % colours.decoders.length]!;

const onScreen = (): number[] => (recorded ? settings.shown.filter((c) => c < recorded) : settings.shown);

function layout(): void {
  const channels = onScreen();
  const lanes = new Map<number, { lane: Lane; colour: string }[]>(channels.map((c) => [c, []]));
  for (const d of decoders) for (const lane of d.lanes) (lanes.get(lane.channel) ?? lanes.get(channels[0]!))?.push({ lane, colour: colourOf(d) });
  const laneCount = [...lanes.values()].reduce((n, l) => n + l.length, 0);
  const free = $('scroll').clientHeight - RULER - laneCount * LANE;
  const height = Math.max(30, Math.min(64, Math.floor(free / channels.length)));
  let top = 0;
  rows = channels.map((c) => {
    const mine = lanes.get(c)!;
    const user = decoders.find((d) => Object.values(d.pins).includes(c));
    const row: Row = {
      channel: c, top, traceTop: top + mine.length * LANE, height: height + mine.length * LANE,
      colour: user ? colourOf(user) : colours.ink,
      lanes: mine.map((l, i) => ({ ...l, top: top + i * LANE })),
    };
    top += row.height;
    return row;
  });
  $('names').replaceChildren(...rows.map((r) => {
    const input = el('input', { value: names[r.channel] ?? '', placeholder: 'Name it', spellcheck: false });
    input.setAttribute('aria-label', `Name of channel ${r.channel}`);
    input.addEventListener('change', () => { names[r.channel] = input.value.trim(); remember(); renderTop(); renderDecoders(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    const tag = el('b', {}, `CH${r.channel}`);
    tag.style.color = r.colour;
    const box = el('div', { className: 'name' }, ...r.lanes.map((l) => {
      const t = el('div', { className: 'lane', title: l.lane.title }, l.lane.title);
      t.style.color = l.colour;
      return t;
    }), el('div', { className: 'who' }, tag, input));
    box.style.height = `${r.height}px`;
    return box;
  }));
  dirty = true;
}

// ------------------------------------------------------------------ painting

let dirty = true;
const plot = $<HTMLCanvasElement>('plot');
const ruler = $<HTMLCanvasElement>('ruler');
const overview = $<HTMLCanvasElement>('overview');
function frame(): void {
  requestAnimationFrame(frame);
  if (!dirty) return;
  dirty = false;
  const width = $('scroll').clientWidth - $('names').offsetWidth;
  if (width !== view.width) view.resize(width);
  const last = rows[rows.length - 1];
  const height = last ? last.top + last.height : 0;
  paintRuler(fitCanvas(ruler, width, RULER), { store, view, zero, palette: colours, height: RULER, measure });
  paintSignals(fitCanvas(plot, width, height), {
    store, view, rows, height, palette: colours, zero, trigger, measure,
    pulse: hover ? { channel: hover.channel, from: hover.pulse.start, to: hover.pulse.end } : null,
  });
  if (!overview.hidden) {
    paintOverview(fitCanvas(overview, overview.clientWidth, 40), { store, view, channels: rows.map((r) => r.channel), colours: rows.map((r) => r.colour), width: overview.clientWidth, height: 40, palette: colours });
  }
  if (state === 'recording') $('summary').textContent = `${time(store.length / store.samplerate)} so far`;
  readout();
}
function readout(): void {
  const sr = store.samplerate;
  let text = '';
  if (measure && measure.from !== measure.to) {
    const from = Math.min(measure.from, measure.to);
    const to = Math.max(measure.from, measure.to);
    text = `${time((to - from) / sr)} between marks, or ${frequency(sr / (to - from))}`;
    if (measure.channel !== null) {
      // Marks sit on edges, so include the last one.
      const t = tally(store, measure.channel, from, to + 1);
      text += `.  ${named(measure.channel)}: ${count(t.rising)} up, ${count(t.falling)} down${t.hz ? `, average ${frequency(t.hz)}` : ''}`;
    }
  } else if (hover) {
    const { level, start, end, next } = hover.pulse;
    text = `${named(hover.channel)}: ${level ? 'high' : 'low'} for ${time((end - start) / sr)}`;
    if (next !== null) {
      const share = ((level ? end - start : next - end) / (next - start)) * 100;
      text += `, repeats after ${time((next - start) / sr)} (${frequency(sr / (next - start))}, ${share.toFixed(0)}% high)`;
    }
  }
  $('readout').textContent = text || (store.length ? 'Point at a signal to measure it' : '');
}

// ------------------------------------------------------------------ pointer and keys

const rowAt = (y: number): Row | undefined => rows.find((r) => y >= r.top && y < r.top + r.height);
/** The nearest change on this channel within 8 pixels, or the point itself. */
function snap(sample: number, channel: number | null): number {
  const s = Math.max(0, Math.min(store.length, sample));
  if (channel === null) return Math.round(s);
  const reach = 8 * view.scale;
  let best = Math.round(s);
  let distance = reach;
  for (const e of store.edges(channel, Math.max(0, Math.floor(s - reach)), Math.min(store.length, Math.ceil(s + reach)))) {
    if (Math.abs(e - s) < distance) { distance = Math.abs(e - s); best = e; }
  }
  return best;
}
function drag(target: HTMLElement, begin: (e: PointerEvent) => ((e: PointerEvent) => void) | null): void {
  target.addEventListener('pointerdown', (down) => {
    if (down.button !== 0 || store.length === 0) return;
    const move = begin(down);
    if (!move) return;
    target.setPointerCapture(down.pointerId);
    const end = (): void => { target.removeEventListener('pointermove', move); };
    target.addEventListener('pointermove', move);
    target.addEventListener('lostpointercapture', end, { once: true });
  });
}
function measureFrom(e: PointerEvent, channel: number | null): (m: PointerEvent) => void {
  const start = snap(view.toSample(e.offsetX), channel);
  measure = null;
  dirty = true;
  const x = e.offsetX;
  return (m) => {
    if (Math.abs(m.offsetX - x) < 3) return;
    measure = { from: start, to: snap(view.toSample(m.offsetX), channel), channel };
    dirty = true;
  };
}
drag(ruler, (e) => measureFrom(e, null));
drag(plot, (e) => {
  if (e.shiftKey) return measureFrom(e, rowAt(e.offsetY)?.channel ?? null);
  let x = e.clientX;
  return (m) => { view.pan(x - m.clientX); x = m.clientX; dirty = true; };
});
drag(overview, (e) => {
  const go = (m: PointerEvent): void => { view.centre((m.offsetX / overview.clientWidth) * store.length); dirty = true; };
  go(e);
  return go;
});
plot.addEventListener('pointermove', (e) => {
  if (e.buttons || state !== 'idle') return;
  const row = rowAt(e.offsetY);
  const pulse = row ? pulseAt(store, row.channel, Math.floor(view.toSample(e.offsetX))) : null;
  hover = row && pulse ? { channel: row.channel, pulse } : null;
  dirty = true;
});
plot.addEventListener('pointerleave', () => { hover = null; dirty = true; });
plot.addEventListener('dblclick', () => {
  if (!hover) return;
  const w = hover.pulse.end - hover.pulse.start;
  view.show(hover.pulse.start - w * 2, hover.pulse.end + w * 2);
  dirty = true;
});
for (const c of [plot, ruler, overview]) {
  c.addEventListener('wheel', (e) => {
    if (store.length === 0) return;
    e.preventDefault();
    const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 24 : 1;
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) view.pan((e.deltaX || e.deltaY) * unit);
    else view.zoom(c === overview ? view.width / 2 : e.offsetX, Math.exp(-e.deltaY * unit * 0.0025));
    dirty = true;
  }, { passive: false });
}
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || $<HTMLDialogElement>('chooser').open) return;
  if (e.target instanceof Element && e.target.closest('input, select')) return;
  const mid = view.width / 2;
  const keys: Record<string, () => void> = {
    r: toggleRecording, f: () => view.showAll(),
    '+': () => view.zoom(mid, 1.5), '=': () => view.zoom(mid, 1.5), '-': () => view.zoom(mid, 1 / 1.5),
    ArrowLeft: () => view.pan(-mid / 4), ArrowRight: () => view.pan(mid / 4),
    Escape: () => { measure = null; },
  };
  const act = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!act) return;
  if (e.key !== 'Escape') e.preventDefault();
  act();
  dirty = true;
});

// ------------------------------------------------------------------ decoders

function attach(s: DecoderSetup, replace?: Attached): void {
  const a: Attached = { ...s, id: replace?.id ?? nextId++, name: getDecoder(s.decoder).name, state: 'waiting', message: '', lanes: [] };
  decoders = replace ? decoders.map((d) => (d === replace ? a : d)) : [...decoders, a];
  renderAll();
  if (state === 'idle') void runDecoder(a);
}
async function runDecoder(a: Attached): Promise<void> {
  if (store.length === 0) return;
  const mine = run;
  const current = (): boolean => run === mine && decoders.includes(a);
  const job = decode(a, store, current);
  renderDecoders();
  await job;
  if (current()) { layout(); renderDecoders(); renderValues(); }
}
async function decodeAll(): Promise<void> { for (const d of decoders) await runDecoder(d); }

function renderDecoders(): void {
  $('decoder-list').replaceChildren(...(decoders.length ? decoders.map((d) => {
    const info = getDecoder(d.decoder);
    const wiring = pinsOf(info).flatMap((p, i) => (d.pins[i] === undefined ? [] : [`${p.name} on CH${d.pins[i]}`])).join(', ');
    const note = d.state === 'working' ? 'Decoding' : d.message;
    const edit = el('button', { className: 'quiet' }, 'Edit');
    edit.addEventListener('click', () => choose(d));
    const remove = el('button', { className: 'quiet' }, 'Remove');
    remove.addEventListener('click', () => { decoders = decoders.filter((x) => x !== d); renderAll(); });
    const li = el('li', {}, el('div', {}, d.name, el('small', {}, wiring), ...(note ? [el('small', { className: d.state === 'failed' ? 'bad' : '' }, note)] : [])), edit, remove);
    li.style.setProperty('--c', colourOf(d));
    return li;
  }) : [el('li', { className: 'none' }, 'Add one to turn signals into readable values: I2C, serial, SPI and more.')]));
}

interface ValueRow { f: Finding; d: Attached; lane: Lane }
function values(): ValueRow[] {
  const q = $<HTMLInputElement>('filter').value.trim().toLowerCase();
  return decoders.flatMap((d) => d.lanes.flatMap((lane) => lane.findings.map((f) => ({ f, d, lane }))))
    .filter((v) => !q || `${v.d.name} ${v.lane.title} ${v.f.texts[0]}`.toLowerCase().includes(q))
    .sort((a, b) => a.f.start - b.f.start);
}
const stamp = (sample: number): number => (sample - zero) / store.samplerate;
function renderValues(): void {
  const all = values();
  $('rows').replaceChildren(...all.slice(0, TABLE_LIMIT).map(({ f, d, lane }) => {
    const who = el('td', {}, `${d.name}: ${lane.title}`);
    who.style.color = colourOf(d);
    const tr = el('tr', { tabIndex: 0 }, el('td', {}, time(stamp(f.start), 6)), who, el('td', {}, f.texts[0] ?? ''));
    const go = (): void => {
      const w = Math.max(f.end - f.start, 1);
      view.show(f.start - w * 4, f.end + w * 4);
      measure = null;
      dirty = true;
    };
    tr.addEventListener('click', go);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    return tr;
  }));
  $('value-count').textContent = all.length > TABLE_LIMIT ? `First ${count(TABLE_LIMIT)} of ${count(all.length)}` : all.length ? count(all.length) : '';
  $<HTMLButtonElement>('csv').disabled = all.length === 0;
}
$('filter').addEventListener('input', renderValues);

// ------------------------------------------------------------------ choosing a decoder

const chooser = $<HTMLDialogElement>('chooser');
let draft: DecoderSetup | null = null;
let editing: Attached | undefined;
function choose(a?: Attached): void {
  editing = a;
  draft = a ? { decoder: a.decoder, pins: { ...a.pins }, options: { ...a.options } } : suggest('i2c', names, onScreen());
  $<HTMLInputElement>('search').value = '';
  renderChoices();
  renderSetup();
  chooser.showModal();
}
$('add').addEventListener('click', () => choose());
$('search').addEventListener('input', renderChoices);
$('search').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('choices').querySelector('button')?.click(); } });
function renderChoices(): void {
  const q = $<HTMLInputElement>('search').value.trim().toLowerCase();
  const hits = choices.filter((c) => `${c.name} ${c.longname} ${c.desc} ${c.id}`.toLowerCase().includes(q));
  $('choices').replaceChildren(...(hits.length ? hits.map((c) => {
    const b = el('button', { type: 'button' }, c.name, el('small', {}, c.longname));
    b.setAttribute('aria-current', String(draft?.decoder === c.id));
    b.addEventListener('click', () => {
      draft = suggest(c.id, names, onScreen());
      for (const x of $('choices').querySelectorAll('button')) x.setAttribute('aria-current', String(x === b));
      renderSetup();
    });
    return el('li', {}, b);
  }) : [el('li', {}, 'No protocol matches.')]));
}
function renderSetup(): void {
  const d = draft!;
  const info = getDecoder(d.decoder);
  const problem = el('p', { className: 'bad' });
  const ok = el('button', { type: 'button', className: 'main' }, editing ? 'Save changes' : 'Add decoder');
  const cancel = el('button', { type: 'button' }, 'Cancel');
  cancel.addEventListener('click', () => chooser.close());
  const check = (): void => {
    const p = problemsWith(d, Math.max(...onScreen()) + 1);
    problem.textContent = p.join(' ');
    ok.disabled = p.length > 0;
  };
  ok.addEventListener('click', () => { chooser.close(); attach(d, editing); });
  const pins = pinsOf(info).map((p, i) => {
    const needed = i < info.channels.length;
    const s = el('select');
    s.append(new Option(needed ? 'Choose a channel' : 'Not connected', ''), ...onScreen().map((c) => new Option(named(c), String(c))));
    s.value = d.pins[i] === undefined ? '' : String(d.pins[i]);
    s.addEventListener('change', () => { if (s.value) d.pins[i] = Number(s.value); else delete d.pins[i]; check(); });
    return el('label', { title: p.desc }, p.name, s);
  });
  const options = info.options.map((o) => {
    const now = String(d.options[o.id] ?? '');
    let input: HTMLSelectElement | HTMLInputElement;
    if (o.values.length) { input = el('select'); input.append(...o.values.map((v) => new Option(String(v), String(v)))); }
    else input = el('input', { type: o.type === 'str' ? 'text' : 'number', ...(o.type === 'float' ? { step: 'any' } : {}) });
    input.value = now;
    input.addEventListener('change', () => { d.options[o.id] = o.type === 'str' ? input.value : Number(input.value); check(); });
    return el('label', {}, o.desc, input);
  });
  $('setup').replaceChildren(el('h2', {}, info.longname), el('p', {}, info.desc), ...pins,
    ...(options.length > 3 ? [...options.slice(0, 1), el('details', {}, el('summary', {}, 'More settings'), ...options.slice(1))] : options),
    problem, el('div', { className: 'row' }, cancel, ok));
  check();
}

// ------------------------------------------------------------------ files

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const fileStamp = (): string => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
$('save').addEventListener('click', () => download(saveLwcap(store, Array.from({ length: store.channelCount }, (_, i) => names[i] ?? '')), `recording-${fileStamp()}.lwcap`));
$('csv').addEventListener('click', () => {
  // A leading = + - or @ would make a spreadsheet run captured data as a formula.
  const cell = (s: string): string => `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  const lines = values().map(({ f, d, lane }) => [String(stamp(f.start)), String((f.end - f.start) / store.samplerate), cell(d.name), cell(lane.title), cell(f.texts[0] ?? '')].join(','));
  download(new Blob([['start (s),length (s),decoder,row,value', ...lines].join('\r\n')], { type: 'text/csv' }), `decoded-${fileStamp()}.csv`);
});
async function openFiles(files: File[]): Promise<void> {
  if (state !== 'idle' || files.length === 0) return;
  try {
    const c = await loadFiles(files);
    run++;
    store = c.store;
    recorded = Math.min(CHANNELS, store.channelCount);
    names = Array.from({ length: CHANNELS }, (_, i) => c.channelNames[i] ?? '');
    settings.shown = Array.from({ length: recorded }, (_, i) => i);
    if (store.channelCount > CHANNELS) say(`This file has ${store.channelCount} channels. Only the first ${CHANNELS} are shown.`);
    zero = 0;
    trigger = measure = hover = null;
    view.length = store.length;
    view.showAll();
    renderAll();
    await decodeAll();
  } catch (e) { say(`Could not open that file: ${why(e)}`); }
}
$('open').addEventListener('click', () => $<HTMLInputElement>('file').click());
$('file').addEventListener('change', (e) => { const f = e.target as HTMLInputElement; void openFiles([...(f.files ?? [])]).then(() => { f.value = ''; }); });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => { e.preventDefault(); void openFiles([...(e.dataTransfer?.files ?? [])]); });

// ------------------------------------------------------------------ start

function renderAll(): void { renderTop(); layout(); renderDecoders(); renderValues(); }
new ResizeObserver(() => layout()).observe($('scroll'));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { colours = palette(); renderAll(); });
window.addEventListener('beforeunload', () => { void pico?.disconnect(); });
renderAll();
frame();
warmUp().catch((e: unknown) => say(`The protocol decoders did not load: ${why(e)}`));
