import * as THREE from 'three/webgpu';

const state=document.getElementById('state');
const params=new URLSearchParams(location.search);
const forceWebGL=params.get('backend')==='webgl';
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x9db9c9);
scene.fog=new THREE.FogExp2(0x9db9c9,0.0018);

const camera=new THREE.PerspectiveCamera(64,innerWidth/innerHeight,0.1,2600);
camera.position.set(0,8,24);

const renderer=new THREE.WebGPURenderer({antialias:true,powerPreference:'high-performance',forceWebGL});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xe8f5ff,0x5a5949,1.35));
const sun=new THREE.DirectionalLight(0xfff1d7,3.1);
sun.position.set(-70,110,45);sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left=-100;sun.shadow.camera.right=100;
sun.shadow.camera.top=100;sun.shadow.camera.bottom=-100;
scene.add(sun);

const groundMat=new THREE.MeshStandardMaterial({color:0x6f8658,roughness:1});
const ground=new THREE.Mesh(new THREE.PlaneGeometry(1600,1600),groundMat);
ground.rotation.x=-Math.PI/2;ground.position.y=-1.1;ground.receiveShadow=true;scene.add(ground);

const roadMat=new THREE.MeshStandardMaterial({color:0x343a3d,roughness:.88});
const shoulderMat=new THREE.MeshStandardMaterial({color:0xb5a887,roughness:1});
function ribbon(points,width,material,y=0){
 const vertices=[],indices=[];
 for(let i=0;i<points.length;i++){
  const p=points[i],prev=points[Math.max(0,i-1)],next=points[Math.min(points.length-1,i+1)];
  const dx=next.x-prev.x,dz=next.z-prev.z,len=Math.hypot(dx,dz)||1,nx=dz/len,nz=-dx/len;
  vertices.push(p.x+nx*width/2,y,p.z+nz*width/2,p.x-nx*width/2,y,p.z-nz*width/2);
  if(i<points.length-1){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
 }
 const geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();
 const mesh=new THREE.Mesh(geo,material);mesh.receiveShadow=true;scene.add(mesh);return mesh;
}
const roadPoints=[];
for(let i=0;i<=260;i++){const z=500-i*4;roadPoints.push({x:Math.sin(i*.026)*28+Math.sin(i*.009)*42,z});}
ribbon(roadPoints,15,shoulderMat,-.98);
ribbon(roadPoints,11.5,roadMat,-.94);

const dashMat=new THREE.MeshStandardMaterial({color:0xf5e9bd,roughness:.8,emissive:0x17140a});
for(let i=0;i<260;i+=2){const p=roadPoints[i],q=roadPoints[i+1];const dx=q.x-p.x,dz=q.z-p.z;
 const dash=new THREE.Mesh(new THREE.BoxGeometry(.18,.025,Math.hypot(dx,dz)*.56),dashMat);
 dash.position.set((p.x+q.x)/2,-.91,(p.z+q.z)/2);dash.rotation.y=Math.atan2(dx,dz);scene.add(dash);
}

const hillMat=new THREE.MeshStandardMaterial({color:0x66805a,roughness:1});
function hill(x,z,sx,sy,sz,color){
 const m=new THREE.Mesh(new THREE.SphereGeometry(1,28,18),new THREE.MeshStandardMaterial({color,roughness:1}));
 m.position.set(x,sy*.34,z);m.scale.set(sx,sy,sz);m.castShadow=true;m.receiveShadow=true;scene.add(m);
}
for(let i=0;i<42;i++){
 const z=420-i*22;
 hill(-150-Math.sin(i*.7)*35,z,95,25+(i%5)*8,90, i%3?0x718866:0x879476);
 hill(150+Math.cos(i*.6)*42,z,100,28+(i%4)*9,100,i%3?0x617d5c:0x899477);
}

const trunkMat=new THREE.MeshStandardMaterial({color:0x594333,roughness:1});
const leafMats=[0x28533a,0x356746,0x47784b].map(color=>new THREE.MeshStandardMaterial({color,roughness:.92}));
const trunkGeo=new THREE.CylinderGeometry(.18,.28,3.2,7);
const crownGeo=new THREE.ConeGeometry(1.65,5.8,8);
const count=520,trees=[];
for(let i=0;i<count;i++){
 const side=i%2?1:-1,along=Math.floor(i/2),p=roadPoints[Math.min(259,Math.floor(along*260/(count/2)))];
 const x=p.x+side*(17+Math.random()*90),z=p.z+(Math.random()-.5)*17;
 trees.push({x,z,h:4+Math.random()*5,s:.7+Math.random()*.8});
}
const trunks=new THREE.InstancedMesh(trunkGeo,trunkMat,count);
const crowns=leafMats.map(m=>new THREE.InstancedMesh(crownGeo,m,count));
const dummy=new THREE.Object3D();
trees.forEach((t,i)=>{
 dummy.position.set(t.x,t.h*.45-0.7,t.z);dummy.scale.setScalar(t.s);dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
 const layer=i%3;dummy.position.set(t.x,t.h*.45+2.6*t.s-0.7,t.z);dummy.scale.set(t.s,t.s,t.s);dummy.updateMatrix();crowns[layer].setMatrixAt(i,dummy.matrix);
});
trunks.castShadow=true;trunks.receiveShadow=true;scene.add(trunks);
crowns.forEach(m=>{m.castShadow=true;m.receiveShadow=true;scene.add(m);});

const water=new THREE.Mesh(new THREE.PlaneGeometry(1500,600),new THREE.MeshStandardMaterial({color:0x377e9c,metalness:.12,roughness:.24}));
water.rotation.x=-Math.PI/2;water.position.set(310,-.85,40);scene.add(water);

const car=new THREE.Group();
const body=new THREE.Mesh(new THREE.BoxGeometry(2.1,.72,4.5),new THREE.MeshPhysicalMaterial({color:0xb92727,metalness:.72,roughness:.22,clearcoat:1,clearcoatRoughness:.12}));
body.position.y=.9;body.castShadow=true;car.add(body);
const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.65,.72,2.1),new THREE.MeshPhysicalMaterial({color:0x172a36,metalness:.25,roughness:.12,transparent:true,opacity:.92}));
cabin.position.set(0,1.58,-.25);cabin.castShadow=true;car.add(cabin);
const wheelGeo=new THREE.CylinderGeometry(.43,.43,.24,20);
const wheelMat=new THREE.MeshStandardMaterial({color:0x151719,roughness:.82});
for(const x of [-1.05,1.05])for(const z of [-1.45,1.45]){
 const w=new THREE.Mesh(wheelGeo,wheelMat);w.rotation.z=Math.PI/2;w.position.set(x,.42,z);w.castShadow=true;car.add(w);
}
car.position.set(0,-.7,0);scene.add(car);

