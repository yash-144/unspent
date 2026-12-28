# The Unspent boomerang. Change build()'s numbers, then run this, fit.py for
# mark.svg, and render.py in Blender for the 3D version:
#   blender -b -P render.py -- "$PWD/logo-transparent.png" 1024 0
import numpy as np, json
def rnd(p,r=10):
    """Round the hard corners at the cut."""
    q=[p[0]]
    for a in p[1:]:
        if np.hypot(*(a-q[-1]))>.6: q.append(a)
    if np.hypot(*(q[0]-q[-1]))<.6: q.pop()
    q=np.array(q); n=len(q); d=np.roll(q,-1,0)-q; an=np.arctan2(d[:,1],d[:,0]); turn=np.abs((an-np.roll(an,1)+np.pi)%(2*np.pi)-np.pi)
    drop=np.zeros(n,bool); arcs={}
    for i in np.where(turn>.7)[0]:
        def walk(step):
            l=0;j=i
            while l<r: k=(j+step)%n; l+=np.hypot(*(q[k]-q[j])); drop[j]=True; j=k
            return q[j]
        A,B=walk(-1),walk(1); t=np.linspace(0,1,14)[1:-1,None]
        arcs[i]=(1-t)**2*A+2*t*(1-t)*q[i]+t**2*B
    out=[]
    for i in range(n):
        if i in arcs: out+=list(arcs[i])
        elif not drop[i]: out.append(q[i])
    return np.array(out)
def build(open_deg=90,soft=80,L=310,w0=60,w1=42,rot=196,tl=2.4,cut=.53,gap=17,bulge=0,skew=.15,size=512,fill=.8):
    m=1/np.tan(np.radians(open_deg/2))            # arm slope
    x=np.linspace(-600,600,24001); y=m*np.sqrt(x**2+soft**2)
    s=np.r_[0,np.cumsum(np.hypot(np.diff(x),np.diff(y)))]; s-=s[len(s)//2]
    def c(t): return np.stack([np.interp(t,s,x),np.interp(t,s,y)],-1)
    def nrm(t):
        d=c(t+.5)-c(t-.5); d/=np.linalg.norm(d,axis=-1,keepdims=True); return np.stack([-d[...,1],d[...,0]],-1)
    end=tl*w1
    def w(t):
        u=np.abs(t); q=np.clip((u-(L-end))/end,0,1)
        return (w1+(w0-w1)*(1-np.clip(u/L,0,1)**1.5))*np.sqrt(np.clip(1-q**2.5,0,1))
    P=lambda t,v: c(t)+v[...,None]*nrm(t)
    t0=cut*L
    def cutline(off):
        q=np.linspace(1,-1,25); t=t0+off+bulge*(1-q**2)+skew*w(np.array([t0]))[0]*q; return P(t,q*w(t))
    #np.sign(np.linspace(a,b,240))*L*np.sin(np.linspace(np.arcsin(a/L),np.arcsin(b/L),240)*np.sign(np.linspace(a,b,240)))
    seg=lambda a,b,k:(lambda t:P(t,k*w(t)))(L*np.sin(np.linspace(np.arcsin(np.clip(a/L,-1,1)),np.arcsin(np.clip(b/L,-1,1)),240)))
    sk=skew*w(np.array([t0]))[0]
    body=np.r_[seg(-L,t0+sk,1)[1:-1],cutline(0),seg(t0-sk,-L,-1)[1:]]
    tip=np.r_[seg(t0+gap+sk,L,1)[1:],seg(L,t0+gap-sk,-1)[1:-1],cutline(gap)[::-1]]
    r=np.radians(-rot); R=np.array([[np.cos(r),-np.sin(r)],[np.sin(r),np.cos(r)]])
    body,tip=body@R.T,tip@R.T
    al=np.r_[body,tip]; lo,hi=al.min(0),al.max(0); k=size*fill/(hi-lo).max(); mid=(lo+hi)/2
    f=lambda p:(p-mid)*k
    return rnd(f(body)),rnd(f(tip))                          # centred, y up
if __name__=='__main__':
    b,t=build(); json.dump({'body':b.tolist(),'tip':t.tolist()},open('shape.json','w'))
