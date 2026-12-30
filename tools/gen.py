"""Generates the Pico bench schematic, own symbol/footprint, BOM. Run with Python 3.
WARNING: overwrites pico-bench.kicad_sch. Edit by hand OR regenerate, not both."""
import os,uuid,json,csv
from sx import parse,dump,pins
OUT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); N='pico-bench'
K='C:/Program Files/KiCad/10.0/share/kicad/'
U=lambda s:str(uuid.uuid5(uuid.NAMESPACE_URL,N+s)); ROOT=U('root'); lib={}; P={}
def load(l,names):
    for s in parse(open(K+f'symbols/{l}.kicad_sym',encoding='utf8').read()):
        if isinstance(s,list) and s[0]=='symbol' and s[1][1] in names:
            n=s[1][1]; P[l+':'+n]=pins(s); s[1]=('s',l+':'+n); lib[l+':'+n]=dump(s)
load('Device',['R','C','D_Schottky','Polyfuse','LED','Crystal_GND24','R_Pack04'])
load('Connector',['USB_C_Receptacle_USB2.0_16P','Conn_ARM_JTAG_SWD_10']); load('Interface_USB',['CH334R'])
load('Power_Protection',['USBLC6-2P6']); load('Logic_LevelTranslator',['SN74LVC245APW']); load('Switch',['SW_Push'])
load('Connector_Generic',['Conn_01x02','Conn_01x03','Conn_01x08','Conn_01x10','Conn_02x04_Odd_Even','Conn_02x05_Odd_Even','Conn_02x08_Odd_Even']); load('power',['PWR_FLAG']); load('Mechanical',['MountingHole'])
# ---- own symbol: Pico with the USB test points (names from the Pico / Pico 2 datasheets)
L=['GPIO0','GPIO1','GND','GPIO2','GPIO3','GPIO4','GPIO5','GND','GPIO6','GPIO7','GPIO8','GPIO9','GND','GPIO10','GPIO11','GPIO12','GPIO13','GND','GPIO14','GPIO15']
Rn=['GPIO16','GPIO17','GND','GPIO18','GPIO19','GPIO20','GPIO21','GND','GPIO22','RUN','GPIO26_ADC0','GPIO27_ADC1','AGND','GPIO28_ADC2','ADC_VREF','3V3_OUT','3V3_EN','GND','VSYS','VBUS']
ty=lambda n:{'3V3_OUT':'power_out','VSYS':'power_in','GND':'passive','AGND':'passive'}.get(n,'bidirectional' if n.startswith('GPIO') else 'passive')
left=[(str(i+1),n) for i,n in enumerate(L)]+[('TP2','USB_D-'),('TP3','USB_D+')]; right=[(str(40-i),Rn[19-i]) for i in range(20)]+[('TP1','GND_USB')]
def pico():
    b=[];pp=[];f='(effects (font (size 1.27 1.27)))';w=12.7;top=27.94
    for sd,l in((-1,left),(1,right)):
        for i,(num,nm) in enumerate(l):
            x=sd*(w+2.54);y=round(top-2.54*(i+1),2);a=0 if sd<0 else 180;t=ty(nm) if num[0]!='T' else ('bidirectional' if 'D' in nm[4:] and nm!='GND_USB' else 'passive')
            b.append(f'(pin {t} line (at {x} {y} {a}) (length 2.54) (name "{nm}" {f}) (number "{num}" {f}))'); pp.append((num,nm,x,y,a,t,'1'))
    h='(effects (font (size 1.27 1.27)) (hide yes))'
    def body(q): return f'(symbol "{q}Pico_USB" (pin_names (offset 1.016)) (exclude_from_sim no) (in_bom yes) (on_board yes) (property "Reference" "A" (at 0 29.21 0) {f}) (property "Value" "Pico_USB" (at 0 -31.75 0) {f}) (property "Footprint" "" (at 0 0 0) {h}) (property "Datasheet" "https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf" (at 0 0 0) {h}) (symbol "Pico_USB_0_1" (rectangle (start {-w} {top}) (end {w} -30.48) (stroke (width 0.254) (type default)) (fill (type background)))) (symbol "Pico_USB_1_1" {" ".join(b)}))'
    lib['pico-bench:Pico_USB']=body('pico-bench:'); P['pico-bench:Pico_USB']=pp
    open(f'{OUT}/{N}.kicad_sym','w',encoding='utf8').write('(kicad_symbol_lib (version 20241209) (generator "kicad_symbol_editor") '+body('')+')')
