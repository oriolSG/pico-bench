"""Builds pico-bench.kicad_pcb: placement, hand-routed USB pair, zones, DSN for Freerouting. Run with KiCad's python.
WARNING: overwrites manual board edits."""
import pcbnew as p,os,json,xml.etree.ElementTree as E
T=os.path.dirname(os.path.abspath(__file__)); O=os.path.dirname(T); N='pico-bench'
K='C:/Program Files/KiCad/10.0/share/kicad/footprints/'
pro=f'{O}/{N}.kicad_pro'; j=json.load(open(pro))
def cl(n,w,c,pr): return dict(name=n,track_width=w,clearance=c,via_diameter=0.6,via_drill=0.3,diff_pair_width=0.3,diff_pair_gap=0.3,microvia_diameter=0.3,microvia_drill=0.1,bus_width=12,wire_width=6,line_style=0,pcb_color='rgba(0, 0, 0, 0.000)',schematic_color='rgba(0, 0, 0, 0.000)',priority=pr)
j['net_settings']={'classes':[cl('Default',0.2,0.15,2147483647),cl('Power',0.4,0.15,0)],'meta':{'version':4},'net_colors':None,'netclass_assignments':None,'netclass_patterns':[{'netclass':'Power','pattern':x} for x in('/VBUS_IN','/+5V','/?_VIN','/?_VSYS','/?_3V3','/T_5V','/HUB_3V3')]}
j.setdefault('board',{}).setdefault('design_settings',{})['rules']={'min_clearance':0.15,'min_track_width':0.15,'min_via_diameter':0.5,'min_via_annular_width':0.13,'min_through_hole_diameter':0.3,'min_copper_edge_clearance':0.3,'min_hole_to_hole':0.25,'min_hole_clearance':0.2,'min_resolved_spokes':1}
json.dump(j,open(pro,'w'),indent=1)
mm=p.FromMM; V=lambda x,y:p.VECTOR2I(mm(x+50),mm(y+50)); W=H=100
pcb=f'{O}/{N}.kicad_pcb'
if os.path.exists(pcb): os.remove(pcb)
b=p.NewBoard(pcb); b.SetCopperLayerCount(4)
pos={'A1':(20,26.5,0),'A2':(76,26.5,0),'J1':(48,3.65,180),'D1':(48,12.2,270),'U1':(46.73,20.5,90),'Y1':(40.5,18.8,0),'F1':(38,8,0),'C1':(41.6,10.8,90),'C2':(37.6,11.4,0),'C3':(44.7,13.2,180),'C5':(45.3,15,180),'C4':(39.6,14.4,180),'C6':(37.2,17.2,90),'C7':(37.2,21,90),'R1':(51.4,10.6,0),'R2':(44.3,10.7,180),'D2':(56,14,0),'R3':(56,17,0),
'JP5':(60.5,3.6,0),'D3':(36,28,90),'JP1':(36,33,0),'SW1':(36.5,43.5,0),'D4':(60,28,90),'JP2':(60,33,0),'SW2':(59.5,43.5,0),
'R4':(20,57.5,270),'R5':(17.46,57.5,270),'R6':(14.92,57.5,270),'R7':(12.38,57.5,270),'R8':(9.84,57.5,270),'R9':(6.5,57.5,270),'J2':(20,63,270),'J3':(3.4,74,270),'J4':(3.4,84,270),'J5':(16,73,0),'J6':(12,95.2,90),'JP3':(28,72,0),'JP4':(28,81,0),'J9':(38,70,0),
'U2':(57,62,90),'U3':(82,62,90),'C8':(51.3,60,90),'C9':(76.3,60,90),'RN1':(54,70,90),'RN2':(60,70,90),'RN3':(79,70,90),'RN4':(85,70,90),'RN5':(54,78,90),'RN6':(60,78,90),'RN7':(79,78,90),'RN8':(85,78,90),'J7':(48.1,91,90),'J8':(73.1,91,90),
'J10':(96.5,42,180),'RN9':(91.6,38,180),'RN10':(91.6,25,180),'H1':(4.5,4.5,0),'H2':(95.5,4.5,0),'H3':(4.5,95.5,0),'H4':(95.5,95.5,0)}
x=E.parse(f'{T}/netlist.xml').getroot(); pn={}; nets={}
for n in x.iter('net'):
    nm=n.get('name'); nm=nm if nm[0]=='/' else nm.replace('/','{slash}'); ni=p.NETINFO_ITEM(b,nm); b.Add(ni); nets[nm]=ni
    for q in n.iter('node'): pn[q.get('ref'),q.get('pin')]=ni
