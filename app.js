(function(){
'use strict';
const THREE=window.THREE;

/* =====================================================================
   Utilities & noise
   ===================================================================== */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const wrapPi=a=>{while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a;};
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

const WORLD_SEED=Math.floor(Math.random()*1e9);
const rng0=mulberry32(WORLD_SEED);
const perm=new Uint8Array(512);
(function(){const p=[];for(let i=0;i<256;i++)p[i]=i;
  for(let i=255;i>0;i--){const j=Math.floor(rng0()*(i+1));const t=p[i];p[i]=p[j];p[j]=t;}
  for(let i=0;i<512;i++)perm[i]=p[i&255];})();
const GR=[[1,1],[-1,1],[1,-1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]];
const F2=0.5*(Math.sqrt(3)-1),G2=(3-Math.sqrt(3))/6;
function noise2(xin,yin){ // simplex 2D
  let n0=0,n1=0,n2=0;
  const s=(xin+yin)*F2,i=Math.floor(xin+s),j=Math.floor(yin+s);
  const t=(i+j)*G2,x0=xin-(i-t),y0=yin-(j-t);
  let i1,j1; if(x0>y0){i1=1;j1=0;}else{i1=0;j1=1;}
  const x1=x0-i1+G2,y1=y0-j1+G2,x2=x0-1+2*G2,y2=y0-1+2*G2;
  const ii=i&255,jj=j&255;
  const g0=GR[perm[ii+perm[jj]]&7],g1=GR[perm[ii+i1+perm[jj+j1]]&7],g2=GR[perm[ii+1+perm[jj+1]]&7];
  let t0=0.5-x0*x0-y0*y0; if(t0>0){t0*=t0;n0=t0*t0*(g0[0]*x0+g0[1]*y0);}
  let t1=0.5-x1*x1-y1*y1; if(t1>0){t1*=t1;n1=t1*t1*(g1[0]*x1+g1[1]*y1);}
  let t2=0.5-x2*x2-y2*y2; if(t2>0){t2*=t2;n2=t2*t2*(g2[0]*x2+g2[1]*y2);}
  return 50*(n0+n1+n2);
}
function fbm(x,y){return (noise2(x,y)+0.5*noise2(x*2+17.3,y*2+5.1)+0.25*noise2(x*4+41.7,y*4+23.9))/1.75;}

/* =====================================================================
   Renderer / scene
   ===================================================================== */
const canvas=document.getElementById('c');
const renderer=window.__SLOWROADS_RENDERER;
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.setSize(innerWidth,innerHeight);
if(renderer.shadowMap){renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;}
if(window.__SLOWROADS_WEBGPU_ACTIVE){
  // The WebGPU render pipeline applies its own filmic shoulder; avoid a second ACES pass.
  renderer.toneMapping=THREE.NoToneMapping;
  renderer.toneMappingExposure=1.0;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
}

// "Computed radius is NaN": zero the bad values so the mesh still has usable bounds, and report which geometry it was.
(function(){
  const proto=THREE.BufferGeometry&&THREE.BufferGeometry.prototype;if(!proto)return;
  const compute=proto.computeBoundingSphere;let reported=0;
  proto.computeBoundingSphere=function(){
    const position=this.attributes&&this.attributes.position,a=position&&position.array;let bad=0;
    if(a)for(let i=0;i<a.length;i++)if(!Number.isFinite(a[i])){a[i]=0;bad++;}
    if(bad){
      position.needsUpdate=true;
      if(reported++<4)console.warn('[SlowRoads] NaN geometry: '+bad+' bad values, '+a.length/3+' vertices, attributes '+Object.keys(this.attributes).join(',')+'\n'+new Error().stack);
    }
    return compute.call(this);
  };
})();

const scene=new THREE.Scene();
scene.fog=new THREE.FogExp2(0xbfe0f5,0.0032);
scene.background=new THREE.Color(0xbfe0f5);
const camera=new THREE.PerspectiveCamera(66,innerWidth/innerHeight,0.6,3600);
scene.add(camera);

const hemi=new THREE.HemisphereLight(0xffffff,0x85806f,0.82); scene.add(hemi);
const dirLight=new THREE.DirectionalLight(0xffffff,1.12);
dirLight.castShadow=true;
dirLight.shadow.mapSize.set(2048,2048);
const sc=dirLight.shadow.camera; sc.left=-70;sc.right=70;sc.top=70;sc.bottom=-70;sc.near=10;sc.far=320;
dirLight.shadow.bias=-0.0008;
scene.add(dirLight,dirLight.target);

/* =====================================================================
   Biomes
   ===================================================================== */
const hex=h=>new THREE.Color(h);
const BIOMES={
  hills:{id:'hills',name:'Savanna',amp:20,f:0.010,ridge:1.0,
    c1:hex(0x5c9b3d),c2:hex(0x8cbd57),cVerge:hex(0x86a05a),cLow:hex(0x3f7d3b),lowAt:-9,
    cRock:hex(0x8d8b78),rockAt:22,cFar:hex(0x4a7f6a),tint:hex(0xffffff),tintK:0,ground:hex(0x5a6a45)},
  forest:{id:'forest',name:'Forest',amp:22,f:0.012,ridge:0.95,
    c1:hex(0x315f3b),c2:hex(0x56834c),cVerge:hex(0x466f3f),cLow:hex(0x294d32),lowAt:-11,
    cRock:hex(0x777b68),rockAt:24,cFar:hex(0x355b4c),tint:hex(0xe3f1df),tintK:0.08,ground:hex(0x3d5d38)},
  desert:{id:'desert',name:'Desert Dunes',amp:17,f:0.008,ridge:0.8,
    c1:hex(0xe7c283),c2:hex(0xd09a58),cVerge:hex(0xd9b878),cLow:hex(0xc98a4c),lowAt:-7,
    cRock:hex(0xa8643d),rockAt:14,cFar:hex(0xb87a6a),tint:hex(0xffcf94),tintK:0.28,ground:hex(0x8a6d46)},
  snow:{id:'snow',name:'Tundra',amp:70,f:0.005,ridge:2.2,
    c1:hex(0xf3f7fc),c2:hex(0xd8e5f3),cVerge:hex(0xe4edf6),cLow:hex(0xaec2d8),lowAt:-14,
    cRock:hex(0x7b8796),rockAt:52,cFar:hex(0x9fb3cc),tint:hex(0xdfeaff),tintK:0.32,ground:hex(0x9fb0c4)},
  coastal:{id:'coastal',name:'Coastal Highway',amp:8,f:0.006,ridge:0.22,
    c1:hex(0xd8c18e),c2:hex(0xc8b17d),cVerge:hex(0xb8aa78),cLow:hex(0x8b9d72),lowAt:-8,
    cRock:hex(0x8b8271),rockAt:16,cFar:hex(0x4c8ca0),tint:hex(0xd8edf2),tintK:0.12,ground:hex(0xb4a77b)},
  city:{id:'city',name:'Urban',amp:1.2,f:0.014,ridge:0.05,
    c1:hex(0x777d82),c2:hex(0x858b90),cVerge:hex(0x777d82),cLow:hex(0x70767b),lowAt:-100,
    cRock:hex(0x85898d),rockAt:1000,cFar:hex(0x858b90),tint:hex(0xffffff),tintK:0,ground:hex(0x747a7f)}
};
let biome=BIOMES.hills;

function worldH(x,z){
  const B=biome;
  if(B.id==='city')return 0;
  if(B.id==='desert'){
    const n=noise2(x*0.006,z*0.011)+0.4*noise2(x*0.02,z*0.02);
    return (1-Math.abs(n))*B.amp-B.amp*0.45;
  }
  if(B.id==='snow'){
    const n=fbm(x*0.005,z*0.005),r=1-Math.abs(n);
    return r*r*B.amp-B.amp*0.3;
  }
  if(B.id==='coastal')return fbm(x*0.0035,z*0.0045)*B.amp*0.45;
  return fbm(x*B.f,z*B.f)*B.amp;
}
function terrY(ad,ry,x,z){
  if(ad<=3.4) return ry-0.35;
  if(ad<=4.4) return ry-0.35+0.27*(ad-3.4);
  let y=ry-0.08;
  const b=smooth(5,45,ad); if(b>0) y+=b*worldH(x,z);
  const rg=smooth(80,180,ad);
  if(rg>0) y+=rg*(12+22*(0.5+0.5*noise2(x*0.004+9,z*0.004+3)))*biome.ridge;
  return y;
}

/* =====================================================================
   Infinite road (center-line points)
   ===================================================================== */
const GRAV=20, STEP=4, N=16;
const pts=[];
let curveMul=1; // "Curve density" slider (1 = the original road)
function roadK(s){
  const fm=Math.max(0.55,Math.sqrt(curveMul)); // more density = tighter AND more frequent bends
  const k=curveMul*0.0042*(noise2(s*0.0014*fm,3.3)+0.45*noise2(s*0.0042*fm+50,7.7));
  const lim=0.0044*curveMul;
  return clamp(k,-lim,lim);
}
function bumpH(s){ // v3.2: occasional road humps that launch a fast car
  const seg=Math.floor(s/150);if(seg<2)return 0;
  const fr=v=>v-Math.floor(v),u=fr(Math.sin(seg*12.9898+78.233)*43758.5453);
  if(u>0.3)return 0;
  const c=seg*150+40+fr(u*97.3)*70,H=1.1+fr(Math.sin(seg*5.7)*9999)*0.9,L=26,x=s-c;
  return Math.abs(x)<L/2?H*0.5*(1+Math.cos(2*Math.PI*x/L)):0;
}
function roadY(s){
  const profile=bumpH(s)+14*noise2(s*0.0016+10,1.7)+4.5*noise2(s*0.006+20,9.1)+1.1*noise2(s*0.02+7,4.2);
  // City streets are level. Ease the existing road into the flat urban grade when switching biomes.
  if(biome.id==='city')return profile*(1-smooth(0,90,s-car.idx*STEP));
  return profile;
}
function ensurePoints(n){
  while(pts.length<=n){
    const i=pts.length,s=i*STEP,k=roadK(s);
    if(i===0){pts.push({x:0,y:roadY(0),z:0,h:0,k:k});}
    else{
      const q=pts[i-1],hm=q.h+0.5*k*STEP;
      pts.push({x:q.x+Math.sin(hm)*STEP,z:q.z+Math.cos(hm)*STEP,y:roadY(s),h:q.h+k*STEP,k:k});
    }
  }
}
function nearestIdx(x,z,hint){
  let i=clamp(hint|0,0,1e9); ensurePoints(i+4);
  for(let g=0;g<250;g++){
    const p=pts[i],q=pts[i+1];
    const sx=q.x-p.x,sz=q.z-p.z;
    const t=((x-p.x)*sx+(z-p.z)*sz)/(sx*sx+sz*sz);
    if(t>1){i++;ensurePoints(i+4);}
    else if(t<0&&i>0){i--;}
    else break;
  }
  return i;
}
/* Vehicle ground height: a smooth surface through the same grid points the terrain mesh is built from.
   Sampling the mesh's flat triangles (or the road's 4 m straight segments) made the car's height and tilt
   change in steps at every edge; this curve has no such corners and stays within a few cm of what is drawn. */
const catmull=(a,b,c,d,t)=>0.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t);
const roadSurfaceY=(i,t)=>catmull(pts[Math.max(i-1,0)].y,pts[i].y,pts[i+1].y,pts[i+2].y,t);
// Where (x,z) falls in the terrain grid: row i, fraction t towards row i+1, lateral offset d.
// Grid rows fan out on bends, so this differs from the nearest point on the centre line away from the road.
function gridCoord(x,z,i){
  const ahead=p=>(x-p.x)*Math.sin(p.h)+(z-p.z)*Math.cos(p.h);
  ensurePoints(i+4);
  for(let n=0;n<60;n++){
    if(i>0&&ahead(pts[i])<0)i--;
    else if(ahead(pts[i+1])>0){i++;ensurePoints(i+4);}
    else break;
  }
  const p=pts[i],q=pts[i+1];
  const f=t=>{const h=lerp(p.h,q.h,t);return (x-lerp(p.x,q.x,t))*Math.sin(h)+(z-lerp(p.z,q.z,t))*Math.cos(h);};
  let lo=0,hi=1,t=0.5;
  for(let n=0;n<14;n++){t=(lo+hi)/2;if(f(t)>0)lo=t;else hi=t;}
  const h=lerp(p.h,q.h,t);
  return {i:i,t:t,d:(x-lerp(p.x,q.x,t))*-Math.cos(h)+(z-lerp(p.z,q.z,t))*Math.sin(h)};
}
function terrainSurfaceY(x,z,hint){
  const g=gridCoord(x,z,hint),d=g.d,last=OFFS.length-1;
  if(Math.abs(d)>=OFFS[last])return null;
  let c=0;while(c<last-1&&d>=OFFS[c+1])c++;
  const c0=Math.max(0,c-1),c3=Math.min(last,c+2),d0=OFFS[c0],d1=OFFS[c],d2=OFFS[c+1],d3=OFFS[c3];
  const u=(d-d1)/(d2-d1),u2=u*u,u3=u2*u;
  const vy=(p,dv)=>terrY(Math.abs(dv),p.y,p.x-Math.cos(p.h)*dv,p.z+Math.sin(p.h)*dv);
  const across=row=>{   // cubic across the unevenly spaced columns
    const p=pts[Math.max(row,0)],y0=vy(p,d0),y1=vy(p,d1),y2=vy(p,d2),y3=vy(p,d3);
    const m1=(y2-y0)/(d2-d0)*(d2-d1),m2=(y3-y1)/(d3-d1)*(d2-d1);
    return (2*u3-3*u2+1)*y1+(u3-2*u2+u)*m1+(-2*u3+3*u2)*y2+(u3-u2)*m2;
  };
  return catmull(across(g.i-1),across(g.i),across(g.i+1),across(g.i+2),g.t);
}
/* The height of the terrain triangles actually drawn under (x,z), or null where there are none. The smooth
   surface above can dip under them in hollows, and far out on the inside of a bend the road-relative grid folds
   over itself; in both cases the car must stay on the highest ground that is visible, not inside it. */
function drawnGroundY(x,z){
  const cc=Math.floor(car.idx/N),lo=Math.max(0,cc-BACK)*N,hi=Math.min((cc+AHEAD+1)*N,pts.length-1),last=OFFS.length-1;
  const coast=biome.id==='coastal';
  const vert=(p,d)=>{const vx=p.x-Math.cos(p.h)*d,vz=p.z+Math.sin(p.h)*d;return {x:vx,z:vz,y:coast&&d< -27?p.y-0.32:terrY(Math.abs(d),p.y,vx,vz)};};
  const inTri=(a,b,c)=>{
    const den=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z);if(Math.abs(den)<1e-9)return null;
    const u=((b.z-c.z)*(x-c.x)+(c.x-b.x)*(z-c.z))/den,v=((c.z-a.z)*(x-c.x)+(a.x-c.x)*(z-c.z))/den,w=1-u-v;
    return u<-1e-6||v<-1e-6||w<-1e-6?null:u*a.y+v*b.y+w*c.y;
  };
  let best=null,p=pts[lo],a0=(x-p.x)*Math.sin(p.h)+(z-p.z)*Math.cos(p.h);
  for(let i=lo;i<hi;i++){
    const q=pts[i+1],a1=(x-q.x)*Math.sin(q.h)+(z-q.z)*Math.cos(q.h);
    // Only a strip of quads whose two grid rows pass on opposite sides of the point can contain it.
    if((a0>=0)!==(a1>=0)){
      const t=a0/(a0-a1),h=lerp(p.h,q.h,t);
      const d=(x-lerp(p.x,q.x,t))*-Math.cos(h)+(z-lerp(p.z,q.z,t))*Math.sin(h);
      if(d>=OFFS[0]-4&&d<=OFFS[last]+4){
        let c=0,top=last-1;while(c<top){const m=(c+top+1)>>1;if(OFFS[m]<=d)c=m;else top=m-1;}
        for(let j=Math.max(0,c-1);j<=Math.min(last-1,c+1);j++){
          if(coast&&(OFFS[j]+OFFS[j+1])*0.5< -27)continue;
          const A=vert(p,OFFS[j]),B=vert(p,OFFS[j+1]),C2=vert(q,OFFS[j+1]),D2=vert(q,OFFS[j]);
          let y=inTri(A,B,C2);if(y===null)y=inTri(A,C2,D2);
          if(y!==null&&(best===null||y>best))best=y;
        }
      }
    }
    p=q;a0=a1;
  }
  return best;
}
function groundAt(x,z,hint){
  const i=nearestIdx(x,z,hint),p=pts[i],q=pts[i+1];
  const sx=q.x-p.x,sz=q.z-p.z,l2=sx*sx+sz*sz;
  const t=clamp(((x-p.x)*sx+(z-p.z)*sz)/l2,0,1);
  const cx=p.x+sx*t,cz=p.z+sz*t,inv=1/Math.sqrt(l2);
  const d=(x-cx)*(-sz*inv)+(z-cz)*(sx*inv),ad=Math.abs(d);
  const cy=roadSurfaceY(i,t);
  let y;
  if(ad<3.6) y=cy;
  else if(biome.id==='coastal'&&d< -27){
    // The seaward side has no terrain mesh. Keep its collision surface flat
    // at sea level instead of sampling hidden procedural coastal terrain.
    y=cy+0.025;
  }else{
    // Shoulder: ease from the tarmac onto the terrain surface.
    const k=smooth(3.6,7,ad),edge=cy-0.08*clamp((ad-3.6)/0.8,0,1);
    let ground=k>0?terrainSurfaceY(x,z,i):edge;
    if(ground===null)ground=terrY(ad,cy,x,z);
    y=lerp(edge,ground,k);
    if(k>0){
      // Never below what is drawn. The blend rounds off the crease where the drawn surface takes over.
      const drawn=drawnGroundY(x,z);
      if(drawn!==null){
        const over=drawn-0.06-y,w=0.15;   // up to ~6 cm into the ground is tyre depth, not worth a bump
        const lift=over>=w?over:over>-w?(over+w)*(over+w)/(4*w):0;
        y+=lift*k;
      }
    }
  }
  return {y:y,d:d,i:i,t:t};
}

/* =====================================================================
   Chunk geometry
   ===================================================================== */
const OFFS_SIDE=[3.4,4.4,7,9,11,14,18,23,28,35,42,51,60,72,83,95,110,125,140,160,180,200,225,250,280,310,345,380,425,470,520,580,640,700,800,900];
let OFFS=[...OFFS_SIDE.map(d=>-d).reverse(),0,...OFFS_SIDE];
let WORLD_RADIUS=250;
let PLAYER_LATERAL=0;
let terrainExtent=900;
function ensureLateralWorldExtent(carD){
  // Expand the road-relative terrain grid in streamed 1 km bands as the car
  // moves farther sideways. There is no fixed world edge; only nearby chunks
  // are resident, and the procedural terrain remains deterministic.
  const needed=Math.max(900,Math.ceil((Math.abs(carD)+WORLD_RADIUS+250)/1000)*1000);
  if(needed<=terrainExtent)return false;
  terrainExtent=needed;
  const inner=OFFS.filter(v=>Math.abs(v)<=900),outer=[];
  for(let d=1000;d<=terrainExtent;d+=200){outer.push(-d,d);}
  OFFS=[...inner,...outer].sort((a,b)=>a-b);
  return true;
}
const BACK=8;let AHEAD=26;
/* ===================== v7.0 · graphics core: shared state + procedural surface shaders ===================== */
const GFX={uTime:{value:0},uWet:{value:0},uRain:{value:0},uNight:{value:0},uRefl:{value:null},uVP:{value:new THREE.Matrix4()},uReflOn:{value:0},
  bloomK:0.4,thr:1.2,render:null,fogScale:1};
const GL_NOISE=
'float sr_h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}\n'+
'float sr_vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(sr_h21(i),sr_h21(i+vec2(1.0,0.0)),f.x),mix(sr_h21(i+vec2(0.0,1.0)),sr_h21(i+vec2(1.0,1.0)),f.x),f.y);}\n'+
'float sr_fbm(vec2 p){float a=0.5,s=0.0;for(int i=0;i<4;i++){s+=a*sr_vn(p);p=p*2.03+vec2(17.1,9.2);a*=0.5;}return s;}\n'+
'float sr_g(float x,float s){float t=x/s;return exp(-t*t);}\n';
const GL_ROAD_FN=
'float sr_bh(vec2 p){return sr_vn(p*26.0)*0.55+sr_vn(p*62.0)*0.3+sr_vn(p*140.0)*0.15;}\n'+
'vec2 sr_ripples(vec2 p){vec2 sum=vec2(0.0);\n'+
' for(int k=0;k<2;k++){float fk=float(k);vec2 q=p*(2.6+fk*1.7)+fk*13.7;vec2 g=floor(q);vec2 f=fract(q)-0.5;\n'+
'  float r=sr_h21(g+fk*5.0);vec2 c=(vec2(sr_h21(g+1.7),sr_h21(g+8.3))-0.5)*0.4;\n'+
'  float ph=fract(uTime*(0.9+0.5*r)+r*9.0);vec2 dv=f-c;float d=length(dv)+1e-4;float rad=ph*0.5;\n'+
'  float x=(d-rad)*18.0;float w=exp(-x*x)*(1.0-ph);sum+=dv/d*w*sin((d-rad)*60.0);}\n'+
' return sum;}\n';

const GL_TERRAIN=
'{vec2 tp=vWP.xz;float td=length(vWP-cameraPosition);float fk=1.0-smoothstep(25.0,130.0,td);\n'+
' float macro=sr_fbm(tp*0.045);float mid=sr_fbm(tp*0.6+vWP.y*0.1);\n'+
' float fine=sr_vn(tp*8.0)*0.55+sr_vn(tp*21.0)*0.45;\n'+
' float blades=sr_vn(vec2(tp.x*34.0,tp.y*5.0))*0.5+sr_vn(vec2(tp.x*5.0,tp.y*34.0))*0.5;\n'+
' float m=(0.80+0.40*macro)*(0.90+0.20*mid)*(1.0+(fine-0.5)*0.30*fk+(blades-0.5)*0.22*fk);\n'+
' diffuseColor.rgb*=m*(1.0-0.22*clamp(uWet,0.0,1.0));}\n';
const GL_DECOR=
'{float dd2=length(vWP-cameraPosition);float fk=1.0-smoothstep(30.0,120.0,dd2);\n'+
' float lf=sr_vn(vWP.xz*13.0+vWP.y*7.0)*0.55+sr_vn(vWP.xz*37.0-vWP.y*17.0)*0.45;\n'+
' diffuseColor.rgb*=1.0+(lf-0.5)*0.55*fk-0.04;diffuseColor.rgb*=1.0-0.12*clamp(uWet,0.0,1.0);}\n';
const GL_ROAD_COL=
'float rdBasin=0.0,rdPol=0.0,rdWM=0.0,rdFK=0.0;vec2 rdGr=vec2(0.0);\n'+
'vec2 rp=vWP.xz;float rdd=length(vViewPosition);rdFK=1.0-smoothstep(3.0,22.0,rdd);\n'+
'float fn1=1.0-smoothstep(1.2,4.5,rdd),fn2=1.0-smoothstep(3.5,16.0,rdd),fn3=1.0-smoothstep(12.0,55.0,rdd);\n'+   // v7.5: every octave fades out before its footprint reaches a pixel -> no moire
'float al=abs(vLat);\n'+
'float trk=sr_g(al-1.05,0.30)+sr_g(al-2.55,0.30);float cen=sr_g(al-1.8,0.22);\n'+
'float large=sr_fbm(rp*0.18);float mid=mix(0.5,sr_fbm(rp*1.1),fn3);\n'+
'float grain=sr_h21(floor(rp*80.0));float grain2=mix(0.5,sr_vn(rp*24.0),fn2);\n'+
'float cw=0.010+rdd*0.0007;float crk=1.0-smoothstep(0.0,cw,abs(sr_fbm(rp*0.55+3.7)-0.5));\n'+
'float crk2=(1.0-smoothstep(0.0,cw*0.8,abs(sr_fbm(rp*0.95+11.3)-0.5)))*fn3;\n'+
'vec2 pc=floor(rp*vec2(0.45,0.22))+4.0;float pat=step(0.72,sr_vn(pc));float patT=sr_h21(pc+2.0);\n'+
'float stain=smoothstep(0.60,0.82,sr_fbm(rp*0.8+vec2(3.0,7.0)))*(0.35+0.65*clamp(trk+cen,0.0,1.0));\n'+
'float shd=(0.80+0.36*large)*(0.94+0.12*mid);\n'+
'shd*=1.0-0.12*trk-0.07*cen;shd*=1.0+smoothstep(3.0,3.6,al)*0.18*(0.5+mid);\n'+
'shd*=1.0+pat*(patT-0.55)*0.30;\n'+                                       // repair patches: some darker, some lighter
'shd*=1.0-0.30*crk*smoothstep(0.30,0.65,large)-0.20*crk2;\n'+
'shd*=1.0-0.14*stain;\n'+
'shd*=1.0+(grain-0.5)*0.16*fn1+(grain2-0.5)*0.14;\n'+
'shd*=1.0+step(0.992,sr_h21(floor(rp*55.0)+9.0))*0.18*fn2;\n'+
'diffuseColor.rgb*=shd;\n'+
'rdPol=clamp(trk*0.8+cen*0.4,0.0,1.0);\n'+
'float pn=sr_fbm(rp*0.45+vec2(5.2,1.3));float exs=clamp((uWet-1.0)/0.25,0.0,1.0);\n'+
'rdBasin=smoothstep(0.52-0.12*exs,0.64-0.12*exs,pn+rdPol*0.07);\n'+
'float wk=clamp(uWet,0.0,1.0);rdWM=wk*(0.35+0.65*rdBasin);\n'+
'diffuseColor.rgb*=1.0-0.30*rdWM;\n';
const GL_LINE_COL=
'float rdBasin=0.0,rdPol=0.0,rdWM=0.0,rdFK=0.0;vec2 rdGr=vec2(0.0);\n'+
'vec2 rp=vWP.xz;float rdd=length(vViewPosition);rdFK=1.0-smoothstep(3.0,22.0,rdd);\n'+
'float lf1=1.0-smoothstep(1.5,6.0,rdd),lf2=1.0-smoothstep(10.0,45.0,rdd);\n'+
'float lsh=(0.82+0.22*sr_vn(rp*2.2))*(0.96+0.08*sr_h21(floor(rp*50.0))*lf1);\n'+
'lsh*=1.0-0.22*step(0.7,sr_vn(rp*6.0+2.0))*lf2;diffuseColor.rgb*=lsh;\n'+
'float wk=clamp(uWet,0.0,1.0);rdWM=wk*0.6;\n';
const GL_ROAD_ROUGH='roughnessFactor=mix(0.92-0.25*rdPol,mix(0.42,0.04,rdBasin),smoothstep(0.0,0.55,uWet));\n';
const GL_LINE_ROUGH='roughnessFactor=mix(0.75,0.3,clamp(uWet,0.0,1.0));\n';
const GL_ROAD_BUMP=
'{vec2 ee=vec2(0.006,0.0);float hc=sr_bh(rp);\n'+
' vec2 gr=vec2(sr_bh(rp+ee.xy)-hc,sr_bh(rp+ee.yx)-hc)*0.9*rdFK*(1.0-0.92*rdBasin*smoothstep(0.1,0.5,uWet));\n'+
' if(uRain>0.05)gr+=sr_ripples(rp)*uRain*0.4*rdBasin*smoothstep(0.1,0.4,uWet);\n'+
' rdGr=gr;normal=normalize(normal+mat3(viewMatrix)*vec3(-gr.x,0.0,-gr.y));}\n';
function GL_REFLECT(linek){return ''+
'if(uReflOn>0.5){vec4 rc=uVP*vec4(vWP,1.0);\n'+
' if(rc.w>0.0){vec2 ruv=rc.xy/rc.w*0.5+0.5+rdGr*0.35;\n'+
'  float NdV=clamp(dot(normal,normalize(vViewPosition)),0.0,1.0);\n'+
'  float Fr=0.04+0.96*pow(1.0-NdV,5.0);\n'+
'  vec3 rf=texture2D(uRefl,clamp(ruv,0.003,0.997),roughnessFactor*4.5).rgb;\n'+
'  float rk=clamp(Fr*1.4+0.10,0.0,1.0)*rdWM*(1.0-smoothstep(0.30,0.75,roughnessFactor))*(1.0-smoothstep(120.0,330.0,length(vViewPosition)))*'+linek+';\n'+
'  gl_FragColor.rgb=mix(gl_FragColor.rgb,rf,rk);}}\n';}

function gfxPatch(mat,kind){
  if(window.__SLOWROADS_WEBGPU_ACTIVE)return mat;
  mat.customProgramCacheKey=function(){return 'sr7-'+kind;};
  mat.onBeforeCompile=function(sh){
    sh.uniforms.uTime=GFX.uTime;sh.uniforms.uWet=GFX.uWet;sh.uniforms.uRain=GFX.uRain;
    sh.uniforms.uRefl=GFX.uRefl;sh.uniforms.uVP=GFX.uVP;sh.uniforms.uReflOn=GFX.uReflOn;
    const road=kind==='road',line=kind==='line';
    sh.vertexShader=sh.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vWP;'+(road?'\nattribute float aLat;\nvarying float vLat;':''))
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvec4 sr7p=vec4(transformed,1.0);\n#ifdef USE_INSTANCING\nsr7p=instanceMatrix*sr7p;\n#endif\nvWP=(modelMatrix*sr7p).xyz;'+(road?'\nvLat=aLat;':''));
    let fs=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform float uTime;uniform float uWet;uniform float uRain;uniform sampler2D uRefl;uniform mat4 uVP;uniform float uReflOn;\nvarying vec3 vWP;'+(road?'\nvarying float vLat;':'')+'\n'+GL_NOISE+((road||line)?GL_ROAD_FN:''));
    if(kind==='terrain')fs=fs.replace('#include <color_fragment>','#include <color_fragment>\n'+GL_TERRAIN);
    else if(kind==='decor')fs=fs.replace('#include <color_fragment>','#include <color_fragment>\n'+GL_DECOR);
    else{
      fs=fs.replace('#include <color_fragment>','#include <color_fragment>\n'+(road?GL_ROAD_COL:GL_LINE_COL))
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+(road?GL_ROAD_ROUGH:GL_LINE_ROUGH))
        .replace('#include <tonemapping_fragment>',GL_REFLECT(road?'1.0':'0.6')+'#include <tonemapping_fragment>');
      if(road)fs=fs.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+GL_ROAD_BUMP);
    }
    // The WebGL path intentionally keeps Three.js' default NoToneMapping output.
    // Add a restrained daylight lift and chroma boost to the scene surfaces so
    // grass, foliage, road paint and scenery retain the bright, cheerful palette
    // already achieved by the native WebGPU materials.
    const saturation = kind === 'road' ? 1.12 : 1.2;
    const brightness = kind === 'road' ? 1.08 : 1.12;
    fs=fs.replace('#include <tonemapping_fragment>',
      '#include <tonemapping_fragment>\nfloat sr7Luma=dot(gl_FragColor.rgb,vec3(0.2126,0.7152,0.0722));\ngl_FragColor.rgb=mix(vec3(sr7Luma),gl_FragColor.rgb,'+saturation.toFixed(2)+')*'+brightness.toFixed(2)+';');
    sh.fragmentShader=fs;
  };
}
const WEBGPU_SURFACES=window.__SLOWROADS_WEBGPU_ACTIVE&&window.__SLOWROADS_TSL_HELPERS?window.__SLOWROADS_TSL_HELPERS.createSurfaceMaterials(THREE,GFX):null;
const terrainMat=WEBGPU_SURFACES?WEBGPU_SURFACES.terrain:(new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));gfxPatch(terrainMat,'terrain');
// Keep desert sand and tundra snow hues consistent across distant slopes. Their
// vertex colours use a neutral, unlit base, with a subtle animated environment tint
// below so they still respond to daylight, dusk, weather and night.

const roadMat=WEBGPU_SURFACES?WEBGPU_SURFACES.road:(new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:0.9,metalness:0.0,envMapIntensity:0.4,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));gfxPatch(roadMat,'road');
const lineMat=WEBGPU_SURFACES?WEBGPU_SURFACES.line:(new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:0.75,metalness:0.0,envMapIntensity:0.4,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}));gfxPatch(lineMat,'line');
const decorMat=WEBGPU_SURFACES?WEBGPU_SURFACES.decor:(new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));gfxPatch(decorMat,'decor');
const CITY_GLOW_MAT=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false,fog:false});
if(WEBGPU_SURFACES)WEBGPU_SURFACES.bindState(GFX);
// Keep coastal water on the renderer's simplest supported material path.
 // The custom TSL water node has repeatedly failed to compile/render on some
 // WebGPU implementations, taking the entire ocean with it. Restore a robust
 // vertex-coloured surface first; the animated TSL shader can be reintroduced
 // after its backend compatibility is verified.
const coastalWaterMat=window.__SLOWROADS_WEBGPU_ACTIVE
  ?new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,fog:false,toneMapped:false,depthWrite:false})
  :(new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:0.24,metalness:0.035,envMapIntensity:1.05}));

const pal={}; const C=h=>pal[h]||(pal[h]=new THREE.Color(h));
const WHITE=new THREE.Color(0xf2f2ee);

function pushTri(D,a,b,c,col){
  D.p.push(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2]);
  for(let i=0;i<3;i++)D.c.push(col.r,col.g,col.b);
  if(D.n){const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;nx/=l;ny/=l;nz/=l;
    D.n.push(nx,ny,nz,nx,ny,nz,nx,ny,nz);}
}
function quad(D,a,b,c,d,col){pushTri(D,a,b,c,col);pushTri(D,a,c,d,col);}
function addBox(D,cx,y0,cz,sx,sy,sz,yaw,col){
  const c=Math.cos(yaw),s=Math.sin(yaw),hx=sx/2,hz=sz/2;
  const co=[[-hx,-hz],[hx,-hz],[hx,hz],[-hx,hz]].map(q=>[cx+q[0]*c+q[1]*s,cz-q[0]*s+q[1]*c]);
  const b=co.map(q=>[q[0],y0,q[1]]),t=co.map(q=>[q[0],y0+sy,q[1]]);
  quad(D,t[0],t[1],t[2],t[3],col);
  for(let i=0;i<4;i++){const j=(i+1)&3;quad(D,b[i],b[j],t[j],t[i],col);}
}
function addPyr(D,cx,y0,cz,base,h,yaw,col){
  const c=Math.cos(yaw),s=Math.sin(yaw),hb=base/2;
  const co=[[-hb,-hb],[hb,-hb],[hb,hb],[-hb,hb]].map(q=>[cx+q[0]*c+q[1]*s,y0,cz-q[0]*s+q[1]*c]);
  const ap=[cx,y0+h,cz];
  for(let i=0;i<4;i++)pushTri(D,co[i],co[(i+1)&3],ap,col);
}
function addBeam(D,ax,ay,az,bx,by,bz,w,h,col){
  let dx=bx-ax,dz=bz-az,dy=by-ay;
  // side = normalize(cross(dir, up)) * w/2 ; cross((dx,dy,dz),(0,1,0)) = (-dz,0,dx)
  const l=Math.sqrt(dx*dx+dz*dz)||1,sx=-dz/l*w/2,sz=dx/l*w/2,hy=h/2;
  const E=[[ax,ay,az],[bx,by,bz]],V=[];
  for(const e of E){
    V.push([e[0]-sx,e[1]-hy,e[2]-sz],[e[0]+sx,e[1]-hy,e[2]+sz],[e[0]+sx,e[1]+hy,e[2]+sz],[e[0]-sx,e[1]+hy,e[2]-sz]);
  }
  quad(D,V[0],V[1],V[5],V[4],col);quad(D,V[1],V[2],V[6],V[5],col);
  quad(D,V[2],V[3],V[7],V[6],col);quad(D,V[3],V[0],V[4],V[7],col);
}
function stripQuad(D,pa,pb,d1,d2,yo,col){
  const rax=-Math.cos(pa.h),raz=Math.sin(pa.h),rbx=-Math.cos(pb.h),rbz=Math.sin(pb.h);
  const A=[pa.x+rax*d1,pa.y+yo,pa.z+raz*d1],B=[pa.x+rax*d2,pa.y+yo,pa.z+raz*d2];
  const Cc=[pb.x+rbx*d2,pb.y+yo,pb.z+rbz*d2],Dd=[pb.x+rbx*d1,pb.y+yo,pb.z+rbz*d1];
  quad(D,A,B,Cc,Dd,col);
  if(D.l)D.l.push(d1,d2,d2,d1,d2,d1);
  if(D.dir){
    const dx=Math.cos((pa.h+pb.h)*0.5),dz=-Math.sin((pa.h+pb.h)*0.5);
    for(let v=0;v<6;v++)D.dir.push(dx,dz);
  }
}
function stripQuadSegmented(D,pa,pb,d1,d2,yo,col,maxBand=48){
  // A single 2.4 km quad twists across curved road segments. Split it into
  // narrow offset bands so each section follows the road's local normal.
  const count=Math.max(1,Math.ceil(Math.abs(d2-d1)/maxBand));
  for(let band=0;band<count;band++){
    const a=lerp(d1,d2,band/count),b=lerp(d1,d2,(band+1)/count);
    stripQuad(D,pa,pb,a,b,yo,col);
  }
}
function stripQuadFixedHeading(D,pa,pb,d1,d2,yo,col,h){
  // Use one shared lateral axis for both ends. This creates a true planar
  // ocean patch instead of a 2.4 km ribbon whose far edge twists with each
  // road endpoint's slightly different heading.
  const rx=-Math.cos(h),rz=Math.sin(h);
  const A=[pa.x+rx*d1,pa.y+yo,pa.z+rz*d1],B=[pa.x+rx*d2,pa.y+yo,pa.z+rz*d2];
  const Cc=[pb.x+rx*d2,pb.y+yo,pb.z+rz*d2],Dd=[pb.x+rx*d1,pb.y+yo,pb.z+rz*d1];
  quad(D,A,B,Cc,Dd,col);
  if(D.l)D.l.push(d1,d2,d2,d1,d2,d1);
  if(D.dir){
    const dx=Math.cos(h),dz=-Math.sin(h);
    for(let v=0;v<6;v++)D.dir.push(dx,dz);
  }
}
const tmpC=new THREE.Color();
function quadColor(out,rel,n2,ad,jit){
  const B=biome;
  if(ad<=7.6){out.copy(B.cVerge);out.offsetHSL(0,0,jit*0.03);return out;}
  out.copy(B.c1).lerp(B.c2,n2*0.5+0.5);
  const lo=smooth(B.lowAt,B.lowAt-10,rel); if(lo>0)out.lerp(B.cLow,lo*0.7);
  const rk=smooth(B.rockAt,B.rockAt+14,rel); if(rk>0)out.lerp(B.cRock,rk);
  // Keep biome ground colours stable at distance. cFar was substantially darker\n  // than the base palette in hills and desert, creating an artificial dark band.
  out.offsetHSL(0,0,jit*0.05);
  return out;
}
let warnedNonFiniteGeometry=false;
function makeMesh(pos,col,mat,cast,receive,lat,nrm,coastDir){
  // Procedural geometry is assembled from many independently generated
  // decorations. A single invalid sample must not poison the whole mesh's
  // bounding sphere and make it disappear from every renderer.
  const finiteAttribute=(src,fallback)=>{
    if(!src)return src;
    let clean=null;
    for(let i=0;i<src.length;i++){
      if(!Number.isFinite(src[i])){
        if(!clean)clean=new src.constructor(src);
        clean[i]=fallback;
      }
    }
    return clean||src;
  };
  const rawPos=pos;
  pos=finiteAttribute(pos,0);
  col=finiteAttribute(col,0.5);
  nrm=finiteAttribute(nrm,0);
  lat=finiteAttribute(lat,0);
  coastDir=finiteAttribute(coastDir,0);
  if(pos!==rawPos&&!warnedNonFiniteGeometry){
    warnedNonFiniteGeometry=true;
    console.warn('[SlowRoads] Replaced non-finite procedural vertex data before computing mesh bounds.');
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.BufferAttribute(col,3));
  if(nrm)g.setAttribute('normal',new THREE.BufferAttribute(nrm,3));else g.computeVertexNormals();
  if(lat)g.setAttribute('aLat',new THREE.BufferAttribute(lat,1));
  if(coastDir)g.setAttribute('aCoastDir',new THREE.BufferAttribute(coastDir,2));
  g.computeBoundingSphere();
  const m=new THREE.Mesh(g,mat);m.castShadow=!!cast;m.receiveShadow=!!receive;
  scene.add(m);return m;
}

/* Guard rail: the long horizontal bar only (the posts are built separately). A rounded cross-section with smooth
   normals, finished in the same clear-coated metallic paint as the car body. */
const RAIL_PROFILE=(()=>{const hw=0.06,hh=0.13,r=0.052,o=[];   // [lateral, up, normal lateral, normal up]
  [[1,1,0],[-1,1,1],[-1,-1,2],[1,-1,3]].forEach(([sx,sy,k])=>{for(let j=0;j<=4;j++){const a=(k+j/4)*Math.PI/2,c=Math.cos(a),s=Math.sin(a);o.push([sx*(hw-r)+r*c,sy*(hh-r)+r*s,c,s]);}});
  return o;})();
const railMat=new THREE.MeshPhysicalMaterial({color:0xc4cad0,metalness:0.62,roughness:0.34,clearcoat:1,clearcoatRoughness:0.025,envMapIntensity:1.2});
function addRail(D,a,ah,b,bh,capA,capB){
  const ring=(e,h)=>{const rx=-Math.cos(h),rz=Math.sin(h);return RAIL_PROFILE.map(([l,u,nl,nu])=>({p:[e[0]+rx*l,e[1]+u,e[2]+rz*l],n:[rx*nl,nu,rz*nl]}));};
  const A=ring(a,ah),B=ring(b,bh),put=v=>{D.p.push(...v.p);D.n.push(...v.n);};
  for(let i=0;i<A.length;i++){const j=(i+1)%A.length;[A[i],B[i],B[j],A[i],B[j],A[j]].forEach(put);}
  const len=Math.hypot(b[0]-a[0],b[2]-a[2])||1,dx=(b[0]-a[0])/len,dz=(b[2]-a[2])/len;
  const cap=(R,c,sign)=>{const n=[dx*sign,0,dz*sign];for(let i=0;i<R.length;i++){const j=(i+1)%R.length,u={p:R[i].p,n},v={p:R[j].p,n};
    (sign>0?[{p:c,n},v,u]:[{p:c,n},u,v]).forEach(put);}};
  if(capA)cap(A,a,-1);
  if(capB)cap(B,b,1);
}

const knocked=new Set();
function railOn(i){return biome.id!=='city'&&noise2(i*0.004,77)>0.25;}
function makePostGeo(capHex){
  const D={p:[],c:[],n:[]},cc=C(capHex);
  addTube(D,[[0,0,0],[0,0.98,0]],[0.066,0.06],8,[0.92,0.92,0.9],[0.96,0.96,0.94],0);
  addTube(D,[[0,0.74,0],[0,0.94,0]],[0.068,0.068],8,[cc.r,cc.g,cc.b],[cc.r,cc.g,cc.b],0);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(D.p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(D.c,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(D.n,3));return g;
}
const POSTGEO={'-1':makePostGeo(0xe03030),'1':makePostGeo(0xff8a2a)};
const dummyO=new THREE.Object3D();
const debris=[];
const chunks=new Map();
let fastBuild=false;

/* ===================== v7.0 · realistic roadside geometry (smooth foliage, tapered trunks, layered pines, ribbed cacti, strata rocks) ===================== */
function pushTriN(D,a,b,c,ca,cb,cc,na,nb,nc){
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  let fx=uy*vz-uz*vy,fy=uz*vx-ux*vz,fz=ux*vy-uy*vx;const fl=Math.sqrt(fx*fx+fy*fy+fz*fz)||1;fx/=fl;fy/=fl;fz/=fl;
  if(!na){na=nb=nc=[fx,fy,fz];}
  else if(fx*(na[0]+nb[0]+nc[0])+fy*(na[1]+nb[1]+nc[1])+fz*(na[2]+nb[2]+nc[2])<0){let t=b;b=c;c=t;t=cb;cb=cc;cc=t;t=nb;nb=nc;nc=t;}
  D.p.push(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2]);
  D.c.push(ca[0],ca[1],ca[2],cb[0],cb[1],cb[2],cc[0],cc[1],cc[2]);
  D.n.push(na[0],na[1],na[2],nb[0],nb[1],nb[2],nc[0],nc[1],nc[2]);
}
const ICO=(function(){
  const t=(1+Math.sqrt(5))/2;
  const V=[[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(v=>{const l=Math.sqrt(v[0]*v[0]+v[1]*v[1]+v[2]*v[2]);return [v[0]/l,v[1]/l,v[2]/l];});
  let F=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  const cache={};
  const mid=(a,b)=>{const k=a<b?a+'_'+b:b+'_'+a;if(cache[k]!==undefined)return cache[k];
    const m=[(V[a][0]+V[b][0])/2,(V[a][1]+V[b][1])/2,(V[a][2]+V[b][2])/2];const l=Math.sqrt(m[0]*m[0]+m[1]*m[1]+m[2]*m[2]);
    V.push([m[0]/l,m[1]/l,m[2]/l]);return cache[k]=V.length-1;};
  const NF=[];for(const f of F){const a=mid(f[0],f[1]),b=mid(f[1],f[2]),c=mid(f[2],f[0]);NF.push([f[0],a,c],[f[1],b,a],[f[2],c,b],[a,b,c]);}
  return {V:V,F:NF};
})();
const ICO_LOW=(function(){
  const t=(1+Math.sqrt(5))/2;
  const V=[[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(v=>{const l=Math.hypot(v[0],v[1],v[2]);return [v[0]/l,v[1]/l,v[2]/l];});
  const F=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  return {V,F};
})();
function srHash3(p,seed){const q=Math.sin(p[0]*12.9898+p[1]*78.233+p[2]*37.719+seed)*43758.5453;return q-Math.floor(q);}
function addBlob(D,cx,cy,cz,rx,ry,rz,seed,amp,colFn,smooth){
  const P=ICO.V.map(v=>{const d=1+amp*(srHash3(v,seed)-0.5);return [cx+v[0]*rx*d,cy+v[1]*ry*d,cz+v[2]*rz*d];});
  for(const f of ICO.F){
    const a=P[f[0]],b=P[f[1]],c=P[f[2]];
    if(smooth){pushTriN(D,a,b,c,colFn(a),colFn(b),colFn(c),ICO.V[f[0]],ICO.V[f[1]],ICO.V[f[2]]);}
    else{const m=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3,(a[2]+b[2]+c[2])/3],k=colFn(m);pushTriN(D,a,b,c,k,k,k,null,null,null);}
  }
}
function addBlobLite(D,cx,cy,cz,rx,ry,rz,seed,amp,colFn){
  const P=ICO_LOW.V.map(v=>{const d=1+amp*(srHash3(v,seed)-0.5);return [cx+v[0]*rx*d,cy+v[1]*ry*d,cz+v[2]*rz*d];});
  for(const f of ICO_LOW.F){
    const a=P[f[0]],b=P[f[1]],c=P[f[2]];
    pushTriN(D,a,b,c,colFn(a),colFn(b),colFn(c),ICO_LOW.V[f[0]],ICO_LOW.V[f[1]],ICO_LOW.V[f[2]]);
  }
}
function blobCol(base,cy,ry,seed){
  return function(p){const t=Math.max(0,Math.min(1,(p[1]-(cy-ry))/(2*ry)));const k=0.50+0.62*t,v=0.9+0.2*srHash3(p,seed);
    return [base[0]*k*v,base[1]*k*v,base[2]*k*v*0.97];};
}
function addTube(D,P,R,sides,cA,cB,pleat){
  const n=P.length,rings=[],pk=Math.max(2,Math.floor(sides/2)-1);
  for(let i=0;i<n;i++){
    const a=P[Math.max(i-1,0)],b=P[Math.min(i+1,n-1)];
    let tx=b[0]-a[0],ty=b[1]-a[1],tz=b[2]-a[2];const tl=Math.sqrt(tx*tx+ty*ty+tz*tz)||1;tx/=tl;ty/=tl;tz/=tl;
    let rx=0,ry=1,rz=0;if(Math.abs(ty)>0.9){rx=1;ry=0;}
    let ux=ry*tz-rz*ty,uy=rz*tx-rx*tz,uz=rx*ty-ry*tx;const ul=Math.sqrt(ux*ux+uy*uy+uz*uz)||1;ux/=ul;uy/=ul;uz/=ul;
    const wx=ty*uz-tz*uy,wy=tz*ux-tx*uz,wz=tx*uy-ty*ux;
    const t=n>1?i/(n-1):0,col=[cA[0]+(cB[0]-cA[0])*t,cA[1]+(cB[1]-cA[1])*t,cA[2]+(cB[2]-cA[2])*t];
    const ring=[];
    for(let j=0;j<sides;j++){
      const ang=j/sides*6.2831853,ca=Math.cos(ang),sa=Math.sin(ang);
      const nx=ux*ca+wx*sa,ny=uy*ca+wy*sa,nz=uz*ca+wz*sa;
      const r=R[i]*(1+(pleat||0)*Math.cos(ang*pk));
      ring.push({p:[P[i][0]+nx*r,P[i][1]+ny*r,P[i][2]+nz*r],n:[nx,ny,nz],c:col});
    }
    rings.push(ring);
  }
  for(let i=0;i<n-1;i++)for(let j=0;j<sides;j++){
    const j2=(j+1)%sides,a=rings[i][j],b=rings[i][j2],c=rings[i+1][j2],d=rings[i+1][j];
    pushTriN(D,a.p,b.p,c.p,a.c,b.c,c.c,a.n,b.n,c.n);
    pushTriN(D,a.p,c.p,d.p,a.c,c.c,d.c,a.n,c.n,d.n);
  }
}
function treeBroad(D,x,y,z,sc,yaw,rnd,autumn){
  const barkA=[0.17,0.105,0.065],barkB=[0.34,0.23,0.15],lean=(rnd()-0.5)*0.34;
  const crownY=y+4.15*sc,seed=rnd()*100;
  const trunk=[[x,y-0.12,z],[x+lean*0.25,y+1.15*sc,z-lean*0.1],[x+lean*0.7,y+2.45*sc,z+lean*0.15],[x+lean,y+4.0*sc,z+lean*0.25]];
  addTube(D,trunk,[0.34*sc,0.25*sc,0.18*sc,0.105*sc],9,barkA,barkB,0.035);
  // Exposed root flares and a branching scaffold make the trunk read as a tree, not a pole.
  for(let r=0;r<5;r++){const a=yaw+r*1.256+rnd()*0.18,reach=(0.62+rnd()*0.28)*sc;
    addTube(D,[[x,y+0.08*sc,z],[x+Math.cos(a)*reach*0.62,y+0.035*sc,z+Math.sin(a)*reach*0.62],[x+Math.cos(a)*reach,y+0.02*sc,z+Math.sin(a)*reach]],[0.13*sc,0.075*sc,0.012*sc],6,barkA,barkB,0.02);}
  const crown=[
    [0.0,2.55,0.0,0.92,0.72,0.86],[0.0,3.55,0.0,0.88,0.82,0.84],
    [-0.86,2.95,0.18,0.78,0.66,0.72],[0.82,3.05,-0.24,0.82,0.7,0.76],
    [-0.28,4.15,-0.12,0.7,0.68,0.68],[0.55,4.12,0.34,0.72,0.64,0.7],
    [-1.18,3.65,-0.28,0.58,0.55,0.62],[1.18,3.72,0.12,0.6,0.58,0.62],
    [-0.55,2.25,-0.55,0.62,0.52,0.62],[0.58,2.45,0.58,0.64,0.56,0.62],
    [0.05,4.75,0.05,0.48,0.48,0.5]
  ];
  const leafBase=autumn?[0.76,0.34,0.075]:[0.16+rnd()*0.045,0.36+rnd()*0.06,0.12+rnd()*0.035];
  // Primary limbs radiate out from different heights; secondary twigs break the silhouette.
  for(let i=0;i<9;i++){
    const a=yaw+i*0.697+rnd()*0.42,level=1.35+rnd()*2.05,reach=(1.05+rnd()*0.62)*sc;
    const sx=x+lean*level*0.18,sy=y+level*sc,sz=z+lean*level*0.12;
    const ex=sx+Math.cos(a)*reach,ez=sz+Math.sin(a)*reach,ey=sy+(0.42+rnd()*0.35)*sc;
    addTube(D,[[sx,sy,sz],[sx+Math.cos(a)*reach*0.48,sy+0.12*sc,sz+Math.sin(a)*reach*0.48],[ex,ey,ez]],[0.105*sc,0.065*sc,0.018*sc],6,barkA,barkB,0.015);
    for(let t=0;t<3;t++){
      const ta=a+(t-1)*0.52,tx=ex+Math.cos(ta)*0.58*sc,tz=ez+Math.sin(ta)*0.58*sc,ty=ey+(0.25+rnd()*0.2)*sc;
      addTube(D,[[ex,ey,ez],[tx,ty,tz]],[0.035*sc,0.008*sc],5,barkB,barkB,0);
    }
  }
  crown.forEach((v,i)=>{
    const a=yaw+(i%4)*0.17,rx=v[0]*sc,rz=v[2]*sc;
    const cx=x+rx*Math.cos(a)-rz*Math.sin(a),cz=z+rx*Math.sin(a)+rz*Math.cos(a),cy=y+v[1]*sc;
    const hue=autumn?leafBase:[leafBase[0]*(0.82+rnd()*0.32),leafBase[1]*(0.84+rnd()*0.28),leafBase[2]*(0.8+rnd()*0.35)];
    addBlobLite(D,cx,cy,cz,v[3]*sc,v[4]*sc,v[5]*sc,seed+i*13,0.48,blobCol(hue,cy,v[4]*sc,seed+i),true);
  });
  // Small outer leaf clusters create a broken, natural canopy edge.
  for(let i=0;i<15;i++){
    const a=yaw+i*2.399+rnd()*0.62,rr=(1.05+rnd()*0.95)*sc,cy=y+sc*(2.75+rnd()*1.7),r=(0.22+rnd()*0.2)*sc;
    const cx=x+Math.cos(a)*rr,cz=z+Math.sin(a)*rr,hue=autumn?[0.8+rnd()*0.12,0.31+rnd()*0.15,0.045+rnd()*0.05]:[leafBase[0]*(0.75+rnd()*0.45),leafBase[1]*(0.78+rnd()*0.38),leafBase[2]*(0.78+rnd()*0.42)];
    addBlobLite(D,cx,cy,cz,r,r*0.78,r,seed+70+i,0.55,blobCol(hue,cy,r*0.78,seed+i),true);
  }
}
function treePine(D,x,y,z,sc,yaw,rnd,snowy){
  const barkA=[0.18,0.12,0.075],barkB=[0.31,0.22,0.14],height=6.2*sc;
  addTube(D,[[x,y-0.12,z],[x,y+1.6*sc,z],[x,y+3.6*sc,z],[x,y+height,z]],[0.25*sc,0.18*sc,0.105*sc,0.035*sc],8,barkA,barkB,0.025);
  const green=[0.055+rnd()*0.025,0.19+rnd()*0.04,0.115+rnd()*0.03];
  // Conifers use irregular, drooping branch whorls with clustered needle masses, not stacked cones.
  for(let tier=0;tier<7;tier++){
    const ty=y+(0.72+tier*0.76)*sc,rad=(2.12-tier*0.265)*sc,branchCount=5+(tier%3),phase=yaw+tier*0.47;
    for(let k=0;k<branchCount;k++){
      const a=phase+k/branchCount*Math.PI*2+rnd()*0.12,reach=rad*(0.88+rnd()*0.16),drop=(0.22+rnd()*0.18)*sc;
      const sx=x,sz=z,ex=x+Math.cos(a)*reach,ez=z+Math.sin(a)*reach,ey=ty-drop;
      addTube(D,[[sx,ty+0.18*sc,sz],[x+Math.cos(a)*reach*0.48,ty+0.03*sc,z+Math.sin(a)*reach*0.48],[ex,ey,ez]],[0.075*sc,0.043*sc,0.012*sc],4,barkA,barkB,0);
      const leafColor=snowy?[green[0]*0.8,green[1]*0.9,green[2]*0.95]:[green[0]*(0.78+rnd()*0.38),green[1]*(0.82+rnd()*0.34),green[2]*(0.78+rnd()*0.36)];
      const clusterSeed=seededTreeSeed(a,tier,k,0),clusterY=ey+0.08*sc;
      addBlobLite(D,ex,clusterY,ez,0.43*sc,0.29*sc,0.39*sc,clusterSeed,0.46,blobCol(leafColor,clusterY,0.29*sc,clusterSeed));
      const midX=x+Math.cos(a)*reach*0.58,midZ=z+Math.sin(a)*reach*0.58;
      addBlobLite(D,midX,ty+0.03*sc,midZ,0.34*sc,0.24*sc,0.32*sc,clusterSeed+4,0.42,blobCol(leafColor,ty+0.03*sc,0.24*sc,clusterSeed+4));
      if(snowy&&tier<5&&k%2===0){
        const snow=[0.88,0.91,0.94],snowY=ey+0.24*sc,snowSeed=seededTreeSeed(a,tier,k,9);
        addBlobLite(D,ex-Math.cos(a)*0.04*sc,snowY,ez-Math.sin(a)*0.04*sc,0.28*sc,0.085*sc,0.27*sc,snowSeed,0.12,blobCol(snow,snowY,0.085*sc,snowSeed));
      }
    }
  }
}
function seededTreeSeed(a,tier,k,j){return Math.abs(Math.sin(a*19.17+tier*7.13+k*3.71+j*11.9))*1000;}
function cactusSag(D,x,y,z,sc,yaw){
  const g1=[0.20,0.36,0.17],g2=[0.30,0.47,0.24];
  addTube(D,[[x,y-0.1,z],[x,y+0.4*sc,z],[x,y+2.4*sc,z],[x,y+3.0*sc,z],[x,y+3.3*sc,z],[x,y+3.38*sc,z]],
    [0.30*sc,0.31*sc,0.29*sc,0.26*sc,0.15*sc,0.01],10,g1,g2,0.09);
  for(let i=0;i<2;i++){
    const s=i?1:-1,ay=y+(1.1+i*0.6)*sc,dx=Math.cos(yaw)*s,dz=Math.sin(yaw)*s;
    addTube(D,[[x,ay,z],[x+dx*0.55*sc,ay+0.05*sc,z+dz*0.55*sc],[x+dx*0.85*sc,ay+0.35*sc,z+dz*0.85*sc],[x+dx*0.88*sc,ay+1.1*sc,z+dz*0.88*sc],[x+dx*0.88*sc,ay+1.55*sc,z+dz*0.88*sc],[x+dx*0.88*sc,ay+1.62*sc,z+dz*0.88*sc]],
      [0.17*sc,0.16*sc,0.15*sc,0.15*sc,0.09*sc,0.01],8,g1,g2,0.08);
  }
}
function rockCluster(D,x,y,z,bs,rh,yaw,base,rnd){
  const n=1+Math.floor(rnd()*3);
  for(let i=0;i<n;i++){
    const big=i===0,s=big?1:0.35+rnd()*0.3,a=yaw+i*2.3,off=big?0:bs*0.55*(0.6+rnd()*0.5);
    const cx=x+Math.cos(a)*off,cz=z+Math.sin(a)*off,rx=bs*0.5*s,ry=rh*0.62*s,seed=rnd()*50,cy=y+ry*0.25;
    const col=function(p){const band=0.5+0.5*Math.sin(p[1]*6.0/Math.max(rh,0.5)+seed),nz=srHash3(p,seed+3);
      const k=0.78+0.18*band+0.14*nz+0.12*Math.max(0,(p[1]-y)/(rh*1.2));return [base[0]*k,base[1]*k,base[2]*k];};
    addBlob(D,cx,cy,cz,rx,ry,rx*(0.8+rnd()*0.3),seed,0.55,col,false);
  }
}
function bushGrp(D,x,y,z,sc,rnd,g){
  const n=2+Math.floor(rnd()*2);
  for(let i=0;i<n;i++){const a=rnd()*6.28,r=0.45*sc*rnd(),by=y+0.35*sc;
    addBlob(D,x+Math.cos(a)*r,by,z+Math.sin(a)*r,0.7*sc,0.5*sc,0.7*sc,rnd()*50,0.35,blobCol(g,by,0.5*sc,i*3),true);}
}
function grassTuft(D,x,y,z,sc,rnd,g){
  const n=5+Math.floor(rnd()*3);
  for(let i=0;i<n;i++){
    const a=rnd()*6.28,r=rnd()*0.18*sc,bx=x+Math.cos(a)*r,bz=z+Math.sin(a)*r,hh=(0.35+rnd()*0.4)*sc,lean=0.12+rnd()*0.22,ta=a+rnd()*1.2,w=0.05*sc;
    const tip=[bx+Math.cos(ta)*lean*hh,y+hh,bz+Math.sin(ta)*lean*hh];
    const cb=[g[0]*0.5,g[1]*0.5,g[2]*0.5],ct=[g[0]*1.15,g[1]*1.15,g[2]*1.1];
    pushTriN(D,[bx-Math.sin(ta)*w,y,bz+Math.cos(ta)*w],[bx+Math.sin(ta)*w,y,bz-Math.cos(ta)*w],tip,cb,cb,ct,null,null,null);
  }
}
function flowerBit(D,x,y,z,rnd){
  const cols=[[0.95,0.95,0.9],[0.98,0.85,0.2],[0.85,0.3,0.55],[0.55,0.4,0.85]],c=cols[Math.floor(rnd()*4)%4],hy=y+0.28+rnd()*0.15,r=0.07;
  for(let k=0;k<5;k++){const a1=k/5*6.2832,a2=(k+1)/5*6.2832;
    pushTriN(D,[x,hy+0.02,z],[x+Math.cos(a1)*r,hy,z+Math.sin(a1)*r],[x+Math.cos(a2)*r,hy,z+Math.sin(a2)*r],c,c,c,[0,1,0],[0,1,0],[0,1,0]);}
}

function buildChunk(ci,lateralBand=null){
  const decorationOnly=!!lateralBand;
  const B=biome,i0=ci*N;ensurePoints(i0+N+4);
  const inBand=d=>!lateralBand||(d>=lateralBand.min&&d<=lateralBand.max);
  // One extra row at each end, so the normals on a chunk's edge match its neighbour's.
  const rows=N+3,cols=OFFS.length;
  const VX=new Float32Array(rows*cols),VY=new Float32Array(rows*cols),VZ=new Float32Array(rows*cols);
  for(let r=0;r<rows;r++){
    const p=pts[Math.max(0,i0+r-1)],rx=-Math.cos(p.h),rz=Math.sin(p.h);
    for(let c=0;c<cols;c++){
      const d=OFFS[c],x=p.x+rx*d,z=p.z+rz*d,k=r*cols+c;
      VX[k]=x;VZ[k]=z;
      VY[k]=B.id==='coastal'&&d< -27?p.y-0.32:terrY(Math.abs(d),p.y,x,z);
    }
  }
  // Smooth shading: one normal and one colour per grid point, shared by the triangles around it.
  const VN=new Float32Array(rows*cols*3),VC3=new Float32Array(rows*cols*3);
  for(let r=1;r<=N+1;r++){
    const p=pts[i0+r-1];
    for(let c=0;c<cols;c++){
      const k=r*cols+c,w=r*cols+Math.max(0,c-1),e=r*cols+Math.min(cols-1,c+1),s=k-cols,n=k+cols;
      const ax=VX[e]-VX[w],ay=VY[e]-VY[w],az=VZ[e]-VZ[w],bx=VX[n]-VX[s],by=VY[n]-VY[s],bz=VZ[n]-VZ[s];
      // Same orientation as the triangle winding (the double-sided material relies on that).
      const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx,l=Math.hypot(nx,ny,nz);
      VN[k*3]=l?nx/l:0;VN[k*3+1]=l?ny/l:1;VN[k*3+2]=l?nz/l:0;
      const jv=Math.sin(VX[k]*12.9898+VZ[k]*78.233)*43758.5453;
      quadColor(tmpC,VY[k]-p.y,noise2(VX[k]*0.015,VZ[k]*0.015),Math.abs(OFFS[c]),(jv-Math.floor(jv)-0.5)*0.5);
      VC3[k*3]=tmpC.r;VC3[k*3+1]=tmpC.g;VC3[k*3+2]=tmpC.b;
    }
  }
  const quads=N*(cols-1),tp=new Float32Array(quads*18),tc=new Float32Array(quads*18),tn=new Float32Array(quads*18);
  let o=0;
  for(let r=1;r<=N;r++){
    for(let c=0;c<cols-1;c++){
      const a=r*cols+c,b=a+1,cc=(r+1)*cols+c+1,dd=(r+1)*cols+c;
      const signedAd=(OFFS[c]+OFFS[c+1])*0.5;
      // The ocean is a separate surface. Do not draw the coastal terrain mesh over it;
      // even a small depth/height mismatch can hide the water and leave a brown land strip.
      if(B.id==='coastal'&&signedAd< -27)continue;
      for(const k of [a,b,cc,a,cc,dd]){
        tp[o]=VX[k];tp[o+1]=VY[k];tp[o+2]=VZ[k];
        for(let j=0;j<3;j++){tc[o+j]=VC3[k*3+j];tn[o+j]=VN[k*3+j];}
        o+=3;
      }
    }
  }
  // Compact the buffers because coastal ocean-side terrain quads were intentionally omitted.
  const groundMaterial=terrainMat;
  const meshes=decorationOnly?[]:[makeMesh(tp.subarray(0,o),tc.subarray(0,o),groundMaterial,false,true,null,tn.subarray(0,o))];

  // road surface + lines
  const R={p:[],c:[],l:[]},L={p:[],c:[]},W={p:[],c:[],dir:[]},S={p:[],c:[]};
  const seaHeading=B.id==='coastal'?(pts[i0].h+pts[i0+N].h)*0.5:0;
  for(let r=0;r<N;r++){
    const p=pts[i0+r],q=pts[i0+r+1];
    if(B.id==='coastal'){
      // Tessellate the deep ocean along the road so vertex displacement and
      // wave normals have enough samples to animate instead of one giant quad.
      stripQuadFixedHeading(W,p,q,-2400,-155,0.025,C(0x174d70),seaHeading);
    }
    const sh=0.26+0.012*Math.sin((i0+r)*1.7);
    tmpC.setRGB(sh,sh+0.01,sh+0.025);
    stripQuad(R,p,q,-3.6,3.6,0,tmpC);
    if(B.id==='city'){
      const walk=C(0x777b7e);stripQuad(R,p,q,-6.4,-3.62,-0.035,walk);stripQuad(R,p,q,3.62,6.4,-0.035,walk);
      const curb=C(0xb9b9b4);stripQuad(R,p,q,-3.72,-3.6,0.12,curb);stripQuad(R,p,q,3.6,3.72,0.12,curb);
    }
    if(B.id==='coastal'){
      stripQuad(W,p,q,-155,-105,0.035,C(0x174d70));
      stripQuad(W,p,q,-105,-70,0.035,C(0x1d6483));
      stripQuad(W,p,q,-70,-48,0.035,C(0x287f9a));
      stripQuad(W,p,q,-48,-33,0.04,C(0x3998aa));
      stripQuad(W,p,q,-33,-26,0.045,C(0x8ac5c1));
      // Beach sand uses the smoother terrain material, never the asphalt shader.
      stripQuad(S,p,q,-26,-21,0.055,C(0xe8e2c9));
      stripQuad(S,p,q,-21,-13,0.045,C(0xd9c18d));
      stripQuad(S,p,q,-13,-7,0.035,C(0xb6a77a));
      // Multiple narrow foam crests make the waterline readable from the road.
      for(let wave=0;wave<4;wave++){
        const shore=-33+wave*2.7,foam=wave===0?C(0xe9f0e8):C(wave%2?0xc6e0da:0xa8d3d0);
        stripQuad(W,p,q,shore-0.48,shore+0.34,0.075,foam);
      }
    }
    stripQuad(L,p,q,-3.38,-3.2,0.025,WHITE);
    stripQuad(L,p,q,3.2,3.38,0.025,WHITE);
    if(((i0+r)&3)<2) stripQuad(L,p,q,-0.07,0.07,0.025,WHITE);
  }
  if(!decorationOnly){
    meshes.push(makeMesh(new Float32Array(R.p),new Float32Array(R.c),roadMat,false,true,new Float32Array(R.l)));
    meshes.push(makeMesh(new Float32Array(L.p),new Float32Array(L.c),lineMat,false,true));
    if(S.p.length)meshes.push(makeMesh(new Float32Array(S.p),new Float32Array(S.c),groundMaterial,false,true));
  }
  if(!decorationOnly&&W.p.length){
    const waterMesh=makeMesh(new Float32Array(W.p),new Float32Array(W.c),coastalWaterMat,false,true,null,null,new Float32Array(W.dir));
    // Ocean spans far beyond the terrain chunk; avoid backend-dependent
    // frustum-bound rejection and keep it above the background pass.
    waterMesh.frustumCulled=false;
    waterMesh.renderOrder=2;
  }

  // decor: posts, rails, vegetation, rocks
  const obs=[],deco=[],D={p:[],c:[],n:[]},railD={p:[],n:[]},rnd=mulberry32(ci*92821+17+({hills:1,forest:2,desert:3,snow:4,coastal:5,city:6}[B.id]||0));
  const postItems=[];
  const PD=5.2;
  if(!decorationOnly)for(let r=0;r<N;r+=2){
    const gi=i0+r,p=pts[gi],q=pts[gi+2];
    for(const side of [-1,1]){
      const d=side*PD;
      const px=p.x+(-Math.cos(p.h))*d,pz=p.z+Math.sin(p.h)*d,py=terrY(PD,p.y,px,pz);
      {const key=gi*2+(side>0?1:0);if(B.id!=='city'&&!knocked.has(key))postItems.push({x:px,y:py,z:pz,h:p.h,side:side,key:key,rail:railOn(gi)});}
      if(railOn(gi)){
        const qx=q.x+(-Math.cos(q.h))*d,qz=q.z+Math.sin(q.h)*d,qy=terrY(PD,q.y,qx,qz);
        addRail(railD,[px,py+0.6,pz],p.h,[qx,qy+0.6,qz],q.h,!railOn(gi-2),!railOn(gi+2));
      }
    }
  }
  const nObj=B.id==='city'?8:B.id==='forest'?330:B.id==='hills'?145:B.id==='coastal'?170:B.id==='desert'?85:38;
  const objDMin=B.id==='city'?6.8:B.id==='forest'?7:8;
  const objDSpan=B.id==='city'?2.5:B.id==='hills'?860:870;
  const objPower=B.id==='forest'?1.15:B.id==='coastal'?1.25:B.id==='city'?1.1:1.5;
  // Check the whole footprint against nearby road segments, not just the
  // lateral offset at the spawn point (curves and large clusters can overlap).
  const roadClear=(x,z,radius,margin=4.5)=>{
    const reach=radius+margin,lo=Math.max(0,i0-32),hi=Math.min(pts.length-2,i0+N+32);
    for(let i=lo;i<=hi;i++){
      const a=pts[i],b=pts[i+1],dx=b.x-a.x,dz=b.z-a.z;
      const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
      if((x-a.x-t*dx)**2+(z-a.z-t*dz)**2<reach*reach)return false;
    }
    return true;
  };
  /* Scenery is laid out in fixed 40 m wide lateral cells, each with its own random stream, so a cell
     looks the same whether it was built with its chunk or added later as the driver wandered sideways.
     (Adding it in thin strips that reused one stream drew the same objects again and again in straight lines.) */
  const biomeNo={hills:1,forest:2,desert:3,snow:4,coastal:5,city:6}[B.id]||0;
  const winLo=decorationOnly?lateralBand.min:PLAYER_LATERAL-WORLD_RADIUS,winHi=decorationOnly?lateralBand.max:PLAYER_LATERAL+WORLD_RADIUS;
  const CELL=40;
  const scatter=(layer,count,dMin,dSpan,pw,forcedSide,emit)=>{
    const F=d=>Math.pow(clamp((d-dMin)/dSpan,0,1),1/pw);
    const perSide=forcedSide?count:count/2;
    // Far out the near-road falloff would leave bare ground, so hold the density found 150 m from the road.
    const floorRho=B.id==='city'?0:perSide*Math.pow((150-dMin)/dSpan,1/pw-1)/(pw*dSpan);
    for(let c=Math.floor(winLo/CELL);c<=Math.floor(winHi/CELL);c++){
      const side=c<0?-1:1;
      if(forcedSide&&side!==forcedSide)continue;
      const a=Math.max(dMin,side>0?c*CELL:-(c+1)*CELL),b=(side>0?c+1:-c)*CELL;
      if(b<=a)continue;
      const cellRnd=mulberry32(Math.imul(ci+4099,73856093)^Math.imul(c+8191,19349663)^Math.imul(layer*8+biomeNo,83492791));
      const falloff=perSide*(F(b)-F(a)),even=floorRho*(b-a),n=Math.floor(Math.max(falloff,even)+cellRnd());
      for(let j=0;j<n;j++){
        const rnd=mulberry32((cellRnd()*4294967296)|0);
        const u=rnd();
        const ad=falloff>=even?dMin+Math.pow(F(a)+u*(F(b)-F(a)),pw)*dSpan:a+u*(b-a);
        const P=placeAt(side*ad,rnd);
        if(P.d<winLo||P.d>=winHi||P.keep<0)continue;
        emit(P,rnd);
      }
    }
  };
  const placeAt=(d,rnd)=>{
    const rr=rnd()*N,ri=Math.floor(rr),fr=rr-ri;
    const p=pts[i0+ri],q=pts[i0+ri+1];
    // Road-relative offsets crowd together on the inside of a bend (and cross over beyond its centre):
    // thin them out there so they do not pile into streaks.
    const keep=clamp(1+lerp(p.k,q.k,fr)*d,0,1)-rnd();
    const bx=lerp(p.x,q.x,fr),bz=lerp(p.z,q.z,fr),by=lerp(p.y,q.y,fr),hh=lerp(p.h,q.h,fr);
    const x=bx+(-Math.cos(hh))*d,z=bz+Math.sin(hh)*d;
    // Sample the same triangulated terrain grid used by the visible ground.
    // Evaluating the procedural height directly at (x,z) can disagree with
    // the mesh's interpolated vertex heights, especially on steep hills.
    let oi=0;
    while(oi<OFFS.length-2&&OFFS[oi+1]<d)oi++;
    const da=OFFS[oi],db=OFFS[oi+1],u=clamp((d-da)/(db-da),0,1);
    const vertexY=(pt,off)=>{
      const vx=pt.x-Math.cos(pt.h)*off,vz=pt.z+Math.sin(pt.h)*off;
      return B.id==='coastal'&&off< -27?pt.y-0.32:terrY(Math.abs(off),pt.y,vx,vz);
    };
    const y00=vertexY(p,da),y01=vertexY(p,db),y10=vertexY(q,da),y11=vertexY(q,db);
    const y0=lerp(y00,y01,u),y1=lerp(y10,y11,u);
    return {x:x,z:z,y:lerp(y0,y1,fr),d:d,keep:keep};
  };
  const emitObject=(P,rnd)=>{
    const x=P.x,z=P.z,y=P.y;
    const sc=0.8+rnd()*1.1,yaw=rnd()*6.28,kind=rnd();
    // Rock clusters extend beyond their central boulder; reserve their full
    // footprint, including satellite rocks and foliage.
    if(!roadClear(x,z,8))return;
    if(B.id==='city'){
      treeBroad(D,x,y,z,0.82+rnd()*0.24,yaw,rnd,false);
      obs.push({x:x,z:z,r:1.1,k:'tree',s:0.95,yaw:yaw});
    }else if(B.id==='forest'){
      if(kind<0.91){
        const tall=0.95+rnd()*0.7;
        if(rnd()<0.68)treePine(D,x,y,z,sc*1.22*tall,yaw,rnd,false);else treeBroad(D,x,y,z,sc*1.32*tall,yaw,rnd,false);
        obs.push({x:x,z:z,r:0.5*sc,k:'tree',s:sc*1.15,yaw:yaw});
      }else if(kind<0.985){bushGrp(D,x,y,z,sc*1.45,rnd,[0.10,0.29,0.10]);deco.push({x:x,z:z,s:sc*1.4,yaw:yaw,k:'bush'});}
      else{const bs=(2+rnd()*2)*sc,rh=(1.2+rnd()*1.2)*sc;rockCluster(D,x,y,z,bs,rh,yaw,[0.48,0.52,0.46],rnd);obs.push({x:x,z:z,r:bs*0.5,k:'rock',b:bs,h:rh,yaw:yaw});}
    }else if(B.id==='hills'){
      // Savanna should read as open grassland, not a distant hedge of trees:
      // spread broad-canopy trees among visible stone outcrops.
      if(kind<0.70){
        treeBroad(D,x,y,z,sc*(0.82+rnd()*0.28),yaw,rnd,rnd()<0.12);
        obs.push({x:x,z:z,r:0.38*sc,k:"tree",s:sc,yaw:yaw});
      }else{const bs=(2.2+rnd()*3.2)*sc,rh=(1.1+rnd()*1.7)*sc;rockCluster(D,x,y,z,bs,rh,yaw,[0.56,0.57,0.54],rnd);obs.push({x:x,z:z,r:bs*0.5,k:"rock",b:bs,h:rh,yaw:yaw});}
    }else if(B.id==='snow'){
      if(kind<0.85){
        treePine(D,x,y,z,sc,yaw,rnd,true);
        obs.push({x:x,z:z,r:0.36*sc,k:"pine",s:sc,yaw:yaw});
      }else{const bs=(2+rnd()*3)*sc,rh=(1.4+rnd()*1.6)*sc;rockCluster(D,x,y,z,bs,rh,yaw,[0.50,0.54,0.60],rnd);obs.push({x:x,z:z,r:bs*0.5,k:"rock",b:bs,h:rh,yaw:yaw});}
    }else if(B.id==='coastal'){
      if(kind<0.56){treeBroad(D,x,y,z,sc*1.15,yaw,rnd,false);obs.push({x:x,z:z,r:0.4*sc,k:'tree',s:sc,yaw:yaw});}
      else{const bs=(2+rnd()*3)*sc,rh=(0.8+rnd()*1.5)*sc;rockCluster(D,x,y,z,bs,rh,yaw,[0.55,0.57,0.52],rnd);obs.push({x:x,z:z,r:bs*0.5,k:'rock',b:bs,h:rh,yaw:yaw});}
    }else{
      if(kind<0.3){
        cactusSag(D,x,y,z,sc,yaw);
        obs.push({x:x,z:z,r:0.42*sc,k:"cactus",s:sc,yaw:yaw});
      }else{const bs=(2+rnd()*4)*sc,rh=(1+rnd()*2.2)*sc;rockCluster(D,x,y,z,bs,rh,yaw,rnd()<0.5?[0.71,0.51,0.35]:[0.60,0.42,0.28],rnd);obs.push({x:x,z:z,r:bs*0.5,k:"rock",b:bs,h:rh,yaw:yaw});}
    }
  };
  scatter(0,nObj,objDMin,objDSpan,objPower,B.id==='coastal'?1:0,emitObject);
  const cityGlow={p:[],c:[],n:[]};
  if(B.id==='city'){
    const facades=[C(0xb8b3a9),C(0xaaaeb0),C(0xd0c7b8),C(0x87969b),C(0xc4b7a5),C(0x9eaaa7)];
    const windows=[C(0x172b39),C(0x263e4d),C(0x405b68),C(0x637a80)];
    const trims=[C(0xddd7ca),C(0x777f82),C(0x4c565a)];
    // Varied mid-rise street frontage: distinct floor plates, window bays, shopfronts and roof plant.
    if(!decorationOnly)for(let r=1;r<N;r+=3){
      const p=pts[i0+r],q=pts[i0+r+1],t=0.35+rnd()*0.3,hh=lerp(p.h,q.h,t),bx=lerp(p.x,q.x,t),bz=lerp(p.z,q.z,t),baseY=lerp(p.y,q.y,t)-0.08;
      for(const side of [-1,1]){
        const residential=rnd()<0.34;
        const w=residential?7+rnd()*4.5:8+rnd()*6.5,d=residential?7+rnd()*4.5:8+rnd()*5.5;
        const floors=residential?1+Math.floor(rnd()*2):(rnd()<0.16?1:2+Math.floor(rnd()*6)),floorH=residential?2.8:3.05,h=floors*floorH;
        const off=side*(9.5+d*0.5),x=bx-Math.cos(hh)*off,z=bz+Math.sin(hh)*off;
        // Keep the full building, roof and frontage clear on curved streets.
        if(!roadClear(x,z,Math.hypot(w,d)*0.55,4.5))continue;
        const yaw=hh+(rnd()-0.5)*0.025,base=facades[Math.floor(rnd()*facades.length)],trim=trims[Math.floor(rnd()*trims.length)];
        const streetZ=z+Math.cos(yaw)*(side*d*0.5);
        addBox(D,x,baseY,z,w,h,d,yaw,base);
        // Foundation plinth, floor slabs, parapets and vertical pilasters give the facade depth.
        addBox(D,x,baseY+0.18,z,w+0.16,0.36,d+0.16,yaw,C(0x6e7475));
        addBox(D,x,baseY+h,z,w+0.24,0.22,d+0.24,yaw,trim);
        addBox(D,x,baseY+h+0.22,z,w+0.12,0.2,0.18,yaw,C(0x626b6e));
        if(residential){
          const roofColor=C(rnd()<0.5?0x665b50:0x77736a);
          addPyr(D,x,baseY+h+0.18,z,Math.max(w,d)*1.08,1.25+rnd()*0.65,yaw,roofColor);
          addBox(D,x,baseY+0.42,z,w+0.18,0.28,d+0.18,yaw,C(0x8a8174));
        }else if(rnd()<0.42){
          addBox(D,x,baseY+h+0.42,z,w*0.72,0.22,d*0.72,yaw,trim);
        }
        for(const px of [-1,1]){
          const cx=x+Math.cos(yaw)*px*(w*0.5-0.12),cz=z-Math.sin(yaw)*px*(w*0.5-0.12);
          addBox(D,cx,baseY+h*0.5,cz,0.16,h,0.2,yaw,trim);
        }
        for(let fl=1;fl<floors;fl++){
          addBox(D,x,baseY+fl*floorH,z,w+0.06,0.12,d+0.06,yaw,trim);
          if(!residential&&rnd()<0.58){
            const bayX=x+Math.cos(yaw)*(rnd()-0.5)*w*0.62,bayZ=z-Math.sin(yaw)*(rnd()-0.5)*w*0.62;
            addBox(D,bayX,baseY+fl*floorH+0.78,bayZ,0.36,1.35,0.28,yaw,trim);
          }
        }
        const cols=Math.max(3,Math.floor(w/2.15));
        for(let fl=0;fl<floors;fl++){
          const wy=baseY+fl*floorH+floorH*0.53,windowH=fl===0?1.95:1.42;
          for(let wx=0;wx<cols;wx++){
            const lx=(wx-(cols-1)/2)*(w/(cols+0.25)),windowW=Math.min(1.45,w/cols*0.66);
            const fx=x+Math.cos(yaw)*lx+Math.sin(yaw)*(side*d*0.5),fz=z-Math.sin(yaw)*lx+Math.cos(yaw)*(side*d*0.5);
            // Recessed dark glazing with a raised concrete/metal surround and mullions.
            addBox(D,fx,wy,fz,windowW+0.18,windowH+0.18,0.13,yaw,trim);
            addBox(D,fx,wy,fz+Math.cos(yaw)*(side*0.075),windowW,windowH,0.045,yaw,windows[(fl+wx)%windows.length]);
            if(rnd()<(fl===0?0.22:0.16))addBox(cityGlow,fx,wy,fz+Math.cos(yaw)*(side*0.115),windowW*0.82,windowH*0.78,0.025,yaw,C(rnd()<0.72?0xffd995:0x9edfff));
            // Offset reflective pane strip and deeper side jambs break the flat, repeated window grid.
            addBox(D,fx-windowW*0.23,wy,fz+Math.cos(yaw)*(side*0.105),windowW*0.12,windowH*0.88,0.025,yaw,C(0x82969a));
            addBox(D,fx,wy,fz+Math.cos(yaw)*(side*0.11),0.055,windowH,0.035,yaw,C(0x8b9697));
            addBox(D,fx+windowW*0.5,wy,fz+Math.cos(yaw)*(side*0.105),0.065,windowH+0.12,0.09,yaw,trim);
            addBox(D,fx,wy-windowH*0.5-0.08,fz+Math.cos(yaw)*(side*0.1),windowW+0.22,0.12,0.2,yaw,trim);
            if(fl>0&&rnd()<0.14){
              const balconyZ=fz+Math.cos(yaw)*(side*0.22);
              addBox(D,fx,wy-windowH*0.5-0.16,balconyZ,windowW+0.42,0.12,0.58,yaw,C(0x858c8c));
              addBeam(D,fx-windowW*0.52,wy-windowH*0.5+0.25,balconyZ+side*0.28,fx+windowW*0.52,wy-windowH*0.5+0.25,balconyZ+side*0.28,0.045,0.045,C(0x555e62));
              for(let post=-1;post<=1;post++)addBeam(D,fx+post*windowW*0.45,wy-windowH*0.5-0.08,balconyZ+side*0.28,fx+post*windowW*0.45,wy-windowH*0.5+0.25,balconyZ+side*0.28,0.035,0.035,C(0x555e62));
            }
          }
        }
        // Ground-floor shopfront: broad glazing, recessed entrance, fascia and individual awnings.
        const shopColor=C([0xa84f3f,0x3e7882,0xc59b54,0x607d62,0x6b5b80][Math.floor(rnd()*5)]);
        const doorX=x+(rnd()-0.5)*w*0.5,doorZ=streetZ+Math.cos(yaw)*side*0.11;
        addBox(D,x,baseY+1.25,streetZ,Math.min(w*0.8,7.2),2.15,0.1,yaw,windows[1]);
        addBox(D,doorX,baseY+1.1,streetZ+Math.cos(yaw)*side*0.08,1.05,2.0,0.08,yaw,C(0x293941));
        addBox(D,x,baseY+2.52,streetZ+Math.cos(yaw)*side*0.13,Math.min(w*0.82,7.4),0.48,0.18,yaw,shopColor);
        addBox(D,x,baseY+2.84,streetZ+Math.cos(yaw)*side*0.18,Math.min(w*0.84,7.6),0.1,0.1,yaw,C(0xe1d9c8));
        // Bright storefront sign panels and accent strips remain legible at night.
        const signW=Math.min(w*0.72,6.4),signZ=streetZ+Math.cos(yaw)*side*0.235;
        addBox(cityGlow,x,baseY+2.54,signZ,signW,0.28,0.035,yaw,C([0xffbd58,0x55d9e8,0xff6f91,0x9be36d,0xb49aff][Math.floor(rnd()*5)]));
        if(rnd()<0.55)addBox(cityGlow,x,baseY+2.25,signZ,signW*0.72,0.055,0.04,yaw,C(0xffe8ae));
        if(rnd()<0.7){
          const awning=C([0x9c493d,0x477b83,0xc4a05c,0x6c805e][Math.floor(rnd()*4)]);
          addBox(D,x,baseY+2.1,streetZ+Math.cos(yaw)*side*0.42,Math.min(w*0.78,6.5),0.13,0.78,yaw,awning);
          for(let stripe=0;stripe<5;stripe++)addBox(D,x+(stripe-2)*Math.min(w*0.78,6.5)/5,baseY+2.02,streetZ+Math.cos(yaw)*side*0.42,0.045,0.14,0.78,yaw,C(0xe9e0ce));
        }
        // Roof mechanical equipment, ducts, antenna and rooftop access housing.
        for(let unit=0;unit<2;unit++){
          const ux=x+(rnd()-0.5)*w*0.55,uz=z+(rnd()-0.5)*d*0.5;
          addBox(D,ux,baseY+h+0.48,uz,0.95+rnd()*0.45,0.72,0.9,yaw,C(0x777f82));
          addBox(D,ux,baseY+h+0.88,uz,0.68,0.08,0.62,yaw,C(0x9ba1a1));
          addBeam(D,ux-0.35,baseY+h+0.94,uz,ux+0.35,baseY+h+0.94,uz,0.035,0.035,C(0x535d60));
        }
        if(floors>3&&rnd()<0.45){
          const fireX=x+Math.cos(yaw)*(w*0.5+0.18),fireZ=z-Math.sin(yaw)*(w*0.5+0.18);
          for(let fl=0;fl<floors;fl++){
            const fy=baseY+fl*floorH+0.3;
            addBeam(D,fireX,fy,fireZ,fireX+Math.sin(yaw)*0.8,fy,fireZ+Math.cos(yaw)*0.8,0.045,0.045,C(0x454e53));
            addBeam(D,fireX,fy,fireZ,fireX,fy+0.85,fireZ,0.04,0.04,C(0x454e53));
          }
        }
        obs.push({x:x,z:z,r:Math.max(w,d)*0.48,k:'building',s:1,w:w,h:h,d:d,yaw:yaw});
      }
    }
    // Low- and mid-rise neighbourhood blocks continue well beyond the street frontage.
    // They are generated with their road chunk, so the city fills in progressively as the player approaches.
    for(const ring of [30,62,108,170,250,350,460,560,680,800,875]){
      for(let r=2;r<N;r+=4){
        const p=pts[i0+r],q=pts[i0+r+1],t=0.25+rnd()*0.5,hh=lerp(p.h,q.h,t);
        const bx=lerp(p.x,q.x,t),bz=lerp(p.z,q.z,t),baseY=lerp(p.y,q.y,t)-0.06;
        for(const side of [-1,1]){
          const rnd=mulberry32(Math.imul(ci+4099,73856093)^Math.imul(ring*64+r*2+(side>0?1:0),19349663));
          const w=9+rnd()*10,d=9+rnd()*12,off=side*(ring+rnd()*12);
          if(decorationOnly&&!inBand(off))continue;
          const x=bx-Math.cos(hh)*off,z=bz+Math.sin(hh)*off;
          if((decorationOnly?Math.abs(off-PLAYER_LATERAL)+Math.max(w,d):Math.abs(off)+Math.max(w,d))>WORLD_RADIUS||!roadClear(x,z,Math.hypot(w,d)*0.5,5))continue;
          const floors=1+Math.floor(rnd()*5),h=floors*3.0;
          const facade=facades[Math.floor(rnd()*facades.length)],trim=trims[Math.floor(rnd()*trims.length)];
          addBox(D,x,baseY+h*0.5,z,w,h,d,hh,facade);
          addBox(D,x,baseY+h+0.12,z,w+0.2,0.24,d+0.2,hh,trim);
          for(let floor=0;floor<floors;floor++){
            const yy=baseY+floor*3+1.65;
            for(let col=-1;col<=1;col++){
              const lx=col*w*0.27,fx=x+Math.cos(hh)*lx+Math.sin(hh)*side*d*0.5;
              const fz=z-Math.sin(hh)*lx+Math.cos(hh)*side*d*0.5;
              addBox(D,fx,yy,fz,w*0.17,1.15,0.1,hh,windows[(floor+col+3)%windows.length]);
              if(rnd()<0.19)addBox(cityGlow,fx,yy,fz+side*0.065,w*0.12,0.78,0.035,hh,C(rnd()<0.7?0xffd38b:0x9cddff));
            }
          }
          obs.push({x:x,z:z,r:Math.max(w,d)*0.48,k:'building',s:1,w:w,h:h,d:d,yaw:hh});
        }
      }
    }
    // Sidewalk streetlights and occasional parked cars add recognizable street scale.
    if(!decorationOnly)for(let r=2;r<N;r+=4){
      const p=pts[i0+r],q=pts[i0+r+1],t=0.5,hh=lerp(p.h,q.h,t),bx=lerp(p.x,q.x,t),bz=lerp(p.z,q.z,t),baseY=lerp(p.y,q.y,t)-0.08;
      for(const side of [-1,1]){
        const off=side*6.9,x=bx-Math.cos(hh)*off,z=bz+Math.sin(hh)*off;
        addBeam(D,x,baseY+0.1,z,x,baseY+5.2,z,0.13,0.13,C(0x555d63));
        addBeam(D,x,baseY+5.1,z,x+Math.sin(hh)*0.75,baseY+5.1,z+Math.cos(hh)*0.75,0.12,0.12,C(0x555d63));
        addBox(D,x+Math.sin(hh)*0.75,baseY+5.0,z+Math.cos(hh)*0.75,0.42,0.16,0.28,hh,C(0xd8d6c7));
      }
      if((r%8)===2){
        const side=rnd()<0.5?-1:1,off=side*5.15,x=bx-Math.cos(hh)*off,z=bz+Math.sin(hh)*off;
        const body=C([0x657b91,0x9b9b96,0x4b5259,0x8c5548][Math.floor(rnd()*4)]);
        addBox(D,x,baseY+0.28,z,1.85,0.72,4.0,hh,body);
        addBox(D,x,baseY+0.82,z-0.05,1.55,0.62,2.0,hh,C(0x35434d));
        obs.push({x:x,z:z,r:2.1,k:'parked',s:1,w:1.85,h:1.45,d:4,yaw:hh});
      }
    }
    // A zebra crossing and signal heads every other chunk break up the long street runs.
    if((ci&1)===0){
      const p=pts[i0+8],hh=p.h,fx=Math.sin(hh),fz=Math.cos(hh),rx=-Math.cos(hh),rz=Math.sin(hh);
      for(let k=-3;k<=3;k++){
        const x=p.x+fx*k*0.82,z=p.z+fz*k*0.82;
        addBox(D,x,0.035,z,0.38,0.025,6.45,hh,C(0xe4e4df));
      }
      for(const side of [-1,1]){
        const x=p.x+rx*7.2*side,z=p.z+rz*7.2*side;
        addBeam(D,x,0,z,x,4.6,z,0.14,0.14,C(0x454d53));
        addBox(D,x,3.65,z,0.34,0.9,0.28,hh,C(0x343a40));
        addBox(D,x,4.0,z+0.16,0.12,0.13,0.045,hh,C(0xc94b42));
        addBox(D,x,3.78,z+0.16,0.12,0.13,0.045,hh,C(0xd2a44f));
        addBox(D,x,3.56,z+0.16,0.12,0.13,0.045,hh,C(0x5b9a70));
      }
    }
  }
  // v7.0: ground cover close to the road: grass / scrub tufts, flowers, bushes
  const nCov=B.id==='city'?0:B.id==='forest'?1250:B.id==='desert'?260:B.id==='coastal'?360:220;
  const covDMin=B.id==='forest'?5.5:5.8;
  const covPower=B.id==='forest'?1.15:B.id==='coastal'?1.25:1.4;
  const emitCover=(P,rnd)=>{
    const k=rnd(),sc=0.7+rnd()*0.9;
    if(!roadClear(P.x,P.z,sc*1.5))return;
    if(B.id==='forest'){
      if(k<0.48)grassTuft(D,P.x,P.y,P.z,sc*0.9,rnd,[0.20,0.36,0.16]);
      else if(k<0.82){bushGrp(D,P.x,P.y,P.z,sc*1.05,rnd,[0.13,0.31,0.12]);deco.push({x:P.x,z:P.z,s:sc,yaw:0,k:'bush'});}
      else grassTuft(D,P.x,P.y,P.z,sc,rnd,[0.27,0.43,0.19]);
    }else if(B.id==='hills'){
      if(k<0.62)grassTuft(D,P.x,P.y,P.z,sc,rnd,[0.30,0.52,0.18]);
      else if(k<0.80){grassTuft(D,P.x,P.y,P.z,sc,rnd,[0.32,0.50,0.18]);flowerBit(D,P.x,P.y,P.z,rnd);}
      else{bushGrp(D,P.x,P.y,P.z,sc,rnd,[0.20,0.42,0.16]);deco.push({x:P.x,z:P.z,s:sc,yaw:0,k:'bush'});}
    }else if(B.id==='desert'){
      if(k<0.55)grassTuft(D,P.x,P.y,P.z,sc,rnd,[0.62,0.55,0.30]);
      else{bushGrp(D,P.x,P.y,P.z,sc*0.8,rnd,[0.45,0.42,0.22]);deco.push({x:P.x,z:P.z,s:sc*0.8,yaw:0,k:'bush'});}
    }else if(B.id==='coastal'){
      if(k<0.34)grassTuft(D,P.x,P.y,P.z,sc*1.2,rnd,[0.62,0.66,0.43]);
      else if(k<0.72){bushGrp(D,P.x,P.y,P.z,sc*1.1,rnd,[0.34,0.47,0.29]);deco.push({x:P.x,z:P.z,s:sc*1.1,yaw:0,k:'bush'});}
      else{rockCluster(D,P.x,P.y,P.z,1.4+sc*1.8,0.5+sc*0.8,rnd()*6.28,[0.50,0.54,0.52],rnd);}
    }else{
      if(k<0.5)grassTuft(D,P.x,P.y,P.z,sc,rnd,[0.62,0.60,0.52]);
      else{bushGrp(D,P.x,P.y,P.z,sc*0.8,rnd,[0.78,0.84,0.90]);deco.push({x:P.x,z:P.z,s:sc*0.8,yaw:0,k:'bush'});}
    }
  };
  scatter(1,nCov,covDMin,850,covPower,B.id==='coastal'?1:0,emitCover);
  if(D.p.length) meshes.push(makeMesh(new Float32Array(D.p),new Float32Array(D.c),decorMat,true,true,null,new Float32Array(D.n)));
  if(railD.p.length)meshes.push(makeMesh(new Float32Array(railD.p),new Float32Array(railD.p.length).fill(1),railMat,true,true,null,new Float32Array(railD.n)));
  if(B.id==='city'&&cityGlow.p.length){const glow=makeMesh(new Float32Array(cityGlow.p),new Float32Array(cityGlow.c),CITY_GLOW_MAT,false,false,null,new Float32Array(cityGlow.n));glow.userData.shared=true;meshes.push(glow);}
  const postSets=[];
  if(!decorationOnly)for(const side of [-1,1]){
    const items=postItems.filter(o=>o.side===side);
    if(!items.length)continue;
    const im=new THREE.InstancedMesh(POSTGEO[side],decorMat,items.length);
    im.frustumCulled=false;im.receiveShadow=true;im.userData.shared=true;
    items.forEach((o,k)=>{
      dummyO.position.set(o.x,o.y,o.z);dummyO.rotation.set(0,o.h,0);dummyO.scale.set(1,1,1);dummyO.updateMatrix();
      im.setMatrixAt(k,dummyO.matrix);o.k=k;o.alive=true;
    });
    im.instanceMatrix.needsUpdate=true;scene.add(im);meshes.push(im);
    postSets.push({im:im,items:items});
  }
  return {ci:ci,meshes:meshes,obs:obs,deco:deco,posts:postSets,coverage:lateralBand||{min:PLAYER_LATERAL-WORLD_RADIUS,max:PLAYER_LATERAL+WORLD_RADIUS}};
}
function disposeChunk(ch){for(const m of ch.meshes){scene.remove(m);if(!m.userData.shared)m.geometry.dispose();}}
const lateralDecorQueue=[];
function clearChunks(){for(const ch of chunks.values())disposeChunk(ch);chunks.clear();lateralDecorQueue.length=0;fastBuild=false;}
function updateChunks(){
  ROAD_DEBUG.updateCalls++;ROAD_DEBUG.lastUpdate=performance.now();
  // Settings can be applied during startup, before the procedural road/player exists.
  if(!car||!Array.isArray(pts)||pts.length<2)return;
  const roadI=clamp(car.idx|0,0,Math.max(0,pts.length-2)),rp=pts[roadI],rq=pts[roadI+1];
  if(!rp||!rq||!Number.isFinite(rp.x)||!Number.isFinite(rq.x))return;
  const rsx=rq.x-rp.x,rsz=rq.z-rp.z,rl=Math.hypot(rsx,rsz)||1;
  const rt=clamp(((car.x-rp.x)*rsx+(car.z-rp.z)*rsz)/(rl*rl),0,1);
  const rcx=rp.x+rsx*rt,rcz=rp.z+rsz*rt;
  const carD=(car.x-rcx)*(-rsz/rl)+(car.z-rcz)*(rsx/rl);
  PLAYER_LATERAL=carD;
  // Expand the terrain sampling range as the player explores sideways, but
  // never rebuild resident chunks. Their trees and other scenery must remain
  // stable; newly-created forward chunks use the expanded range naturally.
  ensureLateralWorldExtent(carD);
  const cc=Math.floor(car.idx/N),lo=Math.max(0,cc-BACK),hi=cc+AHEAD;
  // Extend each resident chunk's lateral coverage without replacing existing scenery.
  for(const [ci,ch] of chunks){
    if(ci<lo||ci>hi)continue;
    const wantMin=carD-WORLD_RADIUS,wantMax=carD+WORLD_RADIUS,cov=ch.coverage||{min:-WORLD_RADIUS,max:WORLD_RADIUS};
    if(wantMin<cov.min-8){lateralDecorQueue.push({ci,min:wantMin,max:cov.min});cov.min=wantMin;}
    if(wantMax>cov.max+8){lateralDecorQueue.push({ci,min:cov.max,max:wantMax});cov.max=wantMax;}
    ch.coverage=cov;
  }
  for(const [ci,ch] of chunks){if(ci<lo||ci>hi){disposeChunk(ch);chunks.delete(ci);}}
  // Build only missing chunks. Existing geometry is immutable for its entire
  // residency, avoiding frame spikes and sudden tree/rock replacements.
  let budget=biome.id==='city'?1:2;
  while(budget>0&&lateralDecorQueue.length){
    const job=lateralDecorQueue.shift(),ch=chunks.get(job.ci);
    if(!ch||job.max-job.min<1){budget--;continue;}
    ROAD_DEBUG.buildAttempts++;ROAD_DEBUG.lastBuildIndex=job.ci;const t0=performance.now();
    try{const extra=buildChunk(job.ci,{min:job.min,max:job.max});for(const m of extra.meshes){scene.add(m);ch.meshes.push(m);}ch.obs.push(...extra.obs);ch.deco.push(...extra.deco);ROAD_DEBUG.buildSuccesses++;ROAD_DEBUG.lastBuildMs=Math.round(performance.now()-t0);ROAD_DEBUG.lastError='';}
    catch(error){ROAD_DEBUG.buildErrors++;ROAD_DEBUG.lastBuildMs=Math.round(performance.now()-t0);ROAD_DEBUG.lastError=String(error&&error.stack||error);console.error('[SlowRoads lateral decor '+job.ci+']',error);}
    budget--;
  }
  for(let d=0;d<=Math.max(AHEAD,BACK)&&budget>0;d++){
    const a=cc+d;
    if(a<=hi&&!chunks.has(a)){
      ROAD_DEBUG.buildAttempts++;ROAD_DEBUG.lastBuildIndex=a;const t0=performance.now();
      try{const built=buildChunk(a);chunks.set(a,built);ROAD_DEBUG.buildSuccesses++;ROAD_DEBUG.lastBuildMs=Math.round(performance.now()-t0);ROAD_DEBUG.lastError='';}
      catch(error){ROAD_DEBUG.buildErrors++;ROAD_DEBUG.lastBuildMs=Math.round(performance.now()-t0);ROAD_DEBUG.lastError=String(error&&error.stack||error);console.error('[SlowRoads road chunk '+a+']',error);}
      budget--;
    }
    const b=cc-d;
    if(d>0&&b>=lo&&!chunks.has(b)&&budget>0){
      ROAD_DEBUG.buildAttempts++;ROAD_DEBUG.lastBuildIndex=b;const t0=performance.now();
      try{const built=buildChunk(b);chunks.set(b,built);ROAD_DEBUG.buildSuccesses++;ROAD_DEBUG.lastBuildMs=Math.round(performance.now()-t0);ROAD_DEBUG.lastError='';}
      catch(error){ROAD_DEBUG.buildErrors++;ROAD_DEBUG.lastBuildMs=Math.round(performance.now()-t0);ROAD_DEBUG.lastError=String(error&&error.stack||error);console.error('[SlowRoads road chunk '+b+']',error);}
      budget--;
    }
  }
  fastBuild=false;
}

/* =====================================================================
   Sky, stars, moon, clouds
   ===================================================================== */
const skyGroup=new THREE.Group();scene.add(skyGroup);
const skyMat=new THREE.ShaderMaterial({
  uniforms:{top:{value:new THREE.Color()},horizon:{value:new THREE.Color()},sunDir:{value:new THREE.Vector3(0,1,0)},
    sunCol:{value:new THREE.Color()},sunVis:{value:1}},
  vertexShader:'varying vec3 vDir;void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader:'uniform vec3 top;uniform vec3 horizon;uniform vec3 sunDir;uniform vec3 sunCol;uniform float sunVis;varying vec3 vDir;'+
    'void main(){vec3 d=normalize(vDir);float h=max(d.y,0.0);vec3 c=mix(horizon,top,pow(h,0.5));'+
    'float sd=max(dot(d,sunDir),0.0);float disc=smoothstep(0.9993,0.9997,sd);'+
    'c+=sunCol*sunVis*(pow(sd,8.0)*0.16+pow(sd,64.0)*0.35+disc*1.6);gl_FragColor=vec4(c,1.0);gl_FragColor=linearToOutputTexel(gl_FragColor);}',
  side:THREE.BackSide,depthWrite:false,depthTest:false,fog:false
});
const skyGeo=new THREE.SphereGeometry(1,window.__SLOWROADS_WEBGPU_ACTIVE?48:32,window.__SLOWROADS_WEBGPU_ACTIVE?24:16);
if(window.__SLOWROADS_WEBGPU_ACTIVE){
  const skyColors=new Float32Array(skyGeo.attributes.position.count*3);
  skyGeo.setAttribute('color',new THREE.BufferAttribute(skyColors,3));
}
const skyMatGPU=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide,depthWrite:false,fog:false});
const sky=new THREE.Mesh(skyGeo,window.__SLOWROADS_WEBGPU_ACTIVE?skyMatGPU:skyMat);
sky.scale.setScalar(3000);sky.renderOrder=-10;sky.frustumCulled=false;skyGroup.add(sky);
function updateWebGPUSky(){
  if(!window.__SLOWROADS_WEBGPU_ACTIVE)return;
  const positions=skyGeo.attributes.position,colors=skyGeo.attributes.color;
  const top=skyMat.uniforms.top.value,horizon=skyMat.uniforms.horizon.value;
  const color=new THREE.Color();
  for(let i=0;i<positions.count;i++){
    const h=clamp((positions.getY(i)+0.035)/1.035,0,1);
    color.copy(horizon).lerp(top,Math.pow(h,0.62));
    colors.setXYZ(i,color.r,color.g,color.b);
  }
  colors.needsUpdate=true;
}

const starGeo=new THREE.BufferGeometry();
(function(){
  const n=1400,a=new Float32Array(n*3),r=mulberry32(99);
  for(let i=0;i<n;i++){
    const u=r()*2*Math.PI,v=r()*1.05-0.05,rad=Math.sqrt(1-v*v)*2400;
    a[i*3]=Math.cos(u)*rad;a[i*3+1]=v*2400;a[i*3+2]=Math.sin(u)*rad;
  }
  starGeo.setAttribute('position',new THREE.BufferAttribute(a,3));
})();
const starMat=new THREE.PointsMaterial({color:0xffffff,size:1.8,sizeAttenuation:false,transparent:true,opacity:0,depthWrite:false,fog:false});
const stars=new THREE.Points(starGeo,starMat);stars.frustumCulled=false;stars.renderOrder=-9;skyGroup.add(stars);
const moon=new THREE.Mesh(new THREE.SphereGeometry(55,20,12),new THREE.MeshBasicMaterial({color:0xf3f0e2,fog:false,depthTest:false,depthWrite:false}));
moon.renderOrder=-8;moon.frustumCulled=false;skyGroup.add(moon);

const clouds=new THREE.Group();scene.add(clouds);
const cloudTex=(function(){
  const cv=document.createElement('canvas');cv.width=cv.height=256;const x=cv.getContext('2d'),r=mulberry32(77);
  for(let i=0;i<26;i++){
    const px=48+r()*160,py=110+(r()-0.5)*56,rad=30+r()*44,g=x.createRadialGradient(px,py,0,px,py,rad);
    g.addColorStop(0,'rgba(255,255,255,0.55)');g.addColorStop(0.55,'rgba(255,255,255,0.28)');g.addColorStop(1,'rgba(255,255,255,0)');
    x.fillStyle=g;x.fillRect(0,0,256,256);
  }
  x.globalCompositeOperation='source-atop';
  const sg=x.createLinearGradient(0,60,0,170);sg.addColorStop(0,'rgba(255,255,255,0)');sg.addColorStop(1,'rgba(96,108,132,0.62)');
  x.fillStyle=sg;x.fillRect(0,0,256,256);
  return new THREE.CanvasTexture(cv);
})();
const cloudMat=new THREE.SpriteMaterial({map:cloudTex,color:0xffffff,transparent:true,depthWrite:false,fog:false,opacity:0.92});
const cloudData=[];
(function(){
  const r=mulberry32(4242);
  for(let i=0;i<18;i++){
    const g=new THREE.Group(),n=6+Math.floor(r()*4),s=70+r()*80;
    for(let j=0;j<n;j++){
      const m=new THREE.Sprite(cloudMat),k=0.7+r()*0.7;
      m.position.set((j-n/2)*s*0.55+(r()-.5)*s*0.3,(r()-.5)*s*0.12,(r()-.5)*s*0.6);
      m.scale.set(s*k*1.5,s*k*0.75,1);g.add(m);
    }
    clouds.add(g);
    cloudData.push({g:g,bx:(r()-.5)*2200,bz:(r()-.5)*2200,y:170+r()*140});
  }
})();

/* =====================================================================
   Rain / snow
   ===================================================================== */
const RAIN_N=5200;
const rainPos=new Float32Array(RAIN_N*6),rainLoc=new Float32Array(RAIN_N*3);
for(let i=0;i<RAIN_N;i++){rainLoc[i*3]=Math.random()*70-35;rainLoc[i*3+1]=Math.random()*36-8;rainLoc[i*3+2]=Math.random()*70-35;}
const rainGeo=new THREE.BufferGeometry();
rainGeo.setAttribute('position',new THREE.BufferAttribute(rainPos,3));rainGeo.setDrawRange(0,0);
const rainMat=new THREE.LineBasicMaterial({color:0xb8d0e8,transparent:true,opacity:0.45,fog:false,depthWrite:false});
const rain=new THREE.LineSegments(rainGeo,rainMat);rain.frustumCulled=false;rain.visible=false;scene.add(rain);

/* ---- thunderstorm: lightning bolt, screen flash, delayed thunder; wet-road state ---- */
let wxMode=0,stormTarget=0,stormAmt=0,wetAmt=0,flash=0,flashT=9,nextStrike=4;
const thunderQ=[],flashEl=document.getElementById('flash');
const BOLT_SEG=60,boltPos=new Float32Array(BOLT_SEG*18);
const boltGeo=new THREE.BufferGeometry();
boltGeo.setAttribute('position',new THREE.BufferAttribute(boltPos,3));boltGeo.setDrawRange(0,0);
const boltMat=new THREE.MeshBasicMaterial({color:0xeef3ff,side:THREE.DoubleSide,fog:false,transparent:true,depthWrite:false});
const bolt=new THREE.Mesh(boltGeo,boltMat);bolt.frustumCulled=false;bolt.visible=false;bolt.renderOrder=2;scene.add(bolt);
function strike(){
  const close=Math.random()<0.12;
  const d=close?140+Math.random()*120:350+Math.random()*750;
  const dir=new THREE.Vector3();camera.getWorldDirection(dir);
  const az=Math.atan2(dir.x,dir.z)+(Math.random()-0.5)*2.4;
  const sx=Math.sin(az),sz=Math.cos(az),rx=Math.cos(az),rz=-Math.sin(az);
  const cx=camera.position.x+sx*d,cz=camera.position.z+sz*d;
  const topY=camera.position.y+d*0.9+120,botY=camera.position.y-25;
  const N=22,dy=(topY-botY)/N,w=Math.max(0.6,d*0.0035);
  const P=[];let jx=0,jz=0;
  for(let i=0;i<=N;i++){jx+=(Math.random()-0.5)*d*0.035;jz+=(Math.random()-0.5)*d*0.02;P.push([cx+rx*jx+sx*jz,topY-dy*i,cz+rz*jx+sz*jz]);}
  let seg=0;
  const add=(a,b,ww)=>{
    if(seg>=BOLT_SEG)return;const o=seg*18;
    const v=[[a[0]-rx*ww,a[1],a[2]-rz*ww],[a[0]+rx*ww,a[1],a[2]+rz*ww],[b[0]-rx*ww,b[1],b[2]-rz*ww],
             [a[0]+rx*ww,a[1],a[2]+rz*ww],[b[0]+rx*ww,b[1],b[2]+rz*ww],[b[0]-rx*ww,b[1],b[2]-rz*ww]];
    for(let k=0;k<6;k++){boltPos[o+k*3]=v[k][0];boltPos[o+k*3+1]=v[k][1];boltPos[o+k*3+2]=v[k][2];}
    seg++;
  };
  for(let i=0;i<N;i++)add(P[i],P[i+1],w);
  for(let b=0;b<2;b++){
    let i0=4+Math.floor(Math.random()*12),p=P[i0],side=Math.random()<0.5?-1:1;
    for(let s=0;s<7;s++){
      const q=[p[0]+rx*side*d*0.02*(0.5+Math.random())+(Math.random()-0.5)*d*0.01,p[1]-dy,p[2]+(Math.random()-0.5)*d*0.01];
      add(p,q,w*0.5*(1-s/9));p=q;
    }
  }
  boltGeo.setDrawRange(0,seg*6);boltGeo.attributes.position.needsUpdate=true;
  flashT=0;
  const delay=d/343*(0.9+Math.random()*0.2);
  thunderQ.push({at:time+delay,k:close?1:clamp(1-(d-350)/1100,0.35,0.9)});
}
function playThunder(k){
  if(!AC||!master||!A.nbuf)return;
  const t=AC.currentTime,dur=3.5+k*2.5;
  const n=AC.createBufferSource();n.buffer=A.nbuf;n.loop=true;
  const f=AC.createBiquadFilter();f.type='lowpass';
  f.frequency.setValueAtTime(260+k*320,t);f.frequency.exponentialRampToValueAtTime(70,t+dur);
  const g=AC.createGain();g.gain.setValueAtTime(0.0001,t);
  let lvl=0.95*k,tt=t+0.06;g.gain.linearRampToValueAtTime(lvl,tt);
  for(let i=0;i<5;i++){
    tt+=0.25+Math.random()*0.5;if(tt>t+dur-0.4)break;
    lvl*=0.7;g.gain.linearRampToValueAtTime(lvl*(0.4+Math.random()*0.5),tt);
    g.gain.linearRampToValueAtTime(lvl,tt+0.12);tt+=0.12;
  }
  g.gain.exponentialRampToValueAtTime(0.001,t+dur);
  n.connect(f);f.connect(g);g.connect(master);n.start(t,Math.random());n.stop(t+dur+0.1);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';
  o.frequency.setValueAtTime(70,t);o.frequency.exponentialRampToValueAtTime(28,t+dur*0.7);
  og.gain.setValueAtTime(0.0001,t);og.gain.linearRampToValueAtTime(0.55*k,t+0.1);og.gain.exponentialRampToValueAtTime(0.001,t+dur*0.8);
  o.connect(og);og.connect(master);o.start(t);o.stop(t+dur);
}
function updateStorm(dt){
  if(stormAmt>0.6){nextStrike-=dt;if(nextStrike<=0){strike();nextStrike=4+Math.random()*10;}}
  else nextStrike=Math.max(nextStrike,3);
  flashT+=dt;
  flash=flashT<1?Math.max(Math.exp(-flashT*10),flashT>0.17?0.8*Math.exp(-(flashT-0.17)*8):0):0;
  bolt.visible=flash>0.02;boltMat.opacity=Math.min(1,flash*1.4);
  flashEl.style.opacity=(0.4*flash).toFixed(3);
  for(let i=thunderQ.length-1;i>=0;i--)if(time>=thunderQ[i].at){playThunder(thunderQ[i].k);thunderQ.splice(i,1);}
}
/* wet road: 0..~1.25. Rises while it rains, dries slowly afterwards; storms add standing water */
function wetFactor(){return clamp(wetAmt*(1+0.25*stormAmt),0,1.25);}

/* =====================================================================
   Car
   ===================================================================== */
/* ---- vehicle specs: handling, camera framing, and a gas + electric powertrain each ---- */
const VEH={
  car:{name:'Car',cl:2.05,cw:0.95,wr:0.36,wb:2.6,hl:1.4,hw:0.9,steerMax:0.5,sd:0.012,steerRate:1,steerVis:2.2,grip:1,lat:3.2,
    roll:0.35,dk:0.0011,brake:22,rev:5,rollK:0.006,pitchK:0.008,camD:0,camH:0,lookY:0,eye:[0,1.28,0.15],wind:1,tyre:1,
    tach:{gas:{max:8,major:1,minor:0.5,redFrom:6,label:'RPM x1000'},ev:{max:160,major:40,minor:20,redFrom:130,label:'POWER kW'}},
    gas:{A:11,V:50,gears:[12,22,32,42,52],shift:0.16,eb:0.7,
      aud:{f0:40,fr:70,ft:10,lp0:300,lpr:500,lpt:300,gain:1,lfo:0.06,lfoF:6}},
    ev:{isEV:true,A:13,V:44,regen:1.8,aud:{f0:105,fv:15,ft:20,gain:0.9}}},
  truck:{name:'Truck',cl:3.75,cw:1.2,wr:0.5,wb:4.6,hl:2.3,hw:1.1,steerMax:0.42,sd:0.012,steerRate:0.6,steerVis:1.5,grip:0.8,lat:2.4,
    roll:0.5,dk:0.0016,brake:15,rev:3.5,rollK:0.0095,pitchK:0.005,camD:4,camH:1.6,lookY:1.0,eye:[0,2.35,2.7],wind:0.85,tyre:1.3,
    tach:{gas:{max:4,major:1,minor:0.5,redFrom:3,label:'RPM x1000'},ev:{max:300,major:50,minor:25,redFrom:240,label:'POWER kW'}},
    gas:{A:7,V:36,gears:[6,11.5,17,22,34],shift:0.28,eb:0.9,
      aud:{f0:30,fr:34,ft:6,lp0:180,lpr:260,lpt:200,gain:1.3,lfo:0.38,lfoF:5}},
    ev:{isEV:true,A:7.6,V:30,regen:1.2,aud:{f0:70,fv:11,ft:14,gain:0.9}}},
  moto:{name:'Motorcycle',cl:1.1,cw:0.3,wr:0.34,wb:1.8,hl:0.75,hw:0.3,steerMax:0.55,sd:0.014,steerRate:1.3,steerVis:1.2,grip:1.05,lat:3.0,lean:true,
    roll:0.3,dk:0.001,brake:24,rev:4,rollK:0,pitchK:0.011,camD:-2,camH:-0.6,lookY:-0.2,eye:[0,1.55,0.0],wind:1.4,tyre:0.7,
    tach:{gas:{max:14,major:2,minor:1,redFrom:10.5,label:'RPM x1000'},ev:{max:100,major:20,minor:10,redFrom:80,label:'POWER kW'}},
    gas:{A:15,V:66,gears:[12,22,32,41,50,60],shift:0.09,eb:0.8,
      aud:{f0:62,fr:150,ft:20,lp0:600,lpr:1400,lpt:500,gain:0.85,lfo:0.05,lfoF:9}},
    ev:{isEV:true,A:17,V:57,regen:2.2,aud:{f0:150,fv:17,ft:26,gain:0.8}}}
};
let VC=VEH.car,PW=VEH.car.gas,PWB=PW;
/* user tuning (percent of stock), headlights, and sport boost */
const tune={steer:100,accel:100,top:100,brake:100};
let boostOn=false,boostK=0,headsOn=false,autoLights=false,highBeam=false,lightsEff=false,beltOn=false;
function tunedPW(){
  const ta=tune.accel/100*(1+0.4*boostK),tt=tune.top/100*(1+0.3*boostK);
  const o=Object.assign({},PWB);o.A=PWB.A*ta;o.V=PWB.V*tt;
  if(PWB.gears)o.gears=PWB.gears.map(g=>g*tt);
  return o;
}

const car={x:0,y:0,z:0,h:0,vx:0,vz:0,vf:0,drift:0,slip:0,skid:0,steer:0,yawRate:0,idx:150,pitch:0,roll:0,accel:0,thr:0,off:false,
  gear:0,shiftT:0,lean:0,regen:false,pwrF:0,regenF:0,
  group:new THREE.Group(),wheelsSpin:[],frontPivots:[],cabin:null,tail:[],rev:[],heads:[],spots:[],sigL:[],sigR:[],models:{}};

/* ===================== v7.1 · realistic car finish (materials only: the car's shape is untouched) ===================== */
const CARFX=(function(){
  const mkC=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
  const aniso=(()=>{try{return Math.min(8,renderer.capabilities.getMaxAnisotropy());}catch(e){return 1;}})();
  const tex=(c,rx,ry)=>{const t=new THREE.CanvasTexture(c);t.anisotropy=aniso;if(rx){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry||rx);}return t;};
  const mr=(rough,metal)=>'rgb(0,'+((rough*255)|0)+','+((metal*255)|0)+')';   // three reads roughness from G, metalness from B
  const hv=v=>'rgb('+v+','+v+','+v+')';
  /* ---- wheel face: rubber sidewall, rim lip, spokes, brake disc + caliper (colour / metal-rough / height maps) ---- */
  const N=512,R=N/2,cC=mkC(N,N),cM=mkC(N,N),cH=mkC(N,N),X=[cC.getContext('2d'),cM.getContext('2d'),cH.getContext('2d')];
  const paint=(fn,c,m,h)=>{[c,m,h].forEach((col,i)=>{X[i].fillStyle=col;X[i].strokeStyle=col;fn(X[i]);});};
  const disc=(f,c,m,h)=>paint(x=>{x.beginPath();x.arc(R,R,R*f,0,6.2832);x.fill();},c,m,h);
  const ring=(f0,f1,c,m,h)=>paint(x=>{x.beginPath();x.arc(R,R,R*f1,0,6.2832);x.arc(R,R,R*f0,0,6.2832,true);x.fill('evenodd');},c,m,h);
  disc(1,'#17181b',mr(.88,0),hv(95));
  ring(.925,.965,'#1d1e22',mr(.8,0),hv(135));
  ring(.77,.79,'#212327',mr(.78,0),hv(125));
  paint(x=>{x.lineWidth=6;for(let i=0;i<54;i++){const a=i/54*6.2832;x.beginPath();x.arc(R,R,R*.865,a,a+(i%3?0.035:0.07));x.stroke();}},'#292b30',mr(.75,0),hv(120));
  ring(.69,.715,'#d9dde4',mr(.16,1),hv(255));
  disc(.69,'#1b1e22',mr(.55,.8),hv(30));
  ring(.28,.56,'#52565e',mr(.5,.85),hv(75));
  paint(x=>{x.beginPath();x.arc(R,R,R*.55,-0.42,0.42);x.arc(R,R,R*.34,0.42,-0.42,true);x.closePath();x.fill();},'#b3262c',mr(.38,.15),hv(115));
  for(let i=0;i<10;i++){const a=i/10*6.2832;
    paint(x=>{x.save();x.translate(R,R);x.rotate(a);x.beginPath();x.moveTo(R*.13,-R*.05);x.lineTo(R*.70,-R*.085);x.lineTo(R*.70,R*.085);x.lineTo(R*.13,R*.05);x.closePath();x.fill();x.restore();},'#b4b9c2',mr(.26,1),hv(215));
    paint(x=>{x.save();x.translate(R,R);x.rotate(a);x.fillRect(R*.16,-R*.012,R*.52,R*.024);x.restore();},'#eef1f6',mr(.18,1),hv(250));}
  disc(.22,'#2a2d33',mr(.3,1),hv(235));ring(.2,.225,'#dfe3ea',mr(.15,1),hv(255));
  /* ---- tread ---- */
  const tc=mkC(128,128),th=mkC(128,128),tx=tc.getContext('2d'),hx=th.getContext('2d');
  tx.fillStyle='#17181b';tx.fillRect(0,0,128,128);hx.fillStyle=hv(150);hx.fillRect(0,0,128,128);
  [[0.17,9],[0.5,9],[0.83,9]].forEach(g=>{tx.fillStyle='#0b0c0e';tx.fillRect(0,g[0]*128-g[1]/2,128,g[1]);hx.fillStyle=hv(25);hx.fillRect(0,g[0]*128-g[1]/2,128,g[1]);});
  tx.strokeStyle='#0e0f11';hx.strokeStyle=hv(60);tx.lineWidth=hx.lineWidth=4;
  for(let b=0;b<4;b++){const y0=(b%2?0.17:0.5)*128+6,y1=y0+(b<2?0.33:0.33)*128-12;if(b>1)break;for(let k=0;k<4;k++){[tx,hx].forEach(c=>{c.beginPath();c.moveTo(k*32+4,y0);c.lineTo(k*32+22,y1);c.stroke();});}}
  /* ---- paint flake (very fine bump, sits under the clear coat) ---- */
  const fc=mkC(128,128),fx=fc.getContext('2d'),id=fx.createImageData(128,128);
  for(let i=0;i<id.data.length;i+=4){const v=110+Math.random()*90|0;id.data[i]=id.data[i+1]=id.data[i+2]=v;id.data[i+3]=255;}fx.putImageData(id,0,0);
  /* ---- lamp lenses (multiply the lamp colour, so lit / unlit / brake states all keep working) ---- */
  const lens=(tail)=>{const c=mkC(128,64),x=c.getContext('2d');x.fillStyle='#707070';x.fillRect(0,0,128,64);
    const g=x.createLinearGradient(0,0,0,64);g.addColorStop(0,'#d0d0d0');g.addColorStop(.5,'#ffffff');g.addColorStop(1,'#bcbcbc');
    x.fillStyle=g;x.beginPath();if(x.roundRect)x.roundRect(7,7,114,50,9);else x.rect(7,7,114,50);x.fill();
    if(tail){x.fillStyle='#8c8c8c';for(let r=0;r<3;r++)for(let k=0;k<11;k++){x.beginPath();x.arc(17+k*9.4,19+r*13,3,0,6.2832);x.fill();}
      x.fillStyle='#ffffff';for(let k=0;k<11;k++){x.beginPath();x.arc(17+k*9.4,45,2.2,0,6.2832);x.fill();}}
    else{const r=x.createRadialGradient(64,32,3,64,32,48);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.55,'rgba(255,255,255,.35)');r.addColorStop(1,'rgba(120,120,120,.5)');
      x.fillStyle=r;x.fillRect(7,7,114,50);x.fillStyle='#ffffff';x.fillRect(12,12,104,6);x.fillStyle='rgba(90,90,90,.55)';x.fillRect(7,30,114,2);}
    return tex(c);};
  /* ---- contact shadow under the car ---- */
  const ac=mkC(128,256),ax=ac.getContext('2d');ax.shadowColor='rgba(0,0,0,1)';ax.shadowBlur=26;ax.shadowOffsetX=1000;ax.fillStyle='#000';
  ax.beginPath();if(ax.roundRect)ax.roundRect(-1000+22,28,84,200,16);else ax.rect(-1000+22,28,84,200);ax.fill();ax.fill();
  /* ---- per-pixel rounded-edge normals: the box keeps its exact silhouette, but light and reflections wrap round the edges like pressed body panels ---- */
  const GL='if(vBox.w>0.0){vec3 hb=vBox.xyz;vec3 Rv=min(vec3(vBox.w),hb);vec3 q=clamp((abs(vLP)-(hb-Rv))/max(Rv,vec3(1e-4)),0.0,1.0);q=q*q*(3.0-2.0*q);vec3 ln=sign(vLP)*q;float ll=length(ln);'+
           'if(ll>0.001){ln=normalize(ln/ll+0.12*vLP/hb);vec3 wn=normalize(vNM*ln);if(wn.x==wn.x&&wn.y==wn.y&&wn.z==wn.z){normal=wn;geometryNormal=wn;}}}';
  function round(m){
    if(window.__SLOWROADS_WEBGPU_ACTIVE){const helper=window.__SLOWROADS_TSL_HELPERS;return helper?helper.roundVehicleMaterial(m):m;}
    // Rounded shading is baked into mboxR geometry normals, so every renderer
    // (Three.js WebGL/WebGPU and the Babylon bridge) receives the same lighting.
    // Keep this material hook shader-free: latest Three.js may change shader chunks.
    return m;
  }
  return {
    wheelMap:tex(cC),wheelMR:tex(cM),wheelH:tex(cH),treadMap:tex(tc,22,1),treadH:tex(th,22,1),flake:tex(fc,9,9),
    lensHead:lens(false),lensTail:lens(true),aoTex:tex(ac),round
  };
})();
/* shared materials: colour edits apply to every vehicle at once */
/* ===================== v7.0 · PBR vehicle materials ===================== */
const SH={
  body:CARFX.round(new THREE.MeshPhysicalMaterial({color:0xd8432f,metalness:0.62,roughness:0.34,clearcoat:1,clearcoatRoughness:0.025,envMapIntensity:1.2})),
  roof:CARFX.round(new THREE.MeshPhysicalMaterial({color:0xe8e4da,metalness:0.4,roughness:0.34,clearcoat:1,clearcoatRoughness:0.025,envMapIntensity:1.1})),
  dark:CARFX.round(new THREE.MeshStandardMaterial({color:0x23272c,metalness:0.2,roughness:0.5,envMapIntensity:0.9})),
  glass:CARFX.round(new THREE.MeshPhysicalMaterial({color:0x0f1821,metalness:0.92,roughness:0.035,clearcoat:1,clearcoatRoughness:0.01,envMapIntensity:1.6})),
  tyre:new THREE.MeshStandardMaterial({color:0xffffff,map:CARFX.treadMap,bumpMap:CARFX.treadH,bumpScale:1.6,metalness:0,roughness:0.93,envMapIntensity:0.45}),
  wheelFace:new THREE.MeshStandardMaterial({color:0xffffff,map:CARFX.wheelMap,metalnessMap:CARFX.wheelMR,roughnessMap:CARFX.wheelMR,metalness:1,roughness:1,bumpMap:CARFX.wheelH,bumpScale:2.2,envMapIntensity:1.35}),
  hub:new THREE.MeshStandardMaterial({color:0xc4c8ce,metalness:1,roughness:0.18,envMapIntensity:1.5}),
  cav:new THREE.MeshStandardMaterial({color:0x101114,metalness:0,roughness:0.95}),
  chrome:new THREE.MeshStandardMaterial({color:0xc2c8d0,metalness:1,roughness:0.08,envMapIntensity:1.4}),
  suit:new THREE.MeshStandardMaterial({color:0x2b3038,metalness:0,roughness:0.8}),
  arch:new THREE.MeshStandardMaterial({color:0x08090a,roughness:1,side:THREE.DoubleSide}),
  hl:new THREE.MeshBasicMaterial({color:0xfff4d0,map:CARFX.lensHead}),rl:new THREE.MeshBasicMaterial({color:0x2c2c2c,map:CARFX.lensTail}),tl:new THREE.MeshBasicMaterial({color:0x661111,map:CARFX.lensTail}),
  acc:new THREE.MeshBasicMaterial({color:0x5ff2ff}),
  accHalo:new THREE.MeshBasicMaterial({color:0x5ff2ff,transparent:true,opacity:0.2,blending:THREE.AdditiveBlending,depthWrite:false})
};
if(window.__SLOWROADS_WEBGPU_ACTIVE){
  // Without the legacy PMREM pass, keep metallic paint readable under direct sun/sky lighting.
  SH.body.metalness=0.28;SH.body.roughness=0.27;
  SH.roof.metalness=0.08;SH.roof.roughness=0.3;
  SH.glass.metalness=0.22;SH.glass.roughness=0.16;
  SH.dark.metalness=0.12;SH.dark.roughness=0.48;
}
/* ---- interior (cockpit) parts: lining, dash, steering wheel + hands, arms ---- */
const IN={
  skin:new THREE.MeshLambertMaterial({color:0xe0ab86}),
  lining:new THREE.MeshLambertMaterial({color:0x3a4048,side:THREE.DoubleSide}),
  dash:new THREE.MeshLambertMaterial({color:0x23272d}),
  wheel:new THREE.MeshLambertMaterial({color:0x16181b}),
  screen:new THREE.MeshBasicMaterial({color:0x1f7f95}),
  glove:new THREE.MeshLambertMaterial({color:0x1d2025})
};
const INT={
  car:{eye:[0.38,1.33,-0.42],hw:0.74,roofY:1.52,rl:2.0,rz:-0.15,rrl:1.45,rrz:-0.425,hdZ:0.3,pnY:0.93,pnH:0.38,apY:1.27,apH:0.6,apZ:0.62,floorY:0.885,
    dashY:0.95,dashH:0.18,dashD:0.5,dashZ:0.5,wx:0.38,wy:1.04,wz:0.22,R:0.17,tilt:0.45,lock:2.1,sh:[0.22,1.1,-0.75]},
  truck:{eye:[0.55,2.4,2.05],hw:1.05,roofY:2.66,rl:2.0,rz:2.5,pnY:2.2,pnH:0.5,apY:2.4,apH:0.6,apZ:3.42,floorY:1.96,
    dashY:2.04,dashH:0.16,dashD:0.5,dashZ:3.3,wx:0.55,wy:2.14,wz:2.8,R:0.24,tilt:0.8,lock:2.8,sh:[0.22,2.1,2.0]},
  moto:{eye:[0,1.6,-0.28],grip:[0.3,0.74,-0.2],sh:[0.22,1.34,-0.36]}
};
function makeArm(M,parent,shoulder,anchor){
  const geo=new THREE.BoxGeometry(0.08,0.08,1);geo.translate(0,0,0.5);
  const m=new THREE.Mesh(geo,SH.suit);m.position.copy(shoulder);parent.add(m);
  M.arms.push({mesh:m,anchor:anchor});
}
const _av=new THREE.Vector3(),_aw=new THREE.Vector3();
function updateArms(M){
  for(const a of M.arms){
    a.anchor.getWorldPosition(_av);a.mesh.getWorldPosition(_aw);
    a.mesh.lookAt(_av);a.mesh.scale.z=Math.max(_aw.distanceTo(_av),0.05);
  }
}
function buildCabinInterior(M,s){
  const I=new THREE.Group();I.visible=false;M.group.add(I);M.intObjs.push(I);
  mbox(I,s.hw*2,0.05,s.rrl||s.rl,IN.lining,0,s.roofY,s.rrz!==undefined?s.rrz:s.rz);
  mbox(I,s.hw*2,0.02,s.rl,IN.lining,0,s.floorY,s.rz);
  [-1,1].forEach(sd=>{
    mbox(I,0.05,s.pnH,s.rl,IN.lining,sd*s.hw,s.pnY,s.rz);
    const ap=mbox(I,0.07,s.apH,0.09,IN.lining,sd*(s.hw-0.01),s.apY,s.apZ);ap.rotation.x=-0.45;
  });
  const hz=s.hdZ!==undefined?s.hdZ:s.apZ-0.1;
  mbox(I,s.hw*2,0.07,0.09,IN.lining,0,s.roofY-0.03,hz);
  mbox(I,0.3,0.07,0.04,IN.dash,0,s.roofY-0.11,hz);
  mbox(I,s.hw*2,s.dashH,s.dashD,IN.dash,0,s.dashY,s.dashZ);
  const top=s.dashY+s.dashH/2;
  mbox(I,0.42,0.09,0.2,IN.dash,s.wx,top+0.045,s.dashZ-0.12);
  mbox(I,0.3,0.06,0.012,IN.screen,s.wx,top+0.05,s.dashZ-0.225);
  mbox(I,0.36,0.12,0.03,IN.dash,0,top+0.06,s.dashZ-0.02);
  mbox(I,0.32,0.09,0.012,IN.screen,0,top+0.06,s.dashZ-0.04);
  const piv=new THREE.Group();piv.position.set(s.wx,s.wy,s.wz);piv.rotation.x=s.tilt;I.add(piv);
  const spin=new THREE.Group();piv.add(spin);M.wheel=spin;M.lock=s.lock;
  spin.add(new THREE.Mesh(new THREE.TorusGeometry(s.R,s.R*0.14,10,32),IN.wheel));
  mbox(spin,s.R*2,s.R*0.2,s.R*0.12,IN.wheel,0,0,0);
  mbox(spin,s.R*0.2,s.R,s.R*0.12,IN.wheel,0,-s.R/2,0);
  mbox(spin,s.R*0.5,s.R*0.4,s.R*0.18,SH.chrome,0,0,0.01);
  [-1,1].forEach(sd=>{
    const x=sd*s.R*0.93,y=s.R*0.36;
    const a=new THREE.Object3D();a.position.set(x,y,0);spin.add(a);
    const h=new THREE.Group();h.rotation.z=Math.atan2(y,x)+Math.PI/2;a.add(h);
    mbox(h,0.115,0.075,0.09,IN.skin,0,0,-0.005);
    mbox(h,0.05,0.035,0.04,IN.skin,0.03,0,-0.055);
    makeArm(M,I,new THREE.Vector3(s.wx+sd*s.sh[0],s.sh[1],s.sh[2]),a);
  });
  I.traverse(o=>{o.castShadow=false;});
}
function buildRiderHands(M,fp,s){
  const I=new THREE.Group(),G=new THREE.Group();I.visible=G.visible=false;
  M.group.add(I);fp.add(G);M.intObjs.push(I,G);
  [-1,1].forEach(sd=>{
    const a=new THREE.Object3D();a.position.set(sd*s.grip[0],s.grip[1]+0.015,s.grip[2]);G.add(a);
    mbox(a,0.1,0.1,0.12,IN.glove,0,0,0);
    mbox(a,0.04,0.04,0.07,IN.glove,-sd*0.03,0.045,-0.01);
    makeArm(M,I,new THREE.Vector3(sd*s.sh[0],s.sh[1],s.sh[2]),a);
  });
  I.traverse(o=>{o.castShadow=false;});G.traverse(o=>{o.castShadow=false;});
}
function newModel(glow){return {group:new THREE.Group(),wheelsSpin:[],frontPivots:[],cabin:new THREE.Group(),tail:[],rev:[],heads:[],spots:[],sigL:[],sigR:[],gasParts:[],evParts:[],glow:glow,arms:[],intObjs:[],wheel:null,lock:0};}
// v7.1: preserve box dimensions and silhouette while interpolating rounded-box
// normals. Standard geometry normals work in WebGL, WebGPU, and Babylon.js.
function mboxR(parent,w,h,d,mat,x,y,z,rad){
  const segments=8;
  const geo=new THREE.BoxGeometry(w,h,d,segments,segments,segments);
  const positions=geo.getAttribute('position');
  const normals=new Float32Array(positions.count*3);
  const radius=Math.max(0,Math.min(rad,w*0.5,h*0.5,d*0.5)*0.95);
  const bx=w*0.5-radius,by=h*0.5-radius,bz=d*0.5-radius;
  for(let i=0;i<positions.count;i++){
    const px=positions.getX(i),py=positions.getY(i),pz=positions.getZ(i);
    // Round the actual silhouette, not just its lighting. This eliminates
    // the faint rectangular shell visible around the smoothed panels.
    const qx=clamp(px,-bx,bx),qy=clamp(py,-by,by),qz=clamp(pz,-bz,bz);
    let nx=px-qx,ny=py-qy,nz=pz-qz;
    const length=Math.hypot(nx,ny,nz)||1;
    if(length>1e-5){nx/=length;ny/=length;nz/=length;positions.setXYZ(i,qx+nx*radius,qy+ny*radius,qz+nz*radius);}
    else{const ax=Math.abs(px),ay=Math.abs(py),az=Math.abs(pz);if(ax>=ay&&ax>=az){nx=Math.sign(px);ny=0;nz=0;}else if(ay>=az){nx=0;ny=Math.sign(py);nz=0;}else{nx=0;ny=0;nz=Math.sign(pz);}}
    normals[i*3]=nx;normals[i*3+1]=ny;normals[i*3+2]=nz;
  }
  positions.needsUpdate=true;geo.computeBoundingBox();geo.computeBoundingSphere();
  geo.setAttribute('normal',new THREE.BufferAttribute(normals,3));
  const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;parent.add(m);
  return m;
}
function mboxA(parent,w,h,d,mat,x,y,z){
  if(mat===SH.body||mat===SH.roof||mat===SH.dark||mat===SH.glass)return mboxR(parent,w,h,d,mat,x,y,z,Math.min(0.16,Math.min(w,h,d)*0.5));
  return mbox(parent,w,h,d,mat,x,y,z);}
function mbox(parent,w,h,d,mat,x,y,z){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=true;parent.add(m);return m;}
function mwheel(M,parent,x,z,r,w,front){
  const geo=new THREE.CylinderGeometry(r,r,w,48);geo.rotateZ(Math.PI/2);
  const pivot=new THREE.Group();pivot.position.set(x,r,z);parent.add(pivot);
  const spin=new THREE.Group();pivot.add(spin);
  const m=new THREE.Mesh(geo,[SH.tyre,SH.wheelFace,SH.wheelFace]);m.castShadow=true;spin.add(m);
  const cap=new THREE.CylinderGeometry(r*0.2,r*0.2,w+0.024,24);cap.rotateZ(Math.PI/2);spin.add(new THREE.Mesh(cap,SH.hub));
  M.wheelsSpin.push(spin);if(front)M.frontPivots.push(pivot);
  return pivot;
}
function mspot(M,x,y,z){
  const s=new THREE.SpotLight(0xfff0d0,0,80,0.55,0.55,1.2);
  s.position.set(x,y,z-0.07);const tg=new THREE.Object3D();tg.position.set(x,0,z+20);
  M.group.add(tg);s.target=tg;M.group.add(s);M.spots.push(s);
}
// v6.9: amber turn-signal lamp (left of the car is +x); colour is driven every frame
function msig(M,parent,w,h,x,y,z){const m=mbox(parent,w,h,0.06,new THREE.MeshBasicMaterial({color:0x3a2208}),x,y,z);m.castShadow=false;(x>0?M.sigL:M.sigR).push(m);return m;}
function mlights(M,xs,yh,zf,hs,yt,zb,ts){
  xs.forEach(x=>{
    const sx=Math.sign(x);
    // each cluster keeps its original width: the lamp takes the inner ~68 %, an amber turn-signal strip fills the outer end (flush with the body)
    M.heads.push(mbox(M.group,hs[0]*0.68,hs[1],0.05,SH.hl,x-sx*hs[0]*0.16,yh,zf));
    msig(M,M.group,hs[0]*0.3,hs[1],x+sx*hs[0]*0.35,yh,zf);
    M.tail.push(mbox(M.group,ts[0]*0.68,ts[1],0.05,SH.tl,x-sx*ts[0]*0.16,yt,zb));
    msig(M,M.group,ts[0]*0.3,ts[1],x+sx*ts[0]*0.35,yt,zb);
    M.rev.push(mbox(M.group,ts[0]*0.5,ts[1],0.05,SH.rl,x-sx*(ts[0]/2+ts[0]*0.3),yt,zb-0.005));
    mspot(M,x,yh+0.05,zf);
  });
}
// electric accent bar: solid neon core + soft additive halo, both toggled with the powertrain
function evBar(M,parent,w,h,d,x,y,z){
  M.evParts.push(mbox(parent,w,h,d,SH.acc,x,y,z));
  const hl=mbox(parent,w+0.05,h+0.07,d+0.05,SH.accHalo,x,y,z);hl.castShadow=false;hl.renderOrder=2;M.evParts.push(hl);
}
// hinged lid (frunk / trunk): a pivot group at the hinge line; the lid panel hangs off it and swings open by `ang` radians about X
function mhinge(M,key,parent,x,y,z,ang){const p=new THREE.Group();p.position.set(x,y,z);parent.add(p);M[key]={g:p,ang:ang};return p;}
function mpipe(parent,r,len,mat,x,y,z,rx){
  const geo=new THREE.CylinderGeometry(r,r,len,10);if(rx)geo.rotateX(Math.PI/2);
  const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m;
}

function buildCarModel(){
  const M=newModel([1,1]),g=M.group;
  // v7.5: the body is no longer one solid block - the front section is an open engine / frunk bay (floor, two fenders, firewall, nose panel)
  mboxR(g,1.8,0.5,1.9,SH.body,0,0.62,-0.2,0.17);mboxR(g,0.2,0.5,0.9,SH.body,-0.8,0.62,-1.6,0.12);mboxR(g,0.2,0.5,0.9,SH.body,0.8,0.62,-1.6,0.12);mboxR(g,1.8,0.5,0.12,SH.body,0,0.62,-1.99,0.1);                      // cabin + rear body, up to the firewall at z = 0.75
  mboxR(g,0.2,0.5,1.3,SH.body,-0.8,0.62,1.4,0.12);mboxR(g,0.2,0.5,1.3,SH.body,0.8,0.62,1.4,0.12);   // front fenders (bay walls)
  mboxR(g,1.8,0.5,0.12,SH.body,0,0.62,1.99,0.1);                       // nose panel
  mbox(g,1.4,0.1,1.2,SH.dark,0,0.42,1.4);                              // bay floor (top at y = 0.47)
  mboxR(g,1.84,0.2,4.14,SH.dark,0,0.4,0,0.08);
  mboxR(M.cabin,1.5,0.5,1.9,SH.glass,0,1.12,-0.2,0.16);
  mboxR(M.cabin,1.56,0.06,1.96,SH.roof,0,1.4,-0.2,0.03);
  g.add(M.cabin);
  mboxR(g,1.84,0.2,0.3,SH.dark,0,0.52,2.0,0.08);mboxR(g,1.84,0.2,0.3,SH.dark,0,0.52,-2.0,0.08);
  // frunk (bonnet) + trunk lid, each with a dark cavity underneath that shows when it is open
  mbox(g,1.4,0.02,0.75,IN.lining,0,0.51,-1.6);mbox(g,1.4,0.3,0.03,IN.lining,0,0.66,-1.12);mpipe(g,0.3,0.12,SH.dark,0.3,0.58,-1.6);mpipe(g,0.17,0.13,SH.chrome,0.3,0.585,-1.6);mbox(g,0.5,0.24,0.38,SH.roof,-0.38,0.64,-1.55);mbox(g,0.5,0.03,0.04,SH.chrome,-0.38,0.77,-1.55);
  mboxR(mhinge(M,'frunk',g,0,0.87,0.75,-1.0),1.8,0.05,1.3,SH.body,0,0.025,0.65,0.17);
  mboxR(mhinge(M,'trunk',g,0,0.87,-1.15,1.0),1.8,0.05,0.9,SH.body,0,0.025,-0.45,0.17);
  [[-0.95,1.3,true],[0.95,1.3,true],[-0.95,-1.3,false],[0.95,-1.3,false]].forEach(w=>mwheel(M,g,w[0],w[1],0.36,0.28,w[2]));
  mlights(M,[-0.62,0.62],0.7,2.07,[0.4,0.14],0.7,-2.07,[0.4,0.12]);
  // gas: twin exhaust tips   |   electric: a glowing ring that runs down both sides and across the nose and tail
  [-0.5,0.5].forEach(x=>M.gasParts.push(mpipe(g,0.055,0.26,SH.chrome,x,0.3,-2.1,true)));
  { // v7.5 gas engine: lives in the bay under the bonnet at all times (hidden by the closed lid, exposed when the frunk opens)
    const E=new THREE.Group();g.add(E);M.eng=E;E.visible=true;M.gasParts.push(E);
    mbox(E,0.72,0.24,0.56,SH.dark,0,0.62,1.3);                        // block
    mbox(E,0.68,0.06,0.52,SH.roof,0,0.77,1.3);                        // head cover
    [-0.25,-0.085,0.085,0.25].forEach(x=>mbox(E,0.06,0.04,0.46,SH.chrome,x,0.81,1.3));   // coil / plug caps
    mbox(E,0.3,0.14,0.36,SH.chrome,0.0,0.62,1.68);                    // intake / airbox
    mbox(E,0.9,0.38,0.05,SH.dark,0,0.66,1.86);                        // radiator
    mbox(E,0.26,0.18,0.2,SH.roof,-0.52,0.58,1.12);                    // battery
    mbox(E,0.14,0.14,0.14,SH.chrome,0.52,0.6,1.1);                    // coolant reservoir
    mbox(E,0.7,0.05,0.05,SH.roof,0,0.56,1.0);                         // belt drive
    mpipe(E,0.08,0.06,SH.chrome,0.28,0.6,1.02,true);mpipe(E,0.06,0.06,SH.chrome,-0.2,0.6,1.02,true);   // pulleys
    mpipe(E,0.04,0.62,SH.chrome,0.38,0.54,1.32,true);mpipe(E,0.04,0.62,SH.chrome,-0.38,0.54,1.32,true); // hoses / manifold runners
    mbox(E,0.04,0.07,0.04,SH.chrome,0.26,0.83,1.1);                   // oil cap
  }
  [-1,1].forEach(sd=>evBar(M,g,0.02,0.05,4.34,sd*0.93,0.52,0));   // sides, running right out to the corners
  evBar(M,g,1.88,0.05,0.02,0,0.52,2.16);                           // nose (under the headlights)
  evBar(M,g,1.88,0.05,0.02,0,0.52,-2.16);                          // tail (under the tail lights)
  buildCabinInterior(M,INT.car);
  return M;
}

function buildTruckModel(){
  const M=newModel([1.33,1.8]),g=M.group;
  mboxA(g,2.0,0.3,7.4,SH.dark,0,0.9,-0.1);          // chassis
  mboxA(g,2.3,0.9,2.1,SH.body,0,1.5,2.5);           // cab (lower)
  mboxA(g,1.6,0.42,0.02,SH.cav,0,1.45,3.552);       // front compartment (shows when the flap is open)
  mboxA(mhinge(M,'frunk',g,0,1.7,3.56,-1.1),1.7,0.5,0.06,SH.dark,0,-0.25,0);   // grille flap = frunk, hinged at the top
  mboxA(g,2.2,1.8,0.02,SH.cav,0,2.475,-3.9);                                    // cargo interior
  mboxA(mhinge(M,'trunk',g,0,3.4,-3.935,1.2),2.3,1.85,0.05,SH.roof,0,-0.925,0);  // rear door, hinged at the top
  mboxA(g,2.4,0.28,0.26,SH.dark,0,0.95,3.6);        // bumper
  mboxA(g,2.4,2.4,5.15,SH.roof,0,2.25,-1.33);       // cargo box
  mboxA(M.cabin,2.2,0.65,1.95,SH.glass,0,2.33,2.5); // cab windows + roof hide in cockpit view
  mboxA(M.cabin,2.34,0.12,2.15,SH.body,0,2.72,2.5);
  g.add(M.cabin);
  [[-1.0,2.55,true],[1.0,2.55,true],[-1.02,-1.8,false],[1.02,-1.8,false],[-1.02,-3.0,false],[1.02,-3.0,false]]
    .forEach(w=>mwheel(M,g,w[0],w[1],0.5,0.38,w[2]));
  mlights(M,[-0.85,0.85],1.3,3.58,[0.45,0.2],1.3,-3.93,[0.4,0.22]);
  M.gasParts.push(mboxA(g,0.14,2.2,0.14,SH.chrome,1.05,2.2,1.3));   // diesel stack
  [-1,1].forEach(sd=>{
    evBar(M,g,0.02,0.08,2.14,sd*1.165,1.12,2.5);     // cab side
    evBar(M,g,0.02,0.08,5.17,sd*1.215,1.12,-1.34);   // cargo side
  });
  evBar(M,g,2.34,0.08,0.02,0,1.12,3.565);            // nose (under grille + headlights)
  evBar(M,g,2.44,0.08,0.02,0,1.12,-3.915);           // tail (under tail lights)
  buildCabinInterior(M,INT.truck);
  return M;
}

function buildMotoModel(){
  const M=newModel([0.48,0.55]),g=M.group;
  mboxA(g,0.1,0.12,1.4,SH.dark,0,0.68,-0.05);        // frame
  mboxA(g,0.32,0.36,0.55,SH.dark,0,0.45,0.05);       // engine / motor
  [-0.1,0.1].forEach(x=>mboxA(g,0.05,0.08,0.85,SH.dark,x,0.38,-0.4)); // swing arm
  mboxA(g,0.34,0.26,0.55,SH.body,0,0.92,0.25);       // tank
  mboxA(g,0.24,0.04,0.55,SH.cav,0,0.79,-0.38);       // storage under the seat
  mboxA(mhinge(M,'trunk',g,0,0.83,-0.055,0.9),0.3,0.1,0.65,SH.roof,0,0,-0.325);   // seat = trunk, hinged at the front
  mboxA(g,0.2,0.02,0.24,SH.cav,0,1.045,0.2);         // tank storage
  mboxA(mhinge(M,'frunk',g,0,1.05,0.05,-0.9),0.26,0.03,0.3,SH.roof,0,0.015,0.17); // tank lid = frunk
  mboxA(g,0.26,0.18,0.4,SH.body,0,0.9,-0.85);        // tail
  M.tail.push(mboxA(g,0.12,0.08,0.05,SH.tl,0,0.9,-1.07));
  M.rev.push(mboxA(g,0.1,0.05,0.05,SH.rl,0,0.8,-1.075));
  [-0.095,0.095].forEach(x=>msig(M,g,0.06,0.08,x,0.9,-1.07));
  mwheel(M,g,0,-0.78,0.34,0.14,false);
  const fp=mwheel(M,g,0,0.78,0.34,0.14,true);       // front wheel steers with the bars
  [-0.1,0.1].forEach(x=>{const f=mboxA(fp,0.06,0.78,0.07,SH.chrome,x,0.37,-0.1);f.rotation.x=-0.28;});
  mboxA(fp,0.62,0.05,0.05,SH.dark,0,0.73,-0.2);      // handlebar
  mboxA(fp,0.34,0.34,0.16,SH.body,0,0.62,-0.02);     // fairing
  M.heads.push(mboxA(fp,0.26,0.22,0.1,SH.hl,0,0.52,0.1));
  [-0.28,0.28].forEach(x=>msig(M,fp,0.06,0.06,x,0.73,-0.2));   // indicators on the handlebar ends
  [-0.06,0.06].forEach(x=>mspot(M,x,0.9,0.9));
  // rider (hidden in cockpit view)
  const torso=mboxA(M.cabin,0.34,0.55,0.24,SH.suit,0,1.2,-0.25);torso.rotation.x=0.55;
  mboxA(M.cabin,0.24,0.25,0.28,SH.roof,0,1.62,-0.02);
  [-1,1].forEach(sd=>{
    const arm=mboxA(M.cabin,0.09,0.09,0.79,SH.suit,sd*0.25,1.23,0.2);arm.rotation.x=0.446;
    const th=mboxA(M.cabin,0.13,0.13,0.5,SH.suit,sd*0.18,0.88,-0.12);th.rotation.x=0.3;
    const sh=mboxA(M.cabin,0.12,0.5,0.14,SH.suit,sd*0.2,0.52,0.08);sh.rotation.x=-0.2;
  });
  g.add(M.cabin);
  M.gasParts.push(mboxA(g,0.09,0.09,0.95,SH.chrome,0.19,0.33,-0.45));   // exhaust
  [-1,1].forEach(sd=>{
    evBar(M,g,0.015,0.05,0.56,sd*0.18,0.92,0.25);   // tank side
    evBar(M,g,0.015,0.035,0.42,sd*0.14,0.9,-0.85);  // tail side
    evBar(M,fp,0.015,0.04,0.16,sd*0.18,0.72,-0.02); // fairing side (steers with the bars)
  });
  evBar(M,g,0.38,0.05,0.015,0,0.92,0.535);           // tank front
  evBar(M,fp,0.36,0.04,0.015,0,0.72,0.07);           // fairing nose
  evBar(M,g,0.27,0.035,0.015,0,0.83,-1.06);          // tail end (below the tail light)
  buildRiderHands(M,fp,INT.moto);
  return M;
}

(function buildVehicles(){
  car.bodyMat=SH.body;car.roofMat=SH.roof;
  car.models={car:buildCarModel(),truck:buildTruckModel(),moto:buildMotoModel()};
  for(const k in car.models){car.group.add(car.models[k].group);car.models[k].group.visible=(k==='car');}
  // neon underglow (soft additive glow plane beneath the vehicle; resized per vehicle)
  const gc=document.createElement('canvas');gc.width=gc.height=128;
  const gx=gc.getContext('2d'),gr=gx.createRadialGradient(64,64,4,64,64,62);
  gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(0.45,'rgba(255,255,255,0.45)');gr.addColorStop(1,'rgba(255,255,255,0)');
  gx.fillStyle=gr;gx.fillRect(0,0,128,128);
  const gm=new THREE.Mesh(new THREE.PlaneGeometry(4.6,7.6),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(gc),color:0x5ff2ff,transparent:true,
    blending:THREE.AdditiveBlending,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6}));
  gm.rotation.x=-Math.PI/2;gm.position.y=0.07;gm.visible=false;gm.renderOrder=3;car.group.add(gm);car.glow=gm;
  {const ao=new THREE.Mesh(new THREE.PlaneGeometry(2.7,5.3),new THREE.MeshBasicMaterial({map:CARFX.aoTex,color:0x000000,transparent:true,opacity:0.62,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-5}));
   ao.rotation.x=-Math.PI/2;ao.position.y=0.04;ao.renderOrder=1;car.models.car.group.add(ao);}
  [['truck',3.5,9.3],['moto',1.1,3.0]].forEach(v=>{const ao=new THREE.Mesh(new THREE.PlaneGeometry(v[1],v[2]),new THREE.MeshBasicMaterial({map:CARFX.aoTex,color:0x000000,transparent:true,opacity:0.62,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-5}));
   ao.rotation.x=-Math.PI/2;ao.position.y=0.04;ao.renderOrder=1;car.models[v[0]].group.add(ao);});
  car.group.rotation.order='YXZ';scene.add(car.group);
})();

/* =====================================================================
   v5.0 · Tesla-style 3D visualisation (second scene, own canvas)
   The same vehicle models + colours as the game, the road ribbon built
   live from the road centre-line, lane lines, guard rails, obstacles and
   the blue / grey autopilot corridor.
   ===================================================================== */
const VZ={ok:false,pk:1,tgt:1,rvA:0,yaw:0,pitch:0,idle:0,drag:false,of:0,ot:0,fT:0,tT:0,dark:false,CW:460,CH:400,k:1,
  rect:{x:0,y:56,w:460,h:330},labels:null,apply(){},resize(){},update(){},setTheme(){}};
(function buildViz(){
  try{
    let cv=document.getElementById('vizCv');
    let rd=window.__SLOWROADS_RENDERER_MODE==='webgpu'
      ?new THREE.WebGPURenderer({canvas:cv,antialias:true,alpha:true})
      :new THREE.WebGLRenderer({canvas:cv,antialias:true,alpha:true,powerPreference:'low-power'});
    rd.setPixelRatio(1);rd.setClearColor(0x000000,0);
    const sc=new THREE.Scene(),cam=new THREE.PerspectiveCamera(50,1,0.3,420);
    const fogC=new THREE.Color(0xeeeef2);sc.fog=new THREE.Fog(fogC,40,150);
    sc.add(new THREE.HemisphereLight(0xffffff,0x9a9aa6,1.0));
try{const pmv=new THREE.PMREMGenerator(rd),es=new THREE.Scene();
      /* v7.1: a studio-style environment with a clear sky-to-ground gradient and soft light panels, so the car / truck / bike read with the right
         shape and metal reflections in this view (a flat grey box + one very bright panel washed the paint out to white) */
      const dg=new THREE.SphereGeometry(40,32,20),dp=dg.attributes.position,dc=new Float32Array(dp.count*3),cs=new THREE.Color(),ch=new THREE.Color(0.74,0.76,0.80),ct=new THREE.Color(0.93,0.95,1.0),cg=new THREE.Color(0.16,0.16,0.19);
      for(let i=0;i<dp.count;i++){const y=dp.getY(i)/40;if(y>=0)cs.copy(ch).lerp(ct,Math.pow(y,0.6));else cs.copy(ch).lerp(cg,Math.min(1,-y*6));dc[i*3]=cs.r;dc[i*3+1]=cs.g;dc[i*3+2]=cs.b;}
      dg.setAttribute('color',new THREE.BufferAttribute(dc,3));
      es.add(new THREE.Mesh(dg,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));
      const panel=(w,h,x,y,z,v)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));m.material.color.setRGB(v,v,v);m.position.set(x,y,z);m.lookAt(0,0,0);es.add(m);};
      panel(26,7,0,22,4,1.7);panel(6,18,-30,10,0,1.3);panel(6,18,30,10,0,1.1);panel(22,5,0,12,-30,0.9);
      sc.environment=pmv.fromScene(es,0.02).texture;}catch(e){}
    const dl=new THREE.DirectionalLight(0xffffff,0.7);dl.position.set(-5,10,-6);sc.add(dl);

    /* ---- vehicles (separate instances, shared materials => same colours / lights) ---- */
    const carG=new THREE.Group();sc.add(carG);
    const models={car:buildCarModel(),truck:buildTruckModel(),moto:buildMotoModel()};
    for(const k in models){
      const M=models[k];
      M.spots.forEach(s=>{M.group.remove(s);if(s.target)M.group.remove(s.target);});M.spots.length=0;
      M.group.visible=false;carG.add(M.group);
    }
    const shc=document.createElement('canvas');shc.width=shc.height=128;
    const sx=shc.getContext('2d'),sg=sx.createRadialGradient(64,64,6,64,64,62);
    sg.addColorStop(0,'rgba(0,0,0,.6)');sg.addColorStop(.55,'rgba(0,0,0,.24)');sg.addColorStop(1,'rgba(0,0,0,0)');
    sx.fillStyle=sg;sx.fillRect(0,0,128,128);
    const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shc),transparent:true,depthWrite:false}));
    shadow.rotation.x=-Math.PI/2;shadow.position.y=0.04;shadow.renderOrder=5;sc.add(shadow);
    // v7.9: park view = the car on a simple flat ground pad with its shadow (nothing else)
    function padTex(dark){
      const c=document.createElement('canvas');c.width=c.height=512;const x=c.getContext('2d'),R=256;
      const g=x.createRadialGradient(R,R,0,R,R,R*0.9);
      if(dark){g.addColorStop(0,'#3b4052');g.addColorStop(1,'#1f222c');}else{g.addColorStop(0,'#ffffff');g.addColorStop(1,'#d3d6e0');}
      x.fillStyle=g;x.beginPath();x.arc(R,R,R*0.9,0,Math.PI*2);x.fill();
      const line=dark?'rgba(255,255,255,.16)':'rgba(30,36,52,.16)',acc=dark?'#aeb2bc':'#aeb2bc';
      x.lineWidth=2;x.strokeStyle=line;
      for(const f of [0.3,0.5,0.7]){x.beginPath();x.arc(R,R,R*f,0,Math.PI*2);x.stroke();}
      for(let i=0;i<72;i++){const a=i/72*Math.PI*2,l=(i%6===0)?0.07:0.035;x.lineWidth=(i%6===0)?2.5:1.5;
        x.beginPath();x.moveTo(R+Math.cos(a)*R*(0.9-l),R+Math.sin(a)*R*(0.9-l));x.lineTo(R+Math.cos(a)*R*0.9,R+Math.sin(a)*R*0.9);x.stroke();}
      x.lineWidth=6;x.strokeStyle=acc;x.globalAlpha=0.95;x.beginPath();x.arc(R,R,R*0.9,0,Math.PI*2);x.stroke();x.globalAlpha=1;
      x.lineWidth=14;x.strokeStyle=acc;x.globalAlpha=0.18;x.beginPath();x.arc(R,R,R*0.93,0,Math.PI*2);x.stroke();x.globalAlpha=1;
      const t=new THREE.CanvasTexture(c);t.anisotropy=4;return t;
    }
    const padL=padTex(false),padD=padTex(true);
    const groundPad=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:padL,transparent:true,depthWrite:false,opacity:0}));
    groundPad.rotation.x=-Math.PI/2;groundPad.position.y=0.02;groundPad.renderOrder=0;groundPad.visible=false;sc.add(groundPad);
    const glow=new THREE.Mesh(car.glow.geometry,car.glow.material);glow.rotation.x=-Math.PI/2;glow.position.y=0.07;glow.renderOrder=6;glow.visible=false;sc.add(glow);

    const _v=new THREE.Vector3();
    /* ---- v6.9: proximity sensor arcs + glow (Tesla style) ---- */
    const arcGeo=new THREE.RingGeometry(0.86,1,24,1,-0.62,1.24);
    const gcv=document.createElement('canvas');gcv.width=gcv.height=64;
    {const gx=gcv.getContext('2d'),gg=gx.createRadialGradient(32,32,0,32,32,32);gg.addColorStop(0,'rgba(255,255,255,1)');gg.addColorStop(.35,'rgba(255,255,255,.55)');gg.addColorStop(1,'rgba(255,255,255,0)');gx.fillStyle=gg;gx.fillRect(0,0,64,64);}
    const gTex=new THREE.CanvasTexture(gcv),PXV=[];
    for(let i=0;i<5;i++){
      const grp=new THREE.Group();grp.visible=false;sc.add(grp);const arcs=[];
      for(let k=0;k<3;k++){const m=new THREE.Mesh(arcGeo,new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,depthWrite:false,depthTest:false,side:THREE.DoubleSide}));m.rotation.x=-Math.PI/2;m.position.y=0.13;m.renderOrder=8;grp.add(m);arcs.push(m);}
      const gl=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:gTex,transparent:true,depthWrite:false,depthTest:false}));gl.rotation.x=-Math.PI/2;gl.position.y=0.15;gl.renderOrder=9;gl.visible=false;sc.add(gl);
      PXV.push({g:grp,arcs:arcs,gl:gl});
    }
    const pxCol=new THREE.Color();
    const hgG=new THREE.Group();sc.add(hgG);   // v7.7: beams ride the car's pitch / roll / bump height
    const hgTex=(()=>{const c=document.createElement('canvas');c.width=128;c.height=256;const x=c.getContext('2d');
      // cone: narrow at the lamp (top), widening and fading with distance (bottom)
      const g=x.createLinearGradient(0,0,0,256);g.addColorStop(0,'rgba(255,255,255,0.95)');g.addColorStop(0.5,'rgba(255,255,255,0.45)');g.addColorStop(1,'rgba(255,255,255,0)');
      x.filter='blur(5px)';x.fillStyle=g;x.beginPath();x.moveTo(60,6);x.lineTo(68,6);x.lineTo(120,250);x.lineTo(8,250);x.closePath();x.fill();
      const t=new THREE.CanvasTexture(c);return t;})();
    const hgMat=new THREE.MeshBasicMaterial({map:hgTex,color:0xffffff,transparent:true,depthWrite:false,opacity:0}),hgL=new THREE.Mesh(new THREE.PlaneGeometry(1,1),hgMat),hgR=new THREE.Mesh(new THREE.PlaneGeometry(1,1),hgMat);
    [hgL,hgR].forEach(m=>{m.rotation.x=-Math.PI/2;m.renderOrder=7;m.visible=false;hgG.add(m);});
    let hgDark=null;
    function updateHeadGlow(){
      if(hgDark!==VZ.dark){hgDark=VZ.dark;hgMat.blending=VZ.dark?THREE.AdditiveBlending:THREE.NormalBlending;hgMat.color.setHex(VZ.dark?0xffffff:0xfffbea);hgMat.needsUpdate=true;}
      const tgt=lightsEff?(VZ.dark?0.8:0.6):0;hgMat.opacity+=(tgt-hgMat.opacity)*0.2;
      const vis=hgMat.opacity>0.01,moto=shownVeh==='moto',len=highBeam?12:7.5,w=moto?2.0:(highBeam?4.2:3.4),x=moto?0:VC.hw*0.72,z=VC.cl+0.05+len/2;
      const pkOff=VZ.pk<0.5;   // v7.8: no beams on the park screen
      hgL.visible=vis&&pkOff;hgR.visible=vis&&!moto&&pkOff;
      hgL.position.set(moto?0:x,0.12,z);hgR.position.set(-x,0.12,z);
      hgL.scale.set(w,len,1);hgR.scale.set(w,len,1);
    }
    function pxColor(d){return d>1.8?(VZ.dark?0xe6e6ee:0x80828e):d>1.1?0xffd84a:d>0.65?0xff9a1c:d>0.4?0xff5a14:0xff2020;}
    const stopEl=document.getElementById('stopTxt');
    function updateProxViz(){
      const on=VZ.pk<0.2&&PX.list.length>0;
      for(let i=0;i<PXV.length;i++){
        const V=PXV[i],h=on?PX.list[i]:null;
        if(!h){V.g.visible=false;V.gl.visible=false;continue;}
        V.g.visible=true;V.g.position.set(h.px,0,h.pz);V.g.rotation.y=-Math.atan2(h.dz,h.dx);
        const col=pxColor(h.d);
        for(let k=0;k<3;k++){
          const lit=h.d<(k===2?2.5:k===1?1.6:0.85),m=V.arcs[k];
          m.visible=lit;m.scale.setScalar(0.5+0.4*k);m.material.color.setHex(col);m.material.opacity=h.d>1.8?0.7:0.95;
        }
        const gl=V.gl,go=clamp((1.3-h.d)/0.9,0,1);
        gl.visible=go>0.02;if(gl.visible){gl.position.set(h.px+h.dx*0.3,0.15,h.pz+h.dz*0.3);gl.scale.setScalar(1.1+go*1.3);gl.material.color.setHex(h.d<0.4?0xff2a18:0xff8a18);gl.material.opacity=0.9*go;}
      }
      if(on&&PX.stop){const h=PX.list[0];_v.set(h.px+h.dx*0.3,0.5,h.pz+h.dz*0.3).project(cam);
        stopEl.style.left=(VZ.rect.x+(_v.x*0.5+0.5)*VZ.rect.w-6).toFixed(1)+'px';stopEl.style.top=(VZ.rect.y+(1-(_v.y*0.5+0.5))*VZ.rect.h-30).toFixed(1)+'px';stopEl.classList.add('show');}
      else stopEl.classList.remove('show');
    }

    /* ---- road ribbons ---- */
    const NB=30,NF=50,NS=NB+NF,PD=5.2,PATH_LEN=85,PATH_BACK=115;
    const mk=(o)=>new THREE.MeshBasicMaterial(Object.assign({side:THREE.DoubleSide,transparent:true,depthWrite:false},o));
    const M_ROAD=mk({transparent:false,depthWrite:true,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}),M_LINE=mk({polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),
          M_RAIL=mk({transparent:false,depthWrite:true}),M_PATH=mk({vertexColors:true,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});
    const ribbons=[];
    function ribbon(mat,order){
      const g=new THREE.BufferGeometry(),pos=new Float32Array(NS*18);
      g.setAttribute('position',new THREE.BufferAttribute(pos,3));
      let col=null;if(mat.vertexColors){col=new Float32Array(NS*24).fill(1);g.setAttribute('color',new THREE.BufferAttribute(col,4));}   // v7.5: per-vertex alpha for the fading FSD lines
      const m=new THREE.Mesh(g,mat);m.frustumCulled=false;m.renderOrder=order;sc.add(m);
      const R={m:m,g:g,pos:pos,col:col};ribbons.push(R);return R;
    }
    const rRoad=ribbon(M_ROAD,1),rEdgeL=ribbon(M_LINE,2),rEdgeR=ribbon(M_LINE,2),rCen=ribbon(M_LINE,2),
          rRailL=ribbon(M_RAIL,3),rRailR=ribbon(M_RAIL,3),rPathL=ribbon(M_PATH,4),rPathR=ribbon(M_PATH,4),rPathC=ribbon(M_PATH,3);
    function quadAt(R,i,a,b,c,d,y0,y1){ // a,b at y0 ; c,d at y1 (a-b-c-d going round)
      const p=R.pos,o=i*18;
      p[o]=a[0];p[o+1]=y0;p[o+2]=a[1];p[o+3]=b[0];p[o+4]=y0;p[o+5]=b[1];p[o+6]=c[0];p[o+7]=y1;p[o+8]=c[1];
      p[o+9]=a[0];p[o+10]=y0;p[o+11]=a[1];p[o+12]=c[0];p[o+13]=y1;p[o+14]=c[1];p[o+15]=d[0];p[o+16]=y1;p[o+17]=d[1];
    }
    const NIL=(R,i)=>R.pos.fill(0,i*18,i*18+18);
    const HEX=1.6,LY=new Float32Array(NS+2);   // v7.7: road elevation relative to the car (x1.6 so gentle hills read at this scale)
    const LX=new Float32Array(NS+2),LZ=new Float32Array(NS+2),NX=new Float32Array(NS+2),NZ=new Float32Array(NS+2);
    /* v7.7: real ground beside the road - a terrain skirt (curb drop + shoulder + verge out to the fog) that follows the road's hills and the real terrain height,
       so the road edge no longer hangs in mid-air and the trees / rocks stand on something */
    const GD=[3.6,3.7,4.4,8,14,22,32,45,60,80,110],GR=GD.length,GN=NS+1,GCACHE=new Map();
    const M_GRD=new THREE.MeshLambertMaterial({color:0xe2e3e8,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:3,polygonOffsetUnits:3});   // lit, so hills read as hills
    const gPos=new Float32Array(2*GR*GN*3),gIdx=[];
    for(let sd=0;sd<2;sd++)for(let j=0;j<GN-1;j++)for(let k=0;k<GR-1;k++){
      const a=(sd*GN+j)*GR+k,b=a+1,c=(sd*GN+j+1)*GR+k+1,d=c-1;gIdx.push(a,b,c,a,c,d);}
    const gGeo=new THREE.BufferGeometry();gGeo.setAttribute('position',new THREE.BufferAttribute(gPos,3));gGeo.setIndex(gIdx);
    const gMesh=new THREE.Mesh(gGeo,M_GRD);gMesh.frustumCulled=false;gMesh.renderOrder=0;sc.add(gMesh);
    function updateGround(i0){
      if(GCACHE.size>400){for(const kk of GCACHE.keys()){if(kk<i0-5)GCACHE.delete(kk);}}
      for(let j=0;j<GN;j++){
        const gi=Math.min(i0+j,pts.length-1),p=pts[gi],cx=Math.cos(p.h),sn=Math.sin(p.h);
        let H=GCACHE.get(gi);
        if(!H){H=new Float32Array(2*GR);   // terrain height beside the road relative to the road centre (world-fixed, so computed once per point)
          for(let sd=0;sd<2;sd++){const sg=sd?1:-1;
            for(let k=0;k<GR;k++){const dd=GD[k],dv=sg*dd;
              H[sd*GR+k]=k===0?0:k===1?-0.3:terrY(dd,p.y,p.x-cx*dv,p.z+sn*dv)-p.y;}}
          GCACHE.set(gi,H);}
        for(let sd=0;sd<2;sd++){const sg=sd?1:-1;
          for(let k=0;k<GR;k++){
            const dv=sg*GD[k],o=((sd*GN+j)*GR+k)*3;
            gPos[o]=LX[j]+NX[j]*dv;gPos[o+1]=LY[j]+H[sd*GR+k]*HEX;gPos[o+2]=LZ[j]+NZ[j]*dv;
          }
        }
      }
      gGeo.attributes.position.needsUpdate=true;gGeo.computeVertexNormals();
    }
    const A=[0,0],B=[0,0],CC=[0,0],D=[0,0];
    function at(out,j,d){out[0]=LX[j]+NX[j]*d;out[1]=LZ[j]+NZ[j]*d;return out;}
    function band(R,i,j,d1,d2,y){ // flat strip between lateral offsets d1..d2 over segment j..j+1
      at(A,j,d1);at(B,j,d2);at(CC,j+1,d2);at(D,j+1,d1);quadAt(R,i,A,B,C,D,y+LY[j],y+LY[j+1]);
    }
    // v7.5: clipped strip - a band between two fixed distances ahead of the car (clip interpolated inside the segment), so the FSD lines have a steady start and end and never pop segment by segment
    function bandClip(R,i,j,d1,d2,y,zs,ze,am){
      const z0=LZ[j],z1=LZ[j+1];if(Math.max(z0,z1)<=zs||Math.min(z0,z1)>=ze||Math.abs(z1-z0)<1e-5){NIL(R,i);return;}
      let t0=clamp((zs-z0)/(z1-z0),0,1),t1=clamp((ze-z0)/(z1-z0),0,1);if(t0>t1){const t=t0;t0=t1;t1=t;}
      const ax=LX[j]+NX[j]*d1,az=LZ[j]+NZ[j]*d1,bx=LX[j]+NX[j]*d2,bz=LZ[j]+NZ[j]*d2,cx=LX[j+1]+NX[j+1]*d2,cz=LZ[j+1]+NZ[j+1]*d2,dx=LX[j+1]+NX[j+1]*d1,dz=LZ[j+1]+NZ[j+1]*d1;
      A[0]=ax+(dx-ax)*t0;A[1]=az+(dz-az)*t0;B[0]=bx+(cx-bx)*t0;B[1]=bz+(cz-bz)*t0;
      CC[0]=bx+(cx-bx)*t1;CC[1]=bz+(cz-bz)*t1;D[0]=ax+(dx-ax)*t1;D[1]=az+(dz-az)*t1;
      quadAt(R,i,A,B,CC,D,y+LY[j]+(LY[j+1]-LY[j])*t0,y+LY[j]+(LY[j+1]-LY[j])*t1);
      const al=z=>z<0?Math.pow(clamp(1+z/PATH_BACK,0,1),1.3):clamp((PATH_LEN-z)/25,0,1),q=R.col,o=i*24,zz=[A[1],B[1],CC[1],A[1],CC[1],D[1]];
      for(let k=0;k<6;k++)q[o+k*4+3]=al(zz[k])*(am||1);
    }
    function wall(R,i,j,d,h){at(A,j,d);at(B,j+1,d);const p=R.pos,o=i*18,y0=LY[j],y1=LY[j+1];
      p[o]=A[0];p[o+1]=y0;p[o+2]=A[1];p[o+3]=B[0];p[o+4]=y1;p[o+5]=B[1];p[o+6]=B[0];p[o+7]=y1+h;p[o+8]=B[1];
      p[o+9]=A[0];p[o+10]=y0;p[o+11]=A[1];p[o+12]=B[0];p[o+13]=y1+h;p[o+14]=B[1];p[o+15]=A[0];p[o+16]=y0+h;p[o+17]=A[1];}

    /* ---- obstacles: trees, pines, rocks and cacti are rebuilt with the same shapes, proportions and rotation as in the game world ---- */
    const OBS=150,M_OBS=new THREE.MeshLambertMaterial({color:0xc4c5cc,vertexColors:true}),M_OBS2=new THREE.MeshLambertMaterial({color:0xa9aab3,vertexColors:true}),M_OBS3=new THREE.MeshLambertMaterial({color:0xf4f4f7}),M_CITY=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true});
    /* v7.1: the real tree / pine / cactus / rock / bush builders from the game world, baked once (3 variants each) and drawn in the view's grey theme.
       Shading comes from the real colours' brightness, so trunks, foliage tiers, snow caps and rock banding all read correctly. */
    const OBV={tree:3,pine:3,cactus:2,rock:3,bush:3,building:1,parked:1};
    const BUILD={tree:(D,r)=>treeBroad(D,0,0,0,0.95,0,r,false),pine:(D,r)=>treePine(D,0,0,0,1,0,r,true),cactus:(D)=>cactusSag(D,0,0,0,1,0),
                 rock:(D,r)=>rockCluster(D,0,0,0,1,1,0,[0.6,0.6,0.6],r),bush:(D,r)=>bushGrp(D,0,0,0,1,r,[0.3,0.5,0.2]),
                 building:(D)=>{addBox(D,0,0,0,1.2,1,1.1,0,C(0xb9b9b9));addBox(D,0,0.28,0.56,0.18,0.12,0.025,0,C(0x454b50));addBox(D,0,0.55,0.56,0.18,0.12,0.025,0,C(0x454b50));},
                 parked:(D)=>{addBox(D,0,0.2,0,1,0.42,1.9,0,C(0x8b9298));addBox(D,0,0.52,-0.04,0.82,0.36,0.95,0,C(0x48545d));}};
    function bake(kind,fn,seed){
      const D={p:[],c:[],n:[]};fn(D,mulberry32(seed));
      const L=[];let mx=0.001;for(let i=0;i<D.c.length;i+=3){const l=0.3*D.c[i]+0.59*D.c[i+1]+0.11*D.c[i+2];L.push(l);if(l>mx)mx=l;}
      const col=new Float32Array(D.c.length);if(kind==='building'||kind==='parked'){col.set(D.c);}else{for(let i=0;i<L.length;i++){const shade=0.42+0.58*L[i]/mx;col[i*3]=col[i*3+1]=col[i*3+2]=shade;}}
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(D.p),3));g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(D.n),3));g.setAttribute('color',new THREE.BufferAttribute(col,3));
      return g;
    }
    const GEO={};for(const k in OBV){GEO[k]=[];for(let v=0;v<OBV[k];v++)GEO[k].push(bake(k,BUILD[k],101+v*37+k.length*11));}
    const pool={};for(const k in OBV)for(let v=0;v<OBV[k];v++)pool[k+v]={a:[],n:0};
    function takeObs(kind,v){const P=pool[kind+v];let g=P.a[P.n];if(!g){g=new THREE.Mesh(GEO[kind][v],(kind==='building'||kind==='parked')?M_CITY:(kind==='rock'?M_OBS2:M_OBS));sc.add(g);P.a.push(g);}P.n++;g.visible=true;return g;}
    function endObs(){for(const k in pool){const P=pool[k];for(let i=P.n;i<P.a.length;i++)P.a[i].visible=false;P.n=0;}}
    function hideObs(){for(const k in pool){const P=pool[k];for(let i=0;i<P.a.length;i++)P.a[i].visible=false;P.n=0;}}

    function updateRoad(){
      const c=Math.cos(car.h),s=Math.sin(car.h),i0=Math.max(0,car.idx-NB),cj=car.idx-i0;
      for(let j=0;j<=NS;j++){
        const p=pts[Math.min(i0+j,pts.length-1)];
        const dx=p.x-car.x,dz=p.z-car.z,nx=-Math.cos(p.h),nz=Math.sin(p.h);
        LX[j]=dx*c-dz*s;LZ[j]=dx*s+dz*c;LY[j]=(p.y-car.y)*HEX;NX[j]=nx*c-nz*s;NZ[j]=nx*s+nz*c;
      }
      {const yz=z=>{let j=0;while(j<NS-1&&LZ[j+1]<z)j++;const d=LZ[j+1]-LZ[j],t=d>1e-4?clamp((z-LZ[j])/d,0,1):0;return LY[j]+(LY[j+1]-LY[j])*t;};
       const yA=yz(VC.hl),yB=yz(-VC.hl);VZ.slope=Math.atan2(yA-yB,2*VC.hl);VZ.baseY=yz(0);}   // v7.7: the drawn road's slope + height under the car, so the car sits on it
      const dcar=-(LX[cj]*NX[cj]+LZ[cj]*NZ[cj]);
      if(Math.abs(dcar)>0.35||!VZ.pSide)VZ.pSide=dcar>=0?1:-1;   // v7.3: hysteresis so the corridor never flips side near the centre line
      const side=VZ.pSide,lc=1.63*side;
      let jp=cj;while(jp<NS-1&&LZ[jp]<0)jp++;   // v7.3: start at the car, never behind it
      const pathOn=auto;
      for(let j=0;j<NS;j++){
        const gi=i0+j;
        band(rRoad,j,j,-3.6,3.6,0.01);
        band(rEdgeL,j,j,-3.38,-3.2,0.03);band(rEdgeR,j,j,3.2,3.38,0.03);
        if((gi&3)<2)band(rCen,j,j,-0.07,0.07,0.03);else NIL(rCen,j);
        if(railOn(gi&~1)){wall(rRailL,j,j,-PD,0.55);wall(rRailR,j,j,PD,0.55);}else{NIL(rRailL,j);NIL(rRailR,j);}
        if(pathOn&&j<NS-1){bandClip(rPathL,j,j,lc-1.4,lc-1.12,0.05,-PATH_BACK,PATH_LEN);bandClip(rPathR,j,j,lc+1.12,lc+1.4,0.05,-PATH_BACK,PATH_LEN);
          if(auto)bandClip(rPathC,j,j,lc-1.12,lc+1.12,0.045,0,PATH_LEN*0.8,0.22);else NIL(rPathC,j);}   // soft translucent fill between the path lines
        else{NIL(rPathL,j);NIL(rPathR,j);NIL(rPathC,j);}
      }
      for(const R of ribbons){R.g.attributes.position.needsUpdate=true;if(R.col)R.g.attributes.color.needsUpdate=true;}
      updateGround(i0);
      // obstacles: real shapes (trees, pines, rocks, cacti) at their true size and rotation
      let k=0;const cc=Math.floor(car.idx/N);
      for(let ci=cc-1;ci<=cc+4&&k<OBS;ci++){
        const ch=chunks.get(ci);if(!ch)continue;
        for(const L of [ch.obs,ch.deco]){
          if(!L)continue;
          for(const o of L){
            if(!o.k||!OBV[o.k])continue;
            const dx=o.x-car.x,dz=o.z-car.z,lx=dx*c-dz*s,lz=dx*s+dz*c;
            if(lz<-14||lz>85||Math.abs(lx)>38)continue;
            const v=Math.abs(Math.floor(o.x*0.37+o.z*0.61))%OBV[o.k];
            const g=takeObs(o.k,v);k++;
            if(o.gy===undefined){try{o.gy=groundAt(o.x,o.z,car.idx).y;}catch(e){o.gy=null;}}
            let ly=o.gy!=null?(o.gy-car.y)*HEX:0;
            g.position.set(lx,ly,lz);
            if(o.k==='rock')g.scale.set(o.b,o.h,o.b);
            else if(o.k==='building'||o.k==='parked')g.scale.set(o.w,o.h,o.d);
            else g.scale.setScalar(o.s);
            g.rotation.y=-o.yaw-car.h;   // same heading as in the world (cactus arms, rock clusters, tree lean)
            if(k>=OBS)break;
          }
          if(k>=OBS)break;
        }
      }
      endObs();
    }

    /* ---- theme ---- */
    VZ.setTheme=function(dark){
      VZ.dark=dark;
      const P=biome.id==='city'?(dark?{fog:0x303b45,grd:0x555b60,road:0x292e33,line:0xd8d9d5,rail:0x626b72,pg:0x777e86,pb:0x2388ff,obs:0xb8b4a9,obs2:0x85898c,obs3:0x6b6d77,sh:.55}
                  :{fog:0xaebbc5,grd:0x8d969b,road:0x353b40,line:0xf0eee5,rail:0x747c82,pg:0xb2b4bd,pb:0x1685ff,obs:0xd0c9bb,obs2:0xa9aab3,obs3:0xf4f4f7,sh:1})
                  :(dark?{fog:0x1a1b1f,grd:0x222328,road:0x2c2d33,line:0x8a8c96,rail:0x474950,pg:0x666873,pb:0x4f7dff,obs:0x6a6d77,obs2:0x555862,obs3:0x6b6d77,sh:.45}
                  :{fog:0xeeeef2,grd:0xe2e3e8,road:0xdadbe1,line:0xffffff,rail:0xbfc0c8,pg:0xb2b4bd,pb:0x3e6ae1,obs:0xc4c5cc,obs2:0xa9aab3,obs3:0xf4f4f7,sh:1});
      fogC.set(P.fog);sc.fog.color.set(P.fog);M_GRD.color.set(P.grd);M_ROAD.color.set(P.road);M_LINE.color.set(P.line);M_RAIL.color.set(P.rail);M_OBS.color.set(P.obs);M_OBS2.color.set(P.obs2);M_OBS3.color.set(P.obs3);
      VZ.pathGrey=P.pg;VZ.pathBlue=P.pb;shadow.material.opacity=P.sh;
    };
    VZ.setTheme(false);

    /* ---- per-vehicle apply (called when the vehicle / powertrain / colours change) ---- */
    VZ.apply=function(){
      for(const k in models)models[k].group.visible=(k===shownVeh);
      const M=models[shownVeh];
      M.gasParts.forEach(o=>o.visible=shownPt==='gas');M.evParts.forEach(o=>o.visible=shownPt==='ev');
      glow.scale.copy(car.glow.scale);glow.visible=car.glow.visible;
      shadow.scale.set(3.3*M.glow[0],5.4*M.glow[1],1);
    };
    const LP={car:{f:[0,0.85,1.7],r:[0,1.45,-0.1],t:[0,0.95,-1.9],c:[0.8,0.7,-2.1]},
              truck:{f:[0,1.8,3.5],r:[0,2.8,0.5],t:[0,1.7,-3.9],c:[1.05,1.1,-3.9]},
              moto:{f:[0,0.75,0.9],r:[0,1.8,-0.2],t:[0,0.95,-1.05],c:[0.15,0.7,-1.0]}};
    VZ.labels=function(key){ // design-pixel position of a labelled point on the car
      const p=LP[shownVeh][key];_v.set(p[0],p[1],p[2]).project(cam);
      return [VZ.rect.x+(_v.x*0.5+0.5)*VZ.rect.w,VZ.rect.y+(1-(_v.y*0.5+0.5))*VZ.rect.h];
    };
    VZ.resize=function(w,h,k){VZ.k=k;layoutRects();};

    const RD={x:0,y:0,w:460,h:400},RP={x:0,y:96,w:460,h:330};   // v8.0: RD = the map card (proximity / bird's-eye card while driving), RP = the whole viewport (park)
    function readDriveRect(){const drive=document.getElementById('tsScreen2'),host=document.getElementById('tsScreen'),b=drive&&drive.getBoundingClientRect(),hb=host&&host.getBoundingClientRect();if(!b||b.width<20||b.height<20)return;/* Size and position the actual preview canvas to the widget itself. Do not render a full-window canvas and rely on a crop: that leaves the camera projection full-screen and shows only a corner of the scene. */const w=b.width,h=b.height,k=VZ.k||1;cv.style.position='fixed';cv.style.left=b.left+'px';cv.style.top=b.top+'px';cv.style.width=w+'px';cv.style.height=h+'px';cv.style.clipPath='none';const pw=Math.max(1,Math.round(w*k)),ph=Math.max(1,Math.round(h*k));if(cv.width!==pw||cv.height!==ph)rd.setSize(pw,ph,false);VZ.CW=w;VZ.CH=h;const x=b.left-(hb?hb.left:0),y=b.top-(hb?hb.top:0);RD.x=RP.x=x;RD.y=RP.y=y;RD.w=RP.w=w;RD.h=RP.h=h;}   // v8.3: the park preview keeps the drive card's size   // v8.2: the park preview grows up and to the left of the map card so the whole car fits   // v8.1: park car view uses the exact same card as the drive view
    function layoutRects(){readDriveRect();}
    function parkDist(asp){const rr=Math.hypot(VC.cl,VC.cw)+0.6,fv=28*Math.PI/180,half=Math.min(fv/2,Math.atan(Math.tan(fv/2)*asp));return rr/Math.sin(half)*0.97;}   // v8.2: camera distance that keeps the whole vehicle (and open lids) in frame
    const carPt=new THREE.Vector3(0,0.9,0);
    const lerp3=(a,b,e,o)=>{o.set(a.x+(b.x-a.x)*e,a.y+(b.y-a.y)*e,a.z+(b.z-a.z)*e);return o;};
    let topE=0;const tPos=new THREE.Vector3(),tTgt=new THREE.Vector3();
    const dPos=new THREE.Vector3(),dTgt=new THREE.Vector3(),pPos=new THREE.Vector3(),pTgt=new THREE.Vector3(),tmpP=new THREE.Vector3(),tmpT=new THREE.Vector3();
    VZ.update=function(dt){
      VZ.pk+=clamp(VZ.tgt-VZ.pk,-dt/0.8,dt/0.8);
      if(VZ.tgt===0&&!VZ.drag){VZ.idle+=dt;if(VZ.idle>4){VZ.yaw=wrapPi(VZ.yaw);const f=Math.exp(-dt*3);VZ.yaw*=f;VZ.pitch*=f;}}   // drive: camera eases back behind the car a few seconds after you let go
      {const want=(VZ.tgt===0&&car.vf<-0.5)?Math.PI:0;VZ.rvA+=clamp(want-VZ.rvA,-dt*3.2,dt*3.2);}   // v6.4: reversing swings the view round to the front of the car
      const pk=VZ.pk,e=pk*pk*(3-2*pk);
      const M=models[shownVeh];if(!M)return;
      // frunk / trunk lids swing open and shut
      {const st=dt/0.7;VZ.of+=clamp(VZ.fT-VZ.of,-st,st);VZ.ot+=clamp(VZ.tT-VZ.ot,-st,st);
       const fe=VZ.of*VZ.of*(3-2*VZ.of),te=VZ.ot*VZ.ot*(3-2*VZ.ot);
       for(const k in models){const m=models[k];if(m.frunk)m.frunk.g.rotation.x=m.frunk.ang*fe;if(m.trunk)m.trunk.g.rotation.x=m.trunk.ang*te;}
       for(const k in car.models){const m=car.models[k];if(m.frunk)m.frunk.g.rotation.x=m.frunk.ang*fe;if(m.trunk)m.trunk.g.rotation.x=m.trunk.ang*te;}}   // v6.4: the real car's frunk / trunk open too
      // wheels / steering / body attitude follow the game car
      const ws=car.wheelsSpin;for(let i=0;i<ws.length&&i<M.wheelsSpin.length;i++)M.wheelsSpin[i].rotation.x=ws[i].rotation.x;
      const pkF=1-e;   // v7.8: 0 = fully parked view, 1 = driving view
      const fp=car.frontPivots;for(let i=0;i<fp.length&&i<M.frontPivots.length;i++)M.frontPivots[i].rotation.y=fp[i].rotation.y*pkF;   // parked: wheels straight, no stale steering lock
      for(let i=0;i<M.sigL.length&&i<car.sigL.length;i++)M.sigL[i].material.color.copy(car.sigL[i].material.color);   // v6.9: turn signals / hazards on the top-screen car
      for(let i=0;i<M.sigR.length&&i<car.sigR.length;i++)M.sigR[i].material.color.copy(car.sigR[i].material.color);
      // v7.8: parked, the road is hidden and the car stands on its contact shadow, so it sits dead level and still
      // (no road-slope tilt, no suspension bob or roll, no floating); the drive view keeps the full body motion
      carG.rotation.set((car.air?car.group.rotation.x*0.7:-(VZ.slope||0)-(car.pa||0)*0.7)*pkF,0,car.group.rotation.z*pkF);
      carG.position.y=(car.sp||0)*pkF;   // road heights are relative to the car, so a jump simply lets the road drop away
      hgG.rotation.copy(carG.rotation);hgG.position.y=carG.position.y;   // (v7.8: this line had been swallowed by the comment above, so the beams never followed the body)
      // road
      const showRoad=VZ.tgt===0&&(VZ.topK||0)>0.01&&pk<0.98;   // v8.2: the road only exists in the bird's-eye (sensor) view, never in the park transition
      for(const R of ribbons)R.m.visible=showRoad;
      M_ROAD.opacity=M_LINE.opacity=M_RAIL.opacity=M_PATH.opacity=1-e;
      M_PATH.color.setHex(auto?VZ.pathBlue:VZ.pathGrey);
      if(showRoad)updateRoad();
      if(pk>0.3||!showRoad)hideObs();
      // camera
      const lenK=clamp(VC.cl/2.05,0.85,1.85);
      dPos.set(0,3.6*lenK+0.7,-(7.4*lenK+1.0));dTgt.set(0,0.5,6+3*lenK);
      {const r0=dPos.length(),a0=Math.atan2(dPos.x,dPos.z),e0=Math.atan2(dPos.y,Math.hypot(dPos.x,dPos.z)),
        a1=a0-VZ.yaw+VZ.rvA,e1=clamp(e0+VZ.pitch,0.04,1.3);
       dPos.set(r0*Math.cos(e1)*Math.sin(a1),r0*Math.sin(e1),r0*Math.cos(e1)*Math.cos(a1));   // orbit the drive camera around the car
       dTgt.lerp(carPt,clamp(Math.hypot(VZ.yaw,VZ.pitch)*3+VZ.rvA*1.5,0,1));}                            // ...and look at the car once orbited
      {  // v6.9: sensors active -> swing up to a bird's-eye view of the car, and back down a moment after everything is clear
        const want=VZ.tgt===0&&PX.list.length>0;VZ.pxT=want?(VZ.pxT||0)+dt:0;VZ.topHold=VZ.pxT>=1.0?1.4:Math.max(0,(VZ.topHold||0)-dt);if(chillOn&&VZ.tgt===0)VZ.topHold=1.4;if(VZ.tgt!==0){VZ.topHold=0;VZ.pxT=0;}   // CHILL: always the bird's-eye view   // only swing up after the sensors have been active for at least 1.5 s
        VZ.topK=(VZ.topK||0)+clamp((VZ.topHold>0?1:0)-(VZ.topK||0),-dt/0.55,dt/0.55);
        topE=VZ.topK*VZ.topK*(3-2*VZ.topK);
        if(topE>0){tPos.set(0,10.5*lenK+1,-0.9);tTgt.set(0,0,0.5);dPos.lerp(tPos,topE);dTgt.lerp(tTgt,topE);}
      }
      const az=0.65-VZ.yaw,el=clamp(0.2+VZ.pitch,0.1,0.45),Dd=parkDist(RP.w/RP.h);
      pPos.set(Dd*Math.sin(az)*Math.cos(el),Dd*Math.sin(el)+0.6,Dd*Math.cos(az)*Math.cos(el));pTgt.set(0,1.25,0);
      cam.position.copy(lerp3(dPos,pPos,e,tmpP));cam.lookAt(lerp3(dTgt,pTgt,e,tmpT));
      cam.fov=55+(28-55)*e+topE*8;
      const r=VZ.rect;r.x=RD.x+(RP.x-RD.x)*e;r.y=RD.y+(RP.y-RD.y)*e;r.w=RD.w+(RP.w-RD.w)*e;r.h=RD.h+(RP.h-RD.h)*e;
      cam.aspect=r.w/r.h;cam.zoom=zoomT+(1-zoomT)*e;cam.updateProjectionMatrix();cam.updateMatrixWorld(true);
      // v7.9: park = car + flat ground pad + shadow; road / terrain / underglow fade out
      shadow.visible=true;
      {const gp=groundPad.material,tx=VZ.dark?padD:padL;if(gp.map!==tx){gp.map=tx;gp.needsUpdate=true;}gp.opacity=e;groundPad.visible=e>0.01;groundPad.scale.setScalar(2.05*(Math.hypot(VC.cl,VC.cw)+0.5));}
      glow.visible=!!car.glow.visible&&e<0.5;
      {const tr=pk>0.001;if(M_GRD.transparent!==tr){M_GRD.transparent=tr;M_GRD.needsUpdate=true;}M_GRD.opacity=1-e;gMesh.visible=showRoad;}
      updateProxViz();updateHeadGlow();
      const k=VZ.k;
      VZ._rt=(VZ._rt||0)+dt;if(VZ._rt>0.3){VZ._rt=0;readDriveRect();}
      // v8.0: park = full-screen car view; drive = the 3D view only appears (as a card over the map) while the sensors / CHILL bird's-eye view is up
      const vis=pk>0.02||(VZ.topK||0)>0.01;
      if(vis!==VZ._vis){VZ._vis=vis;cv.classList.toggle('vzOff',!vis);}
      if(cv._z!=='4'){cv._z='4';cv.style.zIndex='4';}
      const ca=Math.max(clamp(pk*2.5,0,1),clamp((VZ.topK||0)*4,0,1));{const o=ca.toFixed(2);if(cv._o!==o){cv._o=o;cv.style.opacity=o;}}   // fade out instead of morphing across the screen
      {const bg=VZ.bgEl||(VZ.bgEl=document.getElementById('tsBgDrive')),rad='26px';
       {const k2=r.x.toFixed(1)+'|'+r.y.toFixed(1)+'|'+r.w.toFixed(1)+'|'+r.h.toFixed(1)+'|'+(vis?(VZ.tgt===1?clamp(pk*6,0,1):ca):0).toFixed(2);if(bg._k!==k2){bg._k=k2;bg.style.left=r.x.toFixed(1)+'px';bg.style.top=r.y.toFixed(1)+'px';bg.style.width=r.w.toFixed(1)+'px';bg.style.height=r.h.toFixed(1)+'px';bg.style.opacity=(vis?(VZ.tgt===1?clamp(pk*6,0,1):ca):0).toFixed(2);bg.style.borderRadius=rad;}}
       cv.style.borderRadius=rad;}
      if(vis&&VZ.ok){const vw=Math.max(1,Math.round(r.w*k)),vh=Math.max(1,Math.round(r.h*k));
        rd.setViewport(0,0,vw,vh);if(rd.setScissor){rd.setScissor(0,0,vw,vh);rd.setScissorTest(true);}rd.render(sc,cam);}
    };
    // Keep the preview hidden until its renderer is ready, and preserve drag-to-orbit
    // if WebGPU initialization fails and the preview needs its own WebGL fallback.
    let lx0=0,ly0=0;
    function bindVizInput(){
      cv.addEventListener('pointerdown',e=>{VZ.drag=true;VZ.idle=0;lx0=e.clientX;ly0=e.clientY;cv.classList.add('dragging');try{cv.setPointerCapture(e.pointerId);}catch(_){}});
      cv.addEventListener('pointermove',e=>{if(!VZ.drag)return;
        VZ.yaw+=(e.clientX-lx0)*0.012;VZ.pitch=clamp(VZ.pitch+(e.clientY-ly0)*0.008,-0.15,0.9);lx0=e.clientX;ly0=e.clientY;VZ.idle=0;});
      const vzEnd=()=>{VZ.drag=false;VZ.idle=0;cv.classList.remove('dragging');};
      cv.addEventListener('pointerup',vzEnd);cv.addEventListener('pointercancel',vzEnd);
      cv.addEventListener('dblclick',()=>{VZ.yaw=0;VZ.pitch=0;});
    }
    bindVizInput();
    if(window.__SLOWROADS_RENDERER_MODE==='webgpu'&&typeof rd.init==='function'){
      rd.init().then(()=>{
        rd.setSize(cv.clientWidth||460,cv.clientHeight||400,false);
        VZ.ok=true;VZ.apply();fitTesla();
      }).catch(err=>{
        console.warn('WebGPU vehicle preview unavailable; falling back to WebGL:',err);
        try{
          const oldCv=cv,nextCv=oldCv.cloneNode(false);
          oldCv.parentNode.replaceChild(nextCv,oldCv);cv=nextCv;
          rd=new THREE.WebGLRenderer({canvas:cv,antialias:true,alpha:true,powerPreference:'low-power'});
          rd.setPixelRatio(1);rd.setClearColor(0x000000,0);
          rd.setSize(cv.clientWidth||460,cv.clientHeight||400,false);
          bindVizInput();VZ.ok=true;VZ.apply();fitTesla();
        }catch(fallbackErr){
          console.warn('WebGL vehicle preview fallback unavailable:',fallbackErr);VZ.ok=false;
        }
      });
    }else{VZ.ok=true;fitTesla();}
  }catch(err){console.warn('3D visualisation unavailable:',err);VZ.ok=false;}
})();
function vizApply(){if(VZ.ok)VZ.apply();}

/* =====================================================================
   Input
   ===================================================================== */
const keys={};
let tiltEnabled=false,tiltSteer=0,tiltDrive=0,tiltNeutral=null;
let inputMode='keyboard',tiltThrottle=0,tiltBrake=0;
const pedalPointers=new Map();
const tiltButton=()=>document.getElementById('tiltToggle');
const tiltStatus=()=>document.getElementById('tiltStatus');
function setTiltUI(message){
  const b=tiltButton(),s=tiltStatus();
  if(b){b.textContent=tiltEnabled?'Tilt enabled':'Enable tilt';b.classList.toggle('on',tiltEnabled);b.setAttribute('aria-pressed',String(tiltEnabled));}
  if(s)s.textContent=message||(tiltEnabled?(motionKind==='rotate'?'Turn the phone like a wheel to steer. Use the pedals to drive.':'Tilt left/right to steer. Use the left and right pedals to drive.'):'Choose Tilt or Rotate on a supported device to steer by moving it.');
}
/* Steering is proportional to the tilt: none at the calibrated position, full lock at the chosen maximum,
   and tilting further than that changes nothing. */
const TILT_DEAD=1.5;   // degrees of hand shake to ignore
let tiltMax=50,rotateMax=50;
try{const v=Number(localStorage.getItem('slowroads.tiltMax'));if(v>=10&&v<=90)tiltMax=v;}catch(_){}
try{const v=Number(localStorage.getItem('slowroads.rotateMax'));if(v>=10&&v<=90)rotateMax=v;}catch(_){}
/* Two ways to steer with the motion sensor, sharing the pedals (inputMode stays 'tilt' for both):
   'tilt'   - lean the phone so that one side is lower than the other (works lying flat or upright);
   'rotate' - turn the phone like a steering wheel, in the plane of the screen (hold it fairly upright). */
let motionKind='tilt';
try{if(localStorage.getItem('slowroads.motionKind')==='rotate')motionKind='rotate';}catch(_){}
function setMotionKind(kind){motionKind=kind;try{localStorage.setItem('slowroads.motionKind',kind);}catch(_){}}
// Left/right tilt of the screen in degrees, from where gravity points. The raw beta / gamma angles stop
// following the hands once the phone is held upright; this works flat, upright and anywhere between.
function screenTilt(beta,gamma,angle){
  const b=beta*Math.PI/180,g=gamma*Math.PI/180,gx=Math.cos(b)*Math.sin(g),gy=-Math.sin(b);
  const right=angle===90?-gy:angle===180?-gx:angle===270?gy:gx;
  return Math.asin(clamp(right,-1,1))*180/Math.PI;
}
// Steering-wheel angle: the direction of gravity within the screen. null when the screen is too close to flat to tell.
function screenRotation(beta,gamma,angle){
  const b=beta*Math.PI/180,g=gamma*Math.PI/180,gx=Math.cos(b)*Math.sin(g),gy=-Math.sin(b);
  const right=angle===90?-gy:angle===180?-gx:angle===270?gy:gx;
  const down=angle===90?-gx:angle===180?gy:angle===270?gx:-gy;
  return Math.hypot(right,down)<0.35?null:Math.atan2(right,down)*180/Math.PI;
}
function onDeviceOrientation(e){
  if(!tiltEnabled||!started||e.gamma==null||e.beta==null)return;
  const angle=(((screen.orientation&&screen.orientation.angle)||window.orientation||0)%360+360)%360;
  const rot=motionKind==='rotate';
  const tilt=(rot?screenRotation:screenTilt)(e.beta,e.gamma,angle);
  if(tilt===null){tiltSteer*=0.8;return;}   // rotate mode with the phone lying flat: ease back to straight
  if(!Number.isFinite(tilt))return;
  // Calibrate on the first reading, and again if the screen is turned to another orientation.
  if(tiltNeutral===null||tiltNeutral.angle!==angle){
    tiltNeutral={tilt,angle};tiltSteer=0;
    setTiltUI(rot?'Motion controls ready · turn the phone like a wheel. Use the pedals to drive.':'Motion controls ready · tilt left/right to steer. Use the pedals to drive.');
    return;
  }
  let delta=tilt-tiltNeutral.tilt;
  if(delta>180)delta-=360;else if(delta<-180)delta+=360;
  const max=rot?rotateMax:tiltMax;
  const targetSteer=Math.sign(delta)*clamp((Math.abs(delta)-TILT_DEAD)/(max-TILT_DEAD),0,1);
  tiltSteer+=(targetSteer-tiltSteer)*0.28;
  tiltDrive=0;
}
for(const [id,get,set] of [['tiltMax',()=>tiltMax,v=>{tiltMax=v;}],['rotateMax',()=>rotateMax,v=>{rotateMax=v;}]]){
  const slider=document.getElementById(id),label=document.getElementById(id+'Val');
  if(!slider)continue;
  const show=()=>{label.textContent=get()+'°';};
  slider.value=get();show();
  slider.addEventListener('input',()=>{set(Number(slider.value));show();try{localStorage.setItem('slowroads.'+id,String(get()));}catch(_){}});
}
function stopTiltSteering(message){
  window.removeEventListener('deviceorientation',onDeviceOrientation);
  tiltEnabled=false;tiltSteer=0;tiltDrive=0;tiltNeutral=null;setTiltUI(message||'Motion controls off.');
  pedalPointers.clear();tiltThrottle=0;tiltBrake=0;
  document.querySelectorAll('.srPedal').forEach(el=>{el.classList.remove('active');el.style.setProperty('--pedal-height','0%');});
}
async function enableTiltSteering(){
  if(!('DeviceOrientationEvent' in window)){setTiltUI('This browser does not expose a device-orientation sensor. Keyboard and touch controls are still available.');return;}
  if(!window.isSecureContext){setTiltUI('Motion controls require a secure HTTPS connection.');return;}
  try{
    if(typeof DeviceOrientationEvent.requestPermission==='function'){
      const permission=await DeviceOrientationEvent.requestPermission();
      if(permission!=='granted'){setTiltUI('Motion sensor permission was not granted. Tap Enable motion controls to try again.');return;}
    }
    tiltEnabled=true;tiltSteer=0;tiltDrive=0;tiltNeutral=null;
    setInputMode('tilt');
    window.addEventListener('deviceorientation',onDeviceOrientation,{passive:true});
    setTiltUI(motionKind==='rotate'?'Rotate mode enabled · turn the phone like a steering wheel (rotation lock on works best). Use the pedals to drive.':'Tilt mode enabled · tilt side to side to steer. Use the pedals to drive.');
  }catch(err){stopTiltSteering('Could not access the motion sensor: '+(err&&err.message?err.message:'permission unavailable'));}
}
async function toggleTiltSteering(){
  if(tiltEnabled){stopTiltSteering();return;}
  await enableTiltSteering();
}

function createTiltPedals(){
  if(document.getElementById('srTiltPedals'))return;
  const wrap=document.createElement('div');wrap.id='srTiltPedals';wrap.hidden=true;wrap.innerHTML='<button type="button" class="srPedal brake" data-pedal="brake" aria-label="Brake and reverse"><span>BRAKE<br>REVERSE</span></button><button type="button" class="srPedal accel" data-pedal="accel" aria-label="Accelerate"><span>ACCELERATE</span></button>';
  document.body.appendChild(wrap);
  const update=(e,el)=>{const r=el.getBoundingClientRect(),v=clamp(1-(e.clientY-r.top)/r.height,0,1);if(el.dataset.pedal==='accel')tiltThrottle=v;else tiltBrake=v;el.style.setProperty('--pedal-height',(v*100)+'%');el.classList.toggle('active',v>0.03);};
  wrap.querySelectorAll('.srPedal').forEach(el=>{
    el.addEventListener('pointerdown',e=>{
      if(inputMode!=='tilt'||pedalPointers.has(e.pointerId))return;
      e.preventDefault();
      pedalPointers.set(e.pointerId,el.dataset.pedal);
      try{el.setPointerCapture(e.pointerId);}catch(_){}
      // Each pedal tracks its own pointer, allowing accelerator and brake together.
      update(e,el);
    });
    el.addEventListener('pointermove',e=>{
      if(pedalPointers.get(e.pointerId)===el.dataset.pedal)update(e,el);
    });
    const end=e=>{
      if(pedalPointers.get(e.pointerId)!==el.dataset.pedal)return;
      pedalPointers.delete(e.pointerId);
      if(el.dataset.pedal==='accel')tiltThrottle=0;else tiltBrake=0;
      el.classList.remove('active');el.style.setProperty('--pedal-height','0%');
    };
    el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);el.addEventListener('lostpointercapture',end);
  });
}
createTiltPedals();
document.getElementById('srShowMore')?.addEventListener('click',()=>{document.body.classList.toggle('sr-show-widgets');document.getElementById('srShowMore').textContent=document.body.classList.contains('sr-show-widgets')?'Show less':'Show more';});
document.querySelectorAll('[data-input-mode]').forEach(b=>b.addEventListener('click',async()=>{const mode=b.dataset.inputMode;if(mode==='tilt'||mode==='rotate'){setMotionKind(mode);await enableTiltSteering();}else{stopTiltSteering();setInputMode(mode);}}));
const KEYMAP={KeyW:'w',ArrowUp:'w',KeyS:'s',ArrowDown:'s',KeyA:'a',ArrowLeft:'a',KeyD:'d',ArrowRight:'d',Space:'space'};
let started=false;
let touchMode=false,touchPointer=null,touchOrigin=null,touchPad=null,touchKnob=null;
function setInputMode(mode){
  inputMode=mode;touchMode=mode==='joystick'||mode==='tilt';
  document.body.classList.toggle('touch-mode',touchMode);
  document.body.classList.toggle('desktop-mode',mode==='keyboard');
  document.body.classList.toggle('tilt-mode',mode==='tilt');
  if(touchPad)touchPad.style.display=mode==='joystick'&&started?'grid':'none';
  if(mode!=='joystick'&&touchPointer!==null){
    for(const k of ['w','s','a','d'])keys[k]=false;
    touchPointer=null;touchOrigin=null;
    if(touchKnob)touchKnob.style.transform='translate3d(0,0,0)';
    resetTouchPadPosition();
  }
  if(mode!=='tilt'){tiltThrottle=0;tiltBrake=0;}
  const pedals=document.getElementById('srTiltPedals');
  if(pedals)pedals.hidden=mode!=='tilt'||!started;
  // Measure after the pedals become visible: Tilt's preview dimensions depend
  // on their real rendered width/height, not the hidden element's fallback.
  fitTesla();
  requestAnimationFrame(fitTesla);
  document.querySelectorAll('[data-input-mode]').forEach(b=>b.classList.toggle('on',b.dataset.inputMode===(mode==='tilt'?motionKind:mode)));
}
function activateTouchControls(){
  if(touchPad&&touchPad.isConnected){setInputMode('joystick');return;}
  setInputMode('joystick');
  const style=document.createElement('style');
  style.id='srTouchControlStyle';
  style.textContent=`
    #srTouchPad{--sr-power-ring-size:156px;position:fixed!important;left:28px!important;
      bottom:calc(92px + var(--sr-power-ring-size) + 8px)!important;right:auto!important;top:auto!important;
      transform:none!important;width:var(--sr-power-ring-size)!important;height:var(--sr-power-ring-size)!important;
      box-sizing:border-box!important;display:grid!important;place-items:center!important;
      visibility:visible!important;opacity:1!important;z-index:1!important;pointer-events:auto!important;
      touch-action:none!important;user-select:none!important;-webkit-user-select:none!important;
      border-radius:50%!important;background:rgba(16,22,30,.42)!important;
      border:1px solid rgba(255,255,255,.2)!important;
      box-shadow:inset 0 0 0 1px rgba(255,255,255,.07),0 8px 26px rgba(0,0,0,.28)!important;
      backdrop-filter:blur(14px)!important;-webkit-backdrop-filter:blur(14px)!important}
    @media (max-height:740px) and (min-width:700px){
      #srTouchPad{left:calc(28px + var(--sr-power-ring-size) + 8px)!important;bottom:92px!important}
    }
    #srTouchPad:before{content:"";position:absolute;inset:12px;border:1px solid rgba(255,255,255,.12);border-radius:50%;pointer-events:none}
    #srTouchKnob{position:absolute;left:50%;top:50%;width:62px;height:62px;margin:-31px 0 0 -31px;
      border-radius:50%;background:linear-gradient(145deg,rgba(255,255,255,.24),rgba(255,255,255,.09));
      border:1px solid rgba(255,255,255,.32);box-shadow:0 3px 12px rgba(0,0,0,.24),inset 0 1px 0 rgba(255,255,255,.18);
      backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);pointer-events:none;will-change:transform}
  `;
  if(!document.getElementById(style.id))document.head.appendChild(style);
  touchPad=document.createElement('div');touchPad.id='srTouchPad';
  touchPad.setAttribute('role','application');touchPad.setAttribute('aria-label','Touch driving joystick');
  touchPad.style.display=touchMode&&started?'grid':'none';
  touchKnob=document.createElement('div');touchKnob.id='srTouchKnob';touchPad.appendChild(touchKnob);
  (document.body||document.documentElement).appendChild(touchPad);
}
const resetTouchPadPosition=()=>{
  if(!touchPad)return;
  for(const prop of ['left','top','bottom','right','transform'])touchPad.style.removeProperty(prop);
};
const placeTouchPadAt=(x,y)=>{
  if(!touchPad)return;
  touchPad.style.setProperty('left',x+'px','important');
  touchPad.style.setProperty('top',y+'px','important');
  touchPad.style.setProperty('bottom','auto','important');
  touchPad.style.setProperty('right','auto','important');
  touchPad.style.setProperty('transform','translate(-50%,-50%)','important');
};
const touchUiSelector='button,input,select,textarea,a,[role="button"],[data-act],#menuBtn,#gfxPanel';
window.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'){
    if(e.target?.closest?.('#srTiltPedals .srPedal'))return;
    if(inputMode!=='keyboard'){stopTiltSteering();setInputMode('keyboard');}
    return;
  }
  if(e.pointerType!=='touch')return;
  if(inputMode==='tilt')return;
  if(inputMode!=='joystick')setInputMode('joystick');
  if(!started)return;
  const target=e.target;
  // Ignore the introduction and actual controls, but accept any other gameplay surface.
  // The old canvas-only target check could reject valid touchscreen events when overlays
  // or browser hit-testing made a non-canvas element the event target.
  if(target?.closest?.('#start:not(.gone)'))return;
  if(target?.closest?.(touchUiSelector))return;
  if(touchPointer!==null)return;
  e.preventDefault();
  activateTouchControls();
  touchPointer=e.pointerId;touchOrigin={x:e.clientX,y:e.clientY};
  placeTouchPadAt(e.clientX,e.clientY);
  keys.w=keys.s=keys.a=keys.d=false;
},{capture:true});
window.addEventListener('pointermove',e=>{
  if(e.pointerType!=='touch'||touchPointer!==e.pointerId||!touchOrigin)return;
  const dx=e.clientX-touchOrigin.x,dy=e.clientY-touchOrigin.y,max=49,dist=Math.hypot(dx,dy),scale=dist>max?max/dist:1;
  const x=dx*scale,y=dy*scale,dead=13;
  keys.d=x>dead;keys.a=x< -dead;keys.w=y< -dead;keys.s=y>dead;
  if(touchKnob)touchKnob.style.transform='translate3d('+x+'px,'+y+'px,0)';
},{capture:true});
const endTouchDrive=e=>{
  if(e.pointerId!==touchPointer)return;
  for(const k of ['w','s','a','d'])keys[k]=false;
  touchPointer=null;touchOrigin=null;
  if(touchKnob)touchKnob.style.transform='translate3d(0,0,0)';
  resetTouchPadPosition();
};
window.addEventListener('pointerup',endTouchDrive,{capture:true});
window.addEventListener('pointercancel',endTouchDrive,{capture:true});
window.addEventListener('keydown',e=>{
  // F12 belongs to the browser's developer-tools command, never to driving controls.
  if(e.code==='F12'||e.key==='F12')return;
  if(e.target?.closest?.('button,input,select,textarea,[role="button"]'))return;
  // Before first-run setup is complete, keyboard input must not launch the
  // game or open the onboarding flow. Begin/Relax buttons remain the entry point.
  if(!started&&!setupComplete)return;
  if(inputMode!=='keyboard'){stopTiltSteering();setInputMode('keyboard');}
  if(!started){ if(e.code!=='ShiftLeft'&&e.code!=='ShiftRight') startGame(false); }
  if(KEYMAP[e.code]){keys[KEYMAP[e.code]]=true;e.preventDefault();return;}
  if(e.repeat)return;
  switch(e.code){
    case 'KeyF':setAuto(!auto);break;
    case 'Enter':case 'NumpadEnter':if(AP.wait){e.preventDefault();apResume();}break;
    case 'KeyG':setChill(!chillOn);break;
    case 'KeyQ':setCruise(!cruiseOn);break;
    case 'Equal':case 'NumpadAdd':nudgeCruise(5);break;
    case 'Minus':case 'NumpadSubtract':nudgeCruise(-5);break;
    case 'BracketRight':nudgeMax(5);break;
    case 'BracketLeft':nudgeMax(-5);break;
    case 'KeyC':cycleCam();break;
    case 'KeyR':resetCar();break;
    case 'KeyH':document.getElementById('hud').classList.toggle('off');break;
    case 'KeyL':setHeads(!lightsEff);break;
    case 'KeyX':setHaz(!haz);break;
    case 'Comma':setSignal(1);break;
    case 'Period':setSignal(2);break;
    case 'KeyU':toggleUnit();break;
    case 'ShiftLeft':case 'ShiftRight':if(started)setBoost(!boostOn);break;
    case 'KeyM':{const m=document.getElementById('mute');m.checked=!m.checked;applyVol();toast(m.checked?'Muted':'Sound on');break;}
  }
});
window.addEventListener('keyup',e=>{if(KEYMAP[e.code]){keys[KEYMAP[e.code]]=false;e.preventDefault();}});
window.addEventListener('blur',()=>{for(const k in keys)keys[k]=false;});

/* =====================================================================
   State, UI
   ===================================================================== */
let chillOn=false,manualGears=false,selGear='P';const CHILL_MAX=20*0.44704;   // CHILL top speed: 20 mph
let auto=false,camMode=0,tod=11.5,todAuto=false,rainTarget=0,rainAmt=0,cruiseOn=false,cruiseSet=100,cruiseI=0,maxOn=true,maxKmh=100,time=0;
const FSD={msg:'',sev:0,msgT:-9,mw:'',mwT:0,sw:0,flash:'',flashSev:0,flashT:-9};   // v7.9.1: status shown in the FSD pill (same fields as v8.0)
function fsdFlash(t,sev){FSD.flash=t;FSD.flashSev=sev;FSD.flashT=time;toast(t,sev,2200,true);}
const camNames=['CHASE','HOOD','INTERIOR','DRONE'];
const _dc=new Map();const $=id=>{let e=_dc.get(id);if(!e||!e.isConnected){e=document.getElementById(id);if(e)_dc.set(id,e);}return e;};   // v8.1: cached lookups
let useMph=false;try{useMph=localStorage.getItem('slowroads.unit')==='mph';}catch(e){}
let UF=useMph?0.621371:1,UL=useMph?'mph':'km/h';
const su=k=>Math.round(k*UF)+' '+UL;
let toastT=0,toastUntil=0,popStatus=false;
/* v8.2: one popup design for the whole game (pill under the title). Short notices (toast / FSD events) and standing FSD / cruise status share it. */
function showPop(msg,sev,fsd){const t=$('toast'),x=$('toastTxt');if(x.textContent!==msg)x.textContent=msg;const k='show s'+(sev||0)+(fsd?' fsd':'');if(t.className!==k)t.className=k;}
function hidePop(){const t=$('toast');if(t.className!=='')t.className='';}
function toast(msg,sev,ms,fsd){showPop(msg,sev,fsd);toastUntil=performance.now()+(ms||1800);clearTimeout(toastT);toastT=setTimeout(()=>{toastUntil=0;if(!popStatus)hidePop();},ms||1800);}
(function(){const b=$('brand'),go=()=>window.open('https://github.com/tling0001/SlowRoads','_blank','noopener');
  b.addEventListener('click',go);b.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();go();}});})();
/* v6.9: turn signals (0 off, 1 left, 2 right) */
let sig=0,haz=false,sigT0=0,sigOn=false,sigPeak=0,sigPrev=false;
function setHaz(on){haz=on;sigT0=time;sigPrev=false;toast(on?'Hazard lights on':'Hazard lights off');}
function setSignal(n,silent){
  if(n===sig&&!silent)n=0;   // clicking the one that is already set turns it off
  sig=n;sigPeak=0;sigT0=time;sigPrev=false;
  if(!silent)toast(n===1?'Left turn signal':n===2?'Right turn signal':'Turn signal off');
}
/* v7.11: FSD stuck -> stop, warn, wait for the driver */
function apClear(){   // forget any manoeuvre and progress history, close the warning
  AP.wait=false;AP.ready=false;AP.ps=null;AP.pt=0;AP.mv=0;AP.mvN=0;AP.mvD=0;AP.mvStop=false;AP.stuck=0;AP.wd=0;AP.hold=0;AP.zero=0;AP.dec=0;AP.thr=0;AP.braking=false;AP.msg='';AP.st=AP.mst=car.steer;
  $('stuckWarn').classList.remove('show');
}
function apResume(){
  if(!auto||!AP.wait||!AP.ready)return;
  apClear();FSD.msg='';FSD.mw='';FSD.sev=0;fsdFlash('FSD continuing',0);
}
function apWaitUpdate(g){   // keeps the warning text and Continue button in step with where the car is
  const near=Math.abs(g.d)<=2.5;
  AP.ready=near&&!keys.w&&!keys.s&&Math.abs(car.vf)<0.5;
  const t=near?'The car is near the center. Release the controls, then press Continue.':'Please move the car near the center of the road to keep going (W A S D or arrow keys), then press Continue.';
  if($('swTxt').textContent!==t)$('swTxt').textContent=t;
  $('swGo').disabled=!AP.ready;
}
function setAuto(on,silent,why){
  if(on&&chillOn){fsdFlash('FSD unavailable in CHILL',2);$('auto').checked=false;return;}
  if(!on&&auto&&manualGears)syncSelGear();
  if(on!==auto){if(on)playApOn();else playApOff();apClear();}
  if(on&&!auto){AP.msg='';AP.st=car.steer;AP.dec=0;AP.thr=0;AP.braking=false;FSD.msg='';FSD.mw='';FSD.sev=0;fsdFlash('FSD engaged',0);}
  if(!on&&auto){FSD.msg='';FSD.mw='';FSD.sev=0;fsdFlash(why?'FSD disengaged \u00b7 '+why:'FSD disengaged',why?1:0);}
  auto=on;$('auto').checked=on;$('chipAuto').classList.toggle('on',on);$('maxBox').classList.toggle('dis',!on);
}
function syncSelGear(){selGear=car.vf<-0.5?'R':(Math.abs(car.vf)<1.5?'P':'D');}
function gearManual(){return manualGears&&!chillOn&&!auto;}
function hintGear(m){if(time-(car.hintT||-9)>2.5){car.hintT=time;toast(m);}}
function setChill(on,silent){
  if(on===chillOn)return;
  if(on&&auto)setAuto(false,true);
  chillOn=on;$('chillChk').checked=on;hudForce=true;
  if(!on&&manualGears)syncSelGear();
  if(!silent)toast(on?'CHILL: sensors on, max 20 mph':'CHILL off');
}
function setManual(on,silent){
  manualGears=on;$('manualChk').checked=on;hudForce=true;
  if(on)syncSelGear();
  try{localStorage.setItem('slowroads.manual',on?'1':'0');}catch(e){}
  if(!silent)toast(on?'Manual gears: tap P R N D on the screen':'Automatic gears');
}
function setGear(g){
  if(g==='C'){setChill(!chillOn);return;}
  if(!manualGears){toast('Turn on Manual gears in the menu to shift P R N D (CHILL works in auto)');return;}
  const vf=car.vf;
  if(g==='P'&&Math.abs(vf)>1){toast('Stop the car before selecting P');return;}
  
  if(chillOn)setChill(false,true);
  if(g!==selGear){car.gearLatch=true;car.gearRamp=0;}   // v7.8: after a shift the pedals must be released, then drive demand fades in
  selGear=g;hudForce=true;toast('Gear '+g);
}
function updateViewVis(){
  const inter=camMode===2;
  car.cabin.visible=camMode!==1&&!inter;
  for(const k in car.models)car.models[k].intObjs.forEach(o=>{o.visible=inter&&k===shownVeh;});
}
function cycleCam(){
  camMode=(camMode+1)%4;camState.init=false;
  $('chipCam').textContent=camNames[camMode];
  $('camBtn').textContent='Camera: '+camNames[camMode][0]+camNames[camMode].slice(1).toLowerCase();
  updateViewVis();
  toast('Camera: '+camNames[camMode].toLowerCase());
}
function setBiome(id){
  if(biome.id===id)return;
  biome=BIOMES[id];
  const generative=window.SlowRoadsEdenLive,genToggle=$('edenLiveToggle');
  if(generative&&generative.isActive()){
    generative.disable().then(()=>{if(genToggle?.checked)generative.enable();});
  }else if(genToggle?.checked&&generative){generative.enable();}
  const keep=Math.max(car.idx+2,2);if(pts.length>keep)pts.length=keep;ensurePoints(car.idx+4);
  document.querySelectorAll('#biomeSeg button').forEach(b=>b.classList.toggle('on',b.dataset.b===id));
  clearChunks();if(VZ.ok)VZ.setTheme(VZ.dark);toast(biome.name);
  // If the opt-in renderer is enabled, setBiome above restarts it with the new biome prompt.
}
document.querySelectorAll('#biomeSeg button').forEach(b=>b.addEventListener('click',()=>setBiome(b.dataset.b)));
// Start at 23:30 when the browser is in dark mode and 11:30 when it is light. Follows a live
// theme change too, until the driver picks a time of their own.
const darkQuery=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
let todChosen=false;
function syncStartTime(){if(todChosen||todAuto)return;tod=darkQuery&&darkQuery.matches?23.5:11.5;$('tod').value=tod;}
syncStartTime();darkQuery?.addEventListener?.('change',syncStartTime);
['tod','tDay','tSun','tNight','cycle'].forEach(id=>{const e=$(id);for(const t of ['input','change','click'])e.addEventListener(t,()=>{todChosen=true;});});
$('tod').addEventListener('input',e=>{tod=parseFloat(e.target.value);});
$('tDay').onclick=()=>{tod=11.5;$('tod').value=tod;};
$('tSun').onclick=()=>{tod=17.7;$('tod').value=tod;};
$('tNight').onclick=()=>{tod=23.5;$('tod').value=tod;};
$('cycle').addEventListener('change',e=>{todAuto=e.target.checked;});
function setWeather(m,silent){
  wxMode=m;rainTarget=m>=1?1:0;stormTarget=m===2?1:0;
  document.querySelectorAll('#wxSeg button').forEach(b=>b.classList.toggle('on',+b.dataset.w===m));
  if(!silent)toast(['Clear skies','Rain','Thunderstorm'][m]);
}
document.querySelectorAll('#wxSeg button').forEach(b=>b.addEventListener('click',()=>setWeather(+b.dataset.w)));
$('fog').addEventListener('input',()=>{});
let curveT=0;
function setCurve(m){
  if(Math.abs(m-curveMul)<1e-4)return;
  curveMul=m;knocked.clear();
  const keep=Math.max(car.idx+2,2);if(pts.length>keep)pts.length=keep;   // keep the road under the car, regenerate everything ahead of it
  ensurePoints(car.idx+4);
  clearChunks();skidClear();
}
$('curve').addEventListener('input',e=>{
  const v=parseFloat(e.target.value);$('curveVal').textContent=Math.round(v)+'%';
  clearTimeout(curveT);curveT=setTimeout(()=>setCurve(v/100),90);
});
$('auto').addEventListener('change',e=>setAuto(e.target.checked));
function syncCruiseUI(){$('cruise').value=cruiseSet;$('cruiseVal').textContent=su(cruiseSet);}
function syncMaxUI(){$('maxSpd').value=maxKmh;$('maxVal').textContent=su(maxKmh);$('maxOn').checked=maxOn;}
function setCruise(on,msg){
  if(on&&!cruiseOn){
    const k=Math.abs(car.vf)*3.6;
    if(k>=20){cruiseSet=clamp(Math.round(k/5)*5,20,200);syncCruiseUI();}
    cruiseI=k>=20?0.2:0;
  }
  cruiseOn=on;$('cruiseOn').checked=on;$('cruiseBtn').classList.toggle('on',on);
  toast(msg||(on?'Cruise control '+su(cruiseSet):'Cruise control off'));
}
function nudgeCruise(d){cruiseSet=clamp(cruiseSet+d,20,200);syncCruiseUI();toast('Cruise set speed '+su(cruiseSet));}
function nudgeMax(d){
  if(!auto){toast('Max speed works in FSD only');return;}
  maxKmh=clamp(maxKmh+d,20,200);maxOn=true;syncMaxUI();toast('Max speed '+su(maxKmh));
}
function cruiseCtl(v,vT,dt){
  const e=vT-v;
  let thr=clamp(0.6*e+cruiseI,0,1),brk=0;
  if(thr>0&&thr<1)cruiseI=clamp(cruiseI+e*0.35*dt,-0.3,0.8);
  if(e<-0.35){brk=clamp((-e-0.35)*0.12,0,0.5);thr=0;}
  return {thr:thr,brk:brk};
}
$('cruiseOn').addEventListener('change',e=>setCruise(e.target.checked));
$('cruiseBtn').onclick=()=>setCruise(!cruiseOn);
$('cruise').addEventListener('input',e=>{cruiseSet=parseFloat(e.target.value);$('cruiseVal').textContent=su(cruiseSet);});
$('maxOn').addEventListener('change',e=>{maxOn=e.target.checked;});
$('maxSpd').addEventListener('input',e=>{maxKmh=parseFloat(e.target.value);$('maxVal').textContent=su(maxKmh);});
$('camBtn').onclick=cycleCam;
$('shadows').addEventListener('change',e=>{dirLight.castShadow=e.target.checked;});
$('resetBtn').onclick=()=>resetCar();
$('swGo').onclick=()=>apResume();
$('swOff').onclick=()=>setAuto(false);
$('vol').addEventListener('input',applyVol);
$('mute').addEventListener('change',applyVol);
$('menuBtn').onclick=()=>$('panel').classList.toggle('hidden');
$('goDrive').onclick=e=>{e.stopPropagation();startGame(false);};
$('goRelax').onclick=e=>{e.stopPropagation();startGame(true);};
let kbAuto=0;
function setKb(open){$('kbPanel').classList.toggle('hidden',!open);$('kbBtn').classList.toggle('active',open);}
if(tiltButton())tiltButton().addEventListener('click',toggleTiltSteering);
setTiltUI();
function setCar(open){$('carPanel').classList.toggle('hidden',!open);$('carBtn').classList.toggle('active',open);}
function toggleKb(){clearTimeout(kbAuto);const o=$('kbPanel').classList.contains('hidden');setKb(o);if(o){setCar(false);setTune(false);setGfx(false);}}
function toggleCar(){clearTimeout(kbAuto);const o=$('carPanel').classList.contains('hidden');setCar(o);if(o){setKb(false);setTune(false);setGfx(false);}}
function setTune(open){$('tunePanel').classList.toggle('hidden',!open);$('engBtn').classList.toggle('active',open);}
function toggleTune(){clearTimeout(kbAuto);const o=$('tunePanel').classList.contains('hidden');setTune(o);if(o){setKb(false);setCar(false);setGfx(false);}}
function setGfx(open){$('gfxPanel').classList.toggle('hidden',!open);$('tbGfx').classList.toggle('active',open);}
function toggleGfx(){clearTimeout(kbAuto);const o=$('gfxPanel').classList.contains('hidden');setGfx(o);if(o){setKb(false);setCar(false);setTune(false);}}
document.querySelectorAll('.pClose').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();clearTimeout(kbAuto);const id=b.dataset.close;
  if(id==='panel')$('panel').classList.add('hidden');else if(id==='kbPanel')setKb(false);else if(id==='carPanel')setCar(false);else if(id==='tunePanel')setTune(false);else if(id==='gfxPanel')setGfx(false);}));
$('tbGfx').onclick=toggleGfx;$('fpsCtl').onclick=toggleGfx;
$('engBtn').onclick=toggleTune;
/* tuning sliders (saved in localStorage) */
const TUNES=[['steer','tuneSteer','tuneSteerV'],['accel','tuneAccel','tuneAccelV'],['top','tuneTop','tuneTopV'],['brake','tuneBrake','tuneBrakeV']];
try{const s=JSON.parse(localStorage.getItem('slowroads.tune')||'null');if(s)for(const k in tune)if(typeof s[k]==='number')tune[k]=clamp(s[k],50,150);}catch(e){}
function saveTune(){try{localStorage.setItem('slowroads.tune',JSON.stringify(tune));}catch(e){}}
function syncTune(){TUNES.forEach(t=>{$(t[1]).value=tune[t[0]];$(t[2]).textContent=tune[t[0]]+'%';});}
TUNES.forEach(t=>$(t[1]).addEventListener('input',e=>{tune[t[0]]=parseFloat(e.target.value);$(t[2]).textContent=tune[t[0]]+'%';saveTune();}));
$('tuneReset').onclick=()=>{for(const k in tune)tune[k]=100;syncTune();saveTune();toast('Tuning reset to stock');};
syncTune();
/* headlights + sport boost */
function setBoost(on,silent){boostOn=on;$('boostChk').checked=on;$('chipBoost').classList.toggle('on',on);if(!silent)toast(on?'Sport boost on':'Sport boost off');}
function setHeads(on,silent){   // manual headlights override auto; switching them off also drops the high beams
  headsOn=on;autoLights=false;if(!on)highBeam=false;
  $('hdChk').checked=on;if(!silent)toast(on?'Headlights on':'Headlights off');
}
function setAutoLights(on){   // auto: headlights switch on by themselves at night and in rain / storms
  autoLights=on;headsOn=false;$('hdChk').checked=false;if(!on)highBeam=false;
  toast(on?'Auto headlights on':'Auto headlights off');
}
function setHighBeam(on){
  if(on&&!lightsEff){autoLights=false;headsOn=true;$('hdChk').checked=true;}   // high beams need the headlights on
  highBeam=on;toast(on?'High beams on':'High beams off');
}
/* seatbelt: a short metallic click when it is fastened, a release click + belt retracting when it comes off */
function setBelt(on){
  beltOn=on;playBelt(on);toast(on?'Seatbelt fastened':'Seatbelt released');
}
function playBelt(on){
  if(!AC||!master||!A.nbuf)return;
  const t=AC.currentTime;
  const burst=(at,freq,q,dur,vol)=>{
    const n=AC.createBufferSource();n.buffer=A.nbuf;
    const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=freq;f.Q.value=q;
    const g=AC.createGain();g.gain.setValueAtTime(0.0001,at);g.gain.linearRampToValueAtTime(vol,at+0.002);g.gain.exponentialRampToValueAtTime(0.001,at+dur);
    n.connect(f);f.connect(g);g.connect(master);n.start(at,Math.random());n.stop(at+dur+0.03);
  };
  const ping=(at,freq,dur,vol)=>{
    const o=AC.createOscillator(),g=AC.createGain();o.type='triangle';o.frequency.value=freq;
    g.gain.setValueAtTime(0.0001,at);g.gain.linearRampToValueAtTime(vol,at+0.002);g.gain.exponentialRampToValueAtTime(0.001,at+dur);
    o.connect(g);g.connect(master);o.start(at);o.stop(at+dur+0.02);
  };
  if(on){
    burst(t,2600,1.2,0.07,0.22);                              // tongue sliding in
    burst(t+0.075,3300,5,0.05,0.8);ping(t+0.075,2100,0.06,0.16);   // CLICK
    burst(t+0.115,1500,3,0.04,0.35);                          // latch settling
  }else{
    burst(t,1700,4,0.045,0.55);ping(t,950,0.05,0.12);         // release button
    burst(t+0.06,2200,2,0.05,0.3);                            // tongue pops out
    const n=AC.createBufferSource();n.buffer=A.nbuf;          // belt zipping back into the reel
    const f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=1.4;
    f.frequency.setValueAtTime(2800,t+0.1);f.frequency.exponentialRampToValueAtTime(900,t+0.42);
    const g=AC.createGain();g.gain.setValueAtTime(0.0001,t+0.1);g.gain.linearRampToValueAtTime(0.2,t+0.14);g.gain.exponentialRampToValueAtTime(0.001,t+0.45);
    n.connect(f);f.connect(g);g.connect(master);n.start(t+0.1,Math.random());n.stop(t+0.5);
    burst(t+0.43,650,2,0.07,0.5);                             // reel clunks home
  }
}
$('boostChk').addEventListener('change',e=>setBoost(e.target.checked));
$('manualChk').addEventListener('change',e=>setManual(e.target.checked));
$('chillChk').addEventListener('change',e=>setChill(e.target.checked));
try{if(localStorage.getItem('slowroads.manual')==='1')setManual(true,true);}catch(e){}
$('hdChk').addEventListener('change',e=>setHeads(e.target.checked));
$('kbBtn').onclick=toggleKb;
$('carBtn').onclick=toggleCar;

/* ---- car customization (saved in localStorage) ---- */
const SW=['#d8432f','#ff8a2a','#f2c230','#4cc46a','#16b5a6','#2f7bff','#7a5cff','#e24fb1','#f2f2ee','#2a2e35'];
const CDEF={body:'#d8432f',roof:'body',glowOn:false,glow:'#5ff2ff',veh:'car',pt:'gas'};
const cust=Object.assign({},CDEF);
try{const s=JSON.parse(localStorage.getItem('slowroads.car')||'null');if(s)Object.assign(cust,s);}catch(e){}
if(cust.roof!=='black')cust.roof='body';if(!VEH[cust.veh])cust.veh='car';if(cust.pt!=='ev'&&cust.pt!=='gas')cust.pt='gas';
const vehLabel=()=>VEH[cust.veh].name+' \u00b7 '+(cust.pt==='ev'?'Electric':'Gas');
let shownVeh=null,shownPt=null,dashDirty=true;
function applyVehicle(){
  if(cust.veh===shownVeh&&cust.pt===shownPt)return;
  const vehChanged=cust.veh!==shownVeh;
  shownVeh=cust.veh;shownPt=cust.pt;
  VC=VEH[shownVeh];PWB=VC[shownPt];PW=tunedPW();
  for(const k in car.models)car.models[k].group.visible=(k===shownVeh);
  const M=car.models[shownVeh];
  car.wheelsSpin=M.wheelsSpin;car.frontPivots=M.frontPivots;car.cabin=M.cabin;car.tail=M.tail;car.rev=M.rev;car.heads=M.heads;car.spots=M.spots;car.sigL=M.sigL;car.sigR=M.sigR;
  updateViewVis();
  M.gasParts.forEach(o=>o.visible=shownPt==='gas');M.evParts.forEach(o=>o.visible=shownPt==='ev');
  car.glow.scale.set(M.glow[0],M.glow[1],1);
  car.shiftT=0;car.regen=false;if(vehChanged)car.lean=0;
  car.gear=PW.isEV?0:gearForSpeed(Math.abs(car.vf));
  dashDirty=true;
}
function applyCust(save){
  car.bodyMat.color.set(cust.body);car.roofMat.color.set(cust.roof==='black'?'#111315':cust.body);
  car.glow.visible=!!cust.glowOn;car.glow.material.color.set(cust.glow);
  document.querySelectorAll('#roofSeg button').forEach(b=>b.classList.toggle('on',b.dataset.r===cust.roof));
  ['body'].forEach(k=>{
    document.querySelectorAll('#'+k+'Sw button').forEach(b=>b.classList.toggle('on',b.dataset.c.toLowerCase()===String(cust[k]).toLowerCase()));
    $(k+'Col').value=cust[k];
  });
  $('glowOn').checked=!!cust.glowOn;$('glowCol').value=cust.glow;
  document.querySelectorAll('#vtypes button').forEach(b=>b.classList.toggle('on',b.dataset.v===cust.veh));
  document.querySelectorAll('#ptSeg button').forEach(b=>b.classList.toggle('on',b.dataset.p===cust.pt));
  applyVehicle();vizApply();
  if(save){try{localStorage.setItem('slowroads.car',JSON.stringify(cust));}catch(e){}}
}
document.querySelectorAll('#roofSeg button').forEach(b=>b.onclick=()=>{cust.roof=b.dataset.r;applyCust(true);});
['body'].forEach(k=>{
  const box=$(k+'Sw');
  SW.forEach(c=>{
    const b=document.createElement('button');b.dataset.c=c;b.title=c;b.style.setProperty('--c',c);
    b.onclick=()=>{cust[k]=c;applyCust(true);};box.appendChild(b);
  });
  const inp=document.createElement('input');inp.type='color';inp.id=k+'Col';inp.title='Custom color';
  inp.addEventListener('input',e=>{cust[k]=e.target.value;applyCust(true);});
  box.appendChild(inp);
});
$('glowOn').addEventListener('change',e=>{cust.glowOn=e.target.checked;applyCust(true);});
$('glowCol').addEventListener('input',e=>{cust.glow=e.target.value;cust.glowOn=true;applyCust(true);});
document.querySelectorAll('#vtypes button').forEach(b=>b.onclick=()=>{if(cust.veh===b.dataset.v)return;cust.veh=b.dataset.v;applyCust(true);toast(vehLabel());});
document.querySelectorAll('#ptSeg button').forEach(b=>b.onclick=()=>{if(cust.pt===b.dataset.p)return;cust.pt=b.dataset.p;applyCust(true);toast(vehLabel());});
$('carReset').onclick=()=>{Object.assign(cust,CDEF,{veh:cust.veh,pt:cust.pt});applyCust(true);toast('Colors reset');};
applyCust(false);

/* Mandatory first-run setup. Graphics presets are applied directly; no benchmark runs. */
let setupComplete=false,setupRequested=false,setupRelax=false;
let showSetupWizard=()=>{};
try{setupComplete=localStorage.getItem('slowroads.setup.v1')==='1';}catch(e){}
(function initFirstRunSetup(){
  const root=document.getElementById('firstRunSetup');if(!root)return;
  let step=0;
  let qualityChoice=savedGraphicsQuality({low:1,medium:1,high:1,ultra:1});
  const worldInput=document.getElementById('setupWorldDistance');
  const worldValue=document.getElementById('setupWorldDistanceValue');
  const steps=[...root.querySelectorAll('[data-setup-step]')];
  const back=document.getElementById('setupBack'),next=document.getElementById('setupNext');
  function sync(){
    steps.forEach(el=>el.hidden=Number(el.dataset.setupStep)!==step);
    root.querySelectorAll('[data-setup-step-dot]').forEach(el=>{const n=Number(el.dataset.setupStepDot);el.classList.toggle('active',n===step);el.classList.toggle('complete',n<step);});
    const bar=root.querySelector('[data-setup-progress]');if(bar)bar.style.width=((step+1)/3*100)+'%';
    back.disabled=step===0;next.textContent=step===2?'Finish setup':'Continue';
  }
  const select=(selector,key,value)=>root.querySelectorAll(selector).forEach(el=>el.classList.toggle('selected',el.dataset[key]===value));
  root.querySelectorAll('[data-setup-vehicle]').forEach(b=>b.addEventListener('click',()=>{cust.veh=b.dataset.setupVehicle;applyCust(false);select('[data-setup-vehicle]','setupVehicle',cust.veh);}));
  root.querySelectorAll('[data-setup-power]').forEach(b=>b.addEventListener('click',()=>{cust.pt=b.dataset.setupPower;applyCust(false);select('[data-setup-power]','setupPower',cust.pt);}));
  root.querySelectorAll('[data-setup-quality]').forEach(b=>b.addEventListener('click',()=>{qualityChoice=b.dataset.setupQuality;select('[data-setup-quality]','setupQuality',qualityChoice);}));
  const color=document.getElementById('setupBodyColor');
  color?.addEventListener('input',e=>{cust.body=e.target.value;applyCust(false);});
  if(worldInput){worldInput.value=document.getElementById('worldDistance')?.value||'250';worldInput.addEventListener('input',()=>{if(worldValue)worldValue.textContent=worldInput.value;});}
  ['steer','accel','top','brake'].forEach(k=>{
    const id='setupTune'+k[0].toUpperCase()+k.slice(1),input=document.getElementById(id),value=document.getElementById(id+'Value');
    if(input){input.value=tune[k];input.addEventListener('input',()=>{tune[k]=Number(input.value);if(value)value.textContent=tune[k]+'%';});}
    if(value)value.textContent=tune[k]+'%';
  });
  showSetupWizard=()=>{root.style.removeProperty('display');root.hidden=false;root.removeAttribute('aria-hidden');select('[data-setup-vehicle]','setupVehicle',cust.veh);select('[data-setup-power]','setupPower',cust.pt);select('[data-setup-quality]','setupQuality',qualityChoice);if(color)color.value=cust.body;if(worldValue&&worldInput)worldValue.textContent=worldInput.value;sync();};
  back.addEventListener('click',()=>{if(step>0){step--;sync();}});
  next.addEventListener('click',()=>{
    if(step<2){step++;sync();return;}
    // Close the wizard immediately; settings application must not leave the modal stuck
    // if an individual setting handler fails.
    const shouldStart=setupRequested,relax=setupRelax;
    // Keep the request latched until startGame consumes it; clearing it here
    // would make startGame reopen this same wizard immediately after closing it.
    setupRequested=shouldStart;setupComplete=true;root.hidden=true;root.setAttribute('aria-hidden','true');root.style.setProperty('display','none','important');
    try{
      applyCust(true);syncTune();saveTune();
      const world=document.getElementById('worldDistance');
      if(world&&worldInput){world.value=worldInput.value;world.dispatchEvent(new Event('change',{bubbles:true}));}
      if(typeof GFX.setQuality==='function')GFX.setQuality(qualityChoice);
      try{localStorage.setItem('slowroads.setup.v1','1');}catch(e){}
    }catch(error){console.error('[SlowRoads setup] Could not apply one or more settings',error);}
    if(shouldStart)startGame(relax);
  });
  root.hidden=true;
})();
const ROAD_DEBUG_ENABLED=new URLSearchParams(location.search).get('debug')==='n';
const ROAD_DEBUG={startedAt:0,lastUpdate:0,updateCalls:0,buildAttempts:0,buildSuccesses:0,buildErrors:0,lastBuildMs:0,lastBuildIndex:null,lastError:'',lastFrame:0,lastHudUpdate:0};
let roadGenerationOverlay=null;
function roadGenerationStatus(){
  const ci=Math.floor(car.idx/N),ch=chunks.get(ci);
  let meshCount=0,vertexCount=0,roadMeshVertices=0;
  if(ch&&Array.isArray(ch.meshes))for(const m of ch.meshes){
    if(!m||!m.geometry)continue;
    const p=m.geometry.attributes&&m.geometry.attributes.position;
    if(p&&p.count){meshCount++;vertexCount+=p.count;if(m.material===roadMat)roadMeshVertices=p.count;}
  }
  return {ready:!!(ch&&ch.meshes&&ch.meshes.some(m=>m&&m.geometry&&m.geometry.attributes&&m.geometry.attributes.position&&m.geometry.attributes.position.count>=6)),chunkIndex:ci,chunkExists:!!ch,meshCount,vertexCount,roadMeshVertices,points:pts.length,chunkCount:chunks.size,roadIndex:car.idx,frames:ROAD_DEBUG.lastFrame};
}
function roadIsReady(){return roadGenerationStatus().ready;}
function slowRoadsDiagnostics(){
  const r=roadGenerationStatus();
  return {time:new Date().toISOString(),renderer:window.__SLOWROADS_RENDERER_MODE||'webgl',started,setupComplete,inputMode,quality:(()=>{try{return localStorage.getItem('slowroads.gfx')}catch(e){return null}})(),device:{userAgent:navigator.userAgent,cores:navigator.hardwareConcurrency||null,memoryGB:navigator.deviceMemory||null,viewport:[innerWidth,innerHeight],pixelRatio:devicePixelRatio},road:r,build:{calls:ROAD_DEBUG.updateCalls,attempts:ROAD_DEBUG.buildAttempts,successes:ROAD_DEBUG.buildSuccesses,errors:ROAD_DEBUG.buildErrors,lastBuildMs:ROAD_DEBUG.lastBuildMs,lastBuildIndex:ROAD_DEBUG.lastBuildIndex,lastError:ROAD_DEBUG.lastError,lastUpdateAgeMs:ROAD_DEBUG.lastUpdate?Math.round(performance.now()-ROAD_DEBUG.lastUpdate):null},world:{detailRadius:WORLD_RADIUS,terrainExtent:typeof terrainExtent==='number'?terrainExtent:null,pointsGenerated:pts.length}};
}
if(ROAD_DEBUG_ENABLED)window.getSlowRoadsDiagnostics=slowRoadsDiagnostics;
window.addEventListener('error',event=>{
  ROAD_DEBUG.lastError='Uncaught: '+String(event.message||event.error||'unknown error')+(event.filename?' @ '+event.filename.split('/').pop()+':'+event.lineno:'');
  console.error('[SlowRoads diagnostics] uncaught error',event.error||event.message);
});
window.addEventListener('unhandledrejection',event=>{
  ROAD_DEBUG.lastError='Unhandled promise rejection: '+String(event.reason&&event.reason.stack||event.reason||'unknown rejection');
  console.error('[SlowRoads diagnostics] unhandled rejection',event.reason);
});
function updateRoadGenerationOverlay(){
  if(!started)return;
  const status=roadGenerationStatus();
  if(status.ready){
    if(roadGenerationOverlay){roadGenerationOverlay.classList.add('done');const el=roadGenerationOverlay;roadGenerationOverlay=null;setTimeout(()=>el.remove(),420);}
    return;
  }
  if(!roadGenerationOverlay){
    roadGenerationOverlay=document.createElement('div');
    roadGenerationOverlay.id='roadGenerating';
    roadGenerationOverlay.setAttribute('role','status');
    roadGenerationOverlay.setAttribute('aria-live','polite');
    roadGenerationOverlay.innerHTML='<div class="roadGenerating-card"><span class="roadGenerating-spinner"></span><strong>Generating road…</strong><small>Preparing the road ahead</small><div class="road-debug"><b>Loading diagnostics</b><pre></pre><button type="button">Copy diagnostics</button></div></div>';
    const panel=roadGenerationOverlay.querySelector('.road-debug');panel.style.display=ROAD_DEBUG_ENABLED?'grid':'none';
    const copy=panel.querySelector('button');
    copy.addEventListener('click',async()=>{
      const report=JSON.stringify(slowRoadsDiagnostics(),null,2);
      try{await navigator.clipboard.writeText(report);copy.textContent='Copied';}
      catch(e){const area=document.createElement('textarea');area.value=report;document.body.appendChild(area);area.select();try{document.execCommand('copy');copy.textContent='Copied';}catch(_){copy.textContent='Select console report';}area.remove();}
    });
    document.body.appendChild(roadGenerationOverlay);
  }
  if(performance.now()-ROAD_DEBUG.lastHudUpdate>500){
    ROAD_DEBUG.lastHudUpdate=performance.now();
    const report=slowRoadsDiagnostics(),pre=roadGenerationOverlay.querySelector('.road-debug pre'),head=roadGenerationOverlay.querySelector('.road-debug b');
    head.textContent=ROAD_DEBUG.lastError?'Road build error':'Waiting for first road chunk';
    pre.textContent='Renderer: '+report.renderer+' · Mode: '+report.inputMode+'\nRoad chunk: '+status.chunkIndex+' · present: '+status.chunkExists+'\nMeshes: '+status.meshCount+' · vertices: '+status.vertexCount+'\nChunks: '+status.chunkCount+' · points: '+status.points+'\nBuilds: '+ROAD_DEBUG.buildSuccesses+'/'+ROAD_DEBUG.buildAttempts+' · errors: '+ROAD_DEBUG.buildErrors+'\nLast build: '+ROAD_DEBUG.lastBuildMs+' ms'+(ROAD_DEBUG.lastError?'\nError: '+ROAD_DEBUG.lastError:'');
  }
}
function startGame(relax){
  if(started)return;
  // Onboarding is a one-time flow persisted across page loads. Once completed,
  // Begin/Relax starts the drive immediately on every subsequent visit.
  if(!setupComplete){
    setupRequested=true;setupRelax=!!relax;showSetupWizard();return;
  }
  setupRequested=false;started=true;ROAD_DEBUG.startedAt=performance.now();
  if(touchMode&&touchPad)touchPad.style.display='grid';
  const pedals=document.getElementById('srTiltPedals');if(pedals)pedals.hidden=inputMode!=='tilt';
  fitTesla();requestAnimationFrame(fitTesla);
  $('start').classList.add('gone');
  try{updateChunks();}catch(error){ROAD_DEBUG.buildErrors++;ROAD_DEBUG.lastError=String(error&&error.stack||error);console.error('[SlowRoads initial road generation]',error);}
  updateRoadGenerationOverlay();
  enableTiltSteering();
  initAudio();
  if(relax)setAuto(true);
}
window.addEventListener('resize',()=>{
  renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
});

/* =====================================================================
   Car physics
   ===================================================================== */
/* v6.8: wrong-way / off-road warnings (Tesla beep, "R" resets, auto-reset after 10 s) */
const RW={mode:0,t:0,beep:0,offT:0,wrongT:0};
function setRoadWarn(m){
  RW.mode=m;RW.t=0;RW.beep=0;
  if(!m&&typeof stopWarnSound==='function')stopWarnSound('danger','road');
  const el=document.getElementById('roadWarn');
  if(m){document.getElementById('rwTxt').textContent=m===1?'Turn back around':'Get back on the road';}
  el.classList.toggle('show',!!m);document.getElementById('vizWarn').classList.toggle('show',!!m);
}
document.getElementById('rwKey').addEventListener('click',()=>resetCar());
function updateRoadWarn(dt,g){
  const p=pts[g.i],q=pts[g.i+1],rel=wrapPi(car.h-lerp(p.h,q.h,g.t));
  const offNow=Math.abs(g.d)>(RW.mode===2?6.8:7.2);   // v6.9: ~two car widths (3.6 m) beyond the road edge before the warning appears
  const wrongNow=Math.abs(rel)>(RW.mode===1?1.4:1.85)&&(Math.abs(car.vf)>1.5||RW.mode===1);
  RW.offT=offNow?RW.offT+dt:0;RW.wrongT=wrongNow?RW.wrongT+dt:0;
  let m=0;
  if(RW.offT>0.6||(RW.mode===2&&offNow))m=2;
  else if(RW.wrongT>0.5||(RW.mode===1&&wrongNow))m=1;
  if(m!==RW.mode)setRoadWarn(m);
  if(!m){stopWarnSound('danger','road');return;}
  RW.t=(auto&&AP.wait)?0:RW.t+dt;RW.beep-=dt;
  if(RW.mode===1){if(RW.beep<=0){playWarnSound('danger',0.25,'road');RW.beep=0.25;}}
  else{RW.beep=0;stopWarnSound('danger','road');}
  // Keep the warning active without automatically resetting the car.
}
/* v6.9: parking-sensor style proximity: nearest solid things around the car box, in the car's local frame (x = left, z = forward) */
const PX={list:[],stop:false,beepT:0,min:9};   // covers every side of the car: front, rear and both flanks
function updateProx(dt,g){
  const L=PX.list;L.length=0;
  if(VZ.tgt!==0&&!chillOn){PX.stop=false;PX.min=9;return;}
  const R=chillOn?3.4:2.6,cl=VC.cl,cw=VC.cw,c=Math.cos(car.h),s=Math.sin(car.h),cc=Math.floor(car.idx/N),lim=(cl+R+4);
  for(let ci=cc-1;ci<=cc+1;ci++){
    const ch=chunks.get(ci);if(!ch)continue;
    for(const o of ch.obs){
      const dx=o.x-car.x,dz=o.z-car.z;
      if(dx*dx+dz*dz>(lim+o.r)*(lim+o.r))continue;
      const lx=dx*c-dz*s,lz=dx*s+dz*c,px=clamp(lx,-cw,cw),pz=clamp(lz,-cl,cl),ex=lx-px,ez=lz-pz,h=Math.hypot(ex,ez),d=h-o.r;
      if(d<R&&h>1e-4)L.push({d:Math.max(d,0),px:px,pz:pz,dx:ex/h,dz:ez/h});
    }
  }
  if(railOn(g.i&~1)){
    const p=pts[g.i],q=pts[g.i+1],hr=lerp(p.h,q.h,g.t),rel=wrapPi(car.h-hr),ext=VC.cw*Math.abs(Math.cos(rel))+VC.cl*Math.abs(Math.sin(rel));
    const d=railClear(g.d,ext);
    if(d<1.6){const sd=car.railOut?-car.railOut:(g.d>0?1:-1),nx=-Math.cos(hr)*sd,nz=Math.sin(hr)*sd,lx=nx*c-nz*s,lz=nx*s+nz*c,h=Math.hypot(lx,lz)||1;
      L.push({d:Math.max(d,0),px:(lx>0?cw:-cw),pz:clamp(lz/h*cl*0.6,-cl,cl),dx:lx/h,dz:lz/h});}
  }
  L.sort((a,b)=>a.d-b.d);if(L.length>5)L.length=5;
  PX.min=L.length?L[0].d:9;
  PX.stop=PX.stop?PX.min<0.55:PX.min<0.45;
  if(PX.stop&&Math.abs(car.vf)>0.3){PX.beepT-=dt;if(PX.beepT<=0){playWarnSound('danger',0.25,'prox');PX.beepT=0.25;}}else{PX.beepT=0;stopWarnSound('danger','prox');}
}
function resetCar(){
  setRoadWarn(0);RW.offT=RW.wrongT=0;
  AP.ps=null;AP.mv=0;
  const i=nearestIdx(car.x,car.z,car.idx),p=pts[i],q=pts[i+1];
  car.x=p.x;car.z=p.z;car.h=Math.atan2(q.x-p.x,q.z-p.z);car.vx=car.vz=0;car.vf=0;car.steer=0;car.yawRate=0;car.idx=i;car.pkX=undefined;car.gearLatch=false;car.gearRamp=1;
  car.railOut=0;car.railX=car.x;car.railZ=car.z;
  car.gear=0;car.shiftT=0;car.lean=0;car.drift=car.skid=0;skLast[0]=skLast[1]=null;
  car.y=groundAt(car.x,car.z,car.idx).y;car.air=false;car.vy=0;car.pys=undefined;
}
/* v6.7 autopilot: pure pursuit on the right-lane centre line.
   - steering is computed as a path curvature and converted to a wheel angle with the car's real steering model, so the
     same gains work at 20 or 250 km/h (no weaving at speed, no lazy turn-in when slow)
   - the speed profile looks ~250 m ahead and brakes early enough to take every bend inside the grip limit */
const LANE_C=1.64,FSD_MAX=100*1.609344/3.6;   // v7.5: FSD speed ceiling, 100 mph in m/s
const AP={wait:false,ready:false,ps:null,pt:0,msg:'',sI:0.3,st:0,dec:0,thr:0,braking:false,rev:0,revD:0,stuck:0,hold:0,zero:0,wd:0,mv:0,mvD:0,mvN:0,mvStop:false,sF:1,legT:0,mst:0,Lp:0};
function apLanePt(u){            // point on the lane centre line at fractional point index u
  const i=Math.floor(u),f=u-i,p=pts[i],q=pts[i+1],h=lerp(p.h,q.h,f);
  return {x:lerp(p.x,q.x,f)-Math.cos(h)*LANE_C,z:lerp(p.z,q.z,f)+Math.sin(h)*LANE_C};
}
/* v7.4 · universal "fewest moves" turn-around planner.
   Called whenever FSD is boxed in (and again at every stop between legs). It simulates the car's own steering model
   (heading changes by -steer*ms/wheelbase per metre) with FULL LOCK, drives every leg all the way to the nearest obstacle /
   guard rail / world wall (nothing is left unused), and does an iterative-deepening search over direction + lock for each
   leg. The shortest sequence of legs that ends with the nose pointing along the road with clear road ahead wins (ties:
   least distance). Returns the first leg {dir:+1 fwd/-1 rev, st:steering lock, L:metres the leg may travel} or null. */
const AP_OM=0.04,AP_RAIL=5.05;
function apEnv(){                                                      // collision + "aligned" tests shared by the planner and the live manoeuvre
  const gg0=groundAt(car.x,car.z,car.idx),cc=Math.floor(car.idx/N),obs=[];
  for(let c=cc-1;c<=cc+1;c++){const ch=chunks.get(c);if(!ch)continue;
    for(const o of ch.obs){const dx=o.x-car.x,dz=o.z-car.z;if(dx*dx+dz*dz<3600)obs.push(o);}}
  // how far the car is inside something at this pose (<=0: clear). Mirrors the real collision code (obstacles, rails, world wall)
  const excess=(x,z,h)=>{
    const s=Math.sin(h),c=Math.cos(h);let ex=-1e9;
    for(const o of obs){const dx=o.x-x,dz=o.z-z;if(dx*dx+dz*dz>(VC.cl+o.r+1)*(VC.cl+o.r+1))continue;
      const f=dx*s+dz*c,l=-dx*c+dz*s,ef=f-clamp(f,-VC.cl,VC.cl),el=l-clamp(l,-VC.cw,VC.cw);
      ex=Math.max(ex,o.r+AP_OM-Math.hypot(ef,el));}
    const g=groundAt(x,z,gg0.i),p=pts[g.i],q=pts[g.i+1],hr=lerp(p.h,q.h,g.t),rel=wrapPi(h-hr),
      ext=VC.cw*Math.abs(Math.cos(rel))+VC.cl*Math.abs(Math.sin(rel)),w=Math.abs(g.d)+ext;
    if(railOn(g.i&~1))ex=Math.max(ex,car.railOut?AP_RAIL+0.2-(Math.abs(g.d)-ext):w-AP_RAIL);
    ex=Math.max(ex,w-(WALL_P-0.1));
    return ex;};
  const ok=(x,z,h,ex0)=>{const e=excess(x,z,h);return e<=0||e<ex0-1e-4?e:null;};   // clear, or at least backing out of an overlap
  // v7.4.3: FSD's rail emergency brake kills any approach towards a rail that is close, so a turn must NOT end pointing at one
  const towardRail=(x,z,h)=>{const g=groundAt(x,z,gg0.i);if(car.railOut||!railOn(g.i&~1))return false;
    const p=pts[g.i],q=pts[g.i+1],hr=lerp(p.h,q.h,g.t),rel=wrapPi(h-hr),ext=VC.cw*Math.abs(Math.cos(rel))+VC.cl*Math.abs(Math.sin(rel));
    return 4.8-(Math.abs(g.d)+ext)<1.6&&(g.d>0?1:-1)*Math.sin(wrapPi(hr-h))>0.03;};
  const Ke=VC.steerMax*(tune.steer/100)/(1+4*4*VC.sd)/VC.wb;       // max heading change per metre
  const aligned=(x,z,h)=>{                                             // v7.4.2: can the car drive off from here? simulate it steering back onto the road heading (not a rigid straight line)
    const hrAt=(x,z)=>{const g=groundAt(x,z,gg0.i),p=pts[g.i],q=pts[g.i+1];return lerp(p.h,q.h,g.t);};
    if(Math.abs(wrapPi(hrAt(x,z)-h))>=0.5||towardRail(x,z,h))return false;
    const e0=excess(x,z,h),lim=Math.max(e0,-0.12)+0.02;   // never closer to anything than it is now; ~12 cm spare if it currently has room
    for(let d=0;d<8;d+=0.5){
      const al=wrapPi(hrAt(x,z)-h),nh=h+clamp(al*0.2,-Ke*0.35,Ke*0.35),mh=(h+nh)/2;
      x+=Math.sin(mh)*0.5;z+=Math.cos(mh)*0.5;h=nh;
      if(excess(x,z,h)>lim)return false;}
    return Math.abs(wrapPi(hrAt(x,z)-h))<0.3;};
  const straight=(x,z,h)=>{const g=groundAt(x,z,gg0.i),p=pts[g.i],q=pts[g.i+1];
    if(Math.abs(wrapPi(lerp(p.h,q.h,g.t)-h))>=0.45||towardRail(x,z,h))return false;
    const e0=Math.max(excess(x,z,h),0),sn=Math.sin(h),cs=Math.cos(h);
    for(let d=1;d<=8;d++)if(excess(x+sn*d,z+cs*d,h)>e0+0.02)return false;
    return true;};
  return {gg0:gg0,excess:excess,ok:ok,aligned:(x,z,h)=>straight(x,z,h)||aligned(x,z,h)};
}
function apPlan(fixDir){
  const {excess,ok,aligned}=apEnv();
  const K=VC.steerMax*(tune.steer/100)/(1+4*4*VC.sd)/VC.wb;       // heading change per metre at full lock (leg speed ~3.5 m/s)
  const DS=0.25,MAXL=45;
  const leg=(x,z,h,dir,st)=>{
    let s=0,e=excess(x,z,h);
    while(s<MAXL){
      const nh=h-st*dir*K*DS,mh=(h+nh)/2,nx=x+Math.sin(mh)*dir*DS,nz=z+Math.cos(mh)*dir*DS,ne=ok(nx,nz,nh,e);
      if(ne===null)break;
      x=nx;z=nz;h=nh;e=ne;s+=DS;
      if(aligned(x,z,h))return {x:x,z:z,h:h,L:s,done:true};
    }
    return {x:x,z:z,h:h,L:s,done:false};};
  let best=null,curLim=0;
  const rec=(x,z,h,dir,left,dist,first)=>{
    for(const st of [1,-1]){
      const r=leg(x,z,h,dir,st);if(r.L<0.5)continue;
      const f=first||{dir:dir,st:st,L:r.L,x:r.x,z:r.z,h:r.h},dd=dist+r.L;
      if(r.done){if(!best||dd<best.dist)best={dir:f.dir,st:f.st,L:f.L,dist:dd,x:f.x,z:f.z,h:f.h,legs:curLim};}
      else if(left>1)rec(r.x,r.z,r.h,-dir,left-1,dd,f);
    }};
  for(let lim=1;lim<=6&&!best;lim++){curLim=lim;
    for(const d of (fixDir?[fixDir]:[1,-1]))rec(car.x,car.z,car.h,d,lim,0,null);
  }
  return best;
}
function autopilot(dt){
  const v=Math.max(car.vf,0);
  ensurePoints(car.idx+80);
  const gg=groundAt(car.x,car.z,car.idx),xte=gg.d-LANE_C;
  // v7.11: stuck = no 6 m of new road covered in 10 s, or a turn-around that keeps shuffling back and forth
  const prog=(gg.i+gg.t)*STEP;
  if(AP.ps===null||prog>AP.ps+6||prog<AP.ps-30){AP.ps=prog;AP.pt=0;}else AP.pt+=dt;
  if(AP.pt>10||(AP.mv&&AP.mvN>=7)){
    apClear();AP.wait=true;AP.msg='Waiting for you';
    $('stuckWarn').classList.add('show');apWaitUpdate(gg);playWarnSound('danger',0.25,'stuck');
    return {thr:car.vf<-0.3?1:0,brk:car.vf>0.3?1:0,st:0};
  }
  // --- steering: pure pursuit towards the lane centre, a little ahead
  const Ld=clamp(4.5+0.55*v,5.5,32),T=apLanePt(gg.i+gg.t+Ld/STEP);
  const dx=T.x-car.x,dz=T.z-car.z,dist=Math.max(Math.hypot(dx,dz),1);
  const alpha=clamp(wrapPi(Math.atan2(dx,dz)-car.h),-1.3,1.3);
  const kappa=2*Math.sin(alpha)/dist;                                  // curvature (+ = heading increases)
  const ms=VC.steerMax*(tune.steer/100)/(1+car.vf*car.vf*VC.sd);        // same formula the car uses
  let cmd=-Math.atan(kappa*VC.wb)/ms;
  cmd=clamp(cmd,-1,1);
  AP.st+=(cmd-AP.st)*(1-Math.exp(-dt*12));                              // soften tiny jitters
  AP.msg=AP.braking?'Slowing for curve':(Math.abs(gg.d)>3.4?'Returning to road':(Math.abs(xte)>1.2?'Returning to lane':''));   // status text only (display)
  // --- speed (v6.8): look ahead, brake only as hard as the next bend really needs, ease in and out
  const aBrkMax=VC.brake*(tune.brake/100)*(1-0.3*wetFactor()),aLat=1.0*VC.lat*(car.gripMul||1);   // v7.1: keep a wider grip margin in bends
  let cap=maxOn?maxKmh/3.6:FSD_MAX;
  if(cruiseOn)cap=Math.min(cap,cruiseSet/3.6);
  cap=Math.min(cap,FSD_MAX);                                           // v7.5: whatever is set, FSD never goes above 100 mph
  if(Math.abs(xte)>1.2)cap=Math.min(cap,Math.max(8,v-1.5*(Math.abs(xte)-1.2)));   // drifting off the lane: slow down, never speed up
  if(stormAmt>0.05)cap=Math.min(cap,22);                              // standing water: stay under the hydroplaning speed              // far from the lane: just don't accelerate
  let need=0;                                                          // deceleration (m/s^2) needed to be at a safe speed at every point ahead
  for(let m=0;m<75;m++){
    const k=pts[car.idx+m].k,kl=Math.abs(k/(1+LANE_C*k)),dist=Math.max(m*STEP-6,0)+6;
    let vk=Math.sqrt(aLat/(kl+1e-4));
    if(m>0){const cv=(pts[car.idx+m+1].y-2*pts[car.idx+m].y+pts[car.idx+m-1].y)/(STEP*STEP);   // crests: stay under take-off speed
      if(cv<-0.0015)vk=Math.min(vk,Math.sqrt(0.5*GRAV/-cv));}
    if(v>vk)need=Math.max(need,(v*v-vk*vk)/(2*dist));
  }
  if(!AP.braking&&need>1.4)AP.braking=true;                            // hysteresis: no on/off chatter
  else if(AP.braking&&need<0.3)AP.braking=false;
  let dReq=AP.braking?Math.max(need*1.1,0.5):0;
  dReq=Math.max(dReq,clamp((v-cap-0.8)*0.6,0,2.6));                    // above the max speed: ease off
  dReq=Math.min(dReq,0.7*aBrkMax);
  const dd=dReq-AP.dec;                                                // jerk-limited brake ramp
  AP.dec+=dd>0?Math.min(dd,2.6*dt):Math.max(dd,-4*dt);
  let thr=0,brk=AP.dec>0.05?clamp(AP.dec/aBrkMax,0,1):0;
  {   // v7.5: one PI speed controller for FSD, so a stable drive settles on the speed the user set (it no longer creeps up on it and stalls a few km/h short)
    const e=cap-v,hold=AP.braking||need>0.5||AP.dec>0.3;
    let tgt=0;
    if(!hold&&e>-0.35){
      tgt=clamp(0.7*e+AP.sI,0,1);
      if(tgt>0&&tgt<1)AP.sI=clamp(AP.sI+e*0.3*dt,-0.2,0.85);
    }else if(hold)AP.sI=Math.min(AP.sI,0.4);
    AP.thr=tgt>AP.thr?Math.min(tgt,AP.thr+1.6*dt):tgt;thr=AP.thr;
  }
  // --- v7.1 FSD: emergency braking for anything in the path, and reversing out when blocked
  {
    const fx=Math.sin(car.h),fz=Math.cos(car.h),rx=-Math.cos(car.h),rz=Math.sin(car.h),cc=Math.floor(car.idx/N);
    let clr=1e9,clrB=1e9,bias=0;
    const stopD=v*v/(2*0.8*aBrkMax)+3.5;
    for(let c=cc-1;c<=cc+1;c++){const ch=chunks.get(c);if(!ch)continue;
      for(const o of ch.obs){const ox=o.x-car.x,oz=o.z-car.z,f=ox*fx+oz*fz,l=ox*rx+oz*rz;
        if(f<0&&f>-30&&Math.abs(l)<VC.cw+o.r+0.8)clrB=Math.min(clrB,-f-VC.cl-o.r);   // obstacle behind (for reversing)
        if(f<-VC.cl||f>90)continue;
        const gap=Math.abs(l)-VC.cw-o.r;
        if(f>0&&gap<0.8)clr=Math.min(clr,f-VC.cl-o.r);
        if(gap<2.0&&f<stopD+14){const m=clamp((2.0-gap)/2.0,0,1)*(1-clamp(f/(stopD+14),0,1)*0.5);if(m*Math.sign(l||1)*-1>Math.abs(bias)*Math.sign(bias||1)||!bias)bias=-Math.sign(l||1)*m*0.9;}}}
    let railBlk=false,rgap=1e9,rvo=0;   // side guard rails (both directions of travel)
    if(!car.railOut&&railOn(gg.i&~1)){
      const p0=pts[gg.i],q0=pts[gg.i+1],hr=lerp(p0.h,q0.h,gg.t),rel=wrapPi(car.h-hr),ext=VC.cw*Math.abs(Math.cos(rel))+VC.cl*Math.abs(Math.sin(rel)),side=gg.d>0?1:-1;
      rgap=4.8-(Math.abs(gg.d)+ext);rvo=car.vx*(-Math.cos(hr)*side)+car.vz*Math.sin(hr)*side;
    }
    AP.bias=bias;
    // real-world multi-point turn: when boxed in, alternate short reverse / forward legs on opposite steering locks,
    // each leg stopping before the nearest obstacle or rail, until the nose points along the road again
    const edgeGap=dd=>{const q=groundAt(car.x+fx*dd,car.z+fz*dd,car.idx);if(car.railOut||!railOn(q.i&~1))return 1e9;
      const p0=pts[q.i],q0=pts[q.i+1],hr=lerp(p0.h,q0.h,q.t),rel=wrapPi(car.h-hr),fe=r=>VC.cw*Math.abs(Math.cos(r))+VC.cl*Math.abs(Math.sin(r)),ext=Math.max(fe(rel),fe(rel-0.2),fe(rel+0.2));   // allow for the body swinging while it turns
      return 4.95-(Math.abs(q.d)+ext);};
    const so=t=>{AP.mst+=clamp(t-AP.mst,-5*dt,5*dt);return AP.mst;};   // v7.2: steering slews instead of snapping lock to lock (removes the flicker)
    // v7.2.1: while turning around the whole road width is usable (either lane); success = pointing along the road, not at the lane centre
    const hrA=lerp(pts[gg.i].h,pts[gg.i+1].h,gg.t),alRoad=()=>wrapPi(hrA-car.h);
    if(AP.mv){
      AP.legT+=dt;AP.msg='Turning around';
      const al=alRoad(),gF=Math.min(clr,edgeGap(1.2)),gR=Math.min(clrB,edgeGap(-1.2));
      const sp=Math.abs(car.vf);
      if(AP.Lp>0?apEnv().aligned(car.x,car.z,car.h):(Math.abs(al)<0.6&&clr>8&&edgeGap(6)>0.8&&edgeGap(12)>0.5&&(sp<9||AP.mv>0)||(AP.mv>0&&Math.abs(al)<1.0&&gF>4&&clr>6&&edgeGap(4)>0.6))||AP.mvN>30){AP.mv=0;AP.hold=1.0;AP.mvN=0;AP.mvStop=false;}
      else{
        const aStop=Math.max(3,0.85*aBrkMax),gap=AP.mv>0?gF:gR,stopAt=(AP.zero>=2?0.02:0.1)+sp*sp/12;
        // v7.4: with a plan, the leg runs until the planned free distance is used up (no 8 m cap, no early stop); without one, the old rules
        if(!AP.mvStop&&(AP.Lp>0?(AP.Lp-AP.mvD<=sp*sp/(2*aStop)+0.03):((gap<stopAt&&(AP.mvD>0.25||AP.legT>0.7))||AP.mvD>8))){AP.mvStop=true;}
        if(AP.mvStop){
          if(sp<0.45){AP.zero=AP.mvD<0.4?(AP.zero||0)+1:0;AP.mvStop=false;AP.mv=-AP.mv;AP.mvD=0;AP.legT=0;AP.mvN++;
            if(Math.abs(al)>0.15)AP.sF=-Math.sign(al);else if(AP.zero>=2)AP.sF=-AP.sF;   // re-aim every leg; flip the lock if two legs went nowhere   // switch direction (and steering lock) only at a standstill
            // v7.4: re-plan from where the car really stopped: full lock, and the leg may use every last centimetre of free space
            AP.Lp=0;if(AP.zero<2){const pl=apPlan(AP.mv);if(pl){AP.sF=pl.dir*pl.st;AP.Lp=pl.L;}}}
          return {thr:car.vf<-0.3?1:0,brk:car.vf>0.3?1:0,st:so(AP.mv>0?AP.sF:-AP.sF)};
        }
        AP.mvD+=sp*dt;
        let t=0,b=0;
        if(AP.Lp>0){   // planned leg: wait for the wheel to reach full lock, ~4.5 m/s so the turning circle matches the plan, ease off into the stop
          const tg=Math.min(3.2,Math.sqrt(1.6*aStop*Math.max(AP.Lp-AP.mvD,0))+0.4);
          if(sp<0.8&&Math.abs(car.steer-(AP.mv>0?AP.sF:-AP.sF))>0.1){t=0;b=0;}
          else if(AP.mv>0){t=car.vf<tg?0.9:0;b=car.vf>tg+0.4?1:0;}
          else{b=-car.vf<tg?1:0;t=-car.vf>tg+0.4?1:0;}
        }else if(AP.mv>0){t=car.vf<7?0.9:0;}else{b=car.vf>-6.5?1:0;}
        // forward leg already pointing roughly along the road: hand the steering to pure pursuit so it drives out smoothly instead of holding full lock
        if(AP.mv>0&&Math.abs(al)<0.5&&gF>3)return {thr:t,brk:b,st:so(clamp(AP.st,-1,1))};
        return {thr:t,brk:b,st:so(AP.mv>0?AP.sF:-AP.sF)};
      }
    }
    if(car.vf<-0.4){return {thr:1,brk:0,st:0};}                         // still rolling backwards: brake to a stop
    AP.hold=Math.max(0,(AP.hold||0)-dt);
    // v7.4.1: pointing against the road (or away from the lane) = turn around NOW: brake to a stop, then the planner takes over.
    // (before, it only reacted once something blocked it, so off the road it just drove on, facing the wrong way)
    const wrongWay=Math.abs(alRoad())>1.9||Math.abs(wrapPi(Math.atan2(T.x-car.x,T.z-car.z)-car.h))>2.0;
    if(wrongWay&&!AP.hold&&v>=0.8){thr=0;brk=1;AP.thr=0;AP.dec=Math.max(AP.dec,aBrkMax*0.8);}
    if(clr<stopD&&v>0.5&&!(clr>stopD*0.9&&brk>0.9)){const k=clamp((stopD-clr)/Math.max(stopD*0.6,1),0.35,1);
      thr=0;brk=Math.max(brk,k);AP.thr=0;AP.dec=Math.max(AP.dec,aBrkMax*k*0.6);AP.msg='Slowing for obstacle';}
    if(!car.railOut&&railOn(gg.i&~1)){
      if(rvo>0.3&&rgap/rvo<0.9&&rgap<3){thr=0;brk=1;AP.thr=0;AP.dec=Math.max(AP.dec,aBrkMax*0.8);}
      railBlk=rgap<0.45&&v<2.5;
    }
    const blocked=(clr<2.2)||railBlk||(Math.abs(xte)>6.5&&v<1);
    AP.stuck=(v<2.5&&blocked&&!AP.hold)?(AP.stuck||0)+dt:0;
    // watchdog: if it should be moving but has gone nowhere for 1.5 s, run the turn manoeuvre whatever the reason
    AP.wd=(v<0.6&&cap>3&&!AP.hold)?(AP.wd||0)+dt:0;if(AP.wd>1.5){AP.stuck=1;AP.wd=0;}
    if(AP.stuck>0.12||(v<0.8&&!AP.hold&&wrongWay)){
      const al0=wrapPi(Math.atan2(T.x-car.x,T.z-car.z)-car.h);
      AP.sF=Math.abs(al0)>0.15?-Math.sign(al0):(bias?Math.sign(bias):-Math.sign(gg.d||1));
      AP.mv=-1;
      // v7.2: plenty of room ahead: drive out forwards (across to the other lane if that is where the room is) instead of reversing first
      const aR0=alRoad();
      if(Math.abs(aR0)>0.15)AP.sF=-Math.sign(aR0);
      if(Math.abs(aR0)<1.7&&clr>7&&edgeGap(4)>1.5&&edgeGap(8)>0.6&&!railBlk){AP.mv=1;AP.sF=-Math.sign(aR0||-AP.sF);}
      // v7.4: universal strategy: plan the fewest-move turn-around over the whole free space (overrides the heuristic first leg above when a plan exists)
      AP.Lp=0;{const pl=apPlan(0);if(pl){AP.mv=pl.dir;AP.sF=pl.dir*pl.st;AP.Lp=pl.L;}}
      AP.mst=AP.st;AP.legT=0;AP.mvD=0;AP.mvN=0;AP.zero=0;AP.mvStop=false;AP.stuck=0;AP.dec=0;AP.thr=0;}
  }
  return {thr:thr,brk:brk,st:clamp(AP.st+(AP.bias||0),-1,1)};
}
/* gas: gear from speed (with hysteresis) and a torque curve that favours low gears */
function gearForSpeed(v){const gm=PW.gears;let g=0;while(g<gm.length-1&&v>gm[g])g++;return g;}
function gasRpm(v){const gm=PW.gears,g=car.gear,lo=g?gm[g-1]:0;return clamp((v-lo)/(gm[g]-lo),0,1);}
function gasTorque(v){const n=PW.gears.length;return (1.1-0.1*(n>1?car.gear/(n-1):0))*(0.92+0.16*gasRpm(v));}
function spawnDebris(o,spd){
  const grp=new THREE.Group(),m=new THREE.Mesh(POSTGEO[o.side],decorMat);m.position.y=-0.5;grp.add(m);
  grp.position.set(o.x,o.y+0.5,o.z);grp.rotation.y=o.h;scene.add(grp);
  const s=Math.max(spd,2);
  debris.push({g:grp,t:0,vx:car.vx*0.9+(Math.random()-.5)*2,vy:2+s*0.25+Math.random()*2,vz:car.vz*0.9+(Math.random()-.5)*2,
    wx:(Math.random()-.5)*14,wy:(Math.random()-.5)*8,wz:(Math.random()-.5)*14});
  if(debris.length>60){const d=debris.shift();scene.remove(d.g);}
}
function updateDebris(dt){
  for(let i=debris.length-1;i>=0;i--){
    const d=debris[i];d.t+=dt;
    if(d.t>6){scene.remove(d.g);debris.splice(i,1);continue;}
    d.vy-=18*dt;const p=d.g.position;p.x+=d.vx*dt;p.y+=d.vy*dt;p.z+=d.vz*dt;
    d.g.rotation.x+=d.wx*dt;d.g.rotation.y+=d.wy*dt;d.g.rotation.z+=d.wz*dt;
    const gy=groundAt(p.x,p.z,car.idx).y+0.12;
    if(p.y<gy){p.y=gy;if(d.vy<0)d.vy*=-0.25;d.vx*=0.6;d.vz*=0.6;d.wx*=0.6;d.wy*=0.6;d.wz*=0.6;}
  }
}
/* ===== v7.6 drifting: skid marks + tyre smoke ===== */
const SKIDW={car:[-0.95,0.95],truck:[-1.02,1.02],moto:[0]},SKZ={car:-1.3,truck:-2.4,moto:-0.78},SKHW={car:0.14,truck:0.2,moto:0.07};
const SKQ=1800,skPos=new Float32Array(SKQ*18),skGeo=new THREE.BufferGeometry();
skGeo.setAttribute('position',new THREE.BufferAttribute(skPos,3));
const skMesh=new THREE.Mesh(skGeo,new THREE.MeshBasicMaterial({color:0x0b0b0d,transparent:true,opacity:0.5,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-8,polygonOffsetUnits:-8}));
skMesh.frustumCulled=false;skMesh.renderOrder=1;scene.add(skMesh);
let skI=0,skWas=false;const skLast=[null,null];
/* v8.1: FSD / cruise lane lines drawn on the real road */
const FP_NP=40,FP_BACK=8;
const fpPos=new Float32Array(3*FP_NP*2*3),fpCol=new Float32Array(3*FP_NP*2*4),fpIdx=[];
for(let st=0;st<3;st++)for(let j=0;j<FP_NP-1;j++){const a=(st*FP_NP+j)*2;fpIdx.push(a,a+1,a+3,a,a+3,a+2);}
const fpGeo=new THREE.BufferGeometry();
fpGeo.setAttribute('position',new THREE.BufferAttribute(fpPos,3));
fpGeo.setAttribute('color',new THREE.BufferAttribute(fpCol,4));
fpGeo.setIndex(fpIdx);
const fpMesh=new THREE.Mesh(fpGeo,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-10,polygonOffsetUnits:-10}));
fpMesh.frustumCulled=false;fpMesh.renderOrder=2;fpMesh.visible=false;scene.add(fpMesh);
let fpSide=1;
function updateFsdPath(){
  const on=auto||cruiseOn;fpMesh.visible=on;if(!on)return;
  const g=groundAt(car.x,car.z,car.idx);
  if(Math.abs(g.d)>0.35)fpSide=g.d>=0?1:-1;
  const lc=1.63*fpSide,fr=g.i+g.t,i0=Math.max(0,g.i-FP_BACK);
  const bands=[[lc-1.4,lc-1.12,1],[lc+1.12,lc+1.4,1],[lc-1.12,lc+1.12,0.2]];
  const cr=auto?0.30:0.72,cg=auto?0.50:0.73,cb=auto?1.0:0.78;
  for(let st=0;st<3;st++){
    const b=bands[st],am=(st===2&&!auto)?0:b[2];
    for(let j=0;j<FP_NP;j++){
      const p=pts[Math.min(pts.length-1,i0+j)],rx=-Math.cos(p.h),rz=Math.sin(p.h),d=(i0+j-fr)*STEP;
      const al=(d<0?Math.pow(Math.max(0,1+d/30),1.3):Math.min(1,Math.max(0,(110-d)/30)))*am;
      for(let k=0;k<2;k++){
        const o=b[k],v=(st*FP_NP+j)*2+k;
        fpPos[v*3]=p.x+rx*o;fpPos[v*3+1]=p.y+0.06;fpPos[v*3+2]=p.z+rz*o;
        fpCol[v*4]=cr;fpCol[v*4+1]=cg;fpCol[v*4+2]=cb;fpCol[v*4+3]=al;
      }
    }
  }
  fpGeo.attributes.position.needsUpdate=true;fpGeo.attributes.color.needsUpdate=true;
}
/* v8.2: parking-sensor arcs drawn on the real road around the car (same arcs as the bird's-eye view) */
const PXG=[],pgRing=new THREE.RingGeometry(0.86,1,24,1,-0.62,1.24);
const pgTex=(function(){const cv=document.createElement('canvas');cv.width=cv.height=64;const x=cv.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.35,'rgba(255,255,255,.55)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(cv);})();
const pgMat=o=>new THREE.MeshBasicMaterial(Object.assign({transparent:true,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-12,polygonOffsetUnits:-12},o));
for(let i=0;i<5;i++){
  const grp=new THREE.Group();grp.visible=false;scene.add(grp);const arcs=[];
  for(let k=0;k<3;k++){const m=new THREE.Mesh(pgRing,pgMat({color:0xffffff}));m.rotation.x=-Math.PI/2;m.renderOrder=3;m.frustumCulled=false;grp.add(m);arcs.push(m);}
  const gl=new THREE.Mesh(new THREE.PlaneGeometry(1,1),pgMat({map:pgTex}));gl.rotation.x=-Math.PI/2;gl.renderOrder=3;gl.frustumCulled=false;gl.visible=false;scene.add(gl);
  PXG.push({g:grp,arcs:arcs,gl:gl});
}
function pgColor(d){return d>1.8?0xe9ebf0:d>1.1?0xffd84a:d>0.65?0xff9a1c:d>0.4?0xff5a14:0xff2020;}
const stopG=document.getElementById('stopTxtG'),pgV=new THREE.Vector3();
function updateProxGame(){
  const L=PX.list,on=L.length>0&&scrMode==='drive',c=Math.cos(car.h),sn=Math.sin(car.h);
  let stopShown=false;
  for(let i=0;i<PXG.length;i++){
    const V=PXG[i],h=on?L[i]:null;
    if(!h){V.g.visible=false;V.gl.visible=false;continue;}
    const wx=car.x+h.px*c+h.pz*sn,wz=car.z-h.px*sn+h.pz*c,gy=groundAt(wx,wz,car.idx).y+0.14,dxw=h.dx*c+h.dz*sn,dzw=-h.dx*sn+h.dz*c;
    V.g.visible=true;V.g.position.set(wx,gy,wz);V.g.rotation.y=car.h-Math.atan2(h.dz,h.dx);
    const col=pgColor(h.d);
    for(let k=0;k<3;k++){
      const lit=h.d<(k===2?2.5:k===1?1.6:0.85),m=V.arcs[k];
      m.visible=lit;m.scale.setScalar((0.5+0.4*k)*1.25);m.material.color.setHex(col);m.material.opacity=h.d>1.8?0.7:0.95;
    }
    const go=clamp((1.3-h.d)/0.9,0,1);
    V.gl.visible=go>0.02;
    if(V.gl.visible){V.gl.position.set(wx+dxw*0.35,gy+0.02,wz+dzw*0.35);V.gl.scale.setScalar(1.4+go*1.6);V.gl.material.color.setHex(h.d<0.4?0xff2a18:0xff8a18);V.gl.material.opacity=0.85*go;}
    if(i===0&&PX.stop){pgV.set(wx+dxw*0.35,gy+0.9,wz+dzw*0.35).project(camera);
      if(pgV.z<1){stopG.style.left=((pgV.x*0.5+0.5)*innerWidth).toFixed(1)+'px';stopG.style.top=((1-(pgV.y*0.5+0.5))*innerHeight-34).toFixed(1)+'px';stopShown=true;}}
  }
  stopG.classList.toggle('show',stopShown);
}
function skidClear(){skPos.fill(0);skGeo.attributes.position.needsUpdate=true;skI=0;skLast[0]=skLast[1]=null;}
const SMN=70,smoke=[];
const smTex=(function(){const cv=document.createElement('canvas');cv.width=cv.height=64;const x=cv.getContext('2d'),g=x.createRadialGradient(32,32,2,32,32,31);
  g.addColorStop(0,'rgba(255,255,255,.9)');g.addColorStop(.5,'rgba(255,255,255,.4)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(cv);})();
for(let i=0;i<SMN;i++){const m=new THREE.SpriteMaterial({map:smTex,transparent:true,depthWrite:false,opacity:0,color:0xffffff}),sp=new THREE.Sprite(m);sp.visible=false;scene.add(sp);
  smoke.push({sp:sp,life:0,max:1,vx:0,vy:0,vz:0,s0:1});}
let smAcc=0;
function updateDrift(dt){
  const on=car.skid>0.3&&!car.off&&!car.air,wx=SKIDW[shownVeh],zz=SKZ[shownVeh],hw=SKHW[shownVeh],s=Math.sin(car.h),c=Math.cos(car.h);
  let dirty=false;
  for(let k=0;k<wx.length;k++){
    if(!on){skLast[k]=null;continue;}
    const px=car.x+wx[k]*c+zz*s,pz=car.z-wx[k]*s+zz*c,L=skLast[k];
    if(!L){skLast[k]={x:px,z:pz,y:groundAt(px,pz,car.idx).y+0.045,nx:0,nz:0,has:false};continue;}
    const dx=px-L.x,dz=pz-L.z,d=Math.hypot(dx,dz);
    if(d<0.22)continue;
    if(d>3){skLast[k]=null;continue;}
    const y=groundAt(px,pz,car.idx).y+0.045,nx=-dz/d*hw,nz=dx/d*hw;
    if(!L.has){L.nx=nx;L.nz=nz;L.has=true;}
    const o=(skI%SKQ)*18,P=[L.x+L.nx,L.y,L.z+L.nz,L.x-L.nx,L.y,L.z-L.nz,px-nx,y,pz-nz,L.x+L.nx,L.y,L.z+L.nz,px-nx,y,pz-nz,px+nx,y,pz+nz];
    for(let i=0;i<18;i++)skPos[o+i]=P[i];
    skI++;L.x=px;L.z=pz;L.y=y;L.nx=nx;L.nz=nz;dirty=true;
  }
  if(dirty)skGeo.attributes.position.needsUpdate=true;
  const sk=car.skid>0.3;
  if(sk&&!skWas)playSkidChirp();
  skWas=sk;
  // smoke
  smAcc+=sk&&!car.air?dt*34*car.skid:0;
  while(smAcc>=1){
    smAcc-=1;
    let p=null;for(let i=0;i<SMN;i++)if(smoke[i].life<=0){p=smoke[i];break;}
    if(!p)break;
    const k=Math.floor(Math.random()*wx.length),px=car.x+wx[k]*c+zz*s,pz=car.z-wx[k]*s+zz*c;
    p.max=p.life=0.9+Math.random()*0.8;p.s0=0.5+Math.random()*0.4;
    p.vx=car.vx*0.2+(Math.random()-0.5)*0.9;p.vy=0.5+Math.random()*0.5;p.vz=car.vz*0.2+(Math.random()-0.5)*0.9;
    p.sp.position.set(px,car.y+0.25,pz);p.sp.visible=true;
  }
  const lum=0.3+0.7*clamp(dirLight.intensity/1.0,0,1),dr=Math.exp(-1.1*dt);
  for(let i=0;i<SMN;i++){
    const p=smoke[i];if(p.life<=0)continue;
    p.life-=dt;if(p.life<=0){p.sp.visible=false;p.sp.material.opacity=0;continue;}
    const t=1-p.life/p.max,q=p.sp.position;
    q.x+=p.vx*dt;q.y+=p.vy*dt;q.z+=p.vz*dt;p.vx*=dr;p.vz*=dr;p.vy*=dr;
    p.sp.scale.setScalar(p.s0+t*2.2);
    p.sp.material.opacity=0.28*Math.pow(1-t,1.5)*Math.min(1,t*8);
    p.sp.material.color.setScalar(lum);
  }
}
function playSkidChirp(){
  if(!AC||!master||!A.nbuf)return;
  const t=AC.currentTime,n=AC.createBufferSource();n.buffer=A.nbuf;
  const f=AC.createBiquadFilter();f.type='bandpass';f.Q.value=6;f.frequency.setValueAtTime(2600,t);f.frequency.exponentialRampToValueAtTime(1500,t+0.25);
  const g=AC.createGain();g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime(0.35,t+0.015);g.gain.exponentialRampToValueAtTime(0.001,t+0.3);
  n.connect(f);f.connect(g);g.connect(master);n.start(t,Math.random());n.stop(t+0.35);
}
function edgeWall(g,dt){ // v3.2: solid wall at the world edge
  const p=pts[g.i],q=pts[g.i+1],hr=lerp(p.h,q.h,g.t),rel=wrapPi(car.h-hr);
  const ext=VC.cw*Math.abs(Math.cos(rel))+VC.cl*Math.abs(Math.sin(rel)),over=Math.abs(g.d)+ext-WALL_P;
  if(over<=0)return;
  const side=g.d>0?1:-1,nx=-Math.cos(hr)*side,nz=Math.sin(hr)*side;
  car.x-=nx*over;car.z-=nz*over;
  const vo=car.vx*nx+car.vz*nz;
  if(vo>0){
    car.vx-=nx*vo*1.2;car.vz-=nz*vo*1.2;
    const sc=Math.exp(-1.2*dt);car.vx*=sc;car.vz*=sc;
    car.h-=rel*Math.min(1,dt*2.5);
    car.vf=car.vx*Math.sin(car.h)+car.vz*Math.cos(car.h);
    if(vo>2.5)playSfx('rail',vo/14);
  }
}
const RAIL_D=5.2,RAIL_HALF=0.06;
/* car.railOut: 0 = the car is between the rails, +1 / -1 = outside the rail on that side of the road. It may only
   change where there is no rail, so the car is never moved across one (and cannot tunnel through at speed). */
function trackRailSide(g){
  const jumped=car.railX===undefined||Math.hypot(car.x-car.railX,car.z-car.railZ)>8;   // respawned or teleported
  if(jumped||!railOn(g.i&~1))car.railOut=Math.abs(g.d)>RAIL_D?Math.sign(g.d):0;
  car.railX=car.x;car.railZ=car.z;
}
// free space between the car's side (half-width ext, centre at lateral offset d) and the rail; negative = overlapping
function railClear(d,ext){return car.railOut?car.railOut*d-RAIL_D-RAIL_HALF-ext:RAIL_D-RAIL_HALF-Math.abs(d)-ext;}
function checkCollisions(g,dt){
  // The world is open-ended; there are no invisible side barriers.
  const spd0=Math.abs(car.vf),cc=Math.floor(car.idx/N);
  const fx=Math.sin(car.h),fz=Math.cos(car.h),rx=-Math.cos(car.h),rz=Math.sin(car.h);
  // 1) border posts (where there is no rail): knocked over
  if(spd0>0.5){
    let hits=0;
    for(let c=cc-1;c<=cc+1;c++){
      const ch=chunks.get(c);if(!ch)continue;
      for(const set of ch.posts){
        for(const o of set.items){
          if(!o.alive||o.rail)continue;
          const dx=o.x-car.x,dz=o.z-car.z,f=dx*fx+dz*fz,l=dx*rx+dz*rz;
          if(Math.abs(f)<VC.cl+0.1&&Math.abs(l)<VC.cw+0.1){
            o.alive=false;knocked.add(o.key);
            dummyO.position.set(o.x,o.y,o.z);dummyO.scale.set(0,0,0);dummyO.updateMatrix();
            set.im.setMatrixAt(o.k,dummyO.matrix);set.im.instanceMatrix.needsUpdate=true;
            spawnDebris(o,spd0);hits++;
          }
        }
      }
    }
    if(hits){const s=1-Math.min(0.03*hits,0.08);car.vx*=s;car.vz*=s;car.vf*=s;playSfx('post',spd0/25+0.2);}
  }
  // 2) static objects (trees, rocks, cacti): solid, the car stops
  for(let c=cc-1;c<=cc+1;c++){
    const ch=chunks.get(c);if(!ch)continue;
    for(const o of ch.obs){
      const dx=o.x-car.x,dz=o.z-car.z;
      if(dx*dx+dz*dz>(VC.cl+o.r+1)*(VC.cl+o.r+1))continue;
      const f=dx*fx+dz*fz,l=dx*rx+dz*rz;
      const ex=f-clamp(f,-VC.cl,VC.cl),el=l-clamp(l,-VC.cw,VC.cw),dist=Math.hypot(ex,el);
      if(dist<o.r){
        let nf=1,nl=0;if(dist>1e-4){nf=ex/dist;nl=el/dist;}
        const nx=nf*fx+nl*rx,nz=nf*fz+nl*rz,push=o.r-dist;
        car.x-=nx*push;car.z-=nz*push;
        const vin=car.vx*nx+car.vz*nz;
        if(vin>0){
          if(vin>2){car.vx=car.vz=0;car.vf=0;car.yawRate=0;car.steer*=0.3;playSfx('crash',vin/20+0.3);}
          else{car.vx-=nx*vin;car.vz-=nz*vin;car.vf=car.vx*fx+car.vz*fz;}
        }
      }
    }
  }
  // 3) guard rails: a thin solid wall at RAIL_D, from whichever side the car is on
  trackRailSide(g);
  if(railOn(g.i&~1)){
    const p=pts[g.i],q=pts[g.i+1],hr=lerp(p.h,q.h,g.t);
    const rel=wrapPi(car.h-hr),ext=VC.cw*Math.abs(Math.cos(rel))+VC.cl*Math.abs(Math.sin(rel));
    const over=-railClear(g.d,ext);
    if(over>0){
      const side=car.railOut?-car.railOut:(g.d>0?1:-1),nx=-Math.cos(hr)*side,nz=Math.sin(hr)*side;   // towards the rail
      car.x-=nx*over;car.z-=nz*over;
      const vo=car.vx*nx+car.vz*nz;
      if(vo>0){
        if(vo>2&&vo>Math.hypot(car.vx,car.vz)*0.55){   // square-on hit: stops dead, like a rock
          car.vx=car.vz=0;car.vf=0;car.yawRate=0;car.steer*=0.3;playSfx('crash',vo/20+0.3);
        }else{   // glancing: slide along it
          car.vx-=nx*vo*1.2;car.vz-=nz*vo*1.2;
          const sc=Math.exp(-1.2*dt);car.vx*=sc;car.vz*=sc;
          car.h-=rel*Math.min(1,dt*2.5);
          car.vf=car.vx*Math.sin(car.h)+car.vz*Math.cos(car.h);
          if(vo>2.5)playSfx('rail',vo/14);
        }
      }
    }
  }
}
function updateCar(dt){
  ensurePoints(car.idx+95);
  boostK+=clamp((boostOn?1:0)-boostK,-dt*1.5,dt*1.5);
  PW=tunedPW();
  const wetK=wetFactor();
  car.gripMul=Math.max(0.4,1-0.33*wetK);              // wet asphalt: less lateral grip
  const brakeMul=(tune.brake/100)*(1-0.36*wetK);          // ...and longer braking distances
  const pedalMode=inputMode==='tilt';
  const kUp=!!keys.w||(pedalMode&&tiltThrottle>0.04),kDn=!!keys.s||(pedalMode&&tiltBrake>0.04),kL=keys.a,kR=keys.d,hb=!!keys.space;
  const motionSteering=pedalMode&&Math.abs(tiltSteer)>0.08;
  if((kL||kR||kUp||kDn||motionSteering)&&auto&&!AP.wait)setAuto(false,false,kUp?'accelerator':kDn?'brake':'steering');   // manual input hands control back
  let thr=keys.w?1:(pedalMode?Math.max(0,tiltThrottle-tiltBrake):0),brk=keys.s?1:(pedalMode?Math.max(0,tiltBrake-tiltThrottle):0),st=clamp((kR?1:0)-(kL?1:0)+(pedalMode?tiltSteer:0),-1,1);
  if(auto&&AP.wait){   // v7.11: the driver has the controls; with no pedal pressed the car stops and stays put
    if(!kUp&&!kDn){
      if(Math.abs(car.vf)<0.35){thr=0;brk=0;car.vx=car.vz=0;car.vf=0;}
      else{thr=car.vf<0?1:0;brk=car.vf>0?1:0;}
    }
    apWaitUpdate(groundAt(car.x,car.z,car.idx));
  }
  else if(auto){const a=autopilot(dt);thr=a.thr;brk=a.brk;st=a.st;}
  else if(cruiseOn){
    if(kDn||hb)setCruise(false,'Cruise off (brake)');
    else if(!kUp){const c=cruiseCtl(Math.max(car.vf,0),cruiseSet/3.6,dt);thr=c.thr;brk=c.brk;}
  }
  const manR=gearManual()&&selGear==='R';
  if(gearManual()){   // v7.7 manual P R N D
    const g=selGear;
    if(g==='R'){   // forward pedal drives backwards, back pedal brakes
      const w=thr>0,s=brk>0;thr=0;brk=0;
      if(w)brk=1;
      else if(s){if(car.vf<-0.5)thr=1;else if(car.vf>0.8)brk=1;}
    }else{
      if(g==='P'||g==='N'){if(thr>0)hintGear('In '+g+': select D to drive');thr=0;}
      if(!(brk>0&&car.vf<=0.8)||g!=='D')car.revHinted=false;
      if(brk>0&&car.vf<=0.8){brk=0;if(car.vf<-0.5)thr=1;else if(g==='D'&&!car.revHinted){car.revHinted=true;toast('Select R to reverse');}}
    }
    if(g==='P'){thr=0;brk=0;}
    // v7.8: no surprise acceleration after a shift. Real braking (pedal against the motion) always works;
    // drive demand is held at zero until the pedals are released, then fades in over ~0.5 s.
    if(car.gearLatch){
      if(!kUp&&!kDn&&!hb)car.gearLatch=false;
      else{if(car.vf>=-0.5)thr=0;if(car.vf<=0.8)brk=0;}
    }
    if(!car.gearLatch&&car.gearRamp<1){
      car.gearRamp=Math.min(1,car.gearRamp+dt*2);
      const k=car.gearRamp*car.gearRamp*(3-2*car.gearRamp);
      if(car.vf>=-0.5)thr*=k;if(car.vf<=0.8)brk*=k;
    }
  }else{car.gearLatch=false;car.gearRamp=1;}
  car.thr=thr;car.brk=brk;
  car.brakeOn=!!kDn||hb||(!manR&&brk>0&&car.vf>-0.3);   // brake lights: whenever the back pedal is held, in any gear
  car.drift+=clamp(((hb&&Math.abs(car.vf)>6&&!car.air)?1:0)-car.drift,-dt*1.8,dt*1.9);   // v7.8: slower, symmetric blend into / out of the drift
  const dK=car.drift*car.drift*(3-2*car.drift);   // smoothstep so grip eases away instead of falling off a cliff   // v7.6: handbrake drift amount

  // steering
  const rate=(auto?10:(st!==0?5:7))*VC.steerRate;
  car.steer+=clamp(st-car.steer,-rate*dt,rate*dt);
  if(sig){const d=sig===1?-car.steer:car.steer;if(d>0.3)sigPeak=1;else if(sigPeak&&d<0.08&&time-sigT0>0.8)setSignal(0,true);}   // v6.9: indicator cancels once the turn is finished
  const ms=VC.steerMax*(tune.steer/100)/(1+car.vf*car.vf*VC.sd),steerAng=car.steer*ms;
  let yaw=-steerAng*car.vf/VC.wb;
  if(hb&&Math.abs(car.vf)>6)yaw*=1+1.05*dK;
  car.yawRate=lerp(car.yawRate,yaw,1-Math.exp(-dt*10));
  car.h+=car.yawRate*dt;

  // gearbox (gas only): electric motors are single-speed, so there is nothing to shift
  let thrE=car.air?0:thr;
  if(!PW.isEV){
    if(car.vf<0.5)car.gear=0;
    else{
      const gm=PW.gears,n=gm.length;let g=car.gear;
      while(g<n-1&&car.vf>gm[g])g++;
      while(g>0&&car.vf<gm[g-1]-1.2)g--;
      if(g>car.gear&&thr>0)car.shiftT=PW.shift;
      car.gear=g;
    }
    if(car.shiftT>0){car.shiftT-=dt;thrE*=0.12;}   // torque interruption during the shift
  }

  // decompose velocity in the new frame
  const fx=Math.sin(car.h),fz=Math.cos(car.h),rx=-Math.cos(car.h),rz=Math.sin(car.h);
  let vf=car.vx*fx+car.vz*fz,vl=car.vx*rx+car.vz*rz;
  const g0=groundAt(car.x,car.z,car.idx);car.idx=g0.i;
  car.off=Math.abs(g0.d)>4.3;
  if(chillOn&&vf>=-0.5)thrE*=clamp((CHILL_MAX-vf)/(CHILL_MAX*0.2),0,1);

  let a=0;car.pwrF=0;
  if(thrE>0){
    if(vf>=-0.5){
      const vv=Math.max(vf,0);
      // EV: instant torque, flat then tapering with speed. Gas: torque follows gear + revs.
      const curve=PW.isEV?1-Math.pow(Math.min(vv/PW.V,1),1.6):(1-vv/PW.V)*gasTorque(vv);
      a+=thrE*PW.A*curve*(1-0.17*wetK*(1-smooth(5,25,vv)));car.pwrF=PW.isEV?thrE*curve:0;
    }else a+=thr*VC.brake*brakeMul;
  }
  if(brk>0){a-=vf>0.8?brk*VC.brake*brakeMul:brk*VC.rev*(PW.isEV?1.15:1)*clamp(1+vf/12,0,1);}
  const v0=vf;
  vf+=a*dt;
  if(gearManual()&&selGear==='P')vf=Math.sign(vf)*Math.max(Math.abs(vf)-40*dt,0);
  if(chillOn&&Math.abs(vf)>CHILL_MAX)vf=Math.sign(vf)*Math.max(CHILL_MAX,Math.abs(vf)-35*dt);
  let drag=VC.roll+VC.dk*vf*vf;
  if(car.off)drag+=1.5+Math.abs(vf)*0.18;
  if(hb)drag+=6*(1-0.6*dK)*(1-0.3*wetK);
  car.regen=false;
  if(thr===0&&brk===0&&vf>1){
    if(PW.isEV){drag+=PW.regen*clamp(vf/5,0,1);car.regen=true;}                 // regenerative lift-off braking
    else drag+=PW.eb*(1-car.gear/PW.gears.length);                              // engine braking, strongest in low gears
  }
  const mag=Math.abs(vf)-drag*dt;
  vf=Math.sign(vf)*Math.max(mag,0);
  car.regenF=0;
  if(PW.isEV&&v0>0.8){const sp=clamp(v0/6,0,1);if(brk>0)car.regenF=sp*(0.45+0.55*brk);else if(thr===0)car.regenF=Math.min(sp*0.55*PW.regen/1.8,0.75);}
  car.accel=lerp(car.accel,(vf-v0)/dt,1-Math.exp(-dt*6));
  const hydro=car.off?0:stormAmt*smooth(24,46,Math.abs(vf))*0.22;   // standing water in a storm: hydroplaning at speed
  const dfK=Math.min(Math.abs(vf)/45,1.6),dF=1+0.45*dfK*dfK;   // v7.1: aero downforce (~+45% grip at 57 m/s, more beyond) so the car feels planted
  car.landT=Math.max(0,(car.landT||0)-dt);
  const gN=(car.off?3.5:6.5),gD=0.55;   // v7.8: grip blends from normal to drift level with the drift amount (was an instant drop to 1.4 on pull)
  const gBase=(hb&&car.drift<=0.001)?gN*0.8:lerp(gN,gD,dK);   // handbrake at low speed: mild grip loss only
  const grip=gBase*VC.grip*Math.max(0.35,car.gripMul-hydro)*lerp(dF,1+0.15*(dF-1),dK)*(1+0.5*Math.min(car.landT,0.4));
  car.slip=Math.abs(vl);
  {const sk=(car.drift>0.25&&!car.air&&Math.abs(vf)>4.5)?clamp(car.drift*(0.4+0.6*clamp(car.slip/3,0,1)),0,1):0;car.skid+=(sk-car.skid)*Math.min(1,dt*10);}
  vl*=Math.exp(-(car.air?0.15:grip)*dt);
  car.vx=fx*vf+rx*vl;car.vz=fz*vf+rz*vl;car.vf=vf;
  // v7.8: P = parking brake. Hard lock: no velocity, no yaw, no drift, position pinned (holds on any slope)
  car.parked=gearManual()&&selGear==='P'&&!car.air&&Math.abs(vf)<2.5;
  if(car.parked){
    if(car.pkX===undefined){car.pkX=car.x;car.pkZ=car.z;}
    car.vx=car.vz=0;car.vf=0;vf=0;vl=0;car.yawRate=0;car.drift=0;car.skid=0;car.accel=0;
    car.x=car.pkX;car.z=car.pkZ;
  }else{car.pkX=undefined;car.x+=car.vx*dt;car.z+=car.vz*dt;}

  // ground following
  const g=groundAt(car.x,car.z,car.idx);car.idx=g.i;
  checkCollisions(g,dt);
  if(car.parked){car.x=car.pkX;car.z=car.pkZ;car.vx=car.vz=0;car.vf=0;}   // v7.8: nothing can push a parked car
  // Allow driving off-road indefinitely; reset only on manual request.
  updateProx(dt,g);
  if(updateRoadWarn(dt,g))return;
  const fx2=Math.sin(car.h),fz2=Math.cos(car.h),rx2=-Math.cos(car.h),rz2=Math.sin(car.h);
  const yF=groundAt(car.x+fx2*VC.hl,car.z+fz2*VC.hl,car.idx).y,yR=groundAt(car.x-fx2*VC.hl,car.z-fz2*VC.hl,car.idx).y;
  const yRt=groundAt(car.x+rx2*VC.hw,car.z+rz2*VC.hw,car.idx).y,yLt=groundAt(car.x-rx2*VC.hw,car.z-rz2*VC.hw,car.idx).y;
  // Off the road, a hollow narrower than the car must not swallow it: it rests on its wheels, not on the point under its middle.
  g.y+=smooth(4.5,7,Math.abs(g.d))*Math.max(0,(yF+yR)/2-g.y,(yLt+yRt)/2-g.y);
  // v3.2: vertical dynamics: lift-off over crests/bumps, ballistic flight, landing, spring-damper body
  {
    const ys=g.y,onRoad=Math.abs(g.d)<3.4;
    if(car.pys===undefined||!(dt>0)){car.pys=ys;car.pvs=0;car.ga=0;car.vy=0;car.air=false;car.sp=0;car.sv=0;car.pv=0;car.rv=0;car.pa=0;car.pav=0;car.ra=0;car.rav=0;car.y=g.y;}
    else{
      const gvs=(ys-car.pys)/dt;car.ga=lerp(car.ga||0,clamp((gvs-car.pvs)/dt,-30,30),1-Math.exp(-dt*18));const gas=car.ga;car.pys=ys;car.pvs=gvs;
      if(!car.air){
        car.y=g.y;
        if(onRoad&&car.vf>12&&gas<-GRAV*(1+0.35*clamp(car.vf/55,0,1))){car.air=true;car.vy=gvs*0.9;car.airT=0;}   // road falls away faster than gravity
        else{car.sv+=-gas*0.34*dt;}                                                 // body inertia over dips and crests
      }else{
        car.vy-=GRAV*(1+0.3*clamp(Math.abs(car.vf)/55,0,1))*dt;car.y+=car.vy*dt;car.airT+=dt;
        if(car.y<=g.y){const hit=Math.max(0,gvs-car.vy);car.y=g.y;car.air=false;car.vy=0;car.sv-=hit*0.3;car.landT=0.45;car.vf*=1-Math.min(hit*0.006,0.06);car.vx*=1-Math.min(hit*0.006,0.06);car.vz*=1-Math.min(hit*0.006,0.06);
          if(hit>3.5)playSfx('post',clamp(hit/10,0.2,1));}
      }
      const dfS=car.air?0:Math.min(0.03*dfK*dfK,0.035);   // downforce squats the body onto its springs
      car.sv+=(-230*(car.sp+dfS)-32*car.sv)*dt;car.sp=clamp(car.sp+car.sv*dt,-0.12,0.065);
    }
  }
  const spr=(k,v,tg,w,z)=>{car[v]+=(-(w*w)*(car[k]-tg)-2*z*w*car[v])*dt;car[k]+=car[v]*dt;};
  const tp=car.air?Math.atan2(car.vy,Math.max(Math.abs(car.vf),3)):Math.atan2(yF-yR,2*VC.hl),tr=car.air?0:Math.atan2(yLt-yRt,2*VC.hw);
  spr('pitch','pv',tp,16,0.8);spr('roll','rv',tr,16,0.8);
  spr('pa','pav',clamp(VC.pitchK*car.accel*0.38,-0.044,0.038),9,0.6);                                            // squat / dive
  const rollTg=VC.lean?0:clamp(VC.rollK*(PW.isEV?0.7:1)*car.yawRate*car.vf*0.75,-0.05,0.05);spr('ra','rav',rollTg,9,0.45);   // body roll
  const spd=Math.abs(car.vf),bump=car.off?Math.sin(time*40)*0.004*spd*0.1:0;
  let rollV;
  if(VC.lean){ // motorcycle: lean into the turn (right turn => yawRate<0 => positive roll)
    const target=clamp(-Math.atan(car.yawRate*car.vf/9.81)*0.85,-0.75,0.75);
    car.lean=lerp(car.lean,target,Math.min(1,dt*8));
    rollV=car.roll*0.4+car.lean;
  }else rollV=car.roll+car.ra;
  car.group.position.set(car.x,car.y+bump+(car.sp||0),car.z);
  car.group.rotation.set(-(car.pitch+(car.pa||0)),car.h,rollV);
  /* At speed the real steering angle is only a few degrees, too small to see, so while you are driving the drawn
     wheels follow how far the control is turned (FSD keeps the true angle). */
  const wheelVis=auto?-steerAng*VC.steerVis:-car.steer*Math.min(0.66,VC.steerMax*VC.steerVis*(tune.steer/100));
  for(const p of car.frontPivots)p.rotation.y=wheelVis;
  const MW=car.models[shownVeh];if(MW.wheel)MW.wheel.rotation.z=car.steer*MW.lock;
  car.group.updateMatrixWorld(true);
  if(camMode===2)updateArms(MW);
  for(const w of car.wheelsSpin)w.rotation.x+=car.vf*dt/VC.wr;
  for(const p of car.frontPivots)p.rotation.y=wheelVis;
}

/* =====================================================================
   Camera
   ===================================================================== */
const camState={h:0,y:0,look:new THREE.Vector3(),off:new THREE.Vector3(20,8,0),droneA:0,init:false};
const _sv1=new THREE.Vector3(),_sv2=new THREE.Vector3(),camVel=new THREE.Vector3(),prevCam=new THREE.Vector3(),Q_FLIP=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI);
let fovT=66;
const orb={yaw:0,pitch:0,drag:false,idle:0,ret:false,lx:0,ly:0};
let orbitPointer=null;
window.addEventListener('contextmenu',e=>{if(orb.drag)e.preventDefault();});
window.addEventListener('pointerdown',e=>{
  const target=e.target;
  if(e.pointerType==='touch'){
    // In tilt mode a one-finger drag orbits the camera, just like desktop right-drag.
    // Keep this separate from tilt steering and ignore all interactive HUD/pedal controls.
    if(inputMode!=='tilt'||!started||orb.drag)return;
    if(target?.closest?.('button,a,input,select,textarea,[role="button"],[data-act],#menuBtn,#gfxPanel,#srTiltPedals,#start:not(.gone)'))return;
    if(target!==canvas&&!target?.closest?.('#hud'))return;
    orb.drag=true;orb.ret=false;orb.lx=e.clientX;orb.ly=e.clientY;orbitPointer=e.pointerId;
    try{target.setPointerCapture?.(e.pointerId);}catch(_){}
    e.preventDefault();return;
  }
  if(e.button!==2)return;
  if(target?.closest?.('button,a,input,select,textarea,[role="button"],[data-act],#menuBtn,#gfxPanel,#start:not(.gone)'))return;
  // The HUD has pointer-transparent areas; accept the game canvas and non-interactive overlays above it.
  if(target!==canvas&&!target?.closest?.('#hud'))return;
  orb.drag=true;orb.ret=false;orb.lx=e.clientX;orb.ly=e.clientY;orbitPointer=e.pointerId;
  try{target.setPointerCapture?.(e.pointerId);}catch(_){}
  e.preventDefault();
},{capture:true});
window.addEventListener('pointermove',e=>{
  if(!orb.drag||e.pointerId!==orbitPointer)return;
  orb.yaw+=(e.clientX-orb.lx)*0.006;orb.pitch=clamp(orb.pitch+(e.clientY-orb.ly)*0.005,-0.6,1.1);orb.lx=e.clientX;orb.ly=e.clientY;
},{capture:true});
const endOrbit=e=>{if(!orb.drag||e.pointerId!==orbitPointer)return;orb.drag=false;orbitPointer=null;orb.idle=0;};
window.addEventListener('pointerup',endOrbit,{capture:true});
window.addEventListener('pointercancel',endOrbit,{capture:true});
window.addEventListener('dblclick',e=>{if(e.target===canvas||e.target?.closest?.('#hud')){orb.drag=false;orb.ret=true;}});
/* ---- v3.3 zoom control ---- */
let zoomT=1;const ZMIN=0.5,ZMAX=2,ZSTEP=0.1;
function setZoom(z){
  zoomT=Math.round(clamp(z,ZMIN,ZMAX)*10)/10;
  $('zVal').textContent=Math.round(zoomT*100)+'%';
  $('zOut').classList.toggle('off',zoomT<=ZMIN+1e-6);$('zIn').classList.toggle('off',zoomT>=ZMAX-1e-6);
}
$('zOut').onclick=()=>setZoom(zoomT-ZSTEP);
$('zIn').onclick=()=>setZoom(zoomT+ZSTEP);
$('zVal').ondblclick=()=>setZoom(1);   // double-click the percentage to reset
setZoom(1);
function updateOrbit(dt){
  if(!orb.drag&&(orb.yaw||orb.pitch)){
    orb.idle+=dt;if(orb.idle>5)orb.ret=true;
    if(orb.ret){orb.yaw=wrapPi(orb.yaw);const k=Math.exp(-dt*4.5);orb.yaw*=k;orb.pitch*=k;
      if(Math.abs(orb.yaw)<0.002&&Math.abs(orb.pitch)<0.002){orb.yaw=orb.pitch=0;orb.ret=false;}}
  }
  if(!orb.yaw&&!orb.pitch)return;
  if(camMode===0||camMode===3){
    const pv=new THREE.Vector3(car.x,car.y+1.3+VC.lookY,car.z),off=camera.position.clone().sub(pv),r=off.length();
    const ang=Math.atan2(off.x,off.z)-orb.yaw,el=clamp(Math.atan2(off.y,Math.hypot(off.x,off.z))+orb.pitch,-0.1,1.35);
    camera.position.set(pv.x+Math.sin(ang)*Math.cos(el)*r,pv.y+Math.sin(el)*r,pv.z+Math.cos(ang)*Math.cos(el)*r);
    const gy=groundAt(camera.position.x,camera.position.z,car.idx).y+1;if(camera.position.y<gy)camera.position.y=gy;
    camera.lookAt(camState.look.clone().lerp(pv,clamp(Math.hypot(orb.yaw,orb.pitch)*3,0,1)));
  }else{camera.rotateY(orb.yaw);camera.rotateX(orb.pitch);}   // hood / interior: look around
}
/* Narrow screens: when the chase-view car cannot fit between the bottom widgets (or pedals) on each side,
   shift the picture up (a lens shift, so the perspective is unchanged) and pull back a little, so the car
   sits above them. The car's screen box comes from the standing chase camera, not the live one, so
   steering, speed and drifting do not make the view wobble. */
const FIT_WIDGETS='#m3Tach,#gTach,#srTouchPad,#srTiltPedals .srPedal,#tsScreen2,#musicCard';
const viewFit={s:0,f:1,ts:0,tf:1,wait:0};   // s: shift as a fraction of screen height, f: extra zoom-out
function carScreenBox(W,H){
  const dist=5.8+VC.camD,hgt=2.4+VC.camH,pitch=Math.atan2(hgt-1.2-VC.lookY,dist+9);
  const c=Math.cos(pitch),s=Math.sin(pitch),t=Math.tan(33*Math.PI/180)/zoomT,roof=shownVeh==='truck'?2.7:1.5;
  let top=Infinity,bottom=-Infinity,half=0;   // offsets from the screen centre, in pixels
  for(const z of [-VC.cl,VC.cl])for(const y of [0,roof]){
    const d=dist+z,fwd=d*c+(hgt-y)*s,down=(hgt-y)*c-d*s;
    const py=down/fwd/t*H/2;top=Math.min(top,py);bottom=Math.max(bottom,py);
    half=Math.max(half,VC.cw/fwd/t*H/2);
  }
  return {top,bottom,half};
}
function measureViewFit(){
  viewFit.ts=0;viewFit.tf=1;
  if(camMode!==0||scrMode!=='drive'||!started)return;
  const W=innerWidth,H=innerHeight,box=carScreenBox(W,H);
  let edge=Infinity;   // top of the highest bottom widget that is in the car's way
  for(const el of document.querySelectorAll(FIT_WIDGETS)){
    if(el.checkVisibility&&!el.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
    const r=el.getBoundingClientRect();
    if(!r.width||!r.height||r.top<H*0.4)continue;
    if(r.right>W/2-box.half+8&&r.left<W/2+box.half-8)edge=Math.min(edge,r.top);
  }
  if(edge-8>=H/2+box.bottom)return;   // it fits between them, or they are all below it
  const target=Math.max(edge-8,H*0.45);
  // pull back only as far as needed to keep the roof below the top controls, and always a touch
  const f=clamp((target-H*0.3)/(box.bottom-box.top),0.7,0.9);
  viewFit.tf=f;viewFit.ts=clamp((H/2+box.bottom*f-target)/H,0,0.3);
}
function applyViewFit(dt){
  viewFit.wait-=dt;
  // the joystick jumps to the finger while it is in use, so keep the last result until it is let go
  if(viewFit.wait<=0&&touchPointer===null){viewFit.wait=0.25;measureViewFit();}
  const k=Math.min(1,dt*4);
  viewFit.s+=(viewFit.ts-viewFit.s)*k;viewFit.f+=(viewFit.tf-viewFit.f)*k;
  if(Math.abs(viewFit.ts-viewFit.s)<0.001)viewFit.s=viewFit.ts;
  if(Math.abs(viewFit.tf-viewFit.f)<0.001)viewFit.f=viewFit.tf;
  const W=innerWidth,H=innerHeight;
  if(viewFit.s>0){camera.setViewOffset(W,H,0,viewFit.s*H,W,H);viewFit.on=true;}
  else if(viewFit.on){camera.clearViewOffset();viewFit.on=false;}
}
function updateCamera(dt){
  const sp=Math.abs(car.vf);
  const nt=camMode===2?0.2:0.6;if(camera.near!==nt){camera.near=nt;camera.updateProjectionMatrix();}
  prevCam.copy(camera.position);
  if(camMode===0){
    if(!camState.init){camState.h=car.h;camState.y=car.y+3;camState.look.set(car.x,car.y+1.2,car.z);}
    camState.h+=wrapPi(car.h-camState.h)*Math.min(1,dt*3);
    {if(touchMode){camState.rev=false;camState.rt=0;camState.rv=0;}
      else{if(car.vf<-0.12)camState.rev=true;else if(car.vf>0.3)camState.rev=false;const want=camState.rev?Math.PI:0;camState.rv=(camState.rv||0);camState.rt=clamp((camState.rt||0)+(camState.rev?1:-1)*dt/0.6,0,1);const tt=camState.rt;camState.rv=Math.PI*tt*tt*(3-2*tt);}}   // reversing: the chase camera swings round to the front of the car so you see backwards
    const rvA=camState.rv,hh=camState.h+rvA;
    const dist=5.8+VC.camD+sp*0.05,hgt=2.4+VC.camH+sp*0.015;
    const tx=car.x-Math.sin(hh)*dist,tz=car.z-Math.cos(hh)*dist,ty=car.y+hgt;
    camState.y=camState.init?lerp(camState.y,ty,1-Math.exp(-dt*6)):ty;
    camera.position.set(tx,camState.y,tz);
    const gy=groundAt(tx,tz,car.idx).y+1.3;
    if(camera.position.y<gy){camera.position.y=gy;camState.y=gy;}
    const lt=new THREE.Vector3(car.x+Math.sin(car.h+rvA)*9,car.y+1.2+VC.lookY,car.z+Math.cos(car.h+rvA)*9);
    if(camState.init)camState.look.lerp(lt,1-Math.exp(-dt*8));else camState.look.copy(lt);
    camera.lookAt(camState.look);
    fovT=66+sp*0.35;
  }else if(camMode===1||camMode===2){
    const E=camMode===2?INT[shownVeh].eye:VC.eye;
    camera.position.set(E[0],E[1],E[2]);car.group.localToWorld(camera.position);
    camera.quaternion.copy(car.group.quaternion).multiply(Q_FLIP);
    if(camMode===2)camera.rotateY(-car.steer*0.1);
    fovT=(camMode===2?82:78)+sp*0.2;
  }else{
    camState.droneA+=dt*0.10;
    const a=camState.droneA,R=20+8*Math.sin(a*0.6),H=7+5*Math.sin(a*0.43+1);
    camState.off.lerp(_sv1.set(Math.cos(a)*R,H,Math.sin(a)*R),camState.init?1-Math.exp(-dt*1.5):1);
    const cx=car.x+Math.sin(car.h)*10+camState.off.x,cz=car.z+Math.cos(car.h)*10+camState.off.z;
    const gy=groundAt(cx,cz,car.idx).y+2;
    camera.position.set(cx,Math.max(car.y+camState.off.y,gy),cz);
    camera.lookAt(car.x+Math.sin(car.h)*4,car.y+1,car.z+Math.cos(car.h)*4);
    fovT=52;
  }
  updateOrbit(dt);
  camState.init=true;
  fovT+=4*boostK;
  if(Math.abs(camera.fov-fovT)>0.01){camera.fov=lerp(camera.fov,fovT,Math.min(1,dt*3));camera.updateProjectionMatrix();}
  applyViewFit(dt);
  const zoomTo=zoomT*viewFit.f;
  if(camera.zoom!==zoomTo){   // v3.3 zoom control: smooth optical zoom, works in every camera view
    camera.zoom=Math.abs(camera.zoom-zoomTo)<0.002?zoomTo:lerp(camera.zoom,zoomTo,Math.min(1,dt*9));
    camera.updateProjectionMatrix();
  }
  const cv=_sv2.copy(camera.position).sub(prevCam).divideScalar(Math.max(dt,1e-3));
  camVel.lerp(cv,0.2);
}

/* =====================================================================
   Environment (time of day, weather)
   ===================================================================== */
const KE=[-0.35,-0.12,-0.04,0.02,0.08,0.25,0.6];
const KTOP=[0x02040c,0x070c20,0x1a2147,0x35427e,0x4a68b0,0x4a8ad6,0x3d84d9].map(hex);
const KHOR=[0x060a16,0x101833,0x4a3a5e,0xe0784c,0xf3a46c,0xc9dcef,0xbfe0f5].map(hex);
const KSUN=[0x6a82cc,0x6a82cc,0xb06a70,0xff7a3d,0xffa564,0xfff1dc,0xfff6e8].map(hex);
const KSUNI=[0.42,0.42,0.12,0.35,0.85,1.1,1.2];
const KHEMI=[0.30,0.30,0.32,0.38,0.5,0.62,0.68];
function kfColor(arr,e,out){
  if(e<=KE[0])return out.copy(arr[0]);
  for(let i=1;i<KE.length;i++){if(e<=KE[i]){return out.copy(arr[i-1]).lerp(arr[i],(e-KE[i-1])/(KE[i]-KE[i-1]));}}
  return out.copy(arr[arr.length-1]);
}
function kfNum(arr,e){
  if(e<=KE[0])return arr[0];
  for(let i=1;i<KE.length;i++){if(e<=KE[i]){return lerp(arr[i-1],arr[i],(e-KE[i-1])/(KE[i]-KE[i-1]));}}
  return arr[arr.length-1];
}
const cTop=new THREE.Color(),cHor=new THREE.Color(),cSun=new THREE.Color(),cTmp=new THREE.Color(),sunDir=new THREE.Vector3();
let nightK=0;
const sunDisc=new THREE.Mesh(new THREE.SphereGeometry(28,24,16),new THREE.MeshBasicMaterial({color:0xfff2d4,toneMapped:false,fog:false,depthWrite:false}));
sunDisc.renderOrder=-8;sunDisc.frustumCulled=false;sunDisc.visible=!!window.__SLOWROADS_WEBGPU_ACTIVE;skyGroup.add(sunDisc);
const sunGlow=new THREE.Mesh(new THREE.SphereGeometry(74,24,16),new THREE.MeshBasicMaterial({color:0xffe8c2,transparent:true,opacity:0.16,blending:THREE.AdditiveBlending,toneMapped:false,fog:false,depthWrite:false}));
sunGlow.renderOrder=-9;sunGlow.frustumCulled=false;sunGlow.visible=!!window.__SLOWROADS_WEBGPU_ACTIVE;skyGroup.add(sunGlow);
function updateEnv(dt){
  if(todAuto){tod=(tod+dt/15)%24;$('tod').value=tod;}
  rainAmt+=clamp(rainTarget-rainAmt,-dt*0.4,dt*0.4);
  stormAmt+=clamp(stormTarget-stormAmt,-dt*0.3,dt*0.3);
  wetAmt+=clamp(rainAmt-wetAmt,-dt*0.04,dt*0.15);
  updateStorm(dt);
  const wx=rainAmt+0.5*stormAmt,wxc=Math.min(wx,1);
  const a=(tod-6)/24*Math.PI*2;
  sunDir.set(Math.cos(a),Math.sin(a),0.35).normalize();
  const e=sunDir.y,B=biome;
  if(window.__SLOWROADS_WEBGPU_ACTIVE){
    sunDisc.position.copy(sunDir).multiplyScalar(2300);sunGlow.position.copy(sunDisc.position);
    sunDisc.material.color.copy(cSun);sunGlow.material.color.copy(cSun);
    sunDisc.visible=sunDir.y>-0.12;sunGlow.visible=sunDisc.visible;
    roadMat.roughness=lerp(0.94,0.4,wetAmt);roadMat.metalness=0.015+wetAmt*0.035;
    lineMat.roughness=lerp(0.84,0.36,wetAmt);
  }
  kfColor(KTOP,e,cTop);kfColor(KHOR,e,cHor);kfColor(KSUN,e,cSun);
  const dayK=smooth(0.0,0.3,e);nightK=1-smooth(-0.15,0.1,e);
  if(B.tintK>0)cHor.lerp(B.tint,B.tintK*dayK);
  if(wx>0.001){
    const lum=cHor.r*0.3+cHor.g*0.59+cHor.b*0.11,lt=cTop.r*0.3+cTop.g*0.59+cTop.b*0.11;
    cHor.lerp(cTmp.setRGB(lum*0.9,lum*0.95,lum*1.0),Math.min(1,0.65*wx)).multiplyScalar(1-0.22*wx);
    cTop.lerp(cTmp.setRGB(lt*0.9,lt*0.95,lt*1.0),Math.min(1,0.6*wx)).multiplyScalar(1-0.25*wx);
  }
  if(flash>0.001){cHor.lerp(cTmp.setRGB(0.85,0.9,1),0.55*flash);cTop.lerp(cTmp.setRGB(0.8,0.86,1),0.5*flash);}
  scene.fog.color.copy(cHor);scene.background.copy(cHor);
  scene.fog.density=parseFloat($('fog').value)*GFX.fogScale*0.88*(1+1.7*rainAmt+1.3*stormAmt);   // v7.5: heavy rain really cuts the view
  skyMat.uniforms.top.value.copy(cTop);skyMat.uniforms.horizon.value.copy(cHor);
  skyMat.uniforms.sunDir.value.copy(sunDir);skyMat.uniforms.sunCol.value.copy(cSun);
  skyMat.uniforms.sunVis.value=smooth(-0.08,0.04,e)*(1-0.85*wxc);
  updateWebGPUSky();

  dirLight.color.copy(cSun);dirLight.intensity=kfNum(KSUNI,e)*(1-0.42*wx)*1.2;
  const ld=e<-0.04?-1:1;
  dirLight.position.set(car.x+sunDir.x*ld*120,car.y+sunDir.y*ld*120,car.z+sunDir.z*ld*120);
  dirLight.target.position.set(car.x,car.y,car.z);
  hemi.color.copy(cTop).lerp(cTmp.set(0x9fb4e8),nightK*0.8);
  hemi.groundColor.copy(B.ground).lerp(cTmp.set(0x1a2238),nightK*0.8);
  // WebGPU's physically based lighting is more restrained than the legacy WebGL look.
  // Add a modest, time-of-day-aware ambient lift so biome colors stay lively without flattening shadows.
  const ambientLift=window.__SLOWROADS_WEBGPU_ACTIVE?0.9:1;
  hemi.intensity=(kfNum(KHEMI,e)*(1-0.14*wx)+1.1*flash)*ambientLift*1.32;


  starMat.opacity=clamp(nightK*1.2-0.15,0,1)*(1-wxc*0.9);
  moon.visible=e<-0.02;moon.position.copy(sunDir).multiplyScalar(-2300);
  stars.rotation.y=tod*0.05;
  cloudMat.color.copy(cHor).lerp(cTmp.setRGB(1,1,1),0.55*dayK).multiplyScalar(0.35+0.65*Math.max(dayK,0.35)).multiplyScalar(1-0.3*wx);
  roadMat.color.setScalar((1-0.38*Math.min(wetAmt,1)-0.08*stormAmt)*0.86);
  // v7.0 graphics state: wetness / rain for the road shader, bloom strength + threshold
  GFX.uWet.value=wetFactor();GFX.uRain.value=Math.min(1,rainAmt+0.5*stormAmt);GFX.uNight.value=nightK;GFX.uTime.value=time;
  GFX.thr=window.__SLOWROADS_WEBGPU_ACTIVE?lerp(1.35,0.95,clamp(nightK+0.6*wxc,0,1)):lerp(1.35,0.62,clamp(nightK+0.6*wxc,0,1));GFX.bloomK=window.__SLOWROADS_WEBGPU_ACTIVE?(0.28+0.28*nightK+0.12*wxc+0.35*flash):(0.28+0.62*nightK+0.2*wxc+0.5*flash);
  cloudMat.opacity=0.8+0.2*Math.min(wx,1);

  // headlights
  const dark=clamp(nightK+wxc*0.25,0,1);
  lightsEff=headsOn||(autoLights&&(nightK>0.3||wx>0.3));                                          // manual on, or auto: dark / rain / storm
  if(!lightsEff)highBeam=false;
  const hb=highBeam;                                                                              // high beams: brighter and reach much farther
  for(const s of car.spots){s.intensity=lightsEff?(window.__SLOWROADS_WEBGPU_ACTIVE?(180+100*dark):(1.1+0.6*dark))*(hb?2:1):0;s.distance=hb?190:80;}
  for(const h of car.heads){if(lightsEff){if(hb)h.material.color.setRGB(8,8,8);else h.material.color.setRGB(5,4.85,4);}else h.material.color.setRGB(0.42,0.41,0.36);}
  for(const t of car.tail){                                                                       // brake lights follow the brakes
    if(car.brakeOn)t.material.color.setRGB(3.4,0.26,0.2);
    else if(lightsEff)t.material.color.setRGB(1.2,0.09,0.09);
    else t.material.color.setRGB(0.2,0.03,0.03);
  }

  {  // v6.9: turn signals flash ~1.4 Hz with a tick (on) / tock (off)
    const act=haz?3:sig;
    sigOn=act>0&&((time-sigT0)%0.68)<0.34;   // 0.68 s per flash = the recording's click spacing
    if(act>0&&sigOn&&!sigPrev)playSigTick();
    sigPrev=sigOn;
    const lamp=(arr,lit)=>{for(const s of arr){if(lit)s.material.color.setRGB(4,2.5,0.16);else s.material.color.setRGB(0.34,0.17,0.02);}};
    lamp(car.sigL,sigOn&&(act&1)>0);lamp(car.sigR,sigOn&&(act&2)>0);
  }
  {const rv=car.vf<-0.4;for(const t of car.rev){if(rv)t.material.color.setRGB(3,3,3);else t.material.color.setRGB(0.17,0.17,0.17);}}   // v3.2: reverse lights
  const hh=Math.floor(tod),mm=Math.floor((tod-hh)*60);
  const ts=(hh<10?'0':'')+hh+':'+(mm<10?'0':'')+mm;
  $('clock').textContent=ts;
}
function followCamera(dt){
  skyGroup.position.copy(camera.position);
  // clouds
  const t=time;
  for(const c of cloudData){
    let lx=c.bx+t*6-car.x,lz=c.bz+t*3-car.z;
    lx=((lx%2200)+3300)%2200-1100;lz=((lz%2200)+3300)%2200-1100;
    c.g.position.set(car.x+lx,c.y+car.y*0.3,car.z+lz);
  }
  // precipitation
  const n=Math.floor(RAIN_N*0.5*(rainAmt+stormAmt));rain.visible=n>0;
  if(n>0){
    const snow=biome.id==='snow',fall=snow?5+3*stormAmt:26+10*stormAmt,len=snow?0.06:0.022;
    const vx=-camVel.x+(snow?3:9)*stormAmt,vy=-fall,vz=-camVel.z;
    rainMat.color.set(snow?0xffffff:0xb8d0e8);rainMat.opacity=snow?0.8:0.45+0.15*stormAmt;
    for(let i=0;i<n;i++){
      let x=rainLoc[i*3]+vx*dt,y=rainLoc[i*3+1]+vy*dt,z=rainLoc[i*3+2]+vz*dt;
      if(y<-8)y+=36;if(y>28)y-=36;if(x<-35)x+=70;if(x>35)x-=70;if(z<-35)z+=70;if(z>35)z-=70;
      rainLoc[i*3]=x;rainLoc[i*3+1]=y;rainLoc[i*3+2]=z;
      const o=i*6;rainPos[o]=x;rainPos[o+1]=y;rainPos[o+2]=z;
      rainPos[o+3]=x-vx*len;rainPos[o+4]=y-vy*len;rainPos[o+5]=z-vz*len;
    }
    rainGeo.attributes.position.needsUpdate=true;rainGeo.setDrawRange(0,n*2);
    rain.position.copy(camera.position);
  }
}

/* =====================================================================
   Audio (fully synthesized)
   ===================================================================== */
let AC=null,master=null,A={};
function applyVol(){
  if(!AC)return;
  master.gain.setTargetAtTime($('mute').checked?0:parseFloat($('vol').value),AC.currentTime,0.05);
}
function initAudio(){
  if(AC)return;
  try{AC=new (window.AudioContext||window.webkitAudioContext)();}catch(e){return;}
  if(AC.state==='suspended')AC.resume();
  loadApSounds();loadWarnSounds();loadRevSound();loadSigSound();
  master=AC.createGain();master.gain.value=0;master.connect(AC.destination);
  const len=AC.sampleRate*2,buf=AC.createBuffer(1,len,AC.sampleRate),d=buf.getChannelData(0);
  for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
  const noise=()=>{const s=AC.createBufferSource();s.buffer=buf;s.loop=true;s.start();return s;};
  // gas engine: saw + square through a low-pass, with a firing-pulse LFO (the "chug")
  A.e1=AC.createOscillator();A.e1.type='sawtooth';A.e2=AC.createOscillator();A.e2.type='square';
  A.ef=AC.createBiquadFilter();A.ef.type='lowpass';A.ef.frequency.value=500;
  A.eg=AC.createGain();A.eg.gain.value=0;
  A.em=AC.createGain();A.em.gain.value=1;
  A.lfo=AC.createOscillator();A.lfo.type='sine';A.lfo.frequency.value=8;
  A.lfoD=AC.createGain();A.lfoD.gain.value=0;A.lfo.connect(A.lfoD);A.lfoD.connect(A.em.gain);A.lfo.start();
  A.gasBus=AC.createGain();A.gasBus.gain.value=PW.isEV?0:1;
  A.e1.connect(A.ef);A.e2.connect(A.ef);A.ef.connect(A.eg);A.eg.connect(A.em);A.em.connect(A.gasBus);A.gasBus.connect(master);
  A.e1.start();A.e2.start();
  // electric motor: clean sine + triangle overtone whine, silent at standstill
  A.v1=AC.createOscillator();A.v1.type='sine';A.v2=AC.createOscillator();A.v2.type='triangle';
  A.vm=AC.createGain();A.vm.gain.value=0.12;
  A.vf=AC.createBiquadFilter();A.vf.type='lowpass';A.vf.frequency.value=900;
  A.vg=AC.createGain();A.vg.gain.value=0;
  A.evBus=AC.createGain();A.evBus.gain.value=PW.isEV?1:0;
  A.v1.connect(A.vf);A.v2.connect(A.vm);A.vm.connect(A.vf);A.vf.connect(A.vg);A.vg.connect(A.evBus);A.evBus.connect(master);
  A.v1.start();A.v2.start();
  A.v3=AC.createOscillator();A.v3.type='sine';A.v3.frequency.value=62;
  A.vh=AC.createGain();A.vh.gain.value=0.006;A.v3.connect(A.vh);A.vh.connect(A.evBus);A.v3.start();
  A.nbuf=buf;
  // wind
  A.wf=AC.createBiquadFilter();A.wf.type='lowpass';A.wf.frequency.value=240;A.wf.Q.value=0.2;
  A.wg=AC.createGain();A.wg.gain.value=0.009;noise().connect(A.wf);A.wf.connect(A.wg);A.wg.connect(master);
  // rain
  A.rf=AC.createBiquadFilter();A.rf.type='highpass';A.rf.frequency.value=2200;
  A.rg=AC.createGain();A.rg.gain.value=0;noise().connect(A.rf);A.rf.connect(A.rg);A.rg.connect(master);
  // v7.6 tyre screech while drifting: filtered noise + a wobbling squeal
  A.skf=AC.createBiquadFilter();A.skf.type='bandpass';A.skf.frequency.value=1800;A.skf.Q.value=5;
  A.skg=AC.createGain();A.skg.gain.value=0;noise().connect(A.skf);A.skf.connect(A.skg);A.skg.connect(master);
  A.sko=AC.createOscillator();A.sko.type='sawtooth';A.sko.frequency.value=900;
  A.skof=AC.createBiquadFilter();A.skof.type='bandpass';A.skof.frequency.value=1100;A.skof.Q.value=8;
  A.skog=AC.createGain();A.skog.gain.value=0;A.sko.connect(A.skof);A.skof.connect(A.skog);A.skog.connect(master);A.sko.start();
  A.skl=AC.createOscillator();A.skl.frequency.value=7;A.sklg=AC.createGain();A.sklg.gain.value=40;A.skl.connect(A.sklg);A.sklg.connect(A.sko.frequency);A.skl.start();
  // soft ambient pad
  [110,164.8,220.5,277.2].forEach((f,i)=>{
    const o=AC.createOscillator();o.type='sine';o.frequency.value=f*(1+i*0.0007);
    const g=AC.createGain();g.gain.value=0.012;o.connect(g);g.connect(master);o.start();
  });
  applyVol();
}
/* v6.9: synthesised Tesla-style autopilot chimes (rising pair when it engages, falling trio when it disengages) and the indicator tick-tock */
function apTone(t,f,dur,vol){   // clean bell-like "ding" with a long soft decay and a faint echo
  for(const [dl,k] of [[0,1],[0.16,0.18]]){
    const s=t+dl,g=AC.createGain();
    g.gain.setValueAtTime(0.0001,s);g.gain.linearRampToValueAtTime(vol*k,s+0.004);g.gain.exponentialRampToValueAtTime(0.001,s+dur);
    g.connect(master);
    for(const [m,a] of [[1,1],[2,0.28],[3,0.08]]){const o=AC.createOscillator(),og=AC.createGain();o.type='sine';o.frequency.value=f*m;og.gain.value=a;o.connect(og);og.connect(g);o.start(s);o.stop(s+dur+0.02);}
  }
}
// v6.9: the real Tesla recordings (embedded as MP3), silence trimmed, both matched to the same loudness (-16 LUFS) so neither is louder
const AP_B64={on:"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6tD1hcmMFhkwuTOYXB5q8uXJFOcgkQmWX3MvbRLz6xfvRrXER00buHa88SGJVLtW//uSZPeI9UNsQLPMM3IAAA0gAAABGKWy+g35gwgAADSAAAAEeQMQkqg5jZI5imLLqY7ZMV0uYcNlzyu0pYQn4HJaaJ0axDPD9bY/YQkJszXPzU8Pi2Xm9L3PqC04WCs8W6rBGMSyVjotFotJrCnFT7CHD/dNzvfMvSDAREBALoOKCNvELfUuGT6rJqqTKiAcpVxysa1CX3H5qC7cesvh3AeYYty4wlF8C91U8wxAXZbaXHRNMq4Yl1Y1hg2hHFjc1aqopiq53xjl16dfA3MB7qM7dcopeiXLSmnhismHVZ1GY1urGF0durpoZGVikvdrG7T1ypEeWLJjfo1qyNCrzTraQ+ZUP+nWIozPsVQREucW1/rv8iaXWXlhnji5xY5pcdYIDYqnMO1MQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVRgQBmqwQWSeaGKW4cJJQkZVEb8sksjpG6M3NLSfRIddFAZNVhRL1CegqI7TyRHRUiII9VaNQdWjqPo/DiJDJwv/pf/7kmT/j/ZWbD4DfmDyAAANIAAAARc9rvgM9YMAAAA0gAAABJZObroEq1k8ujVNfdSvYPYaqmsucqUrGJlW+etxMKCugfOXcXs3dTP02tJYO4D1LA9VmCscDsbyl1kxMV0So5c7nltV0btqrTLI8lravML3anq7Ojo9VdZk6pa6J9zU0cnT7UTbDyZ1lcenyQ2vE1C4jdTL4LCgTJBLajrKrK/ARRChAGJFUCC5qEwkUsi3lknkpcmI1JWmss1815OtE7K02Keclkpz152YpzYSBbR3KtE7STo1stsvlPJ1okjk1V/J10+Vs/tJyZE7Z7vhItE6yJTO2y25/UslMttaRKTmv6NMXMU+M8V5hI3Zk65//q0TkyMEilzRpiyJChVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+5Jk4Aj1xGw9kxxgwgAADSAAAAEQuZzvTCTGAAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV",off:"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B/2v/0nf/ypIelvrQwZVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//uSZOmIBBNovSk7MCJBYAeQBCJeDDUi6mYwYIivABwkEAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVQ=="};
const AP_BUF={on:null,off:null};
function loadApSounds(){
  if(!AC)return;
  for(const k of ['on','off']){
    if(AP_BUF[k])continue;
    try{
      const bin=atob(AP_B64[k]),ab=new ArrayBuffer(bin.length),u=new Uint8Array(ab);
      for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
      const ok=b=>{AP_BUF[k]=b;};
      const p=AC.decodeAudioData(ab,ok,()=>{});if(p&&p.catch)p.catch(()=>{});
    }catch(err){}
  }
}
function playAp(k){
  if(!AC||!master)return;
  const b=AP_BUF[k];if(!b){loadApSounds();return;}
  const s=AC.createBufferSource();s.buffer=b;const gn=AC.createGain();gn.gain.value=1.8;s.connect(gn);gn.connect(master);s.start(AC.currentTime+0.01);   // v7.1: FSD chime louder
}
function playApOn(){playAp('on');}
function playApOff(){playAp('off');}
/* turn signal: the supplied recording (switch noise removed), one click per flash */
const SIG_B64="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qqqqqqqqqqqq//tAxPiACXSxR+wkbKkylqi+sIAEqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqr/+1DE/IAQBJs9+awAQVYQ6D8nEgCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//sQxNYDwAABpBwAACAAADSAAAAEqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqo=";
let SIG_BUF=null;
function loadSigSound(){
  if(!AC||SIG_BUF)return;
  try{
    const bin=atob(SIG_B64),ab=new ArrayBuffer(bin.length),u=new Uint8Array(ab);
    for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
    const p=AC.decodeAudioData(ab,b=>{SIG_BUF=b;},()=>{});if(p&&p.catch)p.catch(()=>{});
  }catch(err){}
}
function playSigTick(){
  if(!AC||!master)return;
  if(!SIG_BUF){loadSigSound();return;}
  const s=AC.createBufferSource(),g=AC.createGain();s.buffer=SIG_BUF;g.gain.value=0.45;s.connect(g);g.connect(master);s.start(AC.currentTime+0.005);
}
/* Alert sounds: the two supplied recordings (embedded MP3). danger = something dangerous (wrong way, off-road, about to hit something); warning = a plain warning (reversing). */
const WARN_B64={danger:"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",warning:"SUQzBAAAAAAAVlREUkMAAAAGAAADMjAxNwBUSVQyAAAADAAAA3dhcm5pbmdfZngAVFJDSwAAAAMAAAMxAFRTU0UAAAAPAAADTGF2ZjU3LjU2LjEwMQAAAAAAAAAAAAAA//uQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAAYAAAo0AAUFBQUHh4eHigoKCgzMzMzPT09PUdHR0dRUVFRUVxcXFxmZmZmcHBwcHp6enqFhYWFj4+Pj4+ZmZmZo6Ojo66urq64uLi4wsLCwszMzMzM19fX1+Hh4eHr6+vr9fX19f////8AAAAATGF2YzU3LjY0AAAAAAAAAAAAAAAAJAaRAAAAAAAAKNDXzAB/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//uQZAAOwktor5gFT6wmzIVTACXoCI2S0FQCgAlmM9iCgIAAAAEDl6ookHQ0HDgmi////9CmHCguTdj/1MOME7E4bk4VF8F1FWjDCOv/mwh9gukVFQQAgVqR3wvV0lWmXsmjA4KyBNZVEZHydAAAkE56X9L+2v////9pD//mSAMv/2v/9FMUeDih+Yo8XIvUzDjuzGc///////////+QOHOjf///6nSIBwPpcgcDgcYQFCMcxCEExczCZzvyK+gcD4vcgoHGO2QhFqQnEwDF9TvIpiOIClyI//////////////////3eK/4lX//RJvk93hyDP//8s+EpJLP/k8tqLFz7RRx5AoZVyLmEVcuwotPA0XHoWeQY8V/07i7Vlh+AIAEDynFxcXzH8gUrcwURHhCE9AT/xlgSfl8l/LJe/IgLYW/8ggyCKv/C2ZHDsLhh/+wohWHAIAEU//zQT+ajjG+IKE7/+m7IqQFzl4uEQD2BGggUMjg2z/9iIbJ20UwLEHSNMOLDBaYNtw0QBoA5ANgH/v6CamZdNTKunFsA/IGq//uSRDeABE2DOwY2YACKbMdAyVAADC1zSbjzgAmFr+o3HnACM2RIeD4g8ag8DmDOi3g2OCv/////////5Lm/rE8bICfAFc8i4uTyAD5/GTIGOf/Ynz4rQo/bwNICCz49JGn/6w+hEhcAXUEE/32djQNjIiJTEDA2EGz//+GJCWNwvoGBw38NOC5gcvt/Q6mLi9MkDMuBYmFmyiM+F6AGAhdIz/9eoiaTUFGllUy+odAGWGEiYl8ZMkA2A3IeGQA5UOPIEh////4aEAQCAYCAYjAYEAIhDa/LGJ4TYWb84GsuIPv865ybK7B+C8dGvF4OBIMHRr4+Eh5AHrMVM8bzHnHIjfqWMZCCV3/lhuTzHshxX/5jee6O1NnvmNbX2+9f/n//PmPtXUvywSEcQEhrbM1iojEqTEm3/RgKUorzREYjQ//1fODqd42MAoQMPQ0aiOLjhQZKED8bujCYF5MmTUtR7FzkafoZdXj60e22fcyZ5w61b7440z5jXau7fPn/6/le//9/8/eifzh1OgIX+8V7KKzEINeN+YAfKHTFkKJHof/7kkQLAALuH9PvZWAIXIOqT+0sAQwcf1HtPSchhg5pPbelZIZBzvZfBc3mimffL2HkV0zt/b7tA7Vf+z4UYdWt4fw42zCj6klBuYME3inlS5oJCRyQ+/UFfsN3n05f1fsNefUCAMgR3EDgfJFAAA45rJWQEwaJbit+Lp3LFcUE5CZwzxIQiEMGtcp7uwBRuG0EcQYg2I+xnEMvWULW193x3DK/wSyFD+GMBmVB37TKAcSI2xjqD2tJgaaZ7i8/waO6H/Wz/hByzQwEEWnev6Il1MN3nCgCebI8YrPJ7Ojg7ULYGdUfkFFfGcoF9P+bKhOKCdV7/FKEo5/a7RKWphiJZiQfPeOOawbTcDje0qQYu4k8lLJRZV7ncWlSrLz1D1+PdM9Cl1Y6x4KIAAoa1ZGyAYj4tRQevK2xKPmQ06YuaSQcZms82qN+Z+7kYHCfq9fIthKRyEj3faj8/S2kkOeLP/oZGaXCosJaItWkkwiuZcBkN9VvrocK+U+VVDJpLGhQ8h+5gsuIkrE6AAEk1oCGgSVCsMyRykLAKERtxEAOI4H/+5JkC4gDnWbNy60VMD4Duh1kqWwNyM0wbHWlgQ+OqPWAndyAGYWCSY5DAijNRdoTw2KWH4FkUFQH3d+S3pyNTqKsXAlR2mLUjF3Q0jI+2H8u/r8vyzdUMZWKApzGKrVNKhnby/7M5u1+WqJ/tb69Le1uY850dWV90JaV0L7K3FBoAVg0t6MIASYGhnLbm9Li1geU1aWN0VnikExYqVnRHVjiwETajuFdsvO1P7DDWInsyKjYSsKskl//murXcgBQAAcNiAqqQ4YFASGDAxPOzFMtAIMEAeMAyIMEDJSmicsay88zQ4RmhpZddpUUpqeTNaLF0fh0U/0Uf8MJa////VrTWkpDUpOrdBR+VOiGwmoNxUy4nCk4Jaj7EEWb3TatY+fOsF6RU4wpNh02HQBuo2tWwQwgaIinoIaA8ErM2YXdhtS5qb+58rUeE1et9iYm7/9H4XBD9YajitESIc49/+vQw0ztVu/9DtMc7JG9qaYggHGAAAkBJj0JS4AMBIyBKR5hiHJ+dppniFpg6HpiiT5oyZAsA7IHOaxHbVLVjlOS//uSZBiBA/VIyzutHGJFw6ptYSpVkAlHLK80VokPCau08xWWZ+UjYzZrmK3xNhR861fWQUHSWESLZCd1n0T//9P1nAplQnWcJtEb+HX7b0/KkuWRQ/MWJKFNfdR3gbvmqwwDyuZH+ln4//o3P3rtCSfQaAClbarRABW4zWnZ3JoBoB11j5xjph7L6ERBQMve6HT3oTnriM//0bwzGrvQxiS3+Lw2gJjzgrahvmpZ7n6P//6e1datIBiA4AMwOgPwUAAzKDgIBWCAPDJVVGMIQGgwCgEjBqAoBRZJgZABQRArOYxIG6x+rHJZaocZTWwz+VZ27efBmEgh9/r8VRIo+dUr/84JDoZlaxOQ5RqwWaauca/lVyl6MWolrXa49QyED3XazMR0U4Pthczduv99ZxyYPl8+fLk5cAVm9jqjSDQfco08fJd9dXEnJu7jXvU5rEQh6LXV72CD+c2yX2GiYoOexqAu82p7nTCtiYxFkWFV3WL//y2nLc5foTUUgAKIq5JElIvlIBAAwAL+lsgAIzKlrNtAYLBIweODMIMKABAOEP/7kmQTAANyHU5rHDDgP0J6nTwpQ484uS8sbQVJBAYpfPGJhMxaLQy/0auwQ/fHd1o40lBaY2RYsLWPv/vP/5IdUsVV86Dx9RUjoLzZ2tybFiqhfc1KCsBFhpJOvIsKCzoo5qTaM0C5yRUgckSAAO2NwpABGK5D2u1LmGYiXur4XFGZUkZREhr36zZR38HnuuCOVev7Hqcx+buG4c7f////+QU0xJMfJGE2WNAADQLUBPUBvbfCRhFsgCCTU3rLMEDQqLigYECyyY1NxqvAb+x2EStQgIGljDF60oqAagxdV5tXknIiJnEh+We5ZB1R714wd/8iwyynRx96HhS3yDqX0IzVmMDTCd2S4r3YNNOY9mTSdaQ4Wz75pV7Rex/YIB80dc7fQUgBJiHZ3WtEMMI4TvQUK+ULZMOA+TGQ9keCxxIHhgETc6wXDJ4nenamOZUp9ZgOO5xNKzb57Vo//f//puZ6W1qVCIAHu8t0hSlta7nug3Nrw6Ca+Jqho3xFDNWO5XVQVCyB17taph5tL2jr1//B4vXvYy69IfP6ByZMndb/+5JkHYADemNR6yYUWDiByw09BhmP5Hkw7HuEAQGJ6PWBmdheXbo0y8qPQyrZ2MqMC2MxNPdm3N+jojVeh6916pZ7v5vt1Wj3ZdCmmWYystkRioYtrj1kHEQHtvbbAgGLCm09qKkyvQKPhajYiJxKLdEwZDgQFgGsqMa2gyQHWARqFNMSf/0Sabb//////7e0AMTKAABmMXWLhLoYECBmAeFQaIxThxcpAwFgovmpl0PB5QdBIqhNQTCn8rULly/vuxvKIO5LIm+zyO3GB0CpzVbE/KJ27W5vHWVzWssVHYxUwUSLkE1DgK/UHUg4DQjIqCZw6IwiICTzPljzQ9DJwLmM3++fnXWmCi3amizsNAcANtzWChhxNdvncfhlzMHyGME6G6O4ELYpGo3L6tQO/RBV5yvuaKoWgRLlA+zL3e8Xc0Pf//qd//S7//r+32rVCUEjIE9MghfmQJOYfDwfe7UaTCAYZC8YGEIazj6EAc+8mSJnaj9PLd+gi1upC87tynPTqCRqKowLImTaCvatSYgpqi3Ur/1Ie/7anqSUv2b3//uSZCiAA2FJzJMdaXA4Y7oZaSdYDTR1My9tR0Dejqq08J3eqV9bf/Wgp/U+YLSnBz1a3+jcgVc0V6xogMkEEAE9d5Bq5Yq3Ru6YsYaqZOGnC9T3q4BmVpHVMIn0/PazOp5zTIjgg/ob1b6lvo5H/09Frv////6UACICeRQEAKEAwrpS2HABQAA4YCYSJj8LLmuqZkYub60nudiwL7dmXFpaCEdxp7PbYskuMGsSvBG9H5O3Rql4Pk/NYkl0bpWpjw05IxckIiCnb6UpYKtN73jYePF3Lazum4Oz7E6wkh60SsISixqQMgIDOB4oUME/IwPxBN+VC+a3TbpV+AJQywi0iox+d/4XDP/43XYp1l3Ff////6fu1a1AZCORIUOBAIKSzkNaKoBZKDwYlCfhnJ8oCb0AGnaosELvfJzrs/fiuV4vqC8dJhVmoWwR/0bmoa+DI7p9XzTeQj1vc5/nGo6l8eKMOqIJ3jx+1qpRNplaKfIyWwGVKDjEzqwy5iBVi5ECFZW3ZYQAV4RCpeU9ArmiTCCaKC4VZ/VlFnO/m4hDuv/7kmREgANAMM0721HAOEUKvT0HV8zwdS5PcacA4A6rdPEdpmb/4nLfTltjycueeePeZNAwC7YYCc1/AgAFtS6U0jyjqYBYDxgkA8mkar6cAEYgHRpE5HmWITD5PBg8ufOkmIOq4qTl8a6LlIySWusNLVPqL7alIJPixG85/9iFOLEA4TYQSaOhhCyebqY5VckxQEJmATZp4jbsGX+4sZJCaJ1WGLLpGLAAGQVCTzMhzXWQ/ULf3VBSqZ2LyK5k505tsqMf//A8s6Xdf2lDv//////+jU9uu58/pQFBmoKDAOAFRjYSDgEy5AOBqNNoNI5+JTEpZMRLE9oUCgwM6eGtLX3nIzVwlFNd4RFuiaooJKW4qntLUg+dQMeoxHVv74nefbTCkHRUwNQlClnQLQw6p5NYuRKuNFFBmKpLmGzofyi3m8xsTSSYoLiMAHRzIaMgRL6LPZS0z4wYM2QJlFFMynKBU6lLxAtdCLjQz//4A1f6xdrtXTSv/////5Rv/srtYQe3/3+jbpchXTZ3RgBosEG2SBjTJIydqO8AUAUHRSL/+5JkY4ADfR1MM9xp0Dajqk1kqF8OFKVhrCWtMNyOqzTwqVZKyTjqhWKaF5cUJR9hsiifNDjVVZRpGDRcCzA8lK0Hqb0jTQOoGLkl6hShT2NCjBqzK23vY4VTTJXsjjwBa0v2YMIOFh4NjwcUNPh4YaCzEKoACy2wRsAMUJ9DfRGs4HesWszPIIxJ5NReUoepOUEsNf//Qjb26b17z/Mu//////Xlk/ykVakAAJRuEEzmRlQmvshgaZDhjNmfM7IIDEgWASGMKgwLgFfkPRVxpqdzjUwmkembKNXtRyTCma1TJ0DHpNOLTu0zIEbajAYEmKvyTpcqTlGmRwSfURgoVpIcPFy5S57u9DVsLPY8oZWs48817RVTEgy3NWtABgRtk2NAQwQKwMCpy1fw5ow5qMbnPB6aV//I2sc42UV2Os9v//////6cvtfPufQYAXSraJJS8QWArpXEGtnR+GOTuHRGLwu48tPMAhhMm2RmZMSejV3brxeksiqaLJQ676tUIBYmHWGiNJC9pvYrcbeVj1NODqtV6EgNcmxbNjOllyLe//uSZHuAA2AfzEscaVA2I6rNPQIri6hrN0yZbMEmCmc1l5jQan3qWl16x6XAEANyN1psgITxIoVaXVfyRxIVRBKNyiJ0c0KxhLEgxCIQKS+aZvY5/R4Ul1F3VDWq9lCDgGRIzRx7xSeuq0/////Fk3WP6HEMQBMABd7pvIGYs9xXTjFV/kZzfzFm2ttbbo8mX0MO2gA0VSHVEVjEVrAOAb/dlRupUQqCEpMoIyzDz2ZGxFRf/5pBIzJmhQkYSVBv/+dVnuMbkxA9hEyBO3W23RoiPlhprkVZRHy940u7bzAgQPYcbVeHZ4AEIifnvGn7GVLiwGdE9mptbN3L8REZhknbI8IFyhr97X2ZT3/v///qUHUlwDGAixiReWSbICEzvDfbCtulJMXZ/OlZALgH6VJi5j7U0GdIxVDC3X0XfMehNkZYwQEN5SC20O1VqIw4Ujf/XHGiR8CJF+il+76CGzSKq/b8oucjrc6wyFQOAQB0262w0gxINiQRaA8siW4FQscMfwknmijoZMklELCMKgImBpwlADs+30uy1Q0IyznnCP/7kkSWAAKiHdLrJVvYUeP67WTJe4o4d2nnma7xR46n9cMpoAGWr5nMZOwD4o//pIxWIFs0df35L6//+z63E06GOgAAAFTKDVFmX/ZIX/S4LPmFgXHP7bHsEBihkSIxv1AtaGZSy3KzKHzlkvZ837ZKeCLHNS3UXXPj8Q0HU6nOoa618VRt1f///o9ep0uktTN0/p2uzf38x9Z6+ps6bZvOvIFmlnLccuO2MKPipZsSBMACyxwIIgAl5tICMQJPQAGdW7fJ233MXJFKltZakBahMHb/TLZLlQ2O5Wf/9Bj//7HJR6LhZDPrEmQFRd1CxczfEIAIoAYYDIPpkGI9mrpJipCBrs3TrVsgmCmuztWUT+Wc7lTal9r7c/nC8zlQ3KUl29dXBpKP////Q1utC/TTTeh7MmupWrrZd1IsukZUG1sjdFec9u+qjHE4sBELXMnVFEGQAzfawQBkQSTBsTGxNwpvseN5aSFZFFOhtNgfmSqj///nDP//9IDbN1Vs/V///uarKNfWuyuiAANSAFBQTplpGL1TGX2WAfDC2WqMIjz/+5JksAgDcUnOY7tp4Djjqq08x4WNVSk1L22ngNyOrLSQlg4HBQz8Mztq0AQTblZT6i0YjED4fXrVbZAZkzQzMkFnHMiO6OjfdtuBZKaH////6kVdF7IJNrU3R0nW2nXvStnff162Mjg/Ne68DHRi1sTAKEMA7ABKmQALSywMMEMl7xTJzJdOQ7pwsOzQZ6YlkK+raaVEomD6//4TDP/0fGt/+7y///+u53PouFuuAcAnsKB0l5ICFImasYEgQJnJqlmFwBaMATGDSDYY8wEgsBZF7zH7UoklrDKetcsxrvbN10kXQaQqGqy+6mWvCKLf////7+zo/2rStdWijV+haktdMwZkVepCqo6aWLcVvxllb5RBi8JNdIJVoAcv1lgjQgMKsENP2iCPcOZr78SWxkqSdnypf9P/EJb/+tKGLUwROJxYUMpQwZ+c///oq/c2jNUgAXQGMwQkriYB1vMQW+HAoYTgKevIoaQg+YQiuIhbNITPCBfjDS2xP68UNZV70o5QUsE2L2GVGySiYfbSrLx8lOtJ6grRFK///6kbBj50//uSZMqAA2FJzMvcadA1o6rdPYU3jXErMKz6BcDhjux0wRz+aR+3+2/pb19zow7KR1d9bVBvpTZaTyoaF8TF3ANSj6hxB7RALL5QdNeoXlXaosZHkLEflG0wcscidmabDpNoDaKtNpVMqXtf/+Bpb//////zmrrt+9//8v/R+n/9CwBBVCAoACYDwDDepFqzDgEpgAAzGT2kIYSwKBgIADBAAZgQCFCQIzlMxhK7XRpo1KMLXLtRRYXlMkhMmibDA0q1JLRU1aKsexYD8mxio1//f1GOTCBAaEcOKK+1Cu86+2dSul9yo+qLdjfZbnQyPJcqzv+RdUse8m/cmwI5cPZJ3K0ECa3QWtIMmq4F6yOkfk+TUeRLYVhUMQgYRopsCFgwHCC3//GwEVb/upAzq5q3b/suyW1Sf6t8709fHV3f//+rSl2ilQAAoC8ATDbDoGSYJCwQBMSIMRJM0RZz1hFMEmgxuJDMBHDiQrG8D47cYfhYk4gXYUod25OVLuC47SPSZ/iPMDoA2Z7cvfyMf5H7upa2dxtjX/fmtvs7npdEef/7kmTmgAOXSk1TrRUwOihZsGwnchAdfTDPNFMBEqErtPEdNvmQa6xMDuU/3cc/9227PnbTwu98be22vY9aVYyAAuRtWpABJYLAuL9kgw1YbUxRbZZXOCcqruz93uKP+Yuse+e9PRCft8QTehbXsWK5ihv6P////nnLcL3vci+MiRS9A50O6EgKBtskUnOBTEyx9P6DRoJMiDy/KST7PGANGFCfkKi8mW0qpbchOGuXHdcora6Fhdk1BToGdSeixV84XBUEeWHitmI5LnbCnzjy//U0TsT04bsfmbkWu952V8GYLHPVvscjLZITEp5dRuJnWExH53ZCoeQDpWxgOAG8takZACJ2ExCcjCWlKRsLmEtMKIaE2NUqKQLSwExA1AjLD3OvPPFtobqbHhI0kEAzJ9OhBAiL6yk4aFW6xe2b//+EGaYHdtJtFTQABYCAMZQcMZBHMCwPCApTwBQFGBDBnnfDm340mL4xgUejAYpTOEGyYJE90CBmJMA7GGdiIpJGd7lgvtY1AkkuMMWNmr7YxLFrSfFIVdUC/R8bcbe80rf/+5Jk7AkDqibLy1xBQkIDuo08SU+PjW0szaRtyTUGKDT3mJx0OLHJe/6KDaGZk4RQcqPKI+Ial5EmgIbNk1kiByCRKJ5qWrtzCG/xTMHmRLJAZJYhyEZaJ9B3IoRq5cIP5DejAHKFwAh4gmgyGTuK2yj7Lo60lQIyjE2LlKUE5hhpTn8+3vU//oducWIINCIt3NQXDH9Nvx1vxdX7HztP/tV9PDkMAEFwYTDAAiBwBSqYYAGVAJwMAUaixAwGOqEIRJgbhImJkLgYM4ACLTeONTzktt2ozT0tFSFRey+eqLhuagfQWSdDT/QZNBwI0MySzs6ulX//pt0cUIbGoUT+FPY/KCbs3TsOF/eAkvhy6LMQe+s22VvVjWrRanx3dcvR6L/+//p4D3hcBNl11qiRLUqeWDLMNQRthVFhSPiPEvYvv6ZkqRXsZ954xYxM4CHHsx7mb6LA9+UfDFlX01PHwwZXCunl9Cv/9623Cj7raaoEAAmQ7EiRgwJDO3zTDLiAkBTC4RjufSDsjwyIsM+fAprlUEXzADqv5k8kGakEqyjd//uSZOqJBLNjysOvG3JBg7nJZSJiEIEVLS80c0kfi6t1gzWmQZqqsR0JR4oIwP1yyzOqKQvB0Omf//Qzpfm3SYiF110RtrWdzWPo1XVzJ1HKKJeHdwts13//vd7/dYqp9J8ml56au9hWJgzgAzNTOu3kYrEXVcNnzwzd0dfbzi6umky62TPgH3khtVRNacZP7GGaAyb+n/hXNf8icmu18XdQ8cKA4wwx4E/oCnr//0LraaZ33GlHEmAgDuBgtwEAiFwKAEAGYCgLBgMh9mWJFyYSIVJgPgXmHmEWY0YoxgagCoWLWcWUyymle+U1u5XimM1fvmqBuaJwwgV/rMUfQU+HUBhRf//0P0QovVXdhalFH0QPijKORWxaq5xy7KJlmdFF2F3kTMsYxQHYjMWx2TKjUaY5SrUdKW9lejjr0MlshMaJEozAQNEQ0lgjQgCkrQvpdqqSuE4tXrMQ04mFEKiigVT6Enaq9sHE6L4X/za26xO//7qx/ZJiJrXPM06en///YetfubWi+qoA8AgAZ2UfUig8gPEYgwpcLhTGRA1QYP/7kmTXgAO3Qs1ju1HSTgOqj2EqZxGhlSoPNLTJFY6svYecfqINSDphbAWmNkASRAkpBPK592/H5XVr7u1rBSL1I+pRoeU4qhDafV1rTbmgIO///qf0Fu1bLT6NBbVOjdndJa0EV1arqnEqC2Snp2tTaKLc1sb12v/+ryMGppX/6jl4iqM9rspImUANnhn1FEDELa4G6Uywf/W9diJeeUsgyR4Dvhb5nXkFbuuo7hi3//xHL//uvrN0f+rQyJXCl6///X72aRT1HKABgACKPnTEX+QngAcdOMBg1PReFMuAlHAgMXSGNEybAwZKww0cRclljhwk9P5IzDV1Am1W3tk9zbz9atWv/+fnOekCP/9WraBrmUOHPCekxDTDKUsCqLcM6lJATRZKhpg64o+96w48VFy05MqsATfay0RoQcyvMRlNO4I77SVrSWKScm1aH7HH0ezoIW/1p+FRfxJ/RSXQBFPPNRNKDyzyrflv//5VFYlSVTc5UWowAWAAKQATAgJiIa0yiUAmvkoJGBIWnzBhms4mmHoumFA1mTyNAoYGWRT/+5JkyogD3kpLs15pYj9jqz88ymmNsHUzTPXkwQeOrLT0nHaH4q+9LR4boKS7skj7smyk63H0YJVf0FXdq1hgEU/039vkI2t2ZD0OZDkJ96rRrpIjo63uz6NuulatdHsZlLMq+ux2RqplfMSTZ0g1ErXljo2g1gA26eRi4ki5kMnqQOxkIDr+TQo9D3GEcN9f9RIHnF/0//gksTsrb//5oX/7ff986piURWkq1OkAAAFRIo0gBOYNCGwhfYgAIRAyFxwNAYaP9cjDwYEDRpy6LRrZ6WSQM+stjVauC4HMLmtUaKNmjsRAHkb/Rqoaa7CoSn1etql2yhE40k0eQEXCgvex908yIIleKJ7hymRK4YKjKnely1PeNqeKIFgseFGIaXERkQAbpNAAVFA3aljURAiQ6MZk8Le7/bDuMxu5D8/YTVCmAI5qJ/+gcFxV/2IQfH1vzab//////2sV0e2mCAAN0LCpIJSNhVKa4mYwNL5RczOjyvHiS6sTZnDMVbG8UjAcQYQkLfQJwbjiaUVqYOCb1/v/++Gyz0smiz3aSoO9//uSZNQAA95dTNOtFMA4QmrcMaghjtCjN67s5wDtDujlgZWmgTUCJ40TPWHGmzhszltrxg4qxmjUhinSmnceei4K3KYh6xYWDrBWgHEAA1lkt2iJDJy8NYhFMZGwj408yW3ql8gYYCm5STcYLB5cmIGBt6xGFuKoFym5i6ncfMbf/u///+9z3c/mkogAAOhWdMRHlNmLSGgxMkCHBRFnw62GjdPGYXQmrANGHZ1GQQmmIYDGCwQjx+mKIHmHQNlAYi8RbICJPYC8XlEJwZiWBV1mCEnSFYQYSKKGWOMlP0oyYIxagSGKEwaGYJbKCIaWpfL5fxSm5lWrU2v//dllVr41Q01Xm9Vv///2euMrmmh5Yzw01XlXeOP////ppPHAHZpZUdf6Qayzy3rdLc//////a7TvrVjcAS2MtHpY1rPH8dflV////////+CnJgmC4CmX6lbuy50dQBOw1qtfq6yu7/e6XGtl/////////+61ZJRH8/r06n06mUyGQJAz4umOGKmy8pfglBo4rBQ8j+zYEjQYXMUJNOJZK/QGgVSPM//7kmTgAANMIM3tZSAAQAFKX6eYARzBnQ453IADYyVpdzWQAk4C0TlDYo05YZHseLhD0Ok6a0EyH/Txj5etkEHOBKIHilKmHKnxdZ43wh1grrS2LS2MzUv1LJuu3BvGKPvNQw+M3dnJfaltfOV15+IXXmb6HHbae5EbppVM1KCnpL2Fzt2X0lvUvlEIltNJnki0YvT05LZVVpalf7HZ2vMXr96zjIN5UFmXyPG3CrGzIMg0LCN0oB6bRyAYAZQwXDBoFhKIyQPHf///+mqMizWvK3gMJatbpwGuQtQJnSmULQCrFLUpIsiLihqhkngm6ISDlHqHqJ0W4W4XIuR1IccpooaaJouLErowlO///////1f+/+v4nAkuIMMSYtRkQIEHypw3gVSufnKdMcvKLeog6r6UJuJ3BCwuzAgxXQUoNT4GjnOBkumFhKNQhpJ1Z7YlORFjzgEeQmZRrtyq8q67v2FssYStzA0hrnEkTJ0maErci4S1y2rMEUlAkwmvgGBzI28hy3///////7KOMl//+24RSmf//+bLJVPLJWjMwS//+5Jkao8CexbDB2HgAFWCWavnjAAJoZr+DADTySuHpJA3pMD//Oq85KyOMlzc7JGhMlEgbF5oMFbMnErBRoESHAk1tkjCjBnVYN4elATSRNKgiS3EsKmv1Y2qyAgKIoNA0VBYOxEBYldKjHxFLAV0Oyx7KugqdkiWSh3KvqPRL01Py26JS2d+GtcsdhACAADs5TBQwI5Ha3//////////6YBQMma1Cz416ImxS7CIVNf/Osia5CJSJqX4iDU41L/+KQJNilnfaFnxVQ8iagiVUeKZuRJimMaIhSS11gSDSaFAGjolIlv+rA3iqH4pxbcoXZiwr/Fmahf/F+zxTiwr/+z/9cqdQIXRFUHTryz4KgqAlNb1usKDLAj63recYz//askl6b1///vVor5hUy6Y3kebdbZzSPNGZU8iUkkl22Q4TCni6lEZxvqBVuEel9fW62q+YW5qhgAz///////////+tstsC/o7OkW4P0TklBxpR32E/jBPlOM8TxkNL8TEqS2HGgEEcI9QQ0FEFCEfTEFNRTMuOTkuNaqqqqqqqqqq//uSZIsO4q1nt8BATHAvgBd9ACIACNmipmAB8+DgtFXMAD6+qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqkxBTUUzLjk5LjWqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqv/7kmRAj/AAAGkAAAAIAAANIAAAAQAAAaQAAAAgAAA0gAAABKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqo="};
const WARN_BUF={danger:null,warning:null},WARN_BUSY={danger:0,warning:0};
function loadWarnSounds(){
  if(!AC)return;
  for(const k of ['danger','warning']){
    if(WARN_BUF[k])continue;
    try{
      const bin=atob(WARN_B64[k]),ab=new ArrayBuffer(bin.length),u=new Uint8Array(ab);
      for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
      const ok=b=>{WARN_BUF[k]=b;};
      const p=AC.decodeAudioData(ab,ok,()=>{});if(p&&p.catch)p.catch(()=>{});
    }catch(err){}
  }
}
const REV_B64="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";
let REV_BUF=null,REV={s:null,g:null};
function loadRevSound(){
  if(!AC||REV_BUF)return;
  try{
    const bin=atob(REV_B64),ab=new ArrayBuffer(bin.length),u=new Uint8Array(ab);
    for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
    const p=AC.decodeAudioData(ab,b=>{REV_BUF=b;},()=>{});if(p&&p.catch)p.catch(()=>{});
  }catch(err){}
}
/* reverse sound: the supplied recording loops while reversing; it plays (and pitches) faster the faster the car reverses */
function updateRevSound(on,speed){
  if(!AC||!master)return;
  if(on){
    if(!REV_BUF){loadRevSound();return;}
    const t=AC.currentTime,rate=clamp(0.75+speed*0.07,0.75,2.2);
    if(!REV.s){
      const s=AC.createBufferSource(),g=AC.createGain();
      s.buffer=REV_BUF;s.loop=true;s.playbackRate.value=rate;
      g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime(2.0,t+0.15);
      s.connect(g);g.connect(master);s.start(t);REV.s=s;REV.g=g;
    }else REV.s.playbackRate.setTargetAtTime(rate,t,0.1);
  }else if(REV.s){
    const t=AC.currentTime,s=REV.s,g=REV.g;REV.s=REV.g=null;
    try{g.gain.cancelScheduledValues(t);g.gain.setValueAtTime(Math.max(g.gain.value,0.0001),t);
      g.gain.exponentialRampToValueAtTime(0.0001,t+0.12);s.stop(t+0.14);}catch(e){}
  }
}
const WARN_ACT={danger:null,warning:null};
function playWarnSound(k,gap,owner,vol){   // smooth: soft fade-in / fade-out on every play; gap = extra silence (s) before it may repeat
  if(!AC||!master)return;
  const b=WARN_BUF[k];if(!b){loadWarnSounds();return;}
  const now=AC.currentTime;if(now<WARN_BUSY[k])return;
  WARN_BUSY[k]=now+b.duration+(gap||0);
  const s=AC.createBufferSource(),g=AC.createGain(),t=now+0.01,d=b.duration;
  s.buffer=b;
  g.gain.setValueAtTime(vol||0.5,t);   // danger clip is -9 LUFS raw: 0.5 brings it near the -16 LUFS autopilot chimes
  //   // plays the recording untouched (no fade at the loop point); fading happens only when cut off
  s.connect(g);g.connect(master);s.start(t);
  const a={s:s,g:g,owner:owner};WARN_ACT[k]=a;
  s.onended=()=>{if(WARN_ACT[k]===a)WARN_ACT[k]=null;};
}
function stopWarnSound(k,owner){   // warning gone: cut the clip off mid-way with a short fade so it doesn't click
  const a=WARN_ACT[k];if(!a||(owner&&a.owner!==owner))return;
  WARN_ACT[k]=null;WARN_BUSY[k]=0;
  try{const t=AC.currentTime;a.g.gain.cancelScheduledValues(t);a.g.gain.setValueAtTime(Math.max(a.g.gain.value,0.0001),t);
    a.g.gain.exponentialRampToValueAtTime(0.0001,t+0.12);a.s.stop(t+0.14);}catch(e){}
}
const sfxLast={};
function playSfx(kind,k){
  if(!AC||!master||!A.nbuf)return;
  const t=AC.currentTime;if(t-(sfxLast[kind]||-9)<(kind==='crash'?0.3:0.12))return;sfxLast[kind]=t;
  k=clamp(k,0.15,1);
  const big=kind==='crash',dur=big?0.9:(kind==='rail'?0.5:0.22);
  const n=AC.createBufferSource();n.buffer=A.nbuf;
  const f=AC.createBiquadFilter(),g=AC.createGain();
  f.type=kind==='crash'?'lowpass':'bandpass';f.frequency.value=big?1400:(kind==='rail'?2400:1500);
  g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime((big?0.9:0.5)*k,t+0.005);g.gain.exponentialRampToValueAtTime(0.001,t+dur);
  n.connect(f);f.connect(g);g.connect(master);n.start(t,Math.random());n.stop(t+dur+0.05);
  const o=AC.createOscillator(),og=AC.createGain();o.type='sine';
  o.frequency.setValueAtTime(big?140:200,t);o.frequency.exponentialRampToValueAtTime(40,t+0.35);
  og.gain.setValueAtTime(0.0001,t);og.gain.linearRampToValueAtTime((big?0.9:0.35)*k,t+0.005);og.gain.exponentialRampToValueAtTime(0.001,t+0.4);
  o.connect(og);og.connect(master);o.start(t);o.stop(t+0.45);
  if(big||kind==='rail'){
    const fr=big?190:560;
    [fr,fr*1.51].forEach((fq,i)=>{
      const mo=AC.createOscillator(),mg=AC.createGain();mo.type='triangle';mo.frequency.value=fq;
      mg.gain.setValueAtTime(0.0001,t);mg.gain.linearRampToValueAtTime(0.18*k*(i?0.6:1),t+0.004);mg.gain.exponentialRampToValueAtTime(0.001,t+0.55);
      mo.connect(mg);mg.connect(master);mo.start(t);mo.stop(t+0.6);
    });
  }
}
function updateAudio(dt){
  if(!AC)return;
  const t=AC.currentTime,v=Math.abs(car.vf),thr=car.thr,ev=!!PW.isEV,au=PW.aud;
  A.gasBus.gain.setTargetAtTime(ev?0:1,t,0.08);A.evBus.gain.setTargetAtTime(ev?1:0,t,0.08);
  if(ev){
    // pitch follows road speed directly (single-speed gearbox), louder under load and while regenerating
    const f=au.f0+v*au.fv+thr*au.ft;
    A.v1.frequency.setTargetAtTime(f,t,0.05);A.v2.frequency.setTargetAtTime(f*2,t,0.05);
    const g=(clamp(v/5,0,1)*(0.022+thr*0.03+Math.min(v/50,1)*0.012)+(car.regen?clamp(v/8,0,1)*0.014:0)+0.003)*au.gain;
    A.vg.gain.setTargetAtTime(g,t,0.08);
    A.vf.frequency.setTargetAtTime(700+v*22,t,0.1);
  }else{
    const rpm=gasRpm(v);
    const f=au.f0+rpm*au.fr+thr*au.ft;
    A.e1.frequency.setTargetAtTime(f,t,0.06);A.e2.frequency.setTargetAtTime(f*0.5,t,0.06);
    A.ef.frequency.setTargetAtTime(au.lp0+rpm*au.lpr+thr*au.lpt,t,0.08);
    A.eg.gain.setTargetAtTime((0.03+thr*0.05+rpm*0.02)*au.gain*(car.shiftT>0?0.35:1),t,0.05);
    A.lfoD.gain.setTargetAtTime(au.lfo,t,0.2);A.lfo.frequency.setTargetAtTime(au.lfoF*(0.5+rpm*1.6),t,0.1);
  }
  updateRevSound(ev&&car.vf<-0.4,-car.vf);   // reverse alert (EV)
  // v4.4: wind is a soft, low background hush (quieter, darker, slow to swell) so the drive stays chill
  A.wg.gain.setTargetAtTime((0.009+Math.pow(v/50,1.5)*0.085)*VC.wind,t,0.5);
  A.wf.frequency.setTargetAtTime(220+v*14,t,0.5);
  A.rg.gain.setTargetAtTime(biome.id==='snow'?rainAmt*0.015:rainAmt*0.1+stormAmt*0.07,t,0.2);
  A.skg.gain.setTargetAtTime(car.skid*0.2,t,0.05);A.skf.frequency.setTargetAtTime(1300+v*22+car.slip*60,t,0.08);
  A.skog.gain.setTargetAtTime(car.skid*car.skid*0.05,t,0.06);A.sko.frequency.setTargetAtTime(820+v*16+car.slip*40,t,0.08);
}

/* =====================================================================
   HUD
   ===================================================================== */
const GA0=-120,GA1=120;
function gpt(a,r){const t=a*Math.PI/180;return [100+r*Math.sin(t),100-r*Math.cos(t)];}
function garc(a0,a1,r){
  const p=gpt(a0,r),q=gpt(a1,r);
  return 'M'+p[0].toFixed(2)+' '+p[1].toFixed(2)+'A'+r+' '+r+' 0 '+((a1-a0)>180?1:0)+' 1 '+q[0].toFixed(2)+' '+q[1].toFixed(2);
}
function buildGauge(svg,o){
  const R=78;
  let h='<defs><linearGradient id="'+o.id+'Grad" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="'+o.c1+'"/><stop offset="1" stop-color="'+o.c2+'"/></linearGradient></defs>';
  h+='<circle cx="100" cy="100" r="96" class="gFace"/>';
  h+='<path d="'+garc(GA0,GA1,R)+'" class="gTrack"/>';
  if(o.redFrom!=null)h+='<path d="'+garc(GA0+(GA1-GA0)*o.redFrom/o.max,GA1,R)+'" class="gRed"/>';
  h+='<path id="'+o.id+'Prog" d="'+garc(GA0,GA1,R)+'" pathLength="100" stroke="url(#'+o.id+'Grad)" class="gProg" stroke-dasharray="0 100"/>';
  for(let v=0;v<=o.max+1e-6;v+=o.minor){
    const a=GA0+(GA1-GA0)*v/o.max,major=Math.abs(v/o.major-Math.round(v/o.major))<1e-6;
    const red=o.redFrom!=null&&v>=o.redFrom-1e-6?' red':'';
    const p=gpt(a,major?62:67),q=gpt(a,73);
    h+='<line x1="'+p[0].toFixed(2)+'" y1="'+p[1].toFixed(2)+'" x2="'+q[0].toFixed(2)+'" y2="'+q[1].toFixed(2)+'" class="'+(major?'tkM':'tk')+red+'"/>';
    if(major){const t=gpt(a,50);h+='<text x="'+t[0].toFixed(2)+'" y="'+t[1].toFixed(2)+'" class="gNum" text-anchor="middle" dominant-baseline="central">'+o.fmt(v)+'</text>';}
  }
  h+='<text x="100" y="146" class="gLbl" text-anchor="middle">'+o.label+'</text>';
  h+='<g id="'+o.id+'Needle" class="gNeedle" transform="rotate(-120 100 100)"><polygon points="100,28 103,104 97,104"/></g>';
  h+='<circle cx="100" cy="100" r="7" class="gHub"/>';
  svg.innerHTML=h;
  return {prog:document.getElementById(o.id+'Prog'),needle:document.getElementById(o.id+'Needle')};
}
const GE={tach:null,spd:null,spdMax:280};
function buildSpeedGauge(){GE.spdMax=(UF!==1)?180:280;}   // v8.0: no analog speed dial any more (digital readout on the left)
buildSpeedGauge();
function buildTach(){
  const c=VC.tach[PW.isEV?'ev':'gas'],svg=$('gTach'),R=82,id='gtach',c1=PW.isEV?'#2fd27a':'#5b86ff',c2=PW.isEV?'#8ff0bd':'#b8ccff';
  let s='<defs><linearGradient id="'+id+'Grad" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="'+c1+'"/><stop offset="1" stop-color="'+c2+'"/></linearGradient></defs>';
  s+='<path d="'+garc(GA0,GA1,R)+'" class="gTrack"/>';
  if(c.redFrom!=null)s+='<path d="'+garc(GA0+(GA1-GA0)*c.redFrom/c.max,GA1,R)+'" class="gRed"/>';
  s+='<path id="'+id+'Prog" d="'+garc(GA0,GA1,R)+'" pathLength="100" stroke="url(#'+id+'Grad)" class="gProg" stroke-dasharray="0 100"/>';
  // v8.2: minimalist dial: no needle or numbers, one dot per major step, the value in the middle, a knob riding the arc
  for(let v=0;v<=c.max+1e-6;v+=c.major){const a=GA0+(GA1-GA0)*v/c.max,q=gpt(a,67),red=c.redFrom!=null&&v>=c.redFrom-1e-6;
    s+='<circle cx="'+q[0].toFixed(2)+'" cy="'+q[1].toFixed(2)+'" r="1.6" class="gMark'+(red?' red':'')+'"/>';}
  s+='<text id="'+id+'Val" x="100" y="100" class="gBig" text-anchor="middle" dominant-baseline="central">0</text>';
  s+='<text x="100" y="131" class="gLbl" text-anchor="middle">'+(PW.isEV?'KW':'RPM \u00d7 1000')+'</text>';
  if(!PW.isEV)s+='<rect x="80" y="141" width="40" height="26" rx="13" class="gGearBg"/><text id="'+id+'Gear" x="100" y="154.5" class="gGear" text-anchor="middle" dominant-baseline="central">N</text>';
  s+='<g id="'+id+'Needle" transform="rotate(-120 100 100)"><circle cx="100" cy="'+(100-R)+'" r="5.5" class="gKnob"/></g>';
  svg.innerHTML=s;
  GE.tach={prog:document.getElementById(id+'Prog'),needle:document.getElementById(id+'Needle'),gear:document.getElementById(id+'Gear'),val:document.getElementById(id+'Val'),max:c.max,ev:PW.isEV,gs:'',vs:''};
}
function setGauge(g,f){
  f=clamp(f,0,1);
  g.prog.setAttribute('stroke-dasharray',(f*100).toFixed(2)+' 100');
  g.needle.setAttribute('transform','rotate('+(GA0+(GA1-GA0)*f).toFixed(2)+' 100 100)');
}

/* ---------------- Tesla screen: scaling, canvases, theme ---------------- */
let TSK=1;
function fitTesla(){
  const W=innerWidth,H=innerHeight,dpr=Math.min(devicePixelRatio||1,2);
  const tilt=document.body.classList.contains('tilt-mode');
  const pedal=tilt?($('srTiltPedals')?.getBoundingClientRect().height || Math.min(H*0.28,270)):0;
  const accelWidth=tilt?($('srTiltPedals .srPedal.accel')?.getBoundingClientRect().width || 190):0;
  if(tilt)document.documentElement.style.setProperty('--sr-tilt-widget-width',`${accelWidth}px`);
  const available=H-88-72-(tilt?pedal+18:124);
  // Reserve space for the music card and gap before sizing the map.
  const music=$('musicCard');
  const musicHeight=!tilt && music ? music.getBoundingClientRect().height : 0;
  const mapLimit=tilt?Infinity:Math.max(0,380-musicHeight-12);
  const ms=clamp(Math.min(W*0.34/460,tilt?accelWidth/460:420/460,available/396,mapLimit/396),0.05,1.15); // fit the right-hand widgets to the remaining height
  document.documentElement.style.setProperty('--ms',ms.toFixed(4));
  // Park action pills are outside the scaled map canvas. Size them against
  // the dashboard's actual available width rather than shrinking them with
  // the map's height-driven scale factor.
  const parkLabelWidth=tilt?accelWidth:420;
  const parkLabelScale=clamp(parkLabelWidth/230,0.72,1.15);
  document.documentElement.style.setProperty('--park-label-scale',parkLabelScale.toFixed(4));
  TSK=ms*dpr;
  const mc=$('mapCv');mc.width=Math.round(460*TSK);mc.height=Math.round(396*TSK);
  if(VZ.ok)VZ.resize(Math.round(W*dpr),Math.round(H*dpr),dpr);   // the 3D view spans the whole viewport
}
window.addEventListener('resize',fitTesla);

/* ---------------- procedural map tiles (neighbourhood streets, parks, water) ---------------- */
const MCOL={
  light:{laneMark:'#c9ccd3',obs:{hills:'#b9d2ae',forest:'#9fbea0',desert:'#d8c3a2',snow:'#c9d6e3',coastal:'#b6d1d4',city:'#aeb5bb'},land:{hills:'#e6e8e4',forest:'#dce7d9',desert:'#ece7de',snow:'#eff2f6',coastal:'#dce9e8',city:'#e6e8e9'},park:'#d5e6cd',water:'#cde0ee',street:'#fafafb',streetEdge:'rgba(0,0,0,.05)',hwy:'#ffffff',hwyEdge:'#c9cacf',txt:'#6a6d74',halo:'rgba(255,255,255,.85)',route:'#3e6ae1',routeEdge:'#ffffff',roadFill:'#ffffff',roadEdge:'#c3c5cb',shield:'#ffffff',shieldTx:'#2a2d33'},
  dark:{laneMark:'#7c808a',obs:{hills:'#34493a',forest:'#263e2c',desert:'#4a4338',snow:'#3d4650',coastal:'#294a55',city:'#454c52'},land:{hills:'#26292a',forest:'#202c24',desert:'#2b2927',snow:'#292d32',coastal:'#1f3036',city:'#292d31'},park:'#2a3a2f',water:'#223242',street:'#3a3c42',streetEdge:'rgba(0,0,0,.25)',hwy:'#4d5058',hwyEdge:'#17181b',txt:'#a6a9b1',halo:'rgba(20,21,24,.85)',route:'#4f7dff',routeEdge:'#14151a',roadFill:'#50535b',roadEdge:'#17181b',shield:'#2d2f35',shieldTx:'#eceef2'}};
const MP={cy:198,S:0.17,dark:false,frame:0,px:0,py:0,drag:false,idle:0,lx:0,ly:0};
/* ---------------- map drawing ---------------- */
const mctx=$('mapCv').getContext('2d');
/* drag the map to look around (park + drive); double-click re-centres */
(function(){
  const mc=$('mapCv');
  mc.addEventListener('pointerdown',e=>{MP.drag=true;MP.idle=0;MP.lx=e.clientX;MP.ly=e.clientY;mc.classList.add('dragging');try{mc.setPointerCapture(e.pointerId);}catch(_){}});
  mc.addEventListener('pointermove',e=>{
    if(!MP.drag)return;
    const s=mc.getBoundingClientRect().width/460||1;
    MP.px=clamp(MP.px+(e.clientX-MP.lx)/s,-400,400);MP.py=clamp(MP.py+(e.clientY-MP.ly)/s,-400,400);
    MP.lx=e.clientX;MP.ly=e.clientY;MP.idle=0;
  });
  const end=()=>{MP.drag=false;MP.idle=0;mc.classList.remove('dragging');};
  mc.addEventListener('pointerup',end);mc.addEventListener('pointercancel',end);
  mc.addEventListener('dblclick',()=>{MP.px=MP.py=0;});
})();
const FARO=new Map();let farBiome='';
/* v8.2: map scenery beyond the loaded 3D chunks (the map reaches ~2.6 km ahead / 1 km behind, the 3D world only ~1.6 km / 0.5 km), so it is never cut off */
function farObs(q){
  if(farBiome!==biome.id){FARO.clear();farBiome=biome.id;}
  let a=FARO.get(q);if(a)return a;
  ensurePoints(q*N+N+4);
  const biomeSeed={hills:11,forest:17,desert:23,snow:31,coastal:37,city:43};
  const rnd=mulberry32(q*77003+(biomeSeed[biome.id]||11)),n=biome.id==='desert'?20:biome.id==='city'?0:biome.id==='forest'?44:biome.id==='coastal'?28:26;a=[];
  for(let k=0;k<n;k++){
    const rr=rnd()*N,ri=Math.floor(rr),fr=rr-ri,p=pts[q*N+ri],qq=pts[q*N+ri+1],side=rnd()<0.5?-1:1,d=side*(8+Math.pow(rnd(),1.6)*95),hh=lerp(p.h,qq.h,fr);
    a.push({x:lerp(p.x,qq.x,fr)+(-Math.cos(hh))*d,z:lerp(p.z,qq.z,fr)+Math.sin(hh)*d,r:0.4*(0.8+rnd()*1.1)});
  }
  if(FARO.size>500)FARO.delete(FARO.keys().next().value);
  FARO.set(q,a);return a;
}
function drawMap(dt){
  const k=TSK,W=460*k,H=396*k,C=MCOL[VZ.dark?'dark':'light'],c=mctx;
  const kmh=Math.abs(car.vf)*3.6;
  MP.S+=(lerp(0.19,0.11,clamp(kmh/150,0,1))-MP.S)*Math.min(1,dt*1.4);
  MP.cy+=((scrMode==='park'?198:286)-MP.cy)*Math.min(1,dt*3);
  if(scrMode==='drive'&&!MP.drag&&(MP.px||MP.py)){   // while driving, the map re-centres on the car a few seconds after you let go
    MP.idle+=dt;
    if(MP.idle>6){const f=Math.exp(-dt*4);MP.px*=f;MP.py*=f;if(Math.abs(MP.px)<0.3&&Math.abs(MP.py)<0.3)MP.px=MP.py=0;}
  }
  const Sk=MP.S*k,cx=(230+MP.px)*k,cy=(MP.cy+MP.py)*k,ch=Math.cos(car.h),sh=Math.sin(car.h);
  c.setTransform(1,0,0,1,0,0);
  c.fillStyle=C.land[biome.id]||C.land.hills;c.fillRect(0,0,W,H);
  const px=(x,z)=>{const dx=x-car.x,dz=z-car.z;return [cx-(dx*ch-dz*sh)*Sk,cy-(dx*sh+dz*ch)*Sk];};
  // real scenery: the trees, rocks and cacti that actually stand beside the road in the 3D world
  {
    const cci=Math.floor(car.idx/N),oc=MCOL[VZ.dark?'dark':'light'].obs[biome.id]||'#8c93a0';
    const rr=(H-cy)/Sk+80;
    for(let q=cci-Math.ceil(rr/(STEP*N))-1;q<=cci+Math.ceil(cy/Sk/(STEP*N))+2;q++){
      const chk=chunks.get(q),list=chk?chk.obs:(q>=0?farObs(q):null);if(!list)continue;
      for(const o of list){
        const p=px(o.x,o.z);if(p[0]<-6*k||p[0]>W+6*k||p[1]<-6*k||p[1]>H+6*k)continue;
        c.fillStyle=oc;c.beginPath();c.arc(p[0],p[1],Math.max(1.3*k,o.r*Sk*1.3),0,6.283);c.fill();
      }
    }
  }
  // route = the road itself
  const ahead=Math.min(900,Math.max(0,Math.ceil(cy/Sk/STEP))+14),backM=clamp((H-cy)/Sk+60,60,3500),i0=Math.max(0,car.idx-Math.ceil(backM/STEP)),i1=car.idx+ahead;
  ensurePoints(i1+4);
  const step=clamp(Math.round(2.4/(Sk*STEP)),1,8),P=[];let ci=-1;
  for(let i=i0;i<=i1;i+=step){const p=pts[i];if(ci<0&&i>=car.idx)ci=P.length;P.push(px(p.x,p.z));}
  if(ci<0)ci=0;
  const path=(from,w,col,start)=>{
    c.beginPath();let first=true;
    if(start){c.moveTo(cx,cy);first=false;}
    for(let i=from;i<P.length;i++){if(first){c.moveTo(P[i][0],P[i][1]);first=false;}else c.lineTo(P[i][0],P[i][1]);}
    c.lineWidth=w;c.strokeStyle=col;c.stroke();
  };
  c.lineCap='round';c.lineJoin='round';
  path(0,9*k,C.roadEdge,false);path(0,6.4*k,C.roadFill,false);
  // real lane markings: the dashed centre line follows the actual road
  c.setLineDash([5*k,6*k]);c.lineCap='butt';path(0,1.1*k,C.laneMark,false);c.setLineDash([]);c.lineCap='round';
  path(ci,8.2*k,C.routeEdge,true);path(ci,5.4*k,C.route,true);
  // car arrow
  c.fillStyle='#e82127';c.strokeStyle='#fff';c.lineWidth=2.2*k;c.beginPath();
  c.moveTo(cx,cy-12*k);c.lineTo(cx+8.5*k,cy+9*k);c.lineTo(cx,cy+4.5*k);c.lineTo(cx-8.5*k,cy+9*k);c.closePath();c.stroke();c.fill();
}

/* ---------------- HUD state + helpers ---------------- */
let hudT=0,dSpd=0,dRpm=0.11,dThr=0,dReg=0,dPw=0,parkT=0,scrMode='park',energy=90,tripT=0,tripM=0,hudForce=true,darkUI=false,navT=0,apKey='',pillTxt='',pillKey='';
let themeMode='auto';try{const t=localStorage.getItem('slowroads.theme');if(t==='auto'||t==='light'||t==='dark')themeMode=t;}catch(e){}   // v7.9.1: Auto (follows the time of day) is the default
let dBrk=0;
function syncThemeSeg(){document.querySelectorAll('#themeSeg button').forEach(b=>b.classList.toggle('on',b.dataset.th===themeMode));}
function setTheme(m){themeMode=m;try{localStorage.setItem('slowroads.theme',m);}catch(e){}syncThemeSeg();hudForce=true;toast('Theme: '+m);}
document.querySelectorAll('#themeSeg button').forEach(b=>b.addEventListener('click',()=>setTheme(b.dataset.th)));syncThemeSeg();
const clim={l:22,r:22};
const R_=id=>$(id);
const mediaTitle=document.querySelectorAll('.mTitle'),mediaSub=document.querySelectorAll('.mSub'),mediaScene=document.querySelectorAll('.mScene'),mediaProg=document.querySelectorAll('.mProg'),mediaPlay=document.querySelectorAll('.mPlay');
const ICON_PAUSE='<m3e-icon name="pause" variant="rounded" filled></m3e-icon>',ICON_PLAY='<m3e-icon name="play_arrow" variant="rounded" filled></m3e-icon>';
let playIcon='';
const fmt12=h=>{const hh=Math.floor(h)%24,mm=Math.floor((h-Math.floor(h))*60),ap=hh<12?'am':'pm';return ((hh%12)||12)+':'+(mm<10?'0':'')+mm+' '+ap;};
const fmtDist=m=>UF===1?(m<950?Math.round(m/10)*10+' m':(m/1000).toFixed(1)+' km'):(m*3.28084<500?Math.round(m*3.28084/10)*10+' ft':(m/1609.34).toFixed(1)+' mi');
const fmtTemp=c=>UF===1?c.toFixed(1)+'°C':Math.round(c*9/5+32)+'°F';
const NAV_PATH={straight:'M12 21V5M5.5 11.5 12 5l6.5 6.5',left:'M16 21v-8q0-4-4-4H5M9 5l-4 4 4 4',right:'M8 21v-8q0-4 4-4h7M15 5l4 4-4 4'};
function lidLabels(){const a=$('frunkAct'),b=$('trunkAct');if(a)a.textContent=VZ.fT?'Close':'Open';if(b)b.textContent=VZ.tT?'Close':'Open';}
function syncUnitSeg(){document.querySelectorAll('#unitSeg button').forEach(b=>b.classList.toggle('on',(b.dataset.u==='mph')===useMph));}
function setUnits(mph){
  if(mph===useMph){syncUnitSeg();return;}
  useMph=mph;UF=useMph?0.621371:1;UL=useMph?'mph':'km/h';
  try{localStorage.setItem('slowroads.unit',useMph?'mph':'kmh');}catch(e){}
  buildSpeedGauge();syncCruiseUI();syncMaxUI();syncUnitSeg();hudForce=true;toast('Units: '+(useMph?'miles & °F':'kilometres & °C'));
}
function toggleUnit(){setUnits(!useMph);}
document.querySelectorAll('#unitSeg button').forEach(b=>b.addEventListener('click',()=>setUnits(b.dataset.u==='mph')));
syncUnitSeg();
function stepVol(d){const v=$('vol');v.value=clamp(parseFloat(v.value)+d,0,1).toFixed(2);if($('mute').checked)$('mute').checked=false;applyVol();$('volRange').value=v.value;toast('Volume '+Math.round(v.value*100)+'%');}
const BIOME_IDS=['hills','forest','desert','snow','coastal','city'];
function stepBiome(d){setBiome(BIOME_IDS[(BIOME_IDS.indexOf(biome.id)+d+BIOME_IDS.length)%BIOME_IDS.length]);}
const ACT={
  gear:el=>{setGear(el.dataset.g);hudForce=true;},
  ap:()=>setAuto(!auto),
  cancel:()=>{if(auto||cruiseOn){if(auto)setAuto(false,true);if(cruiseOn)setCruise(false,'FSD & cruise off');else toast('FSD off');}else toast('No active assists');},
  menu:()=>$('panel').classList.toggle('hidden'),search:()=>$('panel').classList.toggle('hidden'),
  cam:()=>cycleCam(),unit:toggleUnit,
  frunk:()=>{VZ.fT=VZ.fT?0:1;lidLabels();},trunk:()=>{VZ.tT=VZ.tT?0:1;lidLabels();},
  mute:()=>{const m=$('mute');m.checked=!m.checked;applyVol();toast(m.checked?'Muted':'Sound on');hudForce=true;},
  volup:()=>stepVol(0.1),voldn:()=>stepVol(-0.1),next:()=>stepBiome(1),prev:()=>stepBiome(-1),
  boost:()=>setBoost(!boostOn),queue:()=>toggleKb(),eq:()=>toggleTune(),lights:()=>setHeads(!lightsEff),haz:()=>setHaz(!haz),sigL:()=>setSignal(1),sigR:()=>setSignal(2),autolights:()=>setAutoLights(!autoLights),highbeam:()=>setHighBeam(!highBeam),belt:()=>setBelt(!beltOn),
  vol:()=>$('volPop').classList.toggle('show'),
  clim:el=>{const s=el.dataset.s,d=+el.dataset.d;clim[s]=clamp(clim[s]+d*(UF===1?0.5:5/9),16,28);hudForce=true;}
};
$('tesla').addEventListener('click',e=>{
  const el=e.target.closest('[data-act]');
  if(!el){if(!e.target.closest('#volPop'))$('volPop').classList.remove('show');return;}
  const f=ACT[el.dataset.act];if(f){if(el.dataset.act!=='vol')$('volPop').classList.remove('show');f(el);if(el.blur)el.blur();}   // v6.9: no stuck keyboard focus (Space / Enter would re-press the button)
});
$('volRange').addEventListener('input',e=>{$('vol').value=e.target.value;if(+e.target.value>0&&$('mute').checked)$('mute').checked=false;applyVol();});

/* ---------------- per-frame HUD ---------------- */
function setMode(m){
  if(scrMode===m)return;scrMode=m;
  const s=$('tesla');s.classList.toggle('drive',m==='drive');s.classList.toggle('park',m==='park');
  VZ.tgt=m==='park'?1:0;
  if(m==='drive'){VZ.idle=99;MP.idle=99;VZ.fT=VZ.tT=0;lidLabels();}   // pulling away shuts the frunk / trunk   // leaving park: any dragged view eases back to normal right away
}
let apRot='';const apIcon=$('tsApI')?.firstElementChild;const apIcons=apIcon?[apIcon]:[];
function updateHUD(dt){
  if(dashDirty){buildTach();dashDirty=false;dRpm=PW.isEV?0:0.11;hudForce=true;}
  const v=Math.abs(car.vf),kmh=v*3.6;
  let tr;
  if(PW.isEV)tr=car.thr*(0.3+0.7*(1-clamp(v/PW.V,0,1)));
  else{const rpm=gasRpm(v);tr=(0.9+rpm*5.6+car.thr*rpm*0.9+car.thr*0.3)/8;}
  dSpd+=(kmh-dSpd)*Math.min(1,dt*10);dRpm+=(tr-dRpm)*Math.min(1,dt*9);dThr+=(car.thr-dThr)*Math.min(1,dt*8);dBrk+=((car.brk||0)-dBrk)*Math.min(1,dt*10);
  dReg+=(car.regenF-dReg)*Math.min(1,dt*8);dPw+=(car.pwrF-dPw)*Math.min(1,dt*8);
  const rev=car.vf<-0.5,stopped=kmh<1.5&&car.thr===0&&!rev;
  // park / drive screen
  const wantPark=gearManual()?(selGear==='P'&&kmh<1.5):(stopped&&!chillOn);
  if(wantPark){parkT+=dt;if(parkT>1.0)setMode('park');}else{parkT=0;setMode('drive');}
  // energy (cosmetic)
  if(started){tripT+=dt;tripM+=v*dt;}
  energy=clamp(energy-dt*(v*0.00012+car.thr*0.002)+(PW.isEV?car.regenF*0.003*dt:0),5,100);
  // theme follows the time of day
  if(themeMode==='auto'){if(!darkUI&&nightK>0.62)darkUI=true;else if(darkUI&&nightK<0.4)darkUI=false;}else darkUI=themeMode==='dark';
  if(darkUI!==VZ.dark){VZ.setTheme(darkUI);$('tesla').classList.toggle('dark',darkUI);}
  // dials
  if(GE.tach){const T=GE.tach;setGauge(T,dRpm);T.prog.classList.toggle('redline',dRpm>(PW.isEV?0.8:0.75));
    const vt=T.ev?String(Math.round(dRpm*T.max)):(dRpm*T.max).toFixed(1);if(vt!==T.vs){T.vs=vt;T.val.textContent=vt;}
  }
  if(PW.isEV){
    $('rgReg').style.width=(dReg*50).toFixed(1)+'%';$('rgPwr').style.width=(dPw*50).toFixed(1)+'%';
    $('rgThumb').style.left=(50+(dPw-dReg)*50).toFixed(1)+'%';$('regen').classList.toggle('isReg',dReg>dPw+0.01);
  }
  // 3D visualisation + map
  const hidden=$('hud').classList.contains('off');
  if(!hidden){
    if(VZ.ok)VZ.update(dt);
    if(((MP.frame++)&1)===0)drawMap(dt*2);
    if(VZ.ok&&VZ.pk>0.02){
      const f=VZ.labels('f'),t=VZ.labels('t'),r=VZ.labels('r'),c=VZ.labels('c');
      const put=(id,p,dx,dy)=>{const el=$(id);el.style.left=(p[0]+dx).toFixed(1)+'px';el.style.top=(p[1]+dy).toFixed(1)+'px';};
      {const R=VZ.rect,pw=$('lblPwr'),fr=$('lblFrunk'),tr=$('lblTrunk');
        // Fit the actual scaled pills as a compact row inside the preview.
        // offsetWidth is unscaled, so account for the label transform here too.
        const w0=pw.offsetWidth||34,w1=fr.offsetWidth||90,w2=tr.offsetWidth||90;
        const gap=Math.min(5,Math.max(2,R.w*0.012)), inset=Math.min(8,R.w*0.025);
        const scale=Math.max(0.1,Math.min(1.15,(R.w-2*inset-2*gap)/(w0+w1+w2)));
        document.documentElement.style.setProperty('--park-label-scale',scale.toFixed(4));
        const g=gap,x0=R.x+(R.w-(w0+w1+w2)*scale-2*g)/2,y=R.y+Math.min(12,R.w*0.035);
        pw.classList.toggle('ev',!!PW.isEV);if(pw.firstElementChild)pw.firstElementChild.title=PW.isEV?'Electric':'Gas';
        pw.style.left=x0.toFixed(1)+'px';pw.style.top=y.toFixed(1)+'px';
        fr.style.left=(x0+w0*scale+g).toFixed(1)+'px';fr.style.top=y.toFixed(1)+'px';tr.style.left=(x0+(w0+w1)*scale+2*g).toFixed(1)+'px';tr.style.top=y.toFixed(1)+'px';}
    }
  }
  {  // v6.7: the autopilot icon turns exactly like the steering wheel
    const MWi=car.models&&car.models[shownVeh],deg=auto?car.steer*((MWi&&MWi.lock)||2.1)*57.2958:0,txt=Math.abs(deg)<0.05?'':'rotate('+deg.toFixed(1)+'deg)';
    if(txt!==apRot){apRot=txt;for(const el of apIcons)el.style.transform=txt;}
  }
  hudT+=dt;if(hudT<0.05&&!hudForce)return;hudT=0;hudForce=false;
  // ---- text / state at 20 Hz ----
  $('spd').textContent=Math.round(kmh*UF);$('unit').textContent=useMph?'MPH':'KM/H';
  const man=gearManual(),gl=man?selGear:(rev?'R':(stopped?(PW.isEV?'P':'N'):'D'));
  ['P','R','N','D'].forEach(x=>$('g'+x).classList.toggle('on',x===gl));$('gC').classList.toggle('on',chillOn);
  const gTxt=man?(selGear==='D'&&!PW.isEV?String(car.gear+1):selGear):(rev?'R':(PW.isEV?(stopped?'P':'D'):(stopped?'N':String(car.gear+1))));
  $('gearV').textContent=gTxt;
  $('gearBox').style.display='none';   // v8.1: the gear number lives at the bottom of the RPM gauge now
  if(GE.tach&&GE.tach.gear&&GE.tach.gs!==gTxt){GE.tach.gs=gTxt;GE.tach.gear.textContent=gTxt;}
  // The directions widget (and its navAp icon) was removed; touchscreen autopilot remains.
  $('chipAuto').classList.toggle('on',auto);
  $('chipPwr').style.display=PW.isEV?'none':'';$('regen').classList.toggle('hidden',!PW.isEV);
  const maxAct=auto&&maxOn;
  $('chipCruise').classList.toggle('on',cruiseOn);$('chipMax').classList.toggle('on',maxAct);
  $('cruiseNum').textContent=Math.round(cruiseSet*UF);$('maxNum').textContent=Math.round(maxKmh*UF);
  $('chips2').classList.toggle('show',cruiseOn||maxAct);
  const mc=$('mkCruise'),mx=$('mkMax');
  if(mc&&mx){mc.style.display=cruiseOn?'':'none';mx.style.display=maxAct?'':'none';
    mc.setAttribute('transform','rotate('+(GA0+(GA1-GA0)*clamp(cruiseSet*UF/GE.spdMax,0,1)).toFixed(1)+' 100 100)');
    mx.setAttribute('transform','rotate('+(GA0+(GA1-GA0)*clamp(maxKmh*UF/GE.spdMax,0,1)).toFixed(1)+' 100 100)');}
  {  // v7.9.1 (from v8.0): FSD indicator: blue = active, amber = working on it, red = needs the driver, grey = unavailable. Pill: only when there is something to say.
    // status text from the 7.9 autopilot, debounced so it never flickers (a notice must hold 0.35 s to appear and 1.3 s apart)
    {const m=auto?(AP.msg||''):'',sv=/waiting/i.test(m)?3:/obstacle/i.test(m)?2:/road|lane|turning/i.test(m)?1:0;
      if(m!==FSD.mw){FSD.mw=m;FSD.mwT=0;FSD.sw=sv;}else FSD.mwT+=dt;
      if(FSD.mw!==FSD.msg&&FSD.mwT>(FSD.mw?0.35:1.2)&&time-FSD.msgT>1.3){FSD.msg=FSD.mw;FSD.sev=FSD.sw;FSD.msgT=time;}
      if(!auto)FSD.msg='';}
    const ap=$('tsApI'),sv=auto?FSD.sev:0,key=(auto?'on':'')+(auto&&sv>=3?' take':auto&&sv>=1?' warn':'')+(!auto&&cruiseOn?' tacc':'')+(chillOn?' na':'');
    if(key!==apKey){const was=apKey.indexOf('on')>=0;apKey=key;ap.classList.remove('on','warn','take','tacc','na');key.split(' ').forEach(c=>c&&ap.classList.add(c));
      if(auto&&!was){ap.classList.remove('pulse');void ap.offsetWidth;ap.classList.add('pulse');}}   // the little pop when FSD engages
    let txt='',cls=0;
    if(auto&&FSD.msg&&(FSD.sev>=2||time-FSD.msgT<6)){txt=FSD.msg;cls=FSD.sev;}   // calm notices fade after 6 s, warnings stay
    else if(!auto&&cruiseOn){txt='Cruise control';cls=0;}
    popStatus=!!txt;
    if(performance.now()>=toastUntil){if(txt)showPop(txt,cls,true);else hidePop();}   // standing status uses the same pill; short notices (toast / FSD events) take it over for ~2 s
  }
  $('thrF').style.width=(dThr*100).toFixed(0)+'%';$('brkF').style.width=(dBrk*100).toFixed(0)+'%';
  $('vig').style.opacity=(0.3+Math.min(kmh/180,1)*0.5).toFixed(2);
  $('lsLow').classList.toggle('on',lightsEff);$('lsAuto').classList.toggle('on',autoLights);$('lsHigh').classList.toggle('on',highBeam&&lightsEff);
  $('beltDr').classList.toggle('on',beltOn);
  $('tbLow').classList.toggle('on',lightsEff);$('tbAuto').classList.toggle('on',autoLights);$('tbHigh').classList.toggle('on',highBeam&&lightsEff);
  {const a=haz?3:sig,l=sigOn&&(a&1)>0,r=sigOn&&(a&2)>0;$('lsSigL').classList.toggle('on',l);$('tbSigL').classList.toggle('on',l);$('lsSigR').classList.toggle('on',r);$('tbSigR').classList.toggle('on',r);$('tbHaz').classList.toggle('on',haz&&sigOn);$('lsHaz').classList.toggle('on',haz&&sigOn);}
  // battery / fuel
  $('batPct').textContent=Math.round(energy)+'%';$('batFill').setAttribute('width',(19.4*energy/100).toFixed(1));
  $('batFill').setAttribute('fill',energy<15?'#e82127':'currentColor');
  // top bar
  $('tsClock').textContent=fmt12(tod);
  const base={hills:17,desert:31,snow:-3}[biome.id],tc=base+5*Math.sin((tod-9)/24*Math.PI*2)-3*rainAmt-2*stormAmt;
  $('tsTemp').textContent=Math.round(UF===1?tc:tc*9/5+32)+(UF===1?'°C':'°F');
  $('climL').textContent=UF===1?clim.l.toFixed(1):Math.round(clim.l*9/5+32);$('climR').textContent=UF===1?clim.r.toFixed(1):Math.round(clim.r*9/5+32);
  // media card (engine sound / scenery)
  const vl=vehLabel(),sc=biome.name+' · '+['Clear','Rain','Storm'][wxMode||0];
  mediaSub.forEach(e=>e.textContent=vl);mediaScene.forEach(e=>e.textContent=sc);$('profTxt').textContent=vl;
  mediaProg.forEach(e=>e.style.width=(tod/24*100).toFixed(1)+'%');
  const pi=$('mute').checked?ICON_PLAY:ICON_PAUSE;if(pi!==playIcon){playIcon=pi;mediaPlay.forEach(b=>b.innerHTML=pi);}
  {const e=document.querySelector('#tbVol m3e-icon'),name=$('mute').checked?'volume_off':'volume_up';if(e&&e.getAttribute('name')!==name)e.setAttribute('name',name);}
  if(document.activeElement!==$('volRange'))$('volRange').value=$('vol').value;
  // The directions widget was removed; keep the map's biome label in sync.
  $('mapRoad').textContent=biome.name;
}
fitTesla();

function detectGraphicsQuality(){
  const cores=navigator.hardwareConcurrency||4,mem=navigator.deviceMemory||4;
  const compact=matchMedia('(max-width: 900px), (pointer: coarse)').matches;
  if(cores<=4||mem<=4)return 'low';
  if(compact||cores<=8||mem<=8)return 'medium';
  return 'high';
}
function savedGraphicsQuality(levels){
  let saved=null;try{saved=localStorage.getItem('slowroads.gfx');}catch(e){}
  return saved&&levels[saved]?saved:detectGraphicsQuality();
}

/* =====================================================================
   v7.0 · Post-processing + reflections + image-based lighting
   HDR scene target -> bloom (glow on lights, sun, wet highlights) -> filmic shoulder, vignette, grain.
   Planar mirror pass for the wet road.  PMREM sky environment for car paint, glass and chrome.
   Everything is wrapped in fallbacks: if anything is unsupported the game renders the old way.
   ===================================================================== */
(function(){
  const worldRange=document.getElementById('worldDistance');
  const worldValue=document.getElementById('worldDistanceValue');
  function setWorldDistance(value){
    WORLD_RADIUS=clamp(Number(value)||250,150,800);
    if(worldValue)worldValue.textContent=Math.round(WORLD_RADIUS)+' m';
    try{localStorage.setItem('slowroads.worldDistance',String(WORLD_RADIUS));}catch(e){}
    clearChunks();if(started)updateChunks();
  }
  let savedWorld=250;try{const raw=localStorage.getItem('slowroads.worldDistance');if(raw!==null){const v=Number(raw);if(v>=150&&v<=800)savedWorld=v;}}catch(e){}
  if(worldRange){worldRange.value=String(savedWorld);worldRange.addEventListener('input',()=>{if(worldValue)worldValue.textContent=worldRange.value+' m';});worldRange.addEventListener('change',()=>setWorldDistance(worldRange.value));}
  setWorldDistance(savedWorld);
  if(window.__SLOWROADS_RENDERER_MODE==='babylon'){
    // Babylon owns its render loop; Three.js-only post-processing is unavailable.
    const levels={low:{pr:0.75,far:1400,ahead:16,fog:1.15},medium:{pr:1,far:2100,ahead:24,fog:1},high:{pr:1.25,far:2900,ahead:32,fog:0.9},ultra:{pr:1.5,far:3600,ahead:40,fog:0.82}};
    function quality(name){
      const q=levels[name]||levels.high;
      try{localStorage.setItem('slowroads.gfx',name);}catch(e){}
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,q.pr));
      renderer.setSize(innerWidth,innerHeight);
      camera.far=q.far;camera.updateProjectionMatrix();AHEAD=q.ahead;GFX.fogScale=q.fog;
      document.querySelectorAll('#gfxPanel button[data-q]').forEach(b=>b.classList.toggle('on',b.dataset.q===name));
    }
    document.querySelectorAll('#gfxPanel button[data-q]').forEach(b=>b.addEventListener('click',()=>quality(b.dataset.q)));
    GFX.setQuality=quality;quality(savedGraphicsQuality(levels));
    return;
  }
  if(window.__SLOWROADS_WEBGPU_ACTIVE){
    // The legacy GLSL path stays isolated below. WebGPU uses the TSL surface
    // materials, rounded vehicle normals, SSR and native post-processing pipeline.
    const levels={low:{pr:0.75,far:1400,ahead:16,shadow:1024,fog:1.15},medium:{pr:1,far:2100,ahead:24,shadow:2048,fog:1},high:{pr:1.25,far:2900,ahead:32,shadow:3072,fog:0.9},ultra:{pr:1.5,far:3600,ahead:40,shadow:4096,fog:0.82}};
    let post=null;
    function setWebGPUQuality(name){
      const q=levels[name]||levels.high;
      try{localStorage.setItem('slowroads.gfx',name);}catch(e){}
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,q.pr));renderer.setSize(innerWidth,innerHeight);
      camera.far=q.far;camera.updateProjectionMatrix();AHEAD=q.ahead;GFX.fogScale=q.fog;
      if(post)post.setQuality(name);
      if(renderer.shadowMap){dirLight.shadow.mapSize.set(q.shadow,q.shadow);if(dirLight.shadow.map)dirLight.shadow.map.dispose();dirLight.shadow.needsUpdate=true;}
      document.querySelectorAll('#gfxPanel button[data-q]').forEach(b=>b.classList.toggle('on',b.dataset.q===name));
    }
    document.querySelectorAll('#gfxPanel button[data-q]').forEach(b=>b.addEventListener('click',()=>{setWebGPUQuality(b.dataset.q);if(typeof toast==='function')toast('Graphics: '+b.textContent);}));
    const initialQuality=savedGraphicsQuality(levels);
    const status=document.getElementById('gbufferStatus');if(status)status.textContent='G-buffer export remains WebGL-only; the WebGPU renderer now uses TSL surface materials, rounded vehicle normals and native SSR/bloom post-processing.';
    const exportButton=document.getElementById('gbufferExport');if(exportButton)exportButton.disabled=true;
    const tsl=window.__SLOWROADS_TSL_HELPERS;
    if(tsl){
      try{post=tsl.createPostPipeline(renderer,scene,camera,GFX);}
      catch(error){console.error('[SlowRoads TSL post-processing]',error);}
    }
    // Rebuild a compact PMREM from the live sky and ground so vehicle paint,
    // glass and chrome keep the original game's time/weather-sensitive image lighting.
    let webgpuPMREM=null,webgpuEnvTarget=null,webgpuEnvKey='',webgpuEnvTime=-9,webgpuEnvScene=null;
    try{
      webgpuPMREM=new THREE.PMREMGenerator(renderer);
      webgpuEnvScene=new THREE.Scene();
      const envSky=sky.clone();envSky.scale.setScalar(50);envSky.frustumCulled=false;webgpuEnvScene.add(envSky);
      const envSun=sunDisc.clone();envSun.scale.setScalar(0.02);webgpuEnvScene.add(envSun);
      const envGlow=sunGlow.clone();envGlow.scale.setScalar(0.02);webgpuEnvScene.add(envGlow);
      const envGround=new THREE.Mesh(
        new THREE.SphereGeometry(48,24,6,0,Math.PI*2,Math.PI/2,Math.PI/2),
        new THREE.MeshBasicMaterial({color:0x444444,side:THREE.BackSide,fog:false})
      );
      envGround.frustumCulled=false;webgpuEnvScene.add(envGround);
      const updateWebGPUEnvironment=(force)=>{
        const key=Math.round(tod*5)+'|'+Math.round((rainAmt+stormAmt)*6)+'|'+biome.id;
        if(!force&&(key===webgpuEnvKey||time-webgpuEnvTime<1.2))return;
        webgpuEnvKey=key;webgpuEnvTime=time;
        envSun.position.copy(sunDir).multiplyScalar(46);envGlow.position.copy(envSun.position);
        envSun.visible=sunDisc.visible;envGlow.visible=sunGlow.visible;
        envGround.material.color.copy(hemi.groundColor).multiplyScalar(0.55+0.45*Math.min(1,dirLight.intensity));
        const previous=webgpuEnvTarget;
        webgpuEnvTarget=webgpuPMREM.fromScene(webgpuEnvScene,0.0,0.1,100);
        scene.environment=webgpuEnvTarget.texture;scene.environmentIntensity=1.0;
        if(previous)previous.dispose();
      };
      // Not built here: the sky and lights are not set until updateEnv() runs, so the first frame builds it.
      window.__SLOWROADS_UPDATE_ENVIRONMENT=updateWebGPUEnvironment;
    }catch(error){console.warn('[SlowRoads WebGPU PMREM] Environment lighting unavailable:',error);webgpuPMREM=null;}
    setWebGPUQuality(initialQuality);
    let postFailed=false;
    GFX.render=()=>{
      if(WEBGPU_SURFACES)WEBGPU_SURFACES.update();
      if(window.__SLOWROADS_UPDATE_ENVIRONMENT)window.__SLOWROADS_UPDATE_ENVIRONMENT(false);
      if(post&&!postFailed){try{post.render();return;}catch(error){postFailed=true;console.error('[SlowRoads TSL pipeline] Falling back to direct WebGPU rendering:',error);}}
      renderer.render(scene,camera);
    };
    GFX.setQuality=setWebGPUQuality;
    window.addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);});
    return;
  }
  let fxOn=true;
  try{if(/[?&]fx=(0|off)/.test(location.search))fxOn=false;}catch(e){}
  const QL={low:{fx:false,refl:false,ms:0,pr:0.75,far:1400,ahead:16,shadow:1024,fog:1.28},medium:{fx:true,refl:false,ms:0,pr:1,far:2100,ahead:24,shadow:2048,fog:1},high:{fx:true,refl:true,ms:4,pr:1.35,far:2900,ahead:32,shadow:3072,fog:0.82},ultra:{fx:true,refl:true,ms:4,pr:1.75,far:3600,ahead:40,shadow:4096,fog:0.68}};
  let Q=QL.low,qName='low',fxForcedOff=!fxOn;
  const gl=renderer.getContext();
  const isGL2=!!renderer.capabilities.isWebGL2;
  const hdr=isGL2&&renderer.extensions.has('EXT_color_buffer_float');
  const TYPE=hdr?THREE.HalfFloatType:THREE.UnsignedByteType;
  const size=new THREE.Vector2();
  let W=0,H=0,sceneRT=null,reflRT=null,mips=[];

  /* ---------- full-screen pass helpers ---------- */
  const VS='varying vec2 vUv;void main(){vUv=position.xy*0.5+0.5;gl_Position=vec4(position.xy,0.0,1.0);}';
  const qGeo=new THREE.BufferGeometry();qGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));
  const qCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1),qScene=new THREE.Scene(),qMesh=new THREE.Mesh(qGeo,null);qMesh.frustumCulled=false;qScene.add(qMesh);
  const FSdown=(first)=>'uniform sampler2D tex;uniform vec2 texel;uniform float thr;varying vec2 vUv;\n'+
    'vec3 pre(vec3 c){float l=max(c.r,max(c.g,c.b));float s=max(l-thr,0.0);float k=s/max(l,1e-4);k=k*k*(3.0-2.0*min(k,1.0))*0.5+k*0.5;return c*k;}\n'+
    'vec3 sm(vec2 o){vec3 c=texture2D(tex,vUv+o*texel).rgb;'+(first?'c=vec3(c.r==c.r?min(c.r,24.0):0.0,c.g==c.g?min(c.g,24.0):0.0,c.b==c.b?min(c.b,24.0):0.0);c=pre(c);float w=1.0/(1.0+max(c.r,max(c.g,c.b)));return c*w;':'return c;')+'}\n'+
    'void main(){vec3 a=sm(vec2(-1.0,-1.0)),b=sm(vec2(1.0,-1.0)),c=sm(vec2(-1.0,1.0)),d=sm(vec2(1.0,1.0)),e=sm(vec2(0.0,0.0));\n'+
    ' vec3 r=(a+b+c+d)*0.2+e*0.2;'+(first?'float l=max(r.r,max(r.g,r.b));r*=(1.0+l*0.0);':'')+'gl_FragColor=vec4(r,1.0);}';
  const matDown0=new THREE.ShaderMaterial({uniforms:{tex:{value:null},texel:{value:new THREE.Vector2()},thr:{value:1.0}},vertexShader:VS,fragmentShader:FSdown(true),depthTest:false,depthWrite:false});
  const matDown=new THREE.ShaderMaterial({uniforms:{tex:{value:null},texel:{value:new THREE.Vector2()},thr:{value:1.0}},vertexShader:VS,fragmentShader:FSdown(false),depthTest:false,depthWrite:false});
  const matUp=new THREE.ShaderMaterial({uniforms:{tex:{value:null},texel:{value:new THREE.Vector2()},k:{value:0.7}},vertexShader:VS,
    fragmentShader:'uniform sampler2D tex;uniform vec2 texel;uniform float k;varying vec2 vUv;\n'+
      'vec3 s(vec2 o){return texture2D(tex,vUv+o*texel).rgb;}\n'+
      'void main(){vec3 c=s(vec2(0.0))*4.0+(s(vec2(1.0,0.0))+s(vec2(-1.0,0.0))+s(vec2(0.0,1.0))+s(vec2(0.0,-1.0)))*2.0+(s(vec2(1.0,1.0))+s(vec2(-1.0,1.0))+s(vec2(1.0,-1.0))+s(vec2(-1.0,-1.0)));\n'+
      ' gl_FragColor=vec4(c/16.0*k,1.0);}',
    blending:THREE.AdditiveBlending,transparent:true,depthTest:false,depthWrite:false});
  const matComp=new THREE.ShaderMaterial({uniforms:{tScene:{value:null},tBloom:{value:null},bloomK:{value:0.4},time:{value:0},vig:{value:0.12},grain:{value:0.006},res:{value:new THREE.Vector2(1,1)}},vertexShader:VS,
    fragmentShader:'uniform sampler2D tScene;uniform sampler2D tBloom;uniform float bloomK;uniform float time;uniform float vig;uniform float grain;uniform vec2 res;varying vec2 vUv;\n'+
      'vec3 shoulder(vec3 x){vec3 t=max(x-0.9,vec3(0.0));return min(x,vec3(0.9))+0.1*(1.0-exp(-t/0.1));}\n'+
      'void main(){vec3 c=texture2D(tScene,vUv).rgb;vec3 b=texture2D(tBloom,vUv).rgb;c=vec3(c.r==c.r?c.r:0.0,c.g==c.g?c.g:0.0,c.b==c.b?c.b:0.0);b=vec3(b.r==b.r?min(b.r,8.0):0.0,b.g==b.g?min(b.g,8.0):0.0,b.b==b.b?min(b.b,8.0):0.0);\n'+
      ' c+=b*bloomK;c=shoulder(c);\n'+
      ' vec2 dc=vUv-0.5;c*=1.0-vig*pow(length(dc)*1.35,2.2);\n'+
      ' float g=(fract(sin(dot(vUv*res+fract(time)*37.0,vec2(12.9898,78.233)))*43758.5453)-0.5)*grain;c+=g;\n'+
      ' gl_FragColor=vec4(c,1.0);}',depthTest:false,depthWrite:false});
  function pass(mat,target,keep){qMesh.material=mat;renderer.setRenderTarget(target);if(keep)renderer.autoClear=false;renderer.render(qScene,qCam);renderer.autoClear=true;}

  /* ---------- render targets ---------- */
  function mk(w,h,o){return new THREE.WebGLRenderTarget(w,h,Object.assign({minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,format:THREE.RGBAFormat,type:TYPE,depthBuffer:false,stencilBuffer:false},o||{}));}
  function build(w,h){
    if(sceneRT)sceneRT.dispose();if(reflRT)reflRT.dispose();mips.forEach(m=>m.dispose());mips=[];
    const o={depthBuffer:true,stencilBuffer:false,type:TYPE,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter};
    sceneRT=isGL2&&THREE.WebGLMultisampleRenderTarget?new THREE.WebGLMultisampleRenderTarget(w,h,o):new THREE.WebGLRenderTarget(w,h,o);
    if(sceneRT.samples!==undefined)sceneRT.samples=Q.ms;
    reflRT=mk(Math.max(2,w>>1),Math.max(2,h>>1),{depthBuffer:true,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
    GFX.uRefl.value=reflRT.texture;
    let mw=w,mh=h;for(let i=0;i<5;i++){mw=Math.max(2,mw>>1);mh=Math.max(2,mh>>1);mips.push(mk(mw,mh));}
    W=w;H=h;
  }

  /* ---------- sky environment (PMREM) for reflections on paint / glass / chrome ---------- */
  let pm=null,envRT=null,envScene=null,envGround=null,envKey='',envT=-9;
  try{
    pm=new THREE.PMREMGenerator(renderer);
    envScene=new THREE.Scene();
    const es=new THREE.Mesh(new THREE.SphereGeometry(50,24,12),skyMat);es.renderOrder=-10;es.frustumCulled=false;envScene.add(es);
    envGround=new THREE.Mesh(new THREE.SphereGeometry(48,24,6,0,Math.PI*2,Math.PI/2,Math.PI/2),new THREE.MeshBasicMaterial({color:0x444444,side:THREE.BackSide,fog:false}));
    envGround.frustumCulled=false;envScene.add(envGround);
  }catch(e){pm=null;}
  const gcol=new THREE.Color();
  function updateEnvMap(force){
    if(!pm)return;
    const key=Math.round(tod*5)+'|'+Math.round((rainAmt+stormAmt)*6)+'|'+biome.id;
    if(!force&&(key===envKey||time-envT<1.2))return;
    envKey=key;envT=time;
    gcol.copy(hemi.groundColor).multiplyScalar(0.55+0.45*Math.min(1,dirLight.intensity));envGround.material.color.copy(gcol);
    const old=envRT;
    envRT=pm.fromScene(envScene,0.0,0.1,100);
    scene.environment=envRT.texture;
    if(old)old.dispose();
  }

  /* ---------- planar reflection for the wet road ---------- */
  const vcam=new THREE.PerspectiveCamera(),Nv=new THREE.Vector3(0,1,0),RPv=new THREE.Vector3(),CPv=new THREE.Vector3(),LKv=new THREE.Vector3(),TGv=new THREE.Vector3(),VWv=new THREE.Vector3(),ROT=new THREE.Matrix4(),clipP=new THREE.Plane(new THREE.Vector3(0,1,0),0);
  const _spv=new THREE.Vector3();
  function reflPass(){
    if(GFX.uWet.value<0.07){GFX.uReflOn.value=0;return;}
    GFX.uReflOn.value=1;
    camera.updateMatrixWorld();
    const py=car.y-0.02;
    RPv.set(0,py,0);CPv.setFromMatrixPosition(camera.matrixWorld);
    VWv.subVectors(RPv,CPv).reflect(Nv).negate().add(RPv);
    ROT.extractRotation(camera.matrixWorld);
    LKv.set(0,0,-1).applyMatrix4(ROT).add(CPv);
    TGv.subVectors(RPv,LKv).reflect(Nv).negate().add(RPv);
    vcam.position.copy(VWv);vcam.up.set(0,1,0).applyMatrix4(ROT).reflect(Nv);vcam.lookAt(TGv);
    vcam.near=camera.near;vcam.far=camera.far;vcam.aspect=camera.aspect;vcam.fov=camera.fov;
    vcam.updateProjectionMatrix();vcam.updateMatrixWorld();
    GFX.uVP.value.multiplyMatrices(vcam.projectionMatrix,vcam.matrixWorldInverse);
    clipP.set(Nv,-py);
    const hid=[];
    chunks.forEach(ch=>{for(let i=1;i<=2;i++){const m=ch.meshes[i];if(m&&m.visible){m.visible=false;hid.push(m);}}});
    const rv=rain.visible,bv=bolt.visible;rain.visible=false;bolt.visible=false;
    const sp=_spv.copy(skyGroup.position);skyGroup.position.copy(vcam.position);
    renderer.clippingPlanes=[clipP];renderer.shadowMap.autoUpdate=false;
    renderer.setRenderTarget(reflRT);renderer.render(scene,vcam);
    renderer.setRenderTarget(null);renderer.clippingPlanes=[];renderer.shadowMap.autoUpdate=true;
    skyGroup.position.copy(sp);rain.visible=rv;bolt.visible=bv;hid.forEach(m=>{m.visible=true;});
  }

  /* ---------- frame ---------- */
  let failed=0;
  function render(){
    if(!fxOn){renderer.render(scene,camera);gbCaptureTick();return;}
    try{
      renderer.getDrawingBufferSize(size);
      const w=Math.max(2,size.x|0),h=Math.max(2,size.y|0);
      if(w!==W||h!==H)build(w,h);
      updateEnvMap(!envRT);
      if(Q.refl)reflPass();else GFX.uReflOn.value=0;
      renderer.setRenderTarget(sceneRT);renderer.render(scene,camera);
      // bloom: threshold + downsample chain, then additive tent upsample back to the top mip
      matDown0.uniforms.tex.value=sceneRT.texture;matDown0.uniforms.texel.value.set(1/W,1/H);matDown0.uniforms.thr.value=GFX.thr;
      pass(matDown0,mips[0]);
      for(let i=1;i<mips.length;i++){matDown.uniforms.tex.value=mips[i-1].texture;matDown.uniforms.texel.value.set(1/mips[i-1].width,1/mips[i-1].height);pass(matDown,mips[i]);}
      for(let i=mips.length-1;i>0;i--){matUp.uniforms.tex.value=mips[i].texture;matUp.uniforms.texel.value.set(1/mips[i].width,1/mips[i].height);matUp.uniforms.k.value=0.72;pass(matUp,mips[i-1],true);}
      matComp.uniforms.tScene.value=sceneRT.texture;matComp.uniforms.tBloom.value=mips[0].texture;
      matComp.uniforms.bloomK.value=GFX.bloomK;matComp.uniforms.time.value=time;matComp.uniforms.res.value.set(W,H);
      pass(matComp,null);
      failed=0;
    }catch(e){
      failed++;try{console.warn('[SlowRoads fx]',e);}catch(_){}
      renderer.setRenderTarget(null);renderer.autoClear=true;renderer.clippingPlanes=[];renderer.shadowMap.autoUpdate=true;
      if(failed>3){fxOn=false;}
      renderer.render(scene,camera);
    }
    gbCaptureTick();
  }
  function setQuality(n){
    if(!QL[n])return;qName=n;Q=QL[n];
    try{localStorage.setItem('slowroads.gfx',n);}catch(e){}
    fxOn=Q.fx&&!fxForcedOff;failed=0;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,Q.pr));renderer.setSize(innerWidth,innerHeight);
    camera.far=Q.far;camera.updateProjectionMatrix();AHEAD=Q.ahead;GFX.fogScale=Q.fog;
    dirLight.shadow.mapSize.set(Q.shadow,Q.shadow);if(dirLight.shadow.map)dirLight.shadow.map.dispose();dirLight.shadow.needsUpdate=true;
    W=0;H=0;   // rebuild render targets at the new size / sample count
    document.querySelectorAll('#gfxPanel button[data-q]').forEach(b=>b.classList.toggle('on',b.dataset.q===n));
  }
  GFX.setQuality=setQuality;
  document.querySelectorAll('#gfxPanel button[data-q]').forEach(b=>b.addEventListener('click',()=>{setQuality(b.dataset.q);if(typeof toast==='function')toast('Graphics: '+b.textContent);}));
  setQuality(savedGraphicsQuality(QL));

  /* ---------- AlayaRenderer experiment: five-channel, 16-frame G-buffer export ---------- */
  const GBW=832,GBH=448,GBN=16,GBChannels=['albedo','depth','metallic','normal','roughness'];
  let gbCapture=null,gbBusy=false,gbLastFrame=0;
  const gbStatus=document.getElementById('gbufferStatus');
  function gbSay(message){if(gbStatus)gbStatus.textContent=message;}
  function gbMaterialFor(source,kind,geometry){
    const src=Array.isArray(source)?source[0]:source;
    const side=src&&src.side!==undefined?src.side:THREE.FrontSide;
    const color=src&&src.color?src.color:new THREE.Color(0xffffff);
    const hasVertexColors=!!(src&&src.vertexColors&&geometry&&geometry.getAttribute('color'));
    if(kind==='depth')return new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side,alphaTest:src?.alphaTest||0,map:src?.map||null,alphaMap:src?.alphaMap||null,fog:false});
    if(kind==='normal')return new THREE.MeshNormalMaterial({side,flatShading:!!src?.flatShading,fog:false});
    if(kind==='metallic'||kind==='roughness'){
      const value=kind==='metallic'?(Number(src?.metalness)||0):(src?.roughness===undefined?1:Number(src.roughness));
      const map=kind==='metallic'?(src?.metalnessMap||null):(src?.roughnessMap||null);
      const channel=kind==='metallic'?'b':'g';
      return new THREE.ShaderMaterial({
        uniforms:{channelMap:{value:map},factor:{value:clamp(value,0,1)},useMap:{value:!!map}},
        vertexShader:'#include <common>\\n#include <uv_pars_vertex>\\nvarying vec2 vUv;\\nvoid main(){vUv=uv;\\n#include <begin_vertex>\\n#include <project_vertex>\\n}',
        fragmentShader:'uniform sampler2D channelMap;uniform float factor;uniform bool useMap;varying vec2 vUv;void main(){float v=factor;if(useMap)v*=texture2D(channelMap,vUv).'+channel+';gl_FragColor=vec4(vec3(v),1.0);}',
        side,depthTest:true,depthWrite:true,toneMapped:false
      });
    }
    return new THREE.MeshBasicMaterial({
      color:color.clone(),map:src?.map||null,alphaMap:src?.alphaMap||null,
      vertexColors:hasVertexColors,side,alphaTest:src?.alphaTest||0,
      toneMapped:false,fog:false
    });
  }
  function gbRenderPass(kind,target){
    const saved=[],temporary=[],unsupported=[];
    const oldBg=scene.background,oldTarget=renderer.getRenderTarget();
    const oldTone=renderer.toneMapping,oldColorSpace=renderer.outputColorSpace,oldAspect=camera.aspect;
    const oldAuto=renderer.autoClear,oldClear=renderer.getClearColor(new THREE.Color()).clone(),oldClearAlpha=renderer.getClearAlpha();
    try{
      scene.traverse(object=>{
        if(!object.isMesh)return;
        const original=object.material;
        const mats=Array.isArray(original)?original:[original];
        if(mats.some(m=>m&&m.isShaderMaterial)){
          saved.push([object,original,object.visible]);
          if(kind!=='albedo')object.visible=false;
          unsupported.push(object.type);return;
        }
        saved.push([object,original,object.visible]);
        const replacements=Array.isArray(original)?original.map(m=>gbMaterialFor(m,kind,object.geometry)):gbMaterialFor(original,kind,object.geometry);
        if(Array.isArray(replacements))temporary.push(...replacements);else temporary.push(replacements);
        object.material=replacements;
      });
      renderer.toneMapping=THREE.NoToneMapping;
      renderer.outputColorSpace=THREE.SRGBColorSpace;
      if(kind==='depth'){scene.background=null;renderer.setClearColor(0xffffff,1);}
      else if(kind==='normal'){scene.background=null;renderer.setClearColor(0x808080,1);}
      camera.clearViewOffset();camera.aspect=GBW/GBH;camera.updateProjectionMatrix();   // the next frame puts any view shift back
      renderer.setRenderTarget(target);renderer.autoClear=true;renderer.clear(true,true,true);
      renderer.render(scene,camera);
      const rgba=new Uint8Array(GBW*GBH*4);
      renderer.readRenderTargetPixels(target,0,0,GBW,GBH,rgba);
      const rgb=new Uint8Array(GBW*GBH*3);
      for(let y=0;y<GBH;y++)for(let x=0;x<GBW;x++){
        const src=((GBH-1-y)*GBW+x)*4,dst=(y*GBW+x)*3;
        rgb[dst]=rgba[src];rgb[dst+1]=rgba[src+1];rgb[dst+2]=rgba[src+2];
      }
      return rgb;
    }finally{
      for(const [object,material,visible] of saved){object.material=material;object.visible=visible;}
      temporary.forEach(material=>material.dispose());
      scene.background=oldBg;camera.aspect=oldAspect;camera.updateProjectionMatrix();
      renderer.setRenderTarget(oldTarget);renderer.autoClear=oldAuto;
      renderer.toneMapping=oldTone;renderer.outputColorSpace=oldColorSpace;
      renderer.setClearColor(oldClear,oldClearAlpha);
    }
  }
  function gbCaptureFrame(){
    const target=new THREE.WebGLRenderTarget(GBW,GBH,{format:THREE.RGBAFormat,type:THREE.UnsignedByteType,depthBuffer:true,stencilBuffer:false,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
    try{
      for(const channel of GBChannels){
        const pixels=gbRenderPass(channel,target);
        gbCapture[channel].set(pixels,gbCapture.index*GBW*GBH*3);
      }
    }finally{target.dispose();}
    gbCapture.index++;
    if(gbCapture.index%4===0)gbSay('Capturing G-buffers · '+gbCapture.index+'/'+GBN+' frames');
    if(gbCapture.index>=GBN)gbFinishCapture();
  }
  function gbNpy(data,shape){
    const shapeText=shape.length===1?'('+shape[0]+',)':'('+shape.join(', ')+')';
    let header="{'descr': '|u1', 'fortran_order': False, 'shape': "+shapeText+", }";
    const pad=(16-((10+header.length+1)%16))%16;header+=' '.repeat(pad)+'\n';
    const h=new TextEncoder().encode(header),out=new Uint8Array(10+h.length+data.length);
    out.set([0x93,0x4e,0x55,0x4d,0x50,0x59,1,0,h.length&255,(h.length>>8)&255]);
    out.set(h,10);out.set(data,10+h.length);return out;
  }
  const gbCrcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);t[n]=c>>>0;}return t;})();
  function gbCrc(bytes){let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=gbCrcTable[(c^bytes[i])&255]^(c>>>8);return(c^0xffffffff)>>>0;}
  function gbZip(entries){
    const enc=new TextEncoder(),locals=[],centrals=[];let offset=0;
    for(const entry of entries){
      const name=enc.encode(entry.name),data=entry.data,crc=gbCrc(data);
      const local=new Uint8Array(30+name.length),lv=new DataView(local.buffer);
      lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0,true);lv.setUint16(8,0,true);
      lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,name.length,true);local.set(name,30);
      locals.push(local,data);
      const central=new Uint8Array(46+name.length),cv=new DataView(central.buffer);
      cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0,true);cv.setUint16(10,0,true);
      cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);central.set(name,46);
      centrals.push(central);offset+=local.length+data.length;
    }
    const centralSize=centrals.reduce((n,x)=>n+x.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);
    ev.setUint32(0,0x06054b50,true);ev.setUint16(8,entries.length,true);ev.setUint16(10,entries.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
    const all=[...locals,...centrals,end],total=all.reduce((n,x)=>n+x.length,0),out=new Uint8Array(total);let p=0;
    for(const part of all){out.set(part,p);p+=part.length;}return out;
  }
  function gbFinishCapture(){
    if(!gbCapture)return;
    const captured=gbCapture;gbCapture=null;gbBusy=false;
    try{
      const entries=GBChannels.map(name=>({name:name+'.npy',data:gbNpy(captured[name],[GBN,GBH,GBW,3])}));
      const manifest={format:'SlowRoads AlayaRenderer-Flash G-buffer experiment',shape:[GBN,5,GBH,GBW,3],channel_order:GBChannels,
        channels_shape:[GBN,GBH,GBW,3],resolution:[GBW,GBH],biome:biome.id,vehicle:shownVeh,
        capture_fps:30,normal_space:'Three.js view-space encoded to RGB',depth:'Three.js RGBADepthPacking encoded to RGB',
        metallic_roughness:'Per-material scalar with optional map; not a fully texture-channel-faithful PBR export',
        albedo:'Unlit base color, vertex colors and base-color map; custom ShaderMaterial objects are omitted',
        notes:'Experimental capture for pipeline inspection. Validate channel conventions and unsupported materials against AlayaRenderer-Flash training samples before inference.'};
      entries.push({name:'manifest.json',data:new TextEncoder().encode(JSON.stringify(manifest,null,2))});
      const zip=gbZip(entries),url=URL.createObjectURL(new Blob([zip],{type:'application/zip'}));
      const a=document.createElement('a');a.href=url;a.download='slowroads-gbuffer-'+biome.id+'.npz';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      gbSay('Exported 16 frames · 5 channels · '+GBW+'×'+GBH+' · '+biome.name);
    }catch(error){console.error('[SlowRoads G-buffer export]',error);gbSay('G-buffer export failed · '+(error.message||error));}
  }
  function gbStartCapture(){
    if(gbBusy)return;
    if(!renderer.capabilities.isWebGL2){gbSay('G-buffer export requires WebGL 2.');return;}
    gbBusy=true;gbLastFrame=0;
    gbCapture={index:0};
    for(const channel of GBChannels)gbCapture[channel]=new Uint8Array(GBN*GBW*GBH*3);
    gbSay('Preparing 16-frame G-buffer capture…');
  }
  function gbCaptureTick(){
    if(!gbCapture)return;
    const now=performance.now();
    if(now-gbLastFrame<1000/30)return;
    gbLastFrame=now;
    try{gbCaptureFrame();}catch(error){console.error('[SlowRoads G-buffer capture]',error);gbCapture=null;gbBusy=false;gbSay('Capture failed · '+(error.message||error));}
  }
  const gbButton=document.getElementById('gbufferExport');
  if(gbButton)gbButton.addEventListener('click',gbStartCapture);
  window.SlowRoadsGBuffer={capture:gbStartCapture,isCapturing:()=>gbBusy,channels:GBChannels.slice(),resolution:[GBW,GBH],frames:GBN};

  /* EdenLive is opt-in and presentation-only. The simulation remains authoritative. */
  const edenToggle=document.getElementById('edenLiveToggle');
  const edenStatus=document.getElementById('edenLiveStatus');
  const edenVideo=document.getElementById('edenLiveVideo');
  let edenSession=null,edenSource=null,edenActive=false,edenGeneration=0;
  function edenStatusText(s){if(edenStatus)edenStatus.textContent=s;}
  async function stopEdenLive(showToast,preserveToggle=false){
    edenGeneration++;
    const old=edenSession;edenSession=null;edenActive=false;
    if(edenVideo){edenVideo.pause();edenVideo.srcObject=null;edenVideo.style.display='none';}
    renderer.domElement.style.visibility='';
    if(edenSource){edenSource.getTracks().forEach(t=>t.stop());edenSource=null;}
    if(old&&typeof old.close==='function'){try{await old.close();}catch(e){console.warn('[EdenLive close]',e);}}
    if(!preserveToggle){
      if(edenToggle)edenToggle.checked=false;
      try{localStorage.setItem('slowroads.generative','0');}catch(e){}
    }
    edenStatusText('Generative rendering off · procedural graphics active');
    if(showToast)toast('EdenLive rendering off');
  }
  async function startEdenLive(){
    const biomePrompts={
      hills:'Photorealistic rolling European countryside highway. Preserve exact road geometry, lane markings, roadside boundaries, terrain contours, vehicle positions, motion and camera perspective. Render realistic grass, hedgerows, distant rolling hills, natural trees, atmospheric depth and physically based daylight or night lighting.',
      forest:'Photorealistic temperate forest highway. Preserve exact road geometry, lane markings, roadside boundaries, terrain contours, vehicle positions, motion and camera perspective. Render dense mixed evergreen and deciduous trees, layered foliage, detailed bark, ferns, moss, leaf litter, filtered sunlight, atmospheric depth and coherent weather.',
      desert:'Photorealistic desert highway through an arid landscape. Preserve exact road geometry, lane markings, roadside boundaries, terrain contours, vehicle positions, motion and camera perspective. Render layered sandstone formations, natural dunes, sparse desert shrubs, rocky ground, heat haze, long shadows and physically based sunlight.',
      snow:'Photorealistic snowy mountain highway. Preserve exact road geometry, lane markings, roadside boundaries, terrain contours, vehicle positions, motion and camera perspective. Render snow-covered conifers, distant alpine peaks, snowbanks, icy rock faces, winter haze, realistic snow lighting and coherent snowfall or clear weather.',
      coastal:'Photorealistic coastal highway beside the ocean. Preserve exact road geometry, lane markings, roadside boundaries, terrain contours, vehicle positions, motion and camera perspective. Render a continuous ocean coastline, turquoise-to-deep-blue water, sandy beaches, coastal cliffs, wind-shaped vegetation, sea haze and realistic sunlight reflections.',
      city:'Photorealistic contemporary city driving scene. Preserve exact road geometry, lane markings, sidewalks, curbs, intersections, building and parked-vehicle positions, traffic signals, vehicle motion and camera perspective. Render realistic storefronts and homes, detailed windows and facades, asphalt and concrete microtexture, physically based day/night lighting, reflections and coherent weather.'
    };
    const prompt=biomePrompts[biome.id]||biomePrompts.hills;
    const connect=window.SLOWROADS_EDENLIVE_CONNECT;
    if(typeof connect!=='function'){
      if(edenToggle)edenToggle.checked=false;
      try{localStorage.setItem('slowroads.generative','0');}catch(e){}
      edenStatusText('Renderer service not configured · procedural graphics active');
      toast('EdenLive service is not connected');return;
    }
    if(!renderer.domElement.captureStream){
      if(edenToggle)edenToggle.checked=false;
      try{localStorage.setItem('slowroads.generative','0');}catch(e){}
      edenStatusText('This browser cannot stream the reference canvas.');
      toast('EdenLive is not supported in this browser');return;
    }
    const generation=++edenGeneration;
    edenStatusText('Connecting to EdenLive…');
    try{
      edenSource=renderer.domElement.captureStream(24);
      let session=null;
      const streamHandler=stream=>{
        if(generation!==edenGeneration||!stream||!edenVideo)return;
        edenVideo.srcObject=stream;edenVideo.style.display='block';
        edenVideo.play().then(()=>{
          if(generation!==edenGeneration)return;
          edenActive=true;renderer.domElement.style.visibility='hidden';
          edenStatusText('Generative rendering active · '+biome.name);
        }).catch(e=>{console.warn('[EdenLive playback]',e);edenStatusText('Connected, but generated video playback failed.');});
      };
      session=await connect({
        sourceStream:edenSource,biome:biome.id,prompt,
        onStream:streamHandler
      });
      if(generation!==edenGeneration){if(session&&session.close)await session.close();return;}
      edenSession=session||{};
      if(session&&session.stream)streamHandler(session.stream);
      try{localStorage.setItem('slowroads.generative','1');}catch(e){}
      if(!edenActive)edenStatusText('Connected · waiting for generated video…');
      toast('EdenLive connecting');
    }catch(e){
      console.error('[EdenLive]',e);
      if(generation===edenGeneration){
        await stopEdenLive(false);
        edenStatusText('Connection failed · standard graphics active');
        toast('EdenLive connection failed');
      }
    }
  }
  if(edenToggle){
    edenToggle.addEventListener('change',()=>{
      try{localStorage.setItem('slowroads.generative',edenToggle.checked?'1':'0');}catch(e){}
      if(edenToggle.checked)startEdenLive();else stopEdenLive(true);
    });
    try{edenToggle.checked=localStorage.getItem('slowroads.generative')==='1';}catch(e){}
    if(edenToggle.checked){
      edenStatusText('Generative rendering enabled · waiting for renderer service');
      if(typeof window.SLOWROADS_EDENLIVE_CONNECT==='function')startEdenLive();
      else window.addEventListener('slowroads:edenlive-ready',()=>{if(edenToggle.checked)startEdenLive();},{once:true});
    }
  }
  window.SlowRoadsEdenLive={enable:startEdenLive,disable:()=>stopEdenLive(false,true),isActive:()=>edenActive};

  GFX.render=render;
  GFX.toggle=function(){fxOn=!fxOn;fxForcedOff=!fxOn;if(typeof toast==='function')toast(fxOn?'Graphics effects on':'Graphics effects off');};
  window.addEventListener('keydown',e=>{if(e.key==='F8'){e.preventDefault();GFX.toggle();}});
})();

/* =====================================================================
   Init & main loop
   ===================================================================== */
(function init(){
  ensurePoints(150+AHEAD*N+60);
  const p=pts[150],q=pts[151];
  car.x=p.x;car.z=p.z;car.h=Math.atan2(q.x-p.x,q.z-p.z);car.idx=150;car.y=groundAt(car.x,car.z,150).y;
  updateChunks();
  updateEnv(0);
  updateCar(0.016);
  updateCamera(0.016);
  followCamera(0.016);
  setTimeout(()=>{const l=$('loading');l.style.opacity=0;setTimeout(()=>l.remove(),700);},200);
})();

let last=performance.now(),fpsN=0,fpsT=0;const fpsEl=document.getElementById('fpsVal');
function frame(now){
  requestAnimationFrame(frame);ROAD_DEBUG.lastFrame++;
  fpsN++;fpsT+=now-(frame.p||now);frame.p=now;
  if(fpsT>=500){fpsEl.textContent=Math.round(fpsN*1000/fpsT);const gf=document.getElementById('gfxFps');if(gf)gf.textContent=fpsEl.textContent+' FPS';fpsN=0;fpsT=0;}
  const dt=Math.min((now-last)/1000,0.05);last=now;
  if(dt<=0)return;
  time+=dt;
  updateCar(dt);
  updateFsdPath();
  updateProxGame();
  updateDebris(dt);
  updateDrift(dt);
  try{updateChunks();}catch(error){ROAD_DEBUG.buildErrors++;ROAD_DEBUG.lastError=String(error&&error.stack||error);console.error('[SlowRoads road generation update]',error);}
  updateRoadGenerationOverlay();
  updateEnv(dt);
  updateCamera(dt);
  followCamera(dt);
  updateAudio(dt);
  updateHUD(dt);
  try {
    if(GFX.render)GFX.render();else renderer.render(scene,camera);
  } catch(error) {
    if(window.__SLOWROADS_RENDERER_MODE !== 'babylon') throw error;
    console.error('[SlowRoads Babylon renderer]',error);
    // Recover rather than leaving the game running with a black canvas.
    if(!window.__SLOWROADS_BABYLON_FAILED) {
      window.__SLOWROADS_BABYLON_FAILED=true;
      try { localStorage.setItem('slowroads.renderer','webgl');
        sessionStorage.setItem('slowroads.babylonError',String(error?.message||error)); } catch(e) {}
      const status=document.getElementById('rendererStatus');
      if(status) status.textContent='Babylon.js failed; switching to WebGL';
      location.reload();
    }
  }
}
requestAnimationFrame(frame);

})();
