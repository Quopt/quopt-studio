// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// This file is part of Quopt Studio. It is dual licensed. You may use it
// under the terms of:
//   - the GNU Affero General Public License, version 3, as published by the
//     Free Software Foundation (see the LICENSE file), or
//   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
//
// This program is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
// FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
//
// Water over land for the 3D water block (ADR-0047). Made for WebAssembly, without a library:
//   F="--target=wasm32 -O3 -ffast-math -msimd128 -mbulk-memory -nostdlib -ffreestanding -Wl,--no-entry -Wl,-z,stack-size=65536 -Wall"
//   clang $F -mrelaxed-simd -o compute/water.wasm compute/water.c
//   clang $F -o compute/water-plain.wasm compute/water.c        # for a browser without relaxed SIMD
//
// 2D shallow water: first-order finite volume, HLL flux, hydrostatic reconstruction
// (Chen and Noelle 2017, exact for thin flow on steep slopes), implicit Manning friction, rain, soil infiltration, wind stress.
#define EXP(n) __attribute__((export_name(#n)))
#define G 9.81f
#define DRY 1e-4f
extern unsigned char __heap_base;
typedef float f32;
static f32 *Z,*H,*U,*V,*N,*S,*F,*HM,*TA,*RF; static unsigned char *T;
static f32 *f0,*f1,*f2,*g0,*g1,*g2,*g0n,*g1n,*g2n,*rh,*ru,*rv; 
static int nx,ny; static f32 dx; static unsigned char *W,*W2,*RW; static int KL[4096],KR[4096]; static f32 *NI; static int tileAge=0; static int *BC,nBC=0;
static f32 rain=0,windx=0,windy=0; static double tnow=0,sumRain=0,sumInf=0,sumOut=0;
static f32 lev[8];
// measuring lines: volume that passed the face left of column a (o=0, rows b..c) or below row a (o=1, columns b..c), x cell size
static int gn=0,go[16],ga[16],gb[16],gc_[16];static double gv[16];
static inline f32 fmx(f32 a,f32 b){return a>b?a:b;} static inline f32 fmn(f32 a,f32 b){return a<b?a:b;}
#define SQ(x) __builtin_sqrtf(x)
EXP(init) int init(int x,int y,f32 d){nx=x;ny=y;dx=d;unsigned long p=((unsigned long)&__heap_base+15)&~15ul;int n=x*y;
 unsigned long need=p+(unsigned long)n*4*12+n+(unsigned long)(x+8)*4*20+(unsigned long)3*y*((x+7)>>3)+4096; long pg=(need>>16)+2-__builtin_wasm_memory_size(0); if(pg>0)__builtin_wasm_memory_grow(0,pg);
#define A(v,c) v=(f32*)p;p+=((unsigned long)(c)*4+15)&~15ul;for(int i=0;i<(c);i++)v[i]=0;
 A(Z,n)A(H,n)A(U,n)A(V,n)A(N,n)A(S,n)A(F,n)A(HM,n)A(TA,n)A(NI,n)A(RF,n) for(int i=0;i<n;i++)RF[i]=1;
 int m=x+8;A(f0,m)A(f1,m)A(f2,m)A(g0,m)A(g1,m)A(g2,m)A(g0n,m)A(g1n,m)A(g2n,m)A(rh,m)A(ru,m)A(rv,m)
 BC=(int*)p;p+=(unsigned long)n*4;nBC=0;tileAge=0;W=(unsigned char*)p;p+=y*((x+7)>>3);W2=(unsigned char*)p;p+=y*((x+7)>>3);RW=(unsigned char*)p;p+=y*((x+7)>>3);T=(unsigned char*)p;for(int i=0;i<n;i++)T[i]=0;gn=0;tnow=sumRain=sumInf=sumOut=0;return n;}
