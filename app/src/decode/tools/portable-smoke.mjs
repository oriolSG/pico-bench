// SPDX-License-Identifier: GPL-3.0-or-later
/** Known-answer smoke test for protocol decoding from dist/index.html over file://. */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const CHROMIUM = process.env.CHROMIUM || (process.platform === 'win32'
  ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : '/usr/bin/chromium');
const PORT = 30000 + Math.floor(Math.random() * 20000);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'benchtrace-portable-'));
const urlOption = process.argv.find(arg => arg.startsWith('--url='));
const pageURL = urlOption?.slice('--url='.length) ||
  pathToFileURL(path.join(ROOT, 'dist/index.html')).href;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(fn, timeout, label) {
  const start = Date.now();
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
    } catch { /* target is still starting */ }
    if (Date.now() - start > timeout) throw new Error(`timeout waiting for ${label}`);
    await sleep(100);
  }
}

if (!fs.existsSync(CHROMIUM)) throw new Error(`Chromium not found: ${CHROMIUM}`);

const browser = spawn(CHROMIUM, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-extensions',
  '--disable-background-networking', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
let browserLog = '';
browser.stderr.on('data', chunk => { browserLog += chunk; });

let cdp;
let ws;

try {
  const target = await waitFor(async () => {
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    return targets.find(item => item.type === 'page');
  }, 20000, 'Chromium CDP target');

  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('CDP WebSocket connection failed'));
  });
  let sequence = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    const resolve = pending.get(message.id);
    if (resolve) { pending.delete(message.id); resolve(message); }
  };
  cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP ${method} timed out`));
    }, 30000);
    pending.set(id, message => {
      clearTimeout(timer);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });

  const requests = [];
  await cdp('Network.enable');
  await cdp('Runtime.enable');
  await cdp('Log.enable');
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Network.requestWillBeSent') {
      requests.push(message.params.request.url);
    }
    if (message.method === 'Runtime.exceptionThrown') {
      console.error('page exception:', message.params.exceptionDetails.text);
    }
    if (message.method === 'Log.entryAdded') {
      console.error('browser log:', message.params.entry.text);
    }
  });
  await cdp('Page.navigate', { url: pageURL });

  const evaluate = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  // Drive the page as a person would: record from the simulated Pico and read the table.
  await waitFor(() => evaluate(`!!document.querySelector('#rows') && document.querySelector('#record').textContent.includes('Record')`), 20000, 'the page');
  await evaluate(`document.querySelector('#empty-demo').click()`);
  const table = await waitFor(async () => {
    const text = await evaluate(`document.querySelector('#rows').innerText`);
    return ['Address write: 76', 'FF EF 40 18'].every((want) => text.includes(want)) && text;
  }, 60000, 'decoded I2C and SPI values');
  const serial = table.split('\n').filter((l) => l.includes('UART: TX data')).map((l) => l.split('\t')[2]).join('');
  if (!serial.replace(/\s/g, '').includes('Hellofromthebench')) throw new Error(`serial text wrong: ${serial.slice(0, 80)}`);
  const realPico = await evaluate(`'serial' in navigator && !document.querySelector('#empty-connect').disabled`);

  if (pageURL.startsWith('file:')) {
    const external = requests.filter(url =>
      url !== pageURL && !url.startsWith('blob:') && !url.startsWith('data:'));
    if (external.length) throw new Error(`unexpected external requests: ${external.join(', ')}`);
  }
  console.log(JSON.stringify({ ok: true, decoded: ['i2c', 'uart', 'spi'], canConnectToPico: realPico, requests: requests.length }));
  ws.close();
} catch (error) {
  if (cdp) {
    try {
      const state = await cdp('Runtime.evaluate', {
        expression: `document.body.innerText.slice(0, 800)`,
        returnByValue: true,
      });
      console.error('page state:', state.result.value);
    } catch { /* CDP may already be gone */ }
  }
  try {
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    console.error('targets:', targets.map(item => ({ type: item.type, url: item.url })));
  } catch { /* browser may already be gone */ }
  if (browserLog) console.error('Chromium stderr:', browserLog.slice(-4000));
  throw error;
} finally {
  browser.kill();
  console.error(`temporary Chromium profile: ${profile}`);
}
