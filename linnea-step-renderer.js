/* Experimental STEP meshes. Original millimetres are converted to centimetres offline.
   Rail slots and shelf bearing points are measured in mounting-measurements.json.
   Shelf lateral fit and cabinet mounting remain unverified: see README. */
window.LinneaSTEP=(()=>{
 const families=[['HI01378','HI01379','HI01382'],['HI01343','HI01344','HI01347'],['HI01384','HI01385','HI01388'],['HI01390','HI01391','HI01394'],['HI01325','HI01326','HI01329'],['HI01337','HI01338','HI01341'],['HI01402','HI01403','HI01406'],['HI01396','HI01397','HI01400'],['HI01331','HI01332','HI01335'],['HI01414','HI01415','HI01418'],['HI01420','HI01421','HI01424']];
 const aliases=Object.fromEntries(families.flatMap(row=>row.map(sku=>[sku,row[0]]))),cache=new Map();
 let redraw;
 if(window.LINNEA_CONFIG?.stepRenderingEnabled){
  const script=document.createElement('script');script.src='models/generated/linnea-step-meshes.js';
  script.onload=()=>redraw?.();script.onerror=()=>console.warn('STEP meshes unavailable: using schematic geometry.');document.head.append(script);
 }
 function mesh(sku){
  const key=aliases[sku],raw=window.LINNEA_STEP_MESHES?.[key];if(!raw)return null;
  if(cache.has(key))return cache.get(key);
  // The 96 cm rail is supplied along -Z; the cabinet projects towards -Z.
  const vertices=raw.vertices.map(([x,y,z])=>key==='HI01343'?[x,-z,y]:key==='HI01331'?[-x,y,-z]:[x,y,z]);
  const min=[0,1,2].map(a=>Math.min(...vertices.map(v=>v[a]))),max=[0,1,2].map(a=>Math.max(...vertices.map(v=>v[a])));
  const value={vertices,triangles:raw.triangles,min,max};cache.set(key,value);return value;
 }
 function append({sku,obj,isPost,color,ghost=false,project,faces,onReady}){
  redraw=onReady;if(!window.LINNEA_CONFIG?.stepRenderingEnabled)return false;
  const m=mesh(sku);if(!m)return false;
  const width=m.max[0]-m.min[0],height=m.max[1]-m.min[1];
  const offset=mountOffset(sku,obj,isPost,m);
  const points=m.vertices.map(v=>v.map((n,a)=>n+offset[a]));
  const projected=points.map(v=>project(...v));
  const rgb=color.slice(1).match(/../g).map(n=>parseInt(n,16));
  for(const tri of m.triangles){
   const [a,b,c]=tri.map(i=>points[i]),u=b.map((n,i)=>n-a[i]),v=c.map((n,i)=>n-a[i]);
   const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n)||1;
   let shade=.55+.45*Math.abs((n[0]*-.35+n[1]*.65+n[2]*.68)/len);
   // Indicative cavity shading: the inside of the hollow rail receives less
   // light than its front. This makes the actual STEP openings readable.
   if(isPost){
     const centreX=(m.min[0]+m.max[0])/2;
     const inside=tri.every(i=>Math.abs(m.vertices[i][0]-centreX)<.76&&m.vertices[i][2]<m.max[2]-.14);
     if(inside)shade*=.3;
   }
   const pts=tri.map(i=>projected[i]);
   faces.push({pts,depth:pts.reduce((sum,p)=>sum+p[2],0)/3,color:`rgb(${rgb.map(c=>Math.round(c*shade))})`,details:[],cad:true,ghost,baseColor:color});
  }
  return true;
 }
 function mountOffset(sku,obj,isPost,m=mesh(sku)){
  const width=m.max[0]-m.min[0],height=m.max[1]-m.min[1];
  const x=obj.x+((isPost?5:obj.w)-width)/2-m.min[0];
  if(isPost)return [x,obj.y-m.min[1],-m.min[2]];
  if(aliases[sku]==='HI01331')return [x,obj.y+obj.h-height-m.min[1],2-m.min[2]];
  // Match the lower hook bearing to the bottom of the selected slot, rather
  // than aligning the overall module envelope. All seven shelf STEP profiles
  // share this bearing point. Units here are centimetres.
  return [x,obj.y+(28.2495-13.8022)/10,(15-13.3963)/10];
 }
 return {append,mesh,mountOffset};
})();