F={}
for c in x.iter('comp'):
    r=c.get('ref'); l,f=c.findtext('footprint').split(':')
    fp=p.FootprintLoad(f'{O}/{N}.pretty' if l==N else K+l+'.pretty',f); assert fp,(r,f)
    fp.SetFPID(p.LIB_ID(l,f)); fp.SetReference(r); fp.SetValue(c.findtext('value')); fp.SetPath(p.KIID_PATH('/'+c.find('tstamps').text))
    for pr in c.iter('property'):
        if pr.get('name')=='dnp': fp.SetDNP(True)
    nt=[q.text or '' for q in c.iter('field') if q.get('name')=='Note']
    if nt:
        fp.SetField('Note',nt[0]); fp.GetField('Note').SetVisible(False)
    b.Add(fp); X,Y,a=pos.pop(r); fp.SetPosition(V(X,Y)); fp.SetOrientationDegrees(a); F[r]=fp
    for d in fp.Pads():
        if (r,d.GetNumber()) in pn: d.SetNet(pn[r,d.GetNumber()])
    s=fp.Reference(); s.SetTextSize(p.VECTOR2I(mm(0.8),mm(0.8))); s.SetTextThickness(mm(0.12))
assert not pos,pos
def line(a,c,l,w=0.1):
    s=p.PCB_SHAPE(b,p.SHAPE_T_SEGMENT); s.SetStart(V(*a)); s.SetEnd(V(*c)); s.SetLayer(l); s.SetWidth(mm(w)); b.Add(s)
R=3
for a,c in(((R,0),(W-R,0)),((W,R),(W,H-R)),((W-R,H),(R,H)),((0,H-R),(0,R))): line(a,c,p.Edge_Cuts)
for cx,cy,sx,sy in((R,R,-1,-1),(W-R,R,1,-1),(W-R,H-R,1,1),(R,H-R,-1,1)):
    s=p.PCB_SHAPE(b,p.SHAPE_T_ARC); d=R*0.70710678; s.SetArcGeometry(V(cx+sx*R,cy),V(cx+sx*d,cy+sy*d),V(cx,cy+sy*R)); s.SetLayer(p.Edge_Cuts); s.SetWidth(mm(0.1)); b.Add(s)
# upstream 480 Mbit/s pair, F.Cu only, over the In1 ground plane
def path(net,pts,w=0.3):
    for a,c in zip(pts,pts[1:]):
        t=p.PCB_TRACK(b); t.SetStart(V(*a)); t.SetEnd(V(*c)); t.SetWidth(mm(w)); t.SetLayer(p.F_Cu); t.SetNet(nets[net]); t.SetLocked(True); b.Add(t)
at=lambda r,n:[(d.GetPosition().x/1e6-50,d.GetPosition().y/1e6-50) for d in F[r].Pads() if d.GetNumber()==n][0]
py=at('J1','A6')[1]
path('/UP_D+',[at('J1','A6'),(48.25,py-1.05),(47.25,py-1.05),at('J1','B6'),(47.25,9.3),(47.05,9.6),at('D1','3'),at('D1','4'),(47.05,14.4),(at('U1','11')[0],15.1),at('U1','11')])
path('/UP_D-',[at('J1','A7'),(47.75,py+1.2),(48.75,py+1.2),at('J1','B7')]); path('/UP_D-',[(48.75,py+1.2),(48.75,9.3),(48.95,9.6),at('D1','1'),at('D1','6'),(48.95,14.4),(at('U1','10')[0],15.1),at('U1','10')])
print('USB join',at('J1','A6'),at('J1','B6'),at('J1','A7'),at('J1','B7'),'esd',at('D1','3'),at('D1','1'),'hub',at('U1','11'),at('U1','10'))
# surface GND pours are added in finish.py, so the router gives every GND pad its own via
for l,nn in((p.In1_Cu,'/GND'),(p.In2_Cu,'/+5V')):
    z=p.ZONE(b); z.SetLayer(l); z.SetNet(nets[nn]); o=z.Outline(); o.NewOutline()
    for a in((0.4,0.4),(W-0.4,0.4),(W-0.4,H-0.4),(0.4,H-0.4)): o.Append(V(*a))
    z.SetLocalClearance(mm(0.2)); z.SetMinThickness(mm(0.2)); z.SetThermalReliefGap(mm(0.25)); z.SetThermalReliefSpokeWidth(mm(0.3)); z.SetZoneName(nn[1:]+' '+b.GetLayerName(l)); b.Add(z)