pico()
# ---- own footprint: socketed Pico. Edge holes take 8.5 mm sockets; TP1-TP3 hold P75 pogo pins
def fpr():
    o=[f'(footprint "Pico_Socketed_Pogo" (version 20241229) (generator "pcbnew") (layer "F.Cu") (descr "Pico / Pico 2 on 8.5 mm sockets, USB via P75 pogo pins in TP1-TP3 (1.1 mm holes). Can also be soldered flat. TP positions from KiCad RaspberryPi_Pico_SMD") (attr through_hole)',
     '(property "Reference" "REF**" (at 0 6 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))','(property "Value" "Pico" (at 0 10 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))']
    ln=lambda x1,y1,x2,y2,l,w:o.append(f'(fp_line (start {x1} {y1}) (end {x2} {y2}) (stroke (width {w}) (type solid)) (layer "{l}"))')
    for l,w,x,y in(('F.Fab',0.1,10.5,25.5),('F.CrtYd',0.05,12,26)):
        for a in((-x,-y,x,-y),(x,-y,x,y),(x,y,-x,y),(-x,y,-x,-y)): ln(*a,l,w)
    for y in(25.62,): ln(-10.6,y,10.6,y,'F.SilkS',0.12)
    ln(-10.6,-25.62,-4.6,-25.62,'F.SilkS',0.12); ln(4.6,-25.62,10.6,-25.62,'F.SilkS',0.12)
    o.append('(fp_circle (center -12.3 -24.13) (end -12.1 -24.13) (stroke (width 0.25) (type solid)) (fill yes) (layer "F.SilkS"))')
    for i in range(40):
        l=i<20; x=-8.89 if l else 8.89; y=round(-24.13+2.54*i if l else 24.13-2.54*(i-20),2)
        o.append(f'(pad "{i+1}" thru_hole {"rect" if i==0 else "oval"} (at {x} {y}) (size 3.7 1.6) (drill 1.02 (offset {-0.96 if l else 0.96} 0)) (layers "*.Cu" "*.Mask"))')
    for n,x,y in(('TP1',0,-21),('TP2',1,-24.3),('TP3',-1,-24.3)): o.append(f'(pad "{n}" thru_hole circle (at {x} {y}) (size 1.6 1.6) (drill 1.1) (layers "*.Cu" "*.Mask"))')
    for nm,x1,y1,x2,y2 in(('TP4-TP6',-3.5,-18.5,-1.5,-10),('TP7',-0.1,-6.1,2.1,-3.9),('Debug pads',-3.7,22.3,3.7,25.4)):
        o.append(f'(zone (net 0) (net_name "") (layer "F.Cu") (uuid "{U("ko"+nm)}") (name "Keep out under Pico {nm}") (hatch edge 0.5) (connect_pads (clearance 0)) (min_thickness 0.25) (keepout (tracks not_allowed) (vias not_allowed) (pads allowed) (copperpour not_allowed) (footprints allowed)) (fill (thermal_gap 0.5) (thermal_bridge_width 0.5)) (polygon (pts (xy {x1} {y1}) (xy {x2} {y1}) (xy {x2} {y2}) (xy {x1} {y2}))))')
    o.append('(model "${KICAD10_3DMODEL_DIR}/Module.3dshapes/RaspberryPi_Pico_PinSockets_H8.50mm.step" (offset (xyz 0 0 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0))))')
    os.makedirs(f'{OUT}/{N}.pretty',exist_ok=True); open(f'{OUT}/{N}.pretty/Pico_Socketed_Pogo.kicad_mod','w',encoding='utf8').write('\n'.join(o))
