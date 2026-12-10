/* Optional local Three.js renderer; assembly and pointer coordinates stay in the adapter. */
window.LinneaWebGL=(()=>{
  let loading=false,failed=false,renderer,scene,camera,group,redraw,texture;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function init(){
    const T=window.THREE;
    renderer=new T.WebGLRenderer({alpha:true,antialias:true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    renderer.setSize(1000,700);
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.domElement.style.cssText='width:1000px;height:700px;pointer-events:none';
    renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();failed=true;redraw?.();});
    scene=new T.Scene();camera=new T.OrthographicCamera();group=new T.Group();scene.add(group);
    // Broad studio source: three nearby lights produce lighter, graduated shadows.
    scene.add(new T.HemisphereLight(0xffffff,0x888075,2.1));
    const target=new T.Object3D();target.position.set(110,110,0);scene.add(target);
    for(const [x,y,z] of [[-110,330,480],[-30,365,520],[50,330,480]]){
      const key=new T.DirectionalLight(0xfff8ef,.6);key.position.set(x,y,z);key.target=target;
      key.castShadow=true;key.shadow.mapSize.set(2048,2048);
      Object.assign(key.shadow.camera,{left:-500,right:500,top:500,bottom:-500,near:1,far:1500});
      key.shadow.bias=-.0001;key.shadow.normalBias=.18;scene.add(key);
    }
    const fill=new T.DirectionalLight(0xe6eeff,1.3);fill.position.set(400,200,300);fill.target=target;scene.add(fill);
    const data=new Uint8Array(128*128*4);
    for(let i=0;i<128*128;i++){let hash=i+1;hash=Math.imul(hash^(hash>>>16),0x45d9f3b);hash=Math.imul(hash^(hash>>>16),0x45d9f3b);const n=(hash^(hash>>>16))&255;data.set([n,n,n,255],i*4);}
    texture=new T.DataTexture(data,128,128);texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.magFilter=T.LinearFilter;texture.needsUpdate=true;
  }
  function draw(args){
    redraw=args.redraw;
    if(!window.LINNEA_CONFIG?.webglEnabled||failed)return false;
    if(!window.THREE){
      if(!loading){loading=true;const script=document.createElement('script');script.src='vendor/three.min.js';
        script.onload=()=>redraw?.();script.onerror=()=>{failed=true;console.warn('WebGL unavailable: SVG/Canvas remains active.');};document.head.append(script);}
      return false;
    }
    try{
      if(!renderer)init();
      renderer.shadowMap.enabled=window.LINNEA_CONFIG.pbrShadowsEnabled!==false;
      const T=window.THREE,{svg,faces,unproject,factor}=args;
      // Dispose replaced GPU resources, retaining the renderer and grain texture.
      for(const m of [...group.children]){group.remove(m);m.geometry.dispose();m.material.dispose();}
      const batches=new Map();
      function add(pts,color,ghost,room,detail=false){
        const key=JSON.stringify([color,!!ghost,!!room,detail]);
        if(!batches.has(key))batches.set(key,{positions:[],uv:[],color,ghost,room,detail});
        const batch=batches.get(key),world=pts.map(p=>unproject(detail?[p[0],p[1],p[2]+.01]:p));
        for(let i=1;i<world.length-1;i++){
          const tri=[world[0],world[i],world[i+1]],a=new T.Vector3(...tri[1]).sub(new T.Vector3(...tri[0])),b=new T.Vector3(...tri[2]).sub(new T.Vector3(...tri[0]));
          const n=a.cross(b),axis=Math.abs(n.x)>Math.abs(n.y)&&Math.abs(n.x)>Math.abs(n.z)?0:Math.abs(n.y)>Math.abs(n.z)?1:2;
          for(const v of tri){batch.positions.push(...v);batch.uv.push(v[axis===0?2:0]/4,v[axis===1?2:1]/4);}
        }
      }
      for(const f of faces){
        // Neutral, slightly darker walls separate the shell-white product from the room.
        const wall=f.room&&['#e9e5dd','#ded9cf'].includes(f.color);
        add(f.pts,wall?'#b8b5ae':f.baseColor||f.color,f.ghost,f.room);for(const detail of f.details)add(detail,'#60675e',f.ghost,false,true);}
      const config=window.LINNEA_CONFIG;
      for(const b of batches.values()){
        const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(b.positions,3));
        geometry.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));geometry.computeVertexNormals();
        const coated=!b.room&&!b.ghost&&!b.detail&&config.indicativeFinishEnabled===true;
        const material=new T.MeshStandardMaterial({color:b.color,metalness:0,
          roughness:b.room?.9:clamp(Number.isFinite(config.pbrRoughness)?config.pbrRoughness:.72,.05,1),
          side:T.DoubleSide,transparent:!!b.ghost,opacity:b.ghost?.45:1,depthWrite:!b.ghost,
          bumpMap:coated?texture:null,bumpScale:coated?clamp(config.indicativeFinishStrength??.07,0,.2)*.08:0});
        const mesh=new T.Mesh(geometry,material);mesh.castShadow=!b.room&&!b.ghost&&!b.detail;mesh.receiveShadow=!b.ghost;group.add(mesh);
      }
      camera.left=-500/factor;camera.right=500/factor;camera.top=350/factor;camera.bottom=-350/factor;
      camera.near=.1;camera.far=4000;
      camera.position.set(...unproject([500,350,1500]));
      const centre=new T.Vector3(...unproject([500,350,0]));
      camera.up.copy(new T.Vector3(...unproject([500,349,0])).sub(centre).normalize());
      camera.lookAt(centre);camera.updateProjectionMatrix();
      // Fit shadow precision to this composition in world units (cm), not the
      // fixed 10 m volume. Include receivers so wall/floor shadows stay intact.
      scene.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(group);
      if(!bounds.isEmpty())for(const light of scene.children.filter(o=>o.isDirectionalLight&&o.castShadow)){
        const shadowCamera=light.shadow.camera;
        shadowCamera.position.copy(light.position);shadowCamera.lookAt(light.target.position);shadowCamera.updateMatrixWorld(true);
        const lightBounds=new T.Box3();
        for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z])
          lightBounds.expandByPoint(new T.Vector3(x,y,z).applyMatrix4(shadowCamera.matrixWorldInverse));
        const margin=5;
        Object.assign(shadowCamera,{left:lightBounds.min.x-margin,right:lightBounds.max.x+margin,
          bottom:lightBounds.min.y-margin,top:lightBounds.max.y+margin,
          near:Math.max(.1,-lightBounds.max.z-margin),far:Math.max(1,-lightBounds.min.z+margin)});
        shadowCamera.updateProjectionMatrix();
      }
      renderer.render(scene,camera);
      const layer=document.createElementNS('http://www.w3.org/2000/svg','foreignObject');
      for(const [k,v]of Object.entries({x:0,y:0,width:1000,height:700,'pointer-events':'none','data-webgl-renderer':''}))layer.setAttribute(k,v);
      layer.append(renderer.domElement);svg.append(layer);return true;
    }catch(error){failed=true;console.warn('WebGL/PBR failed; using SVG/Canvas.',error);return false;}
  }
  return {draw};
})();
