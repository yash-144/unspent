# Fit the dense outlines with a few smooth cubic curves.
import numpy as np
from shape import build
bz=lambda c,t:((1-t)**3)[:,None]*c[0]+(3*t*(1-t)**2)[:,None]*c[1]+(3*t*t*(1-t))[:,None]*c[2]+(t**3)[:,None]*c[3]
def fit(p,ta,tb,tol):
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; t=d/d[-1]
    for _ in range(12):
        b1,b2=3*t*(1-t)**2,3*t*t*(1-t); base=((1-t)**3+b1)[:,None]*p[0]+(b2+t**3)[:,None]*p[-1]
        A=np.r_['1,2,0',np.r_[b1*ta[0],b1*ta[1]],np.r_[b2*tb[0],b2*tb[1]]]
        a=np.linalg.lstsq(A,(p-base).T.ravel(),rcond=None)[0]
        if min(a)<=0: a=np.array([d[-1]/3]*2)
        c=np.array([p[0],p[0]+a[0]*ta,p[-1]+a[1]*tb,p[-1]]); q=bz(c,t); e=np.hypot(*(q-p).T)
        dq=3*((1-t)**2)[:,None]*(c[1]-c[0])+6*(t*(1-t))[:,None]*(c[2]-c[1])+3*(t*t)[:,None]*(c[3]-c[2])
        t=np.clip(t-((q-p)*dq).sum(1)/np.maximum((dq**2).sum(1),1e-9),0,1); t[0],t[-1]=0,1
    if e.max()<tol or len(p)<9: return [c]
    i=int(np.clip(e.argmax(),4,len(p)-5)); m=p[i-2]-p[i+2]; m/=np.hypot(*m)
    return fit(p[:i+1],ta,m,tol)+fit(p[i:],-m,tb,tol)
def dense(p):
    q=np.r_[p,p[:1]]; d=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; n=int(d[-1]/1.2)
    s=np.linspace(0,d[-1],n,endpoint=False); return np.stack([np.interp(s,d,q[:,k]) for k in(0,1)],-1)
def outline(p,tol=.35):
    p=dense(p); i=len(p)//5; p=np.roll(p,-i,0); t=p[1]-p[-1]; t/=np.hypot(*t); return fit(np.r_[p,p[:1]],t,-t,tol)
def d(cs,f):
    s='M'+'{} {}'.format(*f(cs[0][0]))
    for c in cs: s+='C'+' '.join('{} {}'.format(*f(v)) for v in c[1:])
    return s+'Z'
if __name__=='__main__':
    b,t=map(outline,build()); print(len(b),len(t),'curves')
    g=lambda v:tuple(f'{x:g}' for x in(round(256+v[0],1),round(256-v[1],1)))
    B,T=d(b,g),d(t,g)
    open('mark.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">\n<rect width="512" height="512" fill="#351337"/>\n<path d="{B}" fill="#dfc6fb"/>\n<path d="{T}" fill="#ffe278"/>\n</svg>\n')
    al=np.concatenate([bz(c,np.linspace(0,1,50)) for c in b+t]); lo,hi=al.min(0),al.max(0); k=48/(hi-lo)[0]
    h=lambda v:tuple(f'{x:g}' for x in(round((v[0]-lo[0])*k,2),round((hi[1]-v[1])*k,2)))
    print('viewBox 0 0 48',round((hi-lo)[1]*k,2)); print(d(b,h)); print(d(t,h))