fpr()
# ---- parts: (ref,lib,value,footprint,{pin:net},note,block,dnp)
parts=[]; blk=None
def add(ref,l,v,fp,nets,note='',dnp=False): parts.append((ref,l,v,fp,{str(k):n for k,n in nets.items()},note,blk,dnp))
cnt={}
def nx(p): cnt[p]=cnt.get(p,0)+1; return p+str(cnt[p])
R6='Resistor_SMD:R_0603_1608Metric'; C6='Capacitor_SMD:C_0603_1608Metric'; H='Connector_PinHeader_2.54mm:PinHeader_'
def R(v,a,b,note='1%'): add(nx('R'),'Device:R',v,R6,{1:a,2:b},note)
def C(v,a,note=None,dnp=False): add(nx('C'),'Device:C',v,C6 if v!='10uF' else 'Capacitor_SMD:C_0805_2012Metric',{1:a,2:'GND'},note or 'X5R/X7R 16V',dnp)
def RN(v,a,b): add(nx('RN'),'Device:R_Pack04',v,'Resistor_SMD:R_Array_Convex_4x0603',{**{i+1:a[i] for i in range(4)},**{8-i:b[i] for i in range(4)}},'4x0603 array, 5%')
def hdr(ref,l,v,fp,names,note=''): add(ref,'Connector_Generic:'+l,v,H+fp+'_P2.54mm_Vertical',{i+1:n for i,n in enumerate(names)},note)
def jst(ref,v,names): add(ref,'Connector_Generic:Conn_01x03',v,'Connector_JST:JST_SH_SM03B-SRSS-TB_1x03-1MP_P1.00mm_Horizontal',{i+1:n for i,n in enumerate(names)},'JST SM03B-SRSS-TB, Raspberry Pi debug connector')
# USB + hub
blk='usb'
add('J1','Connector:USB_C_Receptacle_USB2.0_16P','USB-C','Connector_USB:USB_C_Receptacle_HRO_TYPE-C-31-M-12',{**dict.fromkeys(['A1','A12','B1','B12','SH'],'GND'),**dict.fromkeys(['A4','A9','B4','B9'],'VBUS_IN'),'A5':'CC1','B5':'CC2','A6':'UP_D+','B6':'UP_D+','A7':'UP_D-','B7':'UP_D-'},'HRO TYPE-C-31-M-12 (LCSC C165948)')
add('D1','Power_Protection:USBLC6-2P6','USBLC6-2SC6','Package_TO_SOT_SMD:SOT-23-6',{1:'UP_D-',6:'UP_D-',3:'UP_D+',4:'UP_D+',2:'GND',5:'VBUS_IN'},'ST USBLC6-2SC6')
add('U1','Interface_USB:CH334R','CH334R','Package_SO:QSOP-16_3.9x4.9mm_P0.635mm',{1:'PRB_D-',2:'PRB_D+',7:'LA_D-',8:'LA_D+',10:'UP_D-',11:'UP_D+',12:'+5V',13:'HUB_3V3',14:'GND',15:'XO',16:'XI'},'WCH CH334R (LCSC C4154405)')
add('Y1','Device:Crystal_GND24','12MHz','Crystal:Crystal_SMD_3225-4Pin_3.2x2.5mm',{1:'XI',3:'XO',2:'GND',4:'GND'},'+/-30ppm or better')
R('5.1k','CC1','GND');R('5.1k','CC2','GND')
add('F1','Device:Polyfuse','0.75A hold','Fuse:Fuse_1206_3216Metric',{1:'VBUS_IN',2:'+5V'},'1206 resettable fuse, 0.75A hold, >=6V')
C('1uF','VBUS_IN');C('10uF','+5V');C('1uF','+5V','X7R 16V, at U1 pin 12');C('10uF','HUB_3V3');C('100nF','HUB_3V3');C('DNP','XI','C0G; WCH shows none, fit only if clock is off',True);C('DNP','XO','C0G; WCH shows none, fit only if clock is off',True)
R('2.2k','+5V','LED_A'); add('D2','Device:LED','PWR','LED_SMD:LED_0603_1608Metric',{1:'GND',2:'LED_A'},'green LED')
# probe
blk='probe'
fpP='pico-bench:Pico_Socketed_Pogo'; g=dict.fromkeys([3,8,13,18,23,28,33,38,'TP1'],'GND')
add('A1','pico-bench:Pico_USB','Pico PROBE',fpP,{**g,'TP2':'PRB_D-','TP3':'PRB_D+',2:'P_RST',4:'P_CLK',5:'P_DIO',6:'P_TX',7:'P_RX',30:'P_RUN',36:'P_3V3',39:'P_VSYS'},'Raspberry Pi Pico or Pico 2 with header pins (Pico H also fits)')
hdr('JP1','Conn_01x02','PROBE PWR','1x02',['+5V','P_VIN'],'with jumper cap'); add('D3','Device:D_Schottky','B5819W','Diode_SMD:D_SOD-123',{2:'P_VIN',1:'P_VSYS'},'1A 40V Schottky')
add('SW1','Switch:SW_Push','RESET PROBE','Button_Switch_SMD:SW_SPST_TL3342',{1:'P_RUN',2:'GND'},'E-Switch TL3342')
sig=['CLK','DIO','RST','TX','RX']
for s in sig: R('100',f'P_{s}',f'PR_{s}')
R('100k','P_3V3','P_RX','keeps RX idle when nothing is connected')
hdr('J2','Conn_02x05_Odd_Even','PROBE LINK','2x05',[x for s in sig for x in(f'PR_{s}',f'T_{s}')],'5 jumper caps; remove one to break that line')
jst('J3','SWD',['T_CLK','GND','T_DIO']); jst('J4','UART',['T_TX','GND','T_RX'])
add('J5','Connector:Conn_ARM_JTAG_SWD_10','CORTEX SWD','Connector_PinHeader_1.27mm:PinHeader_2x05_P1.27mm_Vertical',{1:'T_3V3',2:'T_DIO',3:'GND',4:'T_CLK',5:'GND',9:'GND',10:'T_RST'},'1.27 mm 2x5 header')
hdr('J6','Conn_01x08','TARGET','1x08',['T_5V','T_3V3','GND','T_CLK','T_DIO','T_RST','T_TX','T_RX'])
hdr('JP3','Conn_01x02','3V3 TO TARGET','1x02',['P_3V3','T_3V3'],'leave open if target has its own supply'); hdr('JP4','Conn_01x02','5V TO TARGET','1x02',['+5V','T_5V'],'leave open if target has its own supply')
# analyser
blk='la'
gp=[4,5,6,7,9,10,11,12,14,15,16,17,19,20,21,22]
add('A2','pico-bench:Pico_USB','Pico ANALYZER',fpP,{**g,'TP2':'LA_D-','TP3':'LA_D+',1:'TRIG_OUT',2:'TRIG_IN',**{p:f'GP{i+2}' for i,p in enumerate(gp)},24:'GP18',25:'GP19',26:'GP20',27:'GP21',29:'GP22',31:'GP26',32:'GP27',34:'GP28',30:'L_RUN',36:'L_3V3',39:'L_VSYS'},'Raspberry Pi Pico or Pico 2 with header pins (Pico H also fits)')
hdr('JP2','Conn_01x02','ANALYZER PWR','1x02',['+5V','L_VIN'],'with jumper cap'); add('D4','Device:D_Schottky','B5819W','Diode_SMD:D_SOD-123',{2:'L_VIN',1:'L_VSYS'},'1A 40V Schottky')
add('SW2','Switch:SW_Push','RESET ANALYZER','Button_Switch_SMD:SW_SPST_TL3342',{1:'L_RUN',2:'GND'},'E-Switch TL3342')
hdr('JP5','Conn_01x02','TRIG','1x02',['TRIG_OUT','TRIG_IN'],'fit for gusmanb LogicAnalyzer triggers')
for b in(0,1):
    ch=range(8*b,8*b+8)
    add(f'U{b+2}','Logic_LevelTranslator:SN74LVC245APW','SN74LVC245APW','Package_SO:TSSOP-20_4.4x6.5mm_P0.65mm',{1:'L_3V3',19:'GND',10:'GND',20:'L_3V3',**{2+i:f'B{c}' for i,c in enumerate(ch)},**{18-i:f'GP{c+2}' for i,c in enumerate(ch)}},'TI SN74LVC245APWR'); C('100nF','L_3V3')
    hdr(f'J{7+b}','Conn_02x08_Odd_Even',f'CH{8*b}-{8*b+7}','2x08',[x for c in ch for x in(f'CH{c}','GND')])