EXP(ptr) void* ptr(int k){void*a[]={Z,H,U,V,N,S,F,HM,TA,T,RF};return a[k];}
EXP(gauge) void gauge(int o,int a,int b,int c){go[gn]=o;ga[gn]=a;gb[gn]=b;gc_[gn]=c;gv[gn++]=0;}
EXP(passed) double passed(int k){return gv[k];}
EXP(forcing) void forcing(f32 r,f32 wx,f32 wy){rain=r;windx=wx;windy=wy;}
EXP(level) void level(int k,f32 v){lev[k]=v;}
EXP(stat) double stat(int k){return k==0?tnow:k==1?sumRain:k==2?sumInf:sumOut;}
static inline f32 crt(f32 x){union{f32 f;int i;}u;u.f=x;u.i=(int)((f32)u.i*.33333333f)+0x2a510679;f32 y=u.f;return .33333333f*(2*y+x/(y*y));}
// Flux across a face between L and R; un = normal, ut = transverse velocity. Outputs mass, transverse, and
// normal momentum for both sides (bed slope term included, relative to the cell's own pressure).
static inline void face(const f32*restrict hl,const f32*restrict ul,const f32*restrict vl,const f32*restrict zl,
 const f32*restrict hr,const f32*restrict ur,const f32*restrict vr,const f32*restrict zr,
 const f32*restrict mn,f32*restrict m,f32*restrict nl,f32*restrict nr,f32*restrict t,int n){f32 ix=1.f/dx;
 #pragma clang loop vectorize(enable)
 for(int i=0;i<n;i++){f32 wl=hl[i]+zl[i],wr=hr[i]+zr[i];f32 zm=fmn(fmx(zl[i],zr[i]),fmn(wl,wr));f32 a=fmx(0,fmn(wl-zm,hl[i])),b=fmx(0,fmn(wr-zm,hr[i]));
  f32 ua=ul[i],ub=ur[i];f32 ca=SQ(G*a),cb=SQ(G*b);
  f32 sl=fmn(fmn(ua-ca,ub-cb),0),sr=fmx(fmx(ua+ca,ub+cb),0);f32 d=sr-sl;f32 q=1.f/fmx(d,1e-6f);
  f32 qa=a*ua,qb=b*ub;f32 pa=.5f*G*a*a,pb=.5f*G*b*b;
  f32 M=(sr*qa-sl*qb+sl*sr*(b-a))*q;f32 P=(sr*(qa*ua+pa)-sl*(qb*ub+pb)+sl*sr*(qb-qa))*q;
  // where the water steps down over the bed (no backwater), friction sets the flow: never more than Manning
  f32 s=(wl-wr)*ix,up=s>0?hl[i]:hr[i],as=s<0?-s:s;f32 c3=crt(fmx(up,DRY));f32 qm=up*c3*c3*SQ(as)*mn[i];qm=a*b<=0?qm:1e9f;M=fmx(-qm,fmn(qm,M));
  m[i]=M;nl[i]=P+.5f*G*((hl[i]+a)*(zm-zl[i])-hl[i]*hl[i]);nr[i]=P+.5f*G*((hr[i]+b)*(zm-zr[i])-hr[i]*hr[i]);t[i]=M>0?M*vl[i]:M*vr[i];}
}

