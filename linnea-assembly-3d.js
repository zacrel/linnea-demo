/* Rendering adapter only. Assembly validation and occupancy live in the original configurator. */
window.Linnea3D = (() => {
  const NS='http://www.w3.org/2000/svg';
  let scene, yaw=-.28, pitch=.25, zoom=1;
  const product=id=>window.LINNEA_CATALOGO.items.find(i=>String(i.variantId)===String(id));
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

  // Seeded screen-space grain: repeatable between frames, with no image assets.
  const grain=Array.from({length:192},(_,i)=>{
    const hash=n=>{n=Math.imul(n^61,0x45d9f3b);return (n^(n>>>16))>>>0;};
    return {x:hash(i*3+1)%64,y:hash(i*3+2)%64,light:hash(i*3+3)%2===0};
  });
  function finishStrength(){const v=window.LINNEA_CONFIG?.indicativeFinishStrength;return Number.isFinite(v)?clamp(v,0,.2):.07;}
  // Per-pixel visibility is required for pierced STEP geometry. A mean-depth
  // painter sort cannot resolve long rail triangles crossing shorter details.
  function rasterFaces(faces,width,height,textured=false){
    const pixels=new Uint8ClampedArray(width*height*4),depth=new Float32Array(width*height);depth.fill(-Infinity);
    const scaleX=width/1000,scaleY=height/700,noise=new Int8Array(4096);
    grain.forEach(g=>noise[g.y*64+g.x]=g.light?1:-1);
    let opaquePixels;
    function paintFace(f,pts,color,detail=false){
      const rgb=color.startsWith('#')?color.slice(1).match(/../g).map(v=>parseInt(v,16)):color.match(/[\d.]+/g).slice(0,3).map(Number);
      for(let t=1;t<pts.length-1;t++){
        const [a,b,c]=[pts[0],pts[t],pts[t+1]].map(p=>[p[0]*scaleX,p[1]*scaleY,p[2]]);
        const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(den)<1e-10)continue;
        const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(width-1,Math.ceil(Math.max(a[0],b[0],c[0])));
        const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(height-1,Math.ceil(Math.max(a[1],b[1],c[1])));
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          const u=((b[1]-c[1])*(x+.5-c[0])+(c[0]-b[0])*(y+.5-c[1]))/den;
          const v=((c[1]-a[1])*(x+.5-c[0])+(a[0]-c[0])*(y+.5-c[1]))/den,w=1-u-v;
          if(u< -1e-7||v< -1e-7||w< -1e-7)continue;
          const z=u*a[2]+v*b[2]+w*c[2]+(detail?.0001:0),i=y*width+x;
          if(z<depth[i]-1e-6)continue;
          const k=i*4,base=f.ghost?opaquePixels:pixels,alpha=f.ghost?.55:1,oldAlpha=base[k+3]/255,outAlpha=alpha+oldAlpha*(1-alpha);
          const n=textured&&!f.ghost&&!detail?noise[(Math.floor(y/scaleY)%64)*64+Math.floor(x/scaleX)%64]*finishStrength():0;
          for(let ch=0;ch<3;ch++){
            const value=n>0?rgb[ch]+(255-rgb[ch])*n:rgb[ch]*(1+n);
            pixels[k+ch]=(value*alpha+base[k+ch]*oldAlpha*(1-alpha))/outAlpha;
          }
          pixels[k+3]=255*outAlpha;depth[i]=z;
        }
      }
    }
    for(const ghost of [false,true]){
      if(ghost)opaquePixels=pixels.slice();
      for(const f of faces)if(!!f.ghost===ghost){paintFace(f,f.pts,f.color);f.details.forEach(p=>paintFace(f,p,'#60675e',true));}
    }
    return pixels;
  }
  let panX=0,panY=0,gesture=null,ready=false;
  const touches=new Map();
  const touchPair=()=>{const [a,b]=[...touches.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};};
  function node(tag,attrs={},text){const el=document.createElementNS(NS,tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));if(text!==undefined)el.textContent=text;return el;}
  function setup(s){
    if(ready)return;ready=true;
    const svg=s.svg;
    if(window.LINNEA_CONFIG?.mobileEnabled){
      const cancelButton=document.createElement('button');
      cancelButton.type='button';cancelButton.className='mobile-cancel-placement';
      cancelButton.textContent='Annulla inserimento';
      cancelButton.addEventListener('click',()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'})));
      svg.parentElement.append(cancelButton);
    }
    svg.setAttribute('aria-label','Stanza 3D: rotella zoom, trascinamento sinistro ruota, destro sposta');
    svg.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();});
    svg.addEventListener('wheel',e=>{
      e.preventDefault();
      const q=svgPoint(svg,e.clientX,e.clientY),old=zoom;
      zoom=clamp(zoom*Math.exp(-e.deltaY*(e.deltaMode===1?.03:e.deltaMode===2?.6:.0015)),.35,4);
      panX=q.x-500-(q.x-500-panX)*zoom/old;
      panY=q.y-350-(q.y-350-panY)*zoom/old;
      scene.redraw();
    },{passive:false});
    svg.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch'){
        touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(touches.size>1){e.preventDefault();svg.setPointerCapture(e.pointerId);if(gesture)gesture.moved=true;return;}
      }
      if(gesture||![0,2].includes(e.button))return;
      e.preventDefault();
      const badge=e.target.closest?.('[data-del-post-id],[data-del-module-id]');
      gesture={id:e.pointerId,button:e.button,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false,
        remove:badge?{kind:badge.hasAttribute('data-del-post-id')?'post':'module',id:badge.getAttribute('data-del-post-id')||badge.getAttribute('data-del-module-id')}:null};
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener('pointermove',e=>{
      if(e.pointerType==='touch'&&touches.has(e.pointerId)){
        const before=touches.size===2?touchPair():null;
        touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(before){
          const after=touchPair(),a=svgPoint(svg,before.x,before.y),b=svgPoint(svg,after.x,after.y),old=zoom;
          zoom=clamp(zoom*after.d/Math.max(1,before.d),.35,4);
          panX=b.x-500-(a.x-500-panX)*zoom/old;panY=b.y-350-(a.y-350-panY)*zoom/old;
          scene.redraw();return;
        }
      }
      if(!gesture||gesture.id!==e.pointerId)return;
      const g=gesture;
      if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>4)g.moved=true;
      if(!g.moved)return;
      const dx=e.clientX-g.lastX,dy=e.clientY-g.lastY;
      if(g.button===0){yaw=clamp(yaw+dx*.006,-1.15,1.15);pitch=clamp(pitch+dy*.005,0,.75);}
      else {const a=svgPoint(svg,g.lastX,g.lastY),b=svgPoint(svg,e.clientX,e.clientY);panX+=b.x-a.x;panY+=b.y-a.y;}
      g.lastX=e.clientX;g.lastY=e.clientY;svg.style.cursor='grabbing';scene.redraw();
    });
    svg.addEventListener('pointerup',e=>{
      if(e.pointerType==='touch'){
        const multi=touches.size>1;touches.delete(e.pointerId);
        if(multi){gesture=null;svg.releasePointerCapture(e.pointerId);svg.style.cursor='grab';return;}
      }
      if(!gesture||gesture.id!==e.pointerId)return;
      const g=gesture;gesture=null;svg.style.cursor='grab';svg.releasePointerCapture(e.pointerId);
      if(!g.moved&&g.button===0){
        if(g.remove)scene.remove(g.remove.kind,g.remove.id);
        else svg.dispatchEvent(new MouseEvent('linnea-place',{clientX:e.clientX,clientY:e.clientY,button:0}));
      }
    });
    const cancel=e=>{touches.delete(e.pointerId);gesture=null;svg.style.cursor='grab';};
    svg.addEventListener('pointercancel',cancel);svg.addEventListener('lostpointercapture',cancel);
  }
  function svgPoint(svg,x,y){const pt=svg.createSVGPoint();pt.x=x;pt.y=y;return pt.matrixTransform(svg.getScreenCTM().inverse());}
  function project(x,y,z=0){const {room}=scene;const a=x-room.w/2,b=y-room.h/2;const rx=a*Math.cos(yaw)+z*Math.sin(yaw),rz=-a*Math.sin(yaw)+z*Math.cos(yaw);return [500+panX+rx*scene.factor,350+panY-(b*Math.cos(pitch)-rz*Math.sin(pitch))*scene.factor,b*Math.sin(pitch)+rz*Math.cos(pitch)];}
  function toRoom(svg,clientX,clientY){const pt=svg.createSVGPoint();pt.x=clientX;pt.y=clientY;const q=pt.matrixTransform(svg.getScreenCTM().inverse());const rx=(q.x-500-panX)/scene.factor,ry=(350+panY-q.y)/scene.factor;const x=rx/Math.cos(yaw),y=(ry-x*Math.sin(yaw)*Math.sin(pitch))/Math.cos(pitch);return {sx:x+scene.room.w/2,syFromTop:scene.room.h/2-y};}
  function draw(s){
    scene=s;setup(s);s.factor=Math.min(870/(s.room.w+60),570/(s.room.h+50))*zoom;
    const svg=s.svg;svg.setAttribute('viewBox','0 0 1000 700');svg.setAttribute('height','100%');svg.replaceChildren();
    const w=s.room.w,h=s.room.h,depth=160;
    const roomFaces=[];
    const unproject=([px,py,pz])=>{
      const rx=(px-500-panX)/s.factor, ry=(350+panY-py)/s.factor;
      const b=ry*Math.cos(pitch)+pz*Math.sin(pitch),rz=-ry*Math.sin(pitch)+pz*Math.cos(pitch);
      return [rx*Math.cos(yaw)-rz*Math.sin(yaw)+w/2,b+h/2,rx*Math.sin(yaw)+rz*Math.cos(yaw)];
    };
    function roomFace(points,fill,stroke='#c8c3b9'){
      roomFaces.push({pts:points.map(p=>project(...p)),color:fill,room:true,details:[]});
      svg.append(node('polygon',{points:points.map(p=>project(...p).slice(0,2).join(',')).join(' '),fill,stroke,'stroke-width':.7,'pointer-events':'none'}));
    }
    roomFace([[-40,0,0],[w+40,0,0],[w+40,h+20,0],[-40,h+20,0]],'#e9e5dd');
    const side=yaw<=0?-40:w+40;
    roomFace([[side,0,0],[side,0,depth],[side,h+20,depth],[side,h+20,0]],'#ded9cf');
    roomFace([[-40,0,0],[w+40,0,0],[w+40,0,depth],[-40,0,depth]],'#cbb497');
    for(let z=0;z<depth;z+=20)for(let x=-40;x<w+40;x+=80){
      const start=Math.max(-40,x+(z%40?40:0)),end=Math.min(w+40,start+80);
      if(start<end)roomFace([[start,0,z],[end,0,z],[end,0,z+20],[start,0,z+20]],(Math.floor(x/80)+z/20)%2?'#cfb99e':'#c9b193','#bca68c');
    }
    roomFace([[-40,0,0],[w+40,0,0],[w+40,6,0],[-40,6,0]],'#f4f1ea');
    roomFace([[side,0,0],[side,0,depth],[side,6,depth],[side,6,0]],'#eeeae2');
    // The room extends beyond the configured wall; outline the exact bounds
    // used by the assembly engine, in the same projected coordinates.
    svg.append(node('polygon',{
      points:[[0,0,0],[w,0,0],[w,h,0],[0,h,0]].map(p=>project(...p).slice(0,2).join(',')).join(' '),
      fill:'none',stroke:'#a6b0a8','stroke-width':2,'stroke-dasharray':'9 6',
      'vector-effect':'non-scaling-stroke','pointer-events':'none',
      'data-wall-bounds':'','aria-label':`Area di montaggio: ${w} × ${h} cm`
    }));
    let faces=[];
    function box(x,y,z,w,h,d,color,ghost=false,frontDetails=[]){
      const v=[[x,y,z],[x+w,y,z],[x+w,y+h,z],[x,y+h,z],[x,y,z+d],[x+w,y,z+d],[x+w,y+h,z+d],[x,y+h,z+d]].map(p=>project(...p));
      [[0,1,2,3,.65],[4,7,6,5,1],[0,4,5,1,.65],[3,2,6,7,1.12],[0,3,7,4,.8],[1,5,6,2,.9]].forEach(f=>{
        const pts=f.slice(0,4).map(i=>v[i]),rgb=color.match(/\w\w/g).map(n=>Math.min(255,Math.round(parseInt(n,16)*f[4])));
        faces.push({pts,depth:pts.reduce((a,p)=>a+p[2],0)/4,color:`rgb(${rgb})`,ghost,baseColor:color,details:f[0]===4?frontDetails:[]});
      });
    }
    const colorFor=id=>{
      const c=(product(id)?.colore||s.color||'').toLowerCase();
      const name=c.includes('nero')?'Nero Grafite':c.includes('verde')?'Verde Fossile':'Bianco Conchiglia';
      const custom=window.LINNEA_CONFIG?.finishColors?.[name];
      return /^#[0-9a-f]{6}$/i.test(custom||'')?custom:({'Nero Grafite':'#373b3b','Verde Fossile':'#76806b','Bianco Conchiglia':'#e7e2d6'})[name];
    };
    function post(p,color,ghost=false){
      if(window.LinneaSTEP?.append({sku:product(p.variantId)?.sku,obj:p,isPost:true,color,ghost,project,faces,onReady:s.redraw}))return;
      // Slots belong to the front surface. Sorting them as separate solids by
      // their centre depth lets the tall front face paint over the lower slots.
      const slots=[];
      if(!ghost)for(let i=0;i<p.holes;i++)for(const offset of [1,3.4]){
        const x=p.x+offset,y=p.y+i*p.pitch+2;
        slots.push([[x,y,2],[x+.6,y,2],[x+.6,y+2.5,2],[x,y+2.5,2]].map(v=>project(...v)));
      }
      box(p.x,p.y,0,5,p.h,2,color,ghost,slots);
    }
    function mod(m,color,ghost=false){
      if(window.LinneaSTEP?.append({sku:product(m.variantId)?.sku,obj:m,isPost:false,color,ghost,project,faces,onReady:s.redraw}))return;
      const item=product(m.variantId),d=Number(item?.profondita)>0?Number(item.profondita):29;
      if(item?.tipo==='CONTENITORE'){
        box(m.x,m.y,2,m.w,m.h,d,color,ghost);
        box(m.x+m.w/2-.15,m.y,2+d+.02,.3,m.h,.08,'#596052',ghost);
      }else{
        box(m.x,m.y+m.h-1.3,2,m.w,1.3,d,color,ghost);
        box(m.x+1,m.y,2,1,m.h-1.3,d*.6,color,ghost);box(m.x+m.w-2,m.y,2,1,m.h-1.3,d*.6,color,ghost);
        if(/appendiabiti/i.test(item?.title||''))box(m.x,m.y+2,d*.65,m.w,1.5,1.5,color,ghost);
      }
    }
    s.posts.forEach(p=>post(p,colorFor(p.variantId)));s.modules.forEach(m=>mod(m,colorFor(m.variantId)));
    if(s.mode==='posts' && s.placing && s.ghostState.visible)post({...s.placing,...s.ghostState,h:s.placing.h},s.ghostState.valid?'#49b781':'#df6159',true);
    if(s.mode==='modules' && s.placingModule && s.moduleGhost.visible)mod({...s.moduleGhost,variantId:s.placingModule.variantId},s.moduleGhost.valid?'#49b781':'#df6159',true);
    faces.sort((a,b)=>a.depth-b.depth);
    const textured=window.LINNEA_CONFIG?.indicativeFinishEnabled===true&&finishStrength()>0;
    const webgl=window.LINNEA_CONFIG?.webglEnabled===true&&window.LinneaWebGL?.draw({svg,faces:roomFaces.concat(faces),unproject,factor:s.factor,redraw:s.redraw});
    if(webgl){
      // Keep the assembly boundary above the rendered room.
      const boundary=svg.querySelector('[data-wall-bounds]');if(boundary)svg.append(boundary);
    }else if(faces.some(f=>f.cad)){
      // Rasterize tessellated faces together with schematic fallbacks instead
      // of allocating thousands of SVG elements on every pointer movement.
      const layer=node('foreignObject',{x:0,y:0,width:1000,height:700,'pointer-events':'none'});
      const canvas=document.createElement('canvas');canvas.width=2000;canvas.height=1400;
      canvas.style.width='1000px';canvas.style.height='700px';
      const ctx=canvas.getContext('2d'),image=ctx.createImageData(canvas.width,canvas.height);
      image.data.set(rasterFaces(faces,canvas.width,canvas.height,textured));ctx.putImageData(image,0,0);
      layer.append(canvas);svg.append(layer);
    }else {
      if(textured){
        const defs=node('defs'),pattern=node('pattern',{id:'linnea-coating-grain',width:64,height:64,patternUnits:'userSpaceOnUse'});
        grain.forEach(g=>pattern.append(node('rect',{x:g.x,y:g.y,width:1,height:1,fill:g.light?'#fff':'#000',opacity:finishStrength()})));
        defs.append(pattern);svg.append(defs);
      }
      faces.forEach(f=>{
      const surface=node('g',{'pointer-events':'none'});
      surface.append(node('polygon',{points:f.pts.map(p=>p.slice(0,2).join(',')).join(' '),fill:f.color,'fill-opacity':f.ghost?.55:1,stroke:f.ghost?'#267c53':'#50604f','stroke-opacity':.25,'stroke-width':.5}));
      if(textured&&!f.ghost)surface.append(node('polygon',{points:f.pts.map(p=>p.slice(0,2).join(',')).join(' '),fill:'url(#linnea-coating-grain)'}));
      f.details.forEach(pts=>surface.append(node('polygon',{points:pts.map(p=>p.slice(0,2).join(',')).join(' '),fill:'#60675e','data-post-slot':''})));
      svg.append(surface);
    });
    }
    // Explicit controls stay attached to the real objects, not to a separate model.
    function removeBadge(x,y,z,kind,id){const p=project(x,y,z);const g=node('g',{['data-del-'+kind+'-id']:id,role:'button','aria-label':'Rimuovi '+(kind==='post'?'montante':'modulo'),tabindex:0,style:'cursor:pointer'});g.append(node('circle',{cx:p[0],cy:p[1],r:10,fill:'#fff',stroke:'#a34b42'}),node('text',{x:p[0],y:p[1]+4,'text-anchor':'middle',fill:'#a34b42','font-size':16},'×'));g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();s.remove(kind,id);}});svg.append(g);}
    if(s.mode==='posts'){const last=s.posts.find(p=>p.id===s.rightmostId);if(last)removeBadge(last.x+2.5,last.y+last.h+7,2,'post',last.id);}
    else s.modules.forEach(m=>removeBadge(m.x+m.w/2,m.y+m.h+5,32,'module',m.id));
    const label=project(s.room.w/2,s.room.h+12);svg.append(node('text',{x:label[0],y:label[1],'text-anchor':'middle',fill:'#4a6252','font-size':14},`Parete ${s.room.w} × ${s.room.h} cm · ${s.mode==='posts'?'Posiziona i montanti':'Allestisci le campate'}`));

  }
  return {draw,toRoom,rasterFaces,isInteracting:()=>!!gesture};
})();