for q in range(4): RN('100',[f'CH{4*q+i}' for i in range(4)],[f'B{4*q+i}' for i in range(4)])
for q in range(4): RN('100k',[f'CH{4*q+i}' for i in range(4)],['GND']*4)
hdr('J9','Conn_02x04_Odd_Even','SNIFF','2x04',[x for i,s in enumerate(['CLK','DIO','TX','RX']) for x in(f'T_{s}',f'CH{i}')],'4 jumper caps: CH0-3 watch the probe lines')
aux=['GP18','GP19','GP20','GP21','GP22','GP26','GP27','GP28']
hdr('J10','Conn_01x10','AUX 3V3 MAX','1x10',['X'+a[2:] for a in aux]+['GND','GND'],'unbuffered, 3.3 V maximum')
for q in(0,1): RN('330',['X'+a[2:] for a in aux[4*q:4*q+4]],aux[4*q:4*q+4])
blk='misc'
for t in('GND','VBUS_IN','+5V','P_VSYS','L_VSYS','T_3V3'): add('#FLG'+nx('F')[1:],'power:PWR_FLAG','PWR_FLAG','',{1:t})
for i in range(4): add(nx('H'),'Mechanical:MountingHole','M3','MountingHole:MountingHole_3.2mm_M3',{},'')
# ---- sheet layout
pos={'J1':(50,65),'D1':(110,55),'U1':(165,65),'Y1':(110,95),'A1':(270,70),'A2':(465,70),'J2':(345,55),'J5':(355,95),'J6':(350,135),'J3':(385,125),'J4':(385,145),'U2':(440,155),'U3':(520,155),'J7':(440,205),'J8':(520,205),'J9':(560,45),'J10':(560,80),'JP1':(225,125),'JP3':(300,125),'JP4':(300,152),'JP2':(415,125),'JP5':(415,65),'SW1':(225,150),'SW2':(495,125)}
grid={'usb':(35,140,3),'probe':(230,180,3),'la':(415,245,3),'misc':(35,300,6)}; gi={}
q=lambda v:round(round(v/1.27)*1.27,2); body=[]; rows=[]
fx='(effects (font (size 1.27 1.27)))'; hid='(effects (font (size 1.27 1.27)) (hide yes))'
for ref,l,v,fp,nets,note,b,dnp in parts:
    rot=0
    if ref in pos: x,y=pos[ref]
    else:
        x0,y0,nc=grid[b]; i=gi.get(b,0); gi[b]=i+1; rn=ref[:2]=='RN'
        if rn: j=gi.get('rn',0); gi['rn']=j+1; gi[b]=i; x,y=405+(j%3)*62,275+(j//3)*30
        else: x,y=x0+(i%nc)*58,y0+(i//nc)*15; rot=90 if l in('Device:R','Device:C','Device:Polyfuse') else 0
    x,y=q(x),q(y); pw=ref[0]=='#'; big=ref in pos or ref[:2]=='RN'
    tp=(max([abs(z[3]) for z in P[l]] or [2.54])+5.08) if big else 3.81
    body.append(f'(symbol (lib_id "{l}") (at {x} {y} {rot}) (unit 1) (exclude_from_sim no) (in_bom {"no" if pw or ref[0]=="H" else "yes"}) (on_board yes) (dnp {"yes" if dnp else "no"}) (uuid "{U(ref)}") (property "Reference" "{ref}" (at {x} {q(y-tp)} {rot}) {hid if pw else fx}) (property "Value" "{v}" (at {x} {q(y+tp)} {rot}) {fx}) (property "Footprint" "{fp}" (at {x} {y} 0) {hid}) (property "Datasheet" "" (at {x} {y} 0) {hid}) (property "Note" "{note}" (at {x} {y} 0) {hid}) '
      +' '.join(f'(pin "{z[0]}" (uuid "{U(ref+z[0])}"))' for z in P[l])+f' (instances (project "{N}" (path "/{ROOT}" (reference "{ref}") (unit 1)))))')
    assert set(nets)<={z[0] for z in P[l]},(ref,set(nets)-{z[0] for z in P[l]})
    if fp: assert os.path.exists((OUT+'/' if fp.startswith(N) else K+'footprints/')+fp.replace(':','.pretty/')+'.kicad_mod'),fp
    done={}
    for num,_,px,py,a,t,*_ in P[l]:
        c,s=(1,0) if rot==0 else(0,1); X=round(x+px*c-py*s,2); Y=round(y-(px*s+py*c),2); A=(a+rot)%360; net=nets.get(num)
        if (X,Y) in done: assert done[X,Y]==net,(ref,num); continue
        done[X,Y]=net
        if net is None: body.append(f'(no_connect (at {X} {Y}) (uuid "{U(ref+num+"nc")}"))'); continue
        la={0:180,180:0,90:270,270:90}[A]; ju='right' if la in(180,270) else 'left'
        body.append(f'(label "{net}" (at {X} {Y} {la}) (effects (font (size 1.27 1.27)) (justify {ju} bottom)) (uuid "{U(ref+num+"l")}"))')
    if not pw and ref[0]!='H': rows.append((ref,v,fp.split(':')[1],note,'DNP' if dnp else ''))
for t,x,y in(('USB-C IN + HUB  (one cable, both Picos)',30,22),('DEBUG PROBE  (GP1 RST, GP2 SWCLK, GP3 SWDIO, GP4 TX, GP5 RX)',215,22),('LOGIC ANALYZER  (CH0-15 = GP2-GP17, buffered, 5 V tolerant)',400,22),('POWER FLAGS, MOUNTING HOLES',30,285)):
    body.append(f'(text "{t}" (exclude_from_sim no) (at {x} {y} 0) (effects (font (size 2.5 2.5) (bold yes)) (justify left)) (uuid "{U(t)}"))')
open(f'{OUT}/{N}.kicad_sch','w',encoding='utf8').write(f'(kicad_sch (version 20250114) (generator "eeschema") (generator_version "9.0") (uuid "{ROOT}") (paper "A2") (title_block (title "Pico bench: debug probe + logic analyzer on one USB-C") (rev "B") (comment 1 "Not yet built")) (lib_symbols {" ".join(lib.values())})\n'+'\n'.join(body)+'\n(sheet_instances (path "/" (page "1"))))')
for k,e in(('sym','kicad_sym'),('fp','pretty')): open(f'{OUT}/{k}-lib-table','w').write(f'({k}_lib_table (version 7) (lib (name "{N}")(type "KiCad")(uri "${{KIPRJMOD}}/{N}.{e}")(options "")(descr "")))')
if not os.path.exists(f'{OUT}/{N}.kicad_pro'): json.dump({"meta":{"filename":N+".kicad_pro","version":1}},open(f'{OUT}/{N}.kicad_pro','w'))
rows+=[(f'A{i}-{k}',v,fp,n,'') for i in(1,2) for k,v,fp,n in(('L','Socket 1x20','2.54 mm, 8.5 mm tall','Harwin M20-7822046 or any 8.5 mm tall 1x20 female header'),('R','Socket 1x20','2.54 mm, 8.5 mm tall','Harwin M20-7822046 or any 8.5 mm tall 1x20 female header'),*[(t,'Pogo pin P75-B1','1.1 mm hole','P75 probe: 16 mm free, 13 mm compressed, 1.0 mm body (Adafruit 2430)') for t in('TP1','TP2','TP3')])]
g={}
for r in rows: g.setdefault(r[1:],[]).append(r[0])
with open(f'{OUT}/bom.csv','w',newline='',encoding='utf8') as f:
    w=csv.writer(f); w.writerow(['Qty','References','Value','Footprint','Part / requirement','Fit']); [w.writerow([len(v),' '.join(v),*k]) for k,v in g.items()]
print(len(parts),'parts',len(g),'BOM lines')