def text(t,x,y,h=0.9,rot=0):
    s=p.PCB_TEXT(b); s.SetText(t); s.SetPosition(V(x,y)); s.SetLayer(p.F_SilkS); s.SetTextSize(p.VECTOR2I(mm(h),mm(h))); s.SetTextThickness(mm(0.15 if h>=1 else 0.12)); s.SetTextAngleDegrees(rot); b.Add(s)
for r,(X,Y) in {'C3':(42.2,13.1),'C5':(42.6,15),'J1':(54.4,7.6),'R2':(44.3,9.3),'J2':(23.4,64.3),'C4':(39.6,12.9),'J3':(8.6,72),'JP1':(38.6,33),'JP2':(57.4,33),'J4':(8.6,82)}.items(): F[r].Reference().SetPosition(V(X,Y))
for r in F:
    if r[0]=='H': F[r].Reference().SetVisible(False)
F['A1'].Reference().SetVisible(False); F['A2'].Reference().SetVisible(False)
text('DEBUG PROBE',20,54.2,1.4); text('LOGIC ANALYZER',76,54.2,1.4)
text('USB-C',55.9,3); text('ONE CABLE: USB-C HERE, OR',48,51.2); text('MICRO-USB ON A PICO. NOT BOTH.',48,52.9)
text('PROBE PWR',36,38); text('LA PWR',60,38); text('RESET',36.5,47.8); text('RESET',59.5,47.8); text('TRIG',60.5,8.4)
for i,t in enumerate(('CLK','DIO','RST','TX','RX')): text(t,20-2.54*i,60.7,0.8)
text('LINK: PULL A CAP TO CUT A LINE',17,68.2,0.8)
text('SWD',4,70); text('UART',4,80); text('CORTEX',16.6,80.3)
for i,t in enumerate(('5V','3V3','GND','CLK','DIO','RST','TX','RX')): text(t,12+2.54*i,93,0.8)
text('TARGET (3.3V LOGIC)',21,97.8,1)
text('3V3 TO TARGET',28,77); text('5V TO TARGET',28,86)
for i,t in enumerate(('CLK','DIO','TX','RX')): text(t,35.1,70+2.54*i,0.8); text(f'CH{i}',43.6,70+2.54*i,0.8)
text('SNIFF',39.3,80.3)
for i in range(8): text(str(i),48.1+2.54*i,93.3); text(str(i+8),73.1+2.54*i,93.3)
text('GND',45.4,87.4,0.8); text('GND',70.4,87.4,0.8)
text('CH0-7  5V MAX',57,95.4,1.1); text('CH8-15  5V MAX',82,95.4,1.1)
for i,t in enumerate(('18','19','20','21','22','A0','A1','A2','G','G')): text(t,94.2,42-2.54*i,0.8)
text('AUX 3.3V MAX',98.6,30.5,0.9,90)
text('PICO BENCH rev B',48,56,1.1)
b.SetLayerType(p.In1_Cu,p.LT_POWER); b.SetLayerType(p.In2_Cu,p.LT_POWER)
# input power and hub 3.3 V, hand-routed on the back around the USB pair
def seg(net,pts,w,l):
    for a,c in zip(pts,pts[1:]):
        t=p.PCB_TRACK(b); t.SetStart(V(*a)); t.SetEnd(V(*c)); t.SetWidth(mm(w)); t.SetLayer(l); t.SetNet(nets[net]); t.SetLocked(True); b.Add(t)
def hv(net,x,y):
    v=p.PCB_VIA(b); v.SetPosition(V(x,y)); v.SetWidth(mm(0.6)); v.SetDrill(mm(0.3)); v.SetNet(nets[net]); v.SetLocked(True); b.Add(v)
