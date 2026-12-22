"""
Step 2: trains the reader (two small convolutions and one layer, 8,540 weights) and writes them as one byte each to net.json, the
page's NET. About two minutes on a CPU. The weights in the page read 98.97% of MNIST's 10,000 test digits.
"""
import numpy as np,jax,jax.numpy as jnp,time,json,base64
D=np.load('digits.npz');X=np.concatenate([D['xtr'],D['xstr']]).astype(np.float32)/255;Y=np.concatenate([D['ytr'],D['ystr']])
te=jnp.array(D['xte']/255.,jnp.float32);se=jnp.array(D['xste']/255.,jnp.float32)
k=jax.random.PRNGKey(0);A,B=10,20
def init(k):
    a,b,c=jax.random.split(k,3);return[jax.random.normal(a,(5,5,1,A))*.2,jnp.zeros(A),jax.random.normal(b,(5,5,A,B))*.09,jnp.zeros(B),jax.random.normal(c,(320,10))*.08,jnp.zeros(10)]
conv=lambda x,w:jax.lax.conv_general_dilated(x,w,(1,1),'VALID',dimension_numbers=('NHWC','HWIO','NHWC'))
def f(p,x,key=None):
    x=x[...,None];x=jax.nn.relu(conv(x,p[0])+p[1]);x=jax.lax.reduce_window(x,-jnp.inf,jax.lax.max,(1,2,2,1),(1,2,2,1),'VALID')
    x=jax.nn.relu(conv(x,p[2])+p[3]);x=x.reshape(x.shape[0],-1)
    if key is not None:x=x*jax.random.bernoulli(key,.8,x.shape)/.8
    return x@p[4]+p[5]
def loss(p,x,y,key):
    l=jax.nn.log_softmax(f(p,x,key));o=jax.nn.one_hot(y,10)*.96+.004;return -(o*l).sum(-1).mean()
@jax.jit
def step(p,m,v,t,x,y,key,lr):
    g=jax.grad(loss)(p,x,y,key);m=[.9*a+.1*b for a,b in zip(m,g)];v=[.999*a+.001*b*b for a,b in zip(v,g)]
    return[a-lr*(b/(1-.9**t))/(jnp.sqrt(c/(1-.999**t))+1e-8) for a,b,c in zip(p,m,v)],m,v
ev=jax.jit(lambda p,x:f(p,x).argmax(-1))
p=init(k);m=[a*0 for a in p];v=[a*0 for a in p];t=0;E=14;n=len(X);bs=128;T=E*(n//bs);r=np.random.default_rng(0);t0=time.time()
for e in range(E):
    I=r.permutation(n)
    for i in range(n//bs):
        j=I[i*bs:(i+1)*bs];x=X[j]
        x=np.roll(x,(r.integers(-1,2),r.integers(-1,2)),(1,2));t+=1;k,s=jax.random.split(k)
        p,m,v=step(p,m,v,t,x,Y[j],s,.003*.5*(1+np.cos(np.pi*t/T))+1e-5)
    print(e,float((ev(p,te)==D['yte']).mean()),float((ev(p,se)==D['yste']).mean()),round(time.time()-t0),flush=True)
    if time.time()-t0>400:break
# int8
o=[];q=[]
for a in p:
    a=np.array(a);s=float(np.abs(a).max()/127);b=np.round(a/s).astype(np.int8);o.append({'s':round(s,7),'b':base64.b64encode(b.tobytes()).decode()});q.append(jnp.array(b*s,jnp.float32))
print('int8',float((ev(q,te)==D['yte']).mean()),float((ev(q,se)==D['yste']).mean()));json.dump(o,open('net.json','w'));print(len(json.dumps(o)))