const clock=new THREE.Clock();
let elapsed=0;
const follow=new THREE.Vector3();
function animate(){
 const dt=Math.min(clock.getDelta(),.05);elapsed+=dt;
 const idx=Math.floor((elapsed*7)%250),p=roadPoints[idx],q=roadPoints[Math.min(259,idx+1)];
 car.position.x=p.x;car.position.z=p.z;car.rotation.y=Math.atan2(q.x-p.x,q.z-p.z);
 const target=new THREE.Vector3(p.x,7,p.z+18);
 follow.lerp(target,1-Math.exp(-dt*2.4));camera.position.copy(follow);
 camera.lookAt(p.x,1,p.z-14);
 renderer.render(scene,camera);
}
window.addEventListener('resize',()=>{
 camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));renderer.setSize(innerWidth,innerHeight);
});
try{
 await renderer.init();
 const webgpu=!!renderer.backend?.isWebGPUBackend;
 state.textContent=(webgpu?'Native WebGPU backend':'WebGL 2 fallback backend')+' · Three.js r'+THREE.REVISION+' · '+(forceWebGL?'forced fallback':'automatic backend selection');
 renderer.setAnimationLoop(animate);
}catch(error){
 console.error('[SlowRoads WebGPU lab]',error);
 state.innerHTML='<span id="error">Renderer initialization failed: '+String(error?.message||error)+'</span>';
}
