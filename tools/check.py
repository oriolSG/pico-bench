"""Follows each signal end to end through the exported netlist, using pin tables typed separately from gen.py."""
import xml.etree.ElementTree as E,os,collections
t=E.parse(os.path.join(os.path.dirname(os.path.abspath(__file__)),'netlist.xml')); net={}; mem=collections.defaultdict(set)
for n in t.iter('net'):
    for p in n.iter('node'): net[p.get('ref'),p.get('pin')]=n.get('name'); mem[n.get('name')].add((p.get('ref'),p.get('pin')))
bad=[]
def same(*a):
    s={net.get(x) for x in a}
    if len(s)!=1 or None in s: bad.append((a,s))
def across(node,refs):
    """other side of a 2-pin part or array element attached to node"""
    r=[]
    for ref,p in mem[net[node]]:
        if ref in refs or (refs==['RN'] and ref[:2]=='RN') or (refs==['R'] and ref[0]=='R' and ref[:2]!='RN'):
            r.append((ref,str(9-int(p)) if ref[:2]=='RN' else str(3-int(p))))
    return r
# USB: hub datasheet table 1-3; Pico TP2=DM TP3=DP
same(('U1','1'),('A1','TP2'));same(('U1','2'),('A1','TP3'));same(('U1','7'),('A2','TP2'));same(('U1','8'),('A2','TP3'))
same(('U1','10'),('J1','A7'),('J1','B7'),('D1','1'),('D1','6'));same(('U1','11'),('J1','A6'),('J1','B6'),('D1','3'),('D1','4'))
same(('U1','12'),('F1','2'));same(('J1','A4'),('J1','B9'),('F1','1'),('D1','5'));same(('U1','16'),('Y1','1'));same(('U1','15'),('Y1','3'))
for p in('A5','B5'):
    if [net[x] for x in across(('J1',p),['R'])]!=['/GND']: bad.append(('CC',p))
gnd=[('U1','14'),('D1','2'),('J1','A1'),('J1','B12'),('J1','SH')]+[(a,str(p)) for a in('A1','A2') for p in(3,8,13,18,23,28,33,38)]+[(u,p) for u in('U2','U3') for p in('10','19')]
same(*gnd); same(('U2','1'),('U2','20'),('U3','1'),('U3','20'),('A2','36'))
# probe: GP2 SWCLK, GP3 SWDIO, GP1 reset, GP4 TX, GP5 RX -> series R -> link jumper -> every target port
for gp,row,ports in((4,1,(('J3','1'),('J5','4'),('J6','4'),('J9','1'))),(5,2,(('J3','3'),('J5','2'),('J6','5'),('J9','3'))),(2,3,(('J5','10'),('J6','6'))),(6,4,(('J4','1'),('J6','7'),('J9','5'))),(7,5,(('J4','3'),('J6','8'),('J9','7')))):
    if ('J2',str(2*row-1)) not in [m for x in across(('A1',str(gp)),['R']) for m in mem[net[x]]]: bad.append(('probe',gp))
    same(('J2',str(2*row)),*ports)
same(('J3','2'),('J4','2'),('J6','3'),('U1','14'))
# analyser: CHn header -> 100R -> buffer A -> buffer B -> GP(n+2); 245: A1..A8=2..9, B1..B8=18..11
pin={2:4,3:5,4:6,5:7,6:9,7:10,8:11,9:12,10:14,11:15,12:16,13:17,14:19,15:20,16:21,17:22}
for c in range(16):
    j,u=(('J7','U2'),('J8','U3'))[c//8]; k=c%8
    far=[net[x] for x in across((j,str(2*k+1)),['RN'])]
    if sorted(far)!=sorted([net[u,str(2+k)],'/GND']): bad.append(('ch',c,far))
    same((u,str(18-k)),('A2',str(pin[c+2]))); same((j,str(2*k+2)),('U1','14'))
for i,j in enumerate(('1','3','5','7')): same(('J9',str(2*i+2)),('J7',str(2*i+1)))
for i,p in enumerate((24,25,26,27,29,31,32,34)):
    if [net[x] for x in across(('A2',str(p)),['RN'])]!=[net['J10',str(i+1)]]: bad.append(('aux',p))
for a,j,d in(('A1','JP1','D3'),('A2','JP2','D4')):
    same(('F1','2'),(j,'1'));same((j,'2'),(d,'2'));same((d,'1'),(a,'39'))
print(len(net),'pins,',len(mem),'nets;', 'PROBLEMS: '+repr(bad) if bad else 'all connections as intended')
