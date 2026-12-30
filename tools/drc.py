"""Runs KiCad DRC (all severities, schematic parity) and summarises."""
import subprocess,json,collections,os
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); f=O+'/tools/drc.json'
subprocess.run([r'C:/Program Files/KiCad/10.0/bin/kicad-cli.exe','pcb','drc','--format','json','--severity-all','--schematic-parity','-o',f,O+'/pico-bench.kicad_pcb'],capture_output=True)
j=json.load(open(f)); a=j['violations']+j['unconnected_items']+j['schematic_parity']
print(collections.Counter((x['severity'],x['type']) for x in a) or 'DRC clean')
for x in [q for q in a if q['type']!='footprint_symbol_field_mismatch' or q is a[-1]][:40]: print(x['type'],'|',x['description'][:80],[(i['description'][:55],round(i['pos']['x']-50,1),round(i['pos']['y']-50,1)) for i in x['items']])
