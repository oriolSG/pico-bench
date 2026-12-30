# Licences

Copyright (c) 2026 oriolSG, System Thinker & Tinker (https://stt.bcn.fyi)

| What | Licence |
|---|---|
| **Hardware**: schematic, board, footprints, symbols, `fab/`, `bom.csv`, everything in `case/` | [CERN-OHL-S-2.0](../LICENSE) |
| **Software**: `app/` and the scripts in `tools/` | [GPL-3.0-or-later](GPL-3.0-or-later.txt) |
| **Documentation**: the README files and pictures | [CC-BY-SA-4.0](CC-BY-SA-4.0.txt) |

You may make, change, sell and share the board. If you pass on a changed version, or products made
from it, share your source under the same licence, keep the notices and point to where the source is.

> This source describes Open Hardware and is licensed under the CERN-OHL-S v2. You may redistribute
> and modify this source and make products using it under the terms of the CERN-OHL-S v2
> (https://ohwr.org/cern_ohl_s_v2.txt). This source is distributed WITHOUT ANY EXPRESS OR IMPLIED
> WARRANTY, INCLUDING OF MERCHANTABILITY, SATISFACTORY QUALITY AND FITNESS FOR A PARTICULAR PURPOSE.
> Please see the CERN-OHL-S v2 for applicable conditions.
>
> Source location: https://github.com/oriolSG/pico-bench. As per CERN-OHL-S v2 section 4, should you
> produce hardware based on this source, you must keep the source location visible on the product or
> its documentation.

## Work by others

- `app/` is a fork of [logicweb](https://github.com/tralamazza/logicweb), GPL-3.0-or-later; see
  [app/NOTICE.md](../app/NOTICE.md) for this and the sigrok decoders, Pyodide and CPython.
- Symbols and footprints from the [KiCad libraries](https://www.kicad.org/libraries/license/),
  CC-BY-SA-4.0 with KiCad's exception for designs that use them. The Pico footprint in
  `pico-bench.pretty/` is adapted from KiCad's.
- The firmware for the two Picos is not included and has its own licences.

Raspberry Pi is a trademark of Raspberry Pi Ltd. This project is not made or endorsed by them, nor by
sigrok, KiCad or Saleae.
