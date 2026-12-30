// SPDX-License-Identifier: GPL-3.0-or-later
/** A two-way byte pipe. The real Pico and the simulated one both sit behind it. */
export interface BytePort {
  open(): Promise<void>;
  write(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
  onData: (bytes: Uint8Array) => void;
  onLost: (why: string) => void;
}

// Web Serial is not in TypeScript's DOM library yet. Only what is used here.
interface WebSerialPort {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(o: { baudRate: number; bufferSize?: number }): Promise<void>;
  close(): Promise<void>;
  setSignals(s: { dataTerminalReady?: boolean }): Promise<void>;
}
interface WebSerial {
  requestPort(o: { filters: { usbVendorId: number }[] }): Promise<WebSerialPort>;
}

const RASPBERRY_PI_VENDOR = 0x2e8a;

function serial(): WebSerial | undefined {
  return (navigator as Navigator & { serial?: WebSerial }).serial;
}

export const serialAvailable = (): boolean => serial() !== undefined;

/** Ask which port to use. Browsers only allow this straight after a click. */
export async function choosePort(): Promise<BytePort> {
  const s = serial();
  if (!s) throw new Error('This browser cannot talk to USB serial devices. Use Chrome or Edge on a computer.');
  return new UsbPort(await s.requestPort({ filters: [{ usbVendorId: RASPBERRY_PI_VENDOR }] }));
}

class UsbPort implements BytePort {
  onData: (bytes: Uint8Array) => void = () => {};
  onLost: (why: string) => void = () => {};
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private pump: Promise<void> = Promise.resolve();
  private closing = false;

  constructor(private readonly port: WebSerialPort) {}

  async open(): Promise<void> {
    // The speed is ignored over USB. The large buffer covers pauses in this page.
    await this.port.open({ baudRate: 115200, bufferSize: 1 << 20 });
    // The firmware waits for this line before it sends anything.
    await this.port.setSignals({ dataTerminalReady: true });
    this.pump = this.read();
  }

  private async read(): Promise<void> {
    while (this.port.readable && !this.closing) {
      this.reader = this.port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await this.reader.read();
          if (done) return;
          if (value) this.onData(value);
        }
      } catch (e) {
        // A non-fatal error leaves `readable` usable, but bytes are gone either way.
        if (!this.closing) this.onLost(e instanceof Error ? e.message : String(e));
        return;
      } finally {
        this.reader.releaseLock();
        this.reader = null;
      }
    }
  }

  async write(bytes: Uint8Array): Promise<void> {
    if (!this.port.writable) throw new Error('The Pico is not connected.');
    const w = this.port.writable.getWriter();
    try { await w.write(bytes); } finally { w.releaseLock(); }
  }

  async close(): Promise<void> {
    this.closing = true;
    await this.reader?.cancel().catch(() => {});
    await this.pump;
    await this.port.close().catch(() => {});
  }
}
