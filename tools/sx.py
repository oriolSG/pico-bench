import re
def parse(t):
    st=[[]]
    for m in re.finditer(r'"((?:[^"\\]|\\.)*)"|([()])|([^\s()"]+)',t,re.S):
        if m.group(2)=='(': st.append([])
        elif m.group(2)==')': x=st.pop(); st[-1].append(x)
        elif m.group(1) is not None: st[-1].append(('s',m.group(1)))
        else: st[-1].append(m.group(3))
    return st[0][0]
def dump(n):
    if isinstance(n,list): return '('+' '.join(dump(c) for c in n)+')'
    if isinstance(n,tuple): return '"'+n[1]+'"'
    return n
def pins(sym):
    r=[]
    for s in sym:
        if isinstance(s,list) and s[0]=='symbol':
            u=s[1][1].rsplit('_',2)[1]
            for p in s:
                if isinstance(p,list) and p[0]=='pin':
                    d={c[0]:c for c in p if isinstance(c,list)}
                    a=d['at']; r.append((d['number'][1][1],d['name'][1][1],float(a[1]),float(a[2]),int(float(a[3])),p[1],u))
    return r
