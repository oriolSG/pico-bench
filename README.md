# Pico bench, rev B

One USB-C cable, two Raspberry Pi Picos: a debug probe and a 16-channel logic analyzer. 100 x 100 mm, 4 layers. **Passes KiCad's checks. Not built, and not reviewed by a second person.**

![The board from above, with sockets for two Picos](board-top.png)

**Open source hardware**, designed in the EU. Hardware: CERN-OHL-S-2.0. Software: GPL-3.0-or-later. Documentation: CC-BY-SA-4.0. Details in [LICENSES](LICENSES/README.md); [OSHWA certification](OSHWA.md) is still to come.

- **Order together:** https://stt.bcn.fyi/pico-bench/ shows the test batch and the group order. Reserving costs nothing.
- **Support it:** [buy me a coffee](https://buymeacoffee.com/aureo828). Coffees go towards the first five test boards. They are donations and don't reserve a board.
- **Make your own:** everything needed is here. Read "Before ordering" first.
- **Try the app now:** download `benchtrace-app.zip` from [Releases](https://github.com/oriolSG/pico-bench/releases), unzip it and open `index.html` in Chrome or Edge. It has a simulated Pico.

## How one cable works
USB-C goes into a CH334R hub. Each Pico plugs into two 8.5 mm sockets, and three P75 pogo pins press on the test points underneath it: TP1 = GND, TP2 = D-, TP3 = D+. To swap a Pico, pull it out and push another in.

## Fitting the pogo pins (do this before the sockets and J1)
The pin height matters; everything else is ordinary soldering.
1. Lay a **spare 1.6 mm board** on a flat table and rest this board on it, component side up, with the pogo holes just past the spare's edge.
2. Drop a P75 probe, tip up, into TP1, TP2 and TP3 of each Pico position. Its lower end must touch the table.
3. Keep the board level and the probes upright, and solder them from the top. Use little solder and keep it off the moving tip.
4. Check: **each tip stands 12.8 mm above the board**, give or take 0.3 mm.
5. Fit the sockets. Push the Pico fully down; it should compress the probes by about 1.8 mm.

| Height budget | mm |
|---|---|
| Probe, free length (Adafruit 2430) | 16.0 |
| minus this board and the spare below it | 3.2 |
| Tip above the board | 12.8 |
| Socket 8.50 (Harwin drawing) + header plastic 2.54 | 11.04 |
| Compression, of 3.0 available | 1.76 (about 1.1 to 2.5 with tolerances) |

Only use 8.5 mm sockets and header pins with the usual 2.54 mm plastic. The probe tails stick out about 1.6 mm below the board, and the socket tails about 1.4 mm, so fit standoffs of 5 mm or more.

A Pico without header pins can still be soldered flat instead: leave out the sockets and probes, and fill the TP1-TP3 holes from below.

If a Pico has power but does not appear on USB, press it down first, then clean TP2 and TP3. Its own micro-USB port still works when the USB-C cable is unplugged.

## Firmware
Load over USB-C: hold BOOTSEL, press that Pico's RESET.
- Probe: Raspberry Pi `debugprobe` (the "on Pico" build). GP1 reset, GP2 SWCLK, GP3 SWDIO, GP4 TX, GP5 RX. Some releases ship with reset disabled.
- Analyzer: gusmanb LogicAnalyzer (fit the TRIG jumper) or sigrok-pico. CH0-15 = GP2-GP17.
- Benchtrace, the analyzer app in `app/`, needs sigrok-pico: `pico_baseline.uf2` on a Pico or
  `pico2_baseline.uf2` on a Pico 2. Then open the app's `index.html`
  in Chrome or Edge. It is in Releases, or build it as [app/README.md](app/README.md) says.

## Ports
| Port | Use |
|---|---|
| SWD, UART | 3-pin JST-SH, Raspberry Pi style (SC/GND/SD, TX/GND/RX) |
| CORTEX | 10-pin 1.27 mm Arm debug |
| TARGET | 5V, 3V3, GND, CLK, DIO, RST, TX, RX. TX is the probe's output |
| CH0-7, CH8-15 | Analyzer inputs, 5 V maximum, a GND pin beside each |
| AUX | GP18-22 and A0-A2, **3.3 V maximum**, unbuffered |

## Jumpers: what each one disconnects
| Jumper | Fitted | Removed |
|---|---|---|
| PROBE PWR / LA PWR | That Pico is powered | That Pico is off |
| LINK (5) | Probe line reaches the target ports | That line is cut |
| SNIFF (4) | CH0-3 watch CLK, DIO, TX, RX | CH0-3 are free inputs |
| 3V3 / 5V TO TARGET | Board powers the target | Target uses its own supply |
| TRIG | GP0-GP1 joined | Open |

**Never fit 3V3 or 5V TO TARGET when the target has its own power.** Do not connect USB-C and a Pico's micro-USB at the same time: they share the same data lines.

## Before ordering
Order at least two boards: the spare sets the pogo height. Keep the thickness at 1.6 mm.
1. Print the board 1:1 and check that the three pogo holes land on TP1-TP3 of your Picos. Test-point positions come from KiCad's Pico and Pico W footprints; Pico 2 uses the same signal names, but its positions were not checked separately.
2. Check the JST pin order against your cable. No numbered pinout was found in Raspberry Pi's web page.
3. Order a standard CH334R with the 12 MHz crystal. C6 and C7 stay empty; WCH's circuit shows no load capacitors.
4. The USB pair is 0.3 mm wide with about a 0.3 mm gap, estimated near 90 ohm for a 0.21 mm outer layer. Confirm with the factory's calculator. It is only about 13 mm long.
5. The fuse holds 0.75 A for everything, target included. A computer port may offer only 0.5 A.

## Cases
Two versions, both with a clear lid. Slots in the lid let plugs and wires drop straight onto CH0-15, TARGET, AUX, LINK, CORTEX, SNIFF, TRIG and the power jumpers. SWD, UART, USB-C and each Pico's own micro-USB open through the walls. **Neither case has been built.** They were checked on screen against the board's 3D model. The USB-C socket was drawn from approximate sizes, so measure your cable's plug against the 14 x 9 mm opening first. Have someone qualified check the files before a batch.

| | Printed | Laser-cut |
|---|---|---|
| Size, without feet and screw heads | 114 x 114 x 30.5 mm | 124 x 124 x 31 mm |
| Body | PETG, about 71 g, no supports | 3 mm birch plywood or acrylic, no glue |
| Lid | 3 mm polycarbonate, routed or waterjet-cut; or printed in clear PETG | 3 mm clear acrylic, laser-cut; or polycarbonate, routed or waterjet-cut |
| Gap above the Picos | 2.2 mm | 2.7 mm |
| Files, in `case/` | `case-body.3mf`, `clear-lid.dxf`, `clear-lid-printed.3mf`; `case-body.step`, `clear-lid.step` to edit | `laser/sheet-1-plywood.svg`, `laser/sheet-2-clear-lid.svg`; or one DXF for each part |

The two lids are not interchangeable. A printed lid comes out cloudy: you see the board only dimly through it. Print it flat and solid (100% infill).

**Do not laser-cut polycarbonate:** it chars and smokes. **Never laser-cut PVC or vinyl:** it gives off toxic, corrosive gas. Use fume extraction and stay with the machine.

### Hardware for one case
| Part | Printed | Laser-cut |
|---|---|---|
| M3 button-head screws | 4 of 6 mm (board), 4 of 8 mm (lid) | 4 of 16 mm (board), 8 of 8 mm (base and lid) |
| M3 threaded parts | 8 heat-set inserts, 5.7 mm long, for a 4 mm hole | 4 hex standoffs, 25 mm, female both ends, 5.5 mm wide; 4 nuts |
| Stick-on feet, 10 x 3 mm | 4 | 4 |
| Sheet | One piece at least 114 x 114 mm for a cut lid | Two of 300 x 200 mm: one plywood, one clear |

### Laser-cut version
1. Measure the sheet. The slots are 3.2 mm wide, for sheet of about 3.0 mm. For any other thickness, change "Real thickness of the sheet" in the base plate of the 3D design and export again.
2. Cut a test slot in scrap first. The SVGs already allow 0.15 mm for the beam, so turn that setting off in the laser's software. The DXFs are drawn at true size with no allowance, for a cutting service.
3. In the SVGs, red is an outline, blue is a hole and filled shapes are the logo and lettering, engraved about 0.3 mm deep. In the DXFs they are on the `ENGRAVE` layer: tell the service not to cut through them.
4. Screw the four standoffs to the base. Push the 16 mm screws up through the base, put two spacer rings on each, then the board, then the nuts.
5. Stand the walls in their slots with the logo and lettering outside and USB-C at the back. The front and back walls cover the ends of the side walls.
6. Plug in the Picos, fit the lid over the wall tabs and tighten until just snug.

## Files
- `pico-bench.kicad_pro`: open this in KiCad
- `pico-bench-schematic.pdf`, `bom.csv` (board parts only, no case parts)
- `fab/pico-bench-gerbers.zip`: upload to the board factory; `fab/positions.csv`: part placement
- `case/`: files for both cases, listed under Cases
- `tools/`: generators. `gen.py` overwrites the schematic; `route.sh` overwrites the board. `check.py` and `drc.py` only check.
