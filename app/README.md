# Benchtrace

A logic analyzer in a browser page, for a Raspberry Pi Pico. Record up to 21 digital
channels, zoom in, measure, and read I2C, serial, SPI and over 100 other protocols as text.

Free software: GPL, version 3 or later. It is a fork of
[logicweb](https://github.com/tralamazza/logicweb); see [NOTICE.md](NOTICE.md).

## Use it

1. Put the [sigrok-pico](https://github.com/pico-coder/sigrok-pico) firmware on the analyzer
   Pico: hold BOOTSEL while plugging it in, then copy the `.uf2` file onto the drive that
   appears. Use `pico_baseline.uf2` for a Pico and `pico2_baseline.uf2` for a Pico 2.
2. Download `benchtrace-app.zip` from
   [Releases](https://github.com/oriolSG/pico-bench/releases), unzip it and open `index.html` in Chrome or Edge on a computer. Firefox and Safari can open saved
   recordings but cannot talk to the Pico.
3. Click **Connect a Pico**, choose it in the browser's list, then click **Record**.

No Pico at hand? **Use a simulated Pico** plays made-up signals through the same code.

## Limits

- Digital signals only.
- The Pico holds about 200,000 samples of 8 channels. Longer or triggered recordings are sent
  live over USB, and busy signals can overflow it. You then keep everything up to that point.
- Channels are always recorded from CH0 up to the highest one you pick.
- Pico inputs take 3.3 V at most, unless your board protects them.
- The trigger point is not stored in saved recordings.

## Work on it

Needs Node 22 or newer, Python 3, and a copy of
[libsigrokdecode](https://sigrok.org/wiki/Libsigrokdecode).

    npm install
    npm run vendor -- <path to libsigrokdecode/decoders>
    npm run dev      # http://127.0.0.1:5173
    npm test
    npm run dist -- <path to libsigrokdecode/decoders>   # one self-contained dist/index.html

- `src/pico`: the Pico's serial protocol, its driver and the simulated Pico
- `src/app`: the interface
- `src/data`, `src/decode`, `src/files`: storage, decoders and file formats, from logicweb
