"""Imports Freerouting's result, adds GND stitching vias, fills planes, saves. Run with KiCad's python after place.py."""
import pcbnew as p,os
T=os.path.dirname(os.path.abspath(__file__)); f=os.path.dirname(T)+'/pico-bench.kicad_pcb'
b=p.LoadBoard(f); assert p.ImportSpecctraSES(b,f'{T}/route.ses')
mm=p.FromMM; gnd=b.FindNet('/GND')
tr=list(b.GetTracks()); pads=list(b.GetPads()); zs=[z for fp in b.Footprints() for z in fp.Zones()]
dr=[d for d in list(b.GetDrawings()) if d.GetLayer()==p.F_SilkS]
def free(pt):
    c=p.SHAPE_CIRCLE(pt,mm(0.3))
    for l in(p.F_Cu,p.B_Cu):
        for t in tr:
            if (t.Type()==p.PCB_VIA_T or t.GetLayer()==l) and t.GetEffectiveShape(l).Collide(c,mm(0.25)): return False
        for d in pads:
            if d.GetEffectiveShape(l).Collide(c,mm(0.3)): return False
    return not any(z.Outline().Collide(pt,mm(0.5)) for z in zs) and not any(d.GetBoundingBox().Contains(pt) for d in dr if hasattr(d,'GetText'))
def via(x,y):
    pt=p.VECTOR2I(mm(x+50),mm(y+50))
    if not free(pt): return 0
    v=p.PCB_VIA(b); v.SetPosition(pt); v.SetWidth(mm(0.6)); v.SetDrill(mm(0.3)); v.SetNet(gnd); b.Add(v); tr.append(v); return 1
n=sum(via(x,y) for x in range(2,100,6) for y in range(2,100,6))
n+=sum(via(x,y) for x in(45.9,50.2,46,50) for y in(9.6,12.2,14.6,16))
for l in(p.F_Cu,p.B_Cu):
    z=p.ZONE(b); z.SetLayer(l); z.SetNet(gnd); o=z.Outline(); o.NewOutline()
    for a in((50.4,50.4),(149.6,50.4),(149.6,149.6),(50.4,149.6)): o.Append(p.VECTOR2I(mm(a[0]),mm(a[1])))
    z.SetLocalClearance(mm(0.2)); z.SetMinThickness(mm(0.2)); z.SetThermalReliefGap(mm(0.25)); z.SetThermalReliefSpokeWidth(mm(0.3)); z.SetZoneName('GND '+b.GetLayerName(l)); b.Add(z)
b.BuildConnectivity()
p.ZONE_FILLER(b).Fill(b.Zones()); p.SaveBoard(f,b)
L={}
for t in b.GetTracks():
    if '_D' in t.GetNetname() and t.Type()!=p.PCB_VIA_T: L[t.GetNetname()]=L.get(t.GetNetname(),0)+t.GetLength()/1e6
print(n,'stitching vias;',sum(t.Type()==p.PCB_VIA_T for t in b.GetTracks()),'vias total; USB copper mm:',{k:round(v,1) for k,v in L.items()})