static inline int imn(int a,int b){return a<b?a:b;} static inline int imx(int a,int b){return a>b?a:b;}
static f32 step(f32 dt){f32 r=dt/dx,vm=1e-3f;
 // g*: flux through the lower face of the current row, from the previous row's upper face
 for(int i=0;i<nx;i++)g0[i]=g2[i]=rv[i]=0;int dirty=0;
 // blocks of 8 x 8 cells that hold water, border open water, or get rain; the rest is skipped
 int nb=(nx+7)>>3,nt=(ny+7)>>3;
 if(tileAge%6==0||rain>0){ // water moves at most one cell per step, so only blocks next to active ones can change
  int first=tileAge==0||rain>0;for(int i=0;i<nb*nt;i++)W2[i]=0;
  for(int q=0;q<nt;q++)for(int k=0;k<nb;k++){int c=first;if(!c)for(int j=imx(0,q-1);j<=imn(nt-1,q+1);j++)for(int l=imx(0,k-1);l<=imn(nb-1,k+1);l++)c|=W[j*nb+l];if(!c)continue;
   c=0;int e=imn(nx,(k+1)*8),ye=imn(ny,(q+1)*8);for(int y=q*8;y<ye&&!c;y++){f32*h=H+y*nx;unsigned char*t=T+y*nx;for(int i=k*8;i<e;i++)c|=((t[i]==0)&((rain>0)|(h[i]>0)))|((t[i]>>3)&(h[i]>0));}W2[q*nb+k]=c;}
  unsigned char*w=W;W=W2;W2=w;
  for(int q=0;q<nt;q++){int l=nb,r=-1;for(int j=imx(0,q-1);j<=imn(nt-1,q+1);j++)for(int k=0;k<nb;k++)if(W[j*nb+k]){l=imn(l,k);r=imx(r,k);}KL[q]=imx(0,l-1);KR[q]=imn(nb-1,r+1);if(r<0){KL[q]=0;KR[q]=-1;}}
  for(int i=0;i<nb*ny;i++)RW[i]=0;}
 for(int y=0;y<ny;y++){unsigned char*r=RW+y*nb,*w=W+(y>>3)*nb,*a=W+imx(0,(y>>3)-1)*nb,*b=W+imn(nt-1,(y>>3)+1)*nb;f32*h=H+y*nx;unsigned char*t=T+y*nx;
  for(int k=KL[y>>3];k<=KR[y>>3];k++){r[k]=0;if(!(w[k]|a[k]|b[k]|(k?w[k-1]|a[k-1]|b[k-1]:0)|(k<nb-1?w[k+1]|a[k+1]|b[k+1]:0)))continue;if(rain>0){r[k]=w[k];continue;}int e=imn(nx,k*8+8);f32 m=0;for(int i=k*8;i<e;i++)m+=(t[i]==0||t[i]>8)?h[i]:0;r[k]=m>0;}}
 tileAge++;int p0=0,p1=nx,pp0=0,pp1=nx;
 for(int y=0;y<ny;y++){f32*h=H+y*nx,*u=U+y*nx,*v=V+y*nx,*z=Z+y*nx;
  unsigned char*w0=RW+imx(0,y-1)*nb,*w1=RW+y*nb,*w2=RW+imn(ny-1,y+1)*nb;
  int any=0,c0=nx,c1=0;int ka=KL[y>>3],kb=KR[y>>3]+1;for(int k=ka;k<kb;k++)if(w0[k]|w1[k]|w2[k]){any=1;if(c0==nx)c0=imx(0,k*8-8);c1=imn(nx,k*8+16);}if(!any&&!dirty)continue;dirty=any;
  {int l=imn(c0,imn(p0,pp0)),r=imx(c1,imx(p1,pp1));if(r>l){int z=(r-l)*4;__builtin_memset(g0n+l,0,z);__builtin_memset(g1n+l,0,z);__builtin_memset(g2n+l,0,z);__builtin_memset(ru+l,0,z);}pp0=p0;pp1=p1;p0=c0;p1=c1;}
  if(any)for(int k=ka;k<kb;){
#define ON(j) (w0[j]|w1[j]|w2[j])
#define NEAR(j) (ON(j)||(j>0&&ON(j-1))||(j<nb-1&&ON(j+1)))
  if(!NEAR(k)){k++;continue;}int k0=k;while(k<kb&&NEAR(k))k++;int x0=k0*8,x1=imn(nx,k*8)-1,w=x1-x0+1;
  f0[x0]=f1[x0]=f2[x0]=rh[x0]=0;f0[x1+1]=f1[x1+1]=f2[x1+1]=rh[x1+1]=0;
  if(w>1)face(h+x0,u+x0,v+x0,z+x0,h+x0+1,u+x0+1,v+x0+1,z+x0+1,NI+y*nx+x0,f0+x0+1,f1+x0+1,rh+x0+1,f2+x0+1,w-1);
  if(y<ny-1)face(h+x0,v+x0,u+x0,z+x0,h+nx+x0,v+nx+x0,u+nx+x0,z+nx+x0,NI+y*nx+x0,g0n+x0,g1n+x0,ru+x0,g2n+x0,w);
  for(int q=0;q<gn;q++){if(go[q]==0){if(y>=gb[q]&&y<=gc_[q]&&ga[q]>=x0&&ga[q]<=x1)gv[q]+=f0[ga[q]]*dt;}else if(y==ga[q])for(int i=imx(x0,gb[q]);i<=imn(x1,gc_[q]);i++)gv[q]+=g0n[i]*dt;}
  // rv holds the normal term for this row's lower face, seen from this row
  f32*S_=S+y*nx,*F_=F+y*nx,*N_=N+y*nx,*R_=RF+y*nx;f32 rd=rain*dt;
  f32 sr=0,si=0,mx=0;
  #pragma clang loop vectorize(enable)
  for(int i=x0;i<=x1;i++){f32 h0=h[i];
   f32 h1=h0-r*(f0[i+1]-f0[i]+g0n[i]-g0[i]);
   f32 qx=h0*u[i]-r*(f1[i+1]-rh[i]+g2n[i]-g2[i]);
   f32 qy=h0*v[i]-r*(g1n[i]-rv[i]+f2[i+1]-f2[i]);
   h1=fmx(h1,0);qx+=dt*windx*(h1>.05f?1.f:0.f);qy+=dt*windy*(h1>.05f?1.f:0.f);
   f32 k=fmx(h1,DRY);f32 rk=1.f/k;f32 ux=qx*rk,uy=qy*rk;f32 sp=SQ(ux*ux+uy*uy);
   f32 k43=k*crt(k);
   f32 fr=.5f*(1.f+SQ(1.f+4.f*dt*G*N_[i]*N_[i]*sp/k43));fr=1.f/fr;ux*=fr;uy*=fr;
   f32 w=h1>DRY*5?1.f:0.f;ux*=w;uy*=w;
   ux=fmx(-20,fmn(20,ux));uy=fmx(-20,fmn(20,uy));
   f32 rn=rd*R_[i];f32 h2=h1+rn;f32 in=fmn(fmn(F_[i]*dt,S_[i]),h2);h2-=in;S_[i]-=in;sr+=rn;si+=in;
   h[i]=h2;u[i]=ux;v[i]=uy;
   f32 au=ux<0?-ux:ux,av=uy<0?-uy:uy;mx=fmx(mx,(au>av?au:av)+SQ(G*h2));}
  sumRain+=sr;sumInf+=si;if(mx>vm)vm=mx;}
  f32*q=g0;g0=g0n;g0n=q;q=g2;g2=g2n;g2n=q;q=rv;rv=ru;ru=q;
 }
 return vm;}