vb='/VBUS_IN'
for pad,x,y in((('J1','A4'),50.45,9.1),(('J1','A9'),45.55,9.1),(('D1','5'),48,12.2),(('C1','1'),41.6,12.75)): seg(vb,[at(*pad),(x,y)],0.5,p.F_Cu); hv(vb,x,y)
seg(vb,[(50.45,9.1),(45.55,9.1),(41.9,12.75),(41.6,12.75)],0.6,p.B_Cu); seg(vb,[(46.6,9.1),(46.6,10.8),(48,12.2)],0.5,p.B_Cu)
gn='/GND'; seg(gn,[at('D1','2'),(48,10.05)],0.4,p.F_Cu); hv(gn,48,10.05); seg(gn,[at('R2','2'),(42.9,9.6)],0.3,p.F_Cu); hv(gn,42.9,9.6)
h3='/HUB_3V3'
seg(h3,[at('C5','1'),(45.9,16.15)],0.4,p.F_Cu); hv(h3,45.9,16.15); seg(h3,[at('C4','1'),(40.55,15.75)],0.4,p.F_Cu); hv(h3,40.55,15.75); seg(h3,[(45.9,16.15),(40.95,16.15),(40.55,15.75)],0.4,p.B_Cu)
# every surface GND / +5V pad gets a short track to its own via into the inner plane
import math
cu=[t for t in b.GetTracks()]; allp=list(b.GetPads()); ko=[z for f in b.Footprints() for z in f.Zones() if z.GetIsRuleArea() and z.IsOnLayer(p.F_Cu)]; miss=[]; nv=0
def ok(shape,net,clr,hole):
    for d in allp:
        same=d.GetNetname()==net
        if same and not hole: continue
        if d.GetEffectiveShape(p.F_Cu).Collide(shape,mm(0.1 if same else clr)): return False
        if d.GetAttribute()==p.PAD_ATTRIB_NPTH and d.GetEffectiveHoleShape().Collide(shape,mm(0.25)): return False
    for t in cu:
        if t.GetNetname()==net and not hole: continue
        if t.GetEffectiveShape(p.F_Cu).Collide(shape,mm(0.25 if t.GetNetname()==net else clr)): return False
    return True
for d in sorted((d for d in allp if d.GetAttribute()==p.PAD_ATTRIB_SMD and d.GetNetname() in('/GND','/+5V')),key=lambda d:d.GetSize().x*d.GetSize().y):
    c=d.GetPosition(); net=d.GetNetname(); bb=d.GetBoundingBox(); w=0.4 if min(bb.GetWidth(),bb.GetHeight())>mm(0.55) else 0.25
    if any(t.Type()==p.PCB_VIA_T and t.GetNetname()==net and (t.GetPosition()-c).EuclideanNorm()<mm(1.3) for t in cu): 
        if d.GetParentFootprint().GetReference()=='J1': continue
    for r in[0.9+0.1*i for i in range(18)]:
        hit=None
        for k in range(24):
            a=k*math.pi/12; q=p.VECTOR2I(int(c.x+mm(r)*math.cos(a)),int(c.y+mm(r)*math.sin(a)))
            if not(mm(50.8)<q.x<mm(149.2) and mm(50.8)<q.y<mm(149.2)) or any(z.Outline().Collide(q,mm(0.4)) for z in ko): continue
            if ok(p.SHAPE_CIRCLE(q,mm(0.3)),net,0.2,True) and ok(p.SHAPE_SEGMENT(c,q,mm(w)),net,0.18,False): hit=q; break
        if hit: break
    if not hit: miss.append((d.GetParentFootprint().GetReference(),d.GetNumber())); continue
    v=p.PCB_VIA(b); v.SetPosition(hit); v.SetWidth(mm(0.6)); v.SetDrill(mm(0.3)); v.SetNet(nets[net]); v.SetLocked(True); b.Add(v); cu.append(v)
    t=p.PCB_TRACK(b); t.SetStart(c); t.SetEnd(hit); t.SetWidth(mm(w)); t.SetLayer(p.F_Cu); t.SetNet(nets[net]); t.SetLocked(True); b.Add(t); cu.append(t); nv+=1
print(nv,'plane vias; no room for',miss)
p.SaveBoard(pcb,b)
b=p.LoadBoard(pcb); print('dsn',p.ExportSpecctraDSN(b,f'{T}/route.dsn'))
