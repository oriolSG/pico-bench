#!/bin/bash
# place -> autoroute -> finish. Overwrites the board. Then run drc.py.
cd "$(dirname "$0")"; PY="/c/Program Files/KiCad/10.0/bin/python.exe"; rm -f route.ses
"$PY" place.py || exit 1
JAVA_TOOL_OPTIONS="-Djavax.accessibility.assistive_technologies=" timeout 90 "$LOCALAPPDATA/freerouting/freerouting.exe" -de "$(cygpath -w $PWD/route.dsn)" -do "$(cygpath -w $PWD/route.ses)" -mp 25 -mt 1 --gui.enabled=false > route.log 2>&1
grep -oE 'final score.*unrouted\)' route.log; "$PY" finish.py