// T: 0 = normal, 1..7 = open water held at lev[T]
static void bc(int all){int n=all?nx*ny:nBC;for(int j=0;j<n;j++){int i=all?j:BC[j];int k=T[i]&7;if(k){H[i]=fmx(lev[k]-Z[i],0);U[i]*=.9f;V[i]*=.9f;}}}
static void stats(void){bc(1);int n=nx*ny;f32 t=(f32)tnow;for(int i=0;i<n;i++){f32 h=H[i];if(h>HM[i])HM[i]=h;if(h>.1f&&TA[i]==0)TA[i]=t+1;}}
static f32 vmax=0;
EXP(reset) void reset(void){vmax=0;tnow=sumRain=sumInf=sumOut=0;}
// Runs until t1 (seconds) and returns the number of steps
EXP(run) int run(double t1,int maxSteps){int c=0;if(vmax==0){tileAge=0;for(int i=0;i<nx*ny;i++)NI[i]=1.f/fmx(N[i],.005f);int n=nx*ny;for(int y=0;y<ny;y++)for(int x=0;x<nx;x++){int i=y*nx+x;if(T[i]&&((x&&!T[i-1])||(x<nx-1&&!T[i+1])||(y&&!T[i-nx])||(y<ny-1&&!T[i+nx]))){T[i]|=8;BC[nBC++]=i;}}f32 m=1e-3f;bc(1);for(int i=0;i<n;i++)m=fmx(m,SQ(G*H[i])+fmx(SQ(U[i]*U[i]),SQ(V[i]*V[i])));vmax=m;}
 while(tnow<t1-1e-6&&c<maxSteps){f32 dt=.45f*dx/fmx(vmax,.3f);if(dt>20)dt=20;if(tnow+dt>t1)dt=t1-tnow;vmax=step(dt);bc(0);tnow+=dt;c++;}
 return c;}
EXP(stats) void stats_(void){stats();}
