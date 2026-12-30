"""Checks pogo hole positions against KiCad's own Pico and Pico W footprints. Run with KiCad's python."""
import pcbnew as p,os
b=p.LoadBoard(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/pico-bench.kicad_pcb'); K='C:/Program Files/KiCad/10.0/share/kicad/footprints/Module.pretty'
c=lambda f,n:next(d for d in f.Pads() if d.GetNumber()==n)
hole=lambda d:(d.GetPosition().x/1e6,d.GetPosition().y/1e6)
for r in('A1','A2'):
    f=b.FindFootprintByReference(r); x1,y1=hole(c(f,'1')); 
    for m in('RaspberryPi_Pico_SMD','RaspberryPi_Pico_W_SMD'):
        s=p.FootprintLoad(K,m); t=p.FootprintLoad(K,'RaspberryPi_Pico_Common_THT')
        e=[]
        for n in('TP1','TP2','TP3'):
            h=hole(c(f,n)); q=hole(c(s,n)); e.append(max(abs(h[0]-x1-(q[0]+8.89)),abs(h[1]-y1-(q[1]+24.13))))
        w=max(max(abs(hole(c(f,str(i)))[0]-x1-hole(c(t,str(i)))[0]),abs(hole(c(f,str(i)))[1]-y1-hole(c(t,str(i)))[1])) for i in range(1,41))
        print(r,m,'pogo offset max %.3f mm, header hole offset max %.3f mm, drill %.2f'%(max(e),w,c(f,'TP2').GetDrillSize().x/1e6),c(f,'TP1').GetNetname(),c(f,'TP2').GetNetname(),c(f,'TP3').GetNetname())
