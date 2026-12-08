"use strict";
const bounded = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const rad = Math.PI / 180;
function surface(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

// Each storey is an independent transparent plan sprite sampled from the same portrait.
function makeModel(image, p) {
  const quarter = p.rot % 2;
  const ratio = quarter ? image.height / image.width : image.width / image.height;
  const w = Math.max(1, Math.round(p.grid * Math.min(1, ratio)));
  const h = Math.max(1, Math.round(p.grid * Math.min(1, 1 / ratio)));
  const plane = surface(w, h), ctx = plane.getContext("2d", {willReadFrequently:true});
  ctx.translate(w / 2, h / 2);
  if (p.mirror) ctx.scale(-1, 1);
  ctx.rotate(p.rot * Math.PI / 2);
  const iw = quarter ? h : w, ih = quarter ? w : h;
  ctx.drawImage(image, -iw / 2, -ih / 2, iw, ih);
  const sourceWidth=quarter?image.height:image.width, sourceHeight=quarter?image.width:image.height;
  const photo=surface(sourceWidth,sourceHeight), photoCtx=photo.getContext("2d");
  photoCtx.translate(sourceWidth/2,sourceHeight/2);
  if(p.mirror)photoCtx.scale(-1,1);
  photoCtx.rotate(p.rot*Math.PI/2);
  photoCtx.drawImage(image,-image.width/2,-image.height/2);
  const rgba = ctx.getImageData(0,0,w,h).data;
  const heights = new Uint8Array(w*h);
  const concrete = new Float32Array(w*h);
  let floors = 0;
  for (let i=0; i<heights.length; i++) {
    const j=i*4;
    let lum=(rgba[j]*.2126 + rgba[j+1]*.7152 + rgba[j+2]*.0722)/255;
    lum=bounded((lum-.5)*p.contrast+.5+p.bright,0,1);
    if (p.invert) lum=1-lum;
    concrete[i]=lum;
    const adjustment = lum<.5 ? p.low*(1-2*lum)+p.mid*2*lum : p.mid*(2-2*lum)+p.high*(2*lum-1);
    if (rgba[j+3]>12 && lum>=p.core) heights[i]=Math.round(bounded(lum+adjustment/100,0,1)*p.layers);
    floors=Math.max(floors,heights[i]);
  }
  const pigment=[1,3,5].map(i=>parseInt(p.color.slice(i,i+2),16));
  const photoFill=p.photoFill??p.sample;
  const reliefSlices=[];
  const depthLayers=Math.max(16,Math.min(48,p.layers));
  for(let z=0;z<depthLayers;z++){
    const sprite=surface(w,h),ctx=sprite.getContext("2d"),pixels=ctx.createImageData(w,h),norm=z/Math.max(1,depthLayers-1);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=y*w+x,j=i*4;
      if(rgba[j+3]<12)continue;
      const lum=concrete[i],depth=lum*.7+(1-Math.hypot(x-w/2,y-h*.54)/Math.max(w,h)*1.25)*.3;
      if(Math.abs(depth-norm)>.18)continue;
      pixels.data[j]=rgba[j];pixels.data[j+1]=rgba[j+1];pixels.data[j+2]=rgba[j+2];pixels.data[j+3]=255;
    }
    ctx.putImageData(pixels,0,0);reliefSlices.push(sprite);
  }
  const slices=[];
  for(let k=1;k<=floors;k++){
    const sprite=surface(w,h), sc=sprite.getContext("2d"), pixels=sc.createImageData(w,h);
    const outlines=[[],[],[],[]]; // top, bottom, left, right in plan coordinates
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const i=y*w+x, j=i*4;
      if(heights[i]<k) continue;
      const edges=[y===0||heights[i-w]<k,y===h-1||heights[i+w]<k,x===0||heights[i-1]<k,x===w-1||heights[i+1]<k];
      const rim=edges.some(Boolean), cap=heights[i]===k;
      for(let d=0;d<4;d++) if(edges[d]){
        const horizontal=d<2, line=horizontal?y+(d===1):x+(d===3), start=horizontal?x:y;
        // Verticals are merged after the row scan.
        outlines[d].push(line*(p.grid+1)+start);
      }
      const gray=98+124*concrete[i], light=(.82+.18*k/floors)*(rim&&!cap?.56:1);
      for(let ch=0;ch<3;ch++){
        const base=(gray*(1-p.mix)+rgba[j+ch]*p.mix)*light;
        pixels.data[j+ch]=photoFill?rgba[j+ch]:(cap&&rim&&p.sample?rgba[j+ch]:cap&&rim?pigment[ch]:base);
      }
      pixels.data[j+3]=255;
    }
    sc.putImageData(pixels,0,0);
    const edges=outlines.map((arr,d)=>{
      if(d>=2) arr.sort((a,b)=>a-b);
      const runs=[], stride=p.grid+1;
      for(let i=0;i<arr.length;){
        const first=arr[i++], line=Math.floor(first/stride);
        let last=first;
        while(i<arr.length&&arr[i]===last+1&&Math.floor(arr[i]/stride)===line)last=arr[i++];
        runs.push(line,first%stride,last%stride+1);
      }
      return new Uint16Array(runs);
    });
    slices.push({sprite,edges});
  }
  const unit=180/Math.max(w,h);
  return {plane:photo,w,h,unit,slices,reliefSlices,floors,rgba};
}

function renderModel(canvas,entries,view,opts={}){
  const width=opts.width||canvas.clientWidth, height=opts.height||canvas.clientHeight;
  if(!width||!height)return;
  const scale=opts.width?1:Math.min(window.devicePixelRatio||1,2);
  const W=Math.round(width*scale),H=Math.round(height*scale);
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
  const c=canvas.getContext("2d");
  c.setTransform(scale,0,0,scale,0,0);
  if(opts.transparent)c.clearRect(0,0,width,height);
  else{c.fillStyle="#000";c.fillRect(0,0,width,height);}
  if(view.mode==="relief")return renderRelief(c,width,height,scale,entries,view,opts);
  const total=entries.reduce((n,e)=>n+e.model.floors,0);
  const limit=Math.round(total*view.cut/100);
  let used=0,top=0,minZ=0,maxZ=0,maxRadius=1;
  const visible=[];
  for(const entry of entries){
    const {p,model:m}=entry;
    const n=Math.min(m.floors,limit-used);
    const base=visible.length?top+(p.gapBefore??view.gap):0;
    visible.push({...entry,n,base});
    const end=base+n*p.spacing;minZ=Math.min(minZ,base,end);maxZ=Math.max(maxZ,base,end);top=end;
    const span=Math.hypot(m.w,m.h)*m.unit*.5;
    maxRadius=Math.max(maxRadius,span*Math.max(1.08,1+p.taper*n/Math.max(1,m.floors)));
    used+=n;
    if(used>=limit)break;
  }
  const sy=Math.sin(view.pitch),cz=Math.cos(view.pitch);
  const inset=opts.width?4:Math.min(62,height*.13);
  const verticalSpan=Math.max(1,maxZ-minZ);
  const fit=Math.min((width-(opts.width?5:Math.min(60,width*.1)))/(maxRadius*2.08),(height-2*inset)/(maxRadius*2*sy+verticalSpan*cz+6));
  const S=opts.worldScale??fit*view.zoom, cx=width/2;
  const cy=opts.groundY??(height/2+(maxZ+minZ)*cz*S/2+(opts.width?0:7));
  function matrix(angle,z,unit,ox=0,oy=0){
    const a=Math.cos(angle)*S*unit,b=Math.sin(angle)*S*sy*unit,d=Math.cos(angle)*S*sy*unit,e=-Math.sin(angle)*S*unit;
    return [a,b,e,d,cx-a*ox-e*oy,cy-z*cz*S-b*ox-d*oy];
  }
  function apply(m){c.setTransform(...m.map(v=>v*scale));}
  function point(m,x,y){return [m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];}
  if(!opts.transparent){
    const ground=matrix(view.yaw,0,1);
    c.lineWidth=.7;c.strokeStyle="#212121";c.beginPath();
    const extent=Math.ceil(Math.min(12000,Math.max(width,height)/Math.max(.01,S*sy))/32)*32;
    const spacing=Math.max(16,Math.pow(2,Math.ceil(Math.log2(24/Math.max(.01,S)))));
    for(let q=-extent;q<=extent;q+=spacing){
      c.moveTo(...point(ground,q,-extent));c.lineTo(...point(ground,q,extent));
      c.moveTo(...point(ground,-extent,q));c.lineTo(...point(ground,extent,q));
    }
    c.stroke();
  }
  c.imageSmoothingEnabled=false;
  for(const [entryIndex,{p,model:m,n,base}] of visible.entries()){
    const baseWidth=p.baseWidth??1;
    const footprint=matrix(view.yaw,base,m.unit*baseWidth,m.w/2,m.h/2);
    apply(footprint);
    const showBase=view.showPlates!==false&&p.showPlate!==false;
    if(showBase){
      c.fillStyle="#777b70";c.fillRect(-m.w*.04,-m.h*.04,m.w*1.08,m.h*1.08);
      if(entryIndex===0)c.drawImage(m.plane,0,0,m.w,m.h);
      else{
        c.fillStyle="#7f817a";c.fillRect(0,0,m.w,m.h);
        c.strokeStyle="rgba(34,37,34,.35)";c.lineWidth=Math.max(.18,.5/m.unit);
        c.strokeRect(0,0,m.w,m.h);
      }
    }
    let prev=footprint;
    const fittings = { ...facadeFittings(p), storeyHeight: p.spacing };
    const detailed = p.facade === "portrait" || fittings.windows !== "none" || fittings.door !== "none" || fittings.vents || fittings.lights;
    for(let k=1;k<=n;k++){
      const t=k/Math.max(1,m.floors), angle=view.yaw+p.twist*rad*t;
      const width=baseWidth+(1+p.taper-baseWidth)*t;
      const next=matrix(angle,base+k*p.spacing,m.unit*width,m.w/2,m.h/2);
      const slice=m.slices[k-1];
      const showWalls = p.walls && cz > .001 && p.spacing > 0;
      if (showWalls && detailed) {
        c.setTransform(scale,0,0,scale,0,0);
        drawDetailedWalls(c, m, p, k, angle, prev, next, point, fittings);
      } else if (showWalls) {
        c.setTransform(scale,0,0,scale,0,0);
        const normals=[-Math.cos(angle),Math.cos(angle),-Math.sin(angle),Math.sin(angle)];
        for(let d=0;d<4;d++){
          if(normals[d]<-.05&&p.twist===0&&p.taper===0)continue;
          const runs=slice.edges[d];
          if(!runs.length)continue;
          const material=p.facade||"concrete";
          const pattern=material==="photo"?null:facadePattern(c,material,p.facadeColor||"#ffffff",d>=2);
          const texel=material==="brick"?.23:.33;
          const transform=new DOMMatrix();
          for(let i=0;i<runs.length;){
            // All runs on one grid line share a facade plane and UV origin.
            const line=runs[i],horizontal=d<2;
            const at=(matrix,u)=>horizontal?point(matrix,u,line):point(matrix,line,u);
            const lower=at(prev,0),lowerUnit=at(prev,1),upper=at(next,0);
            const uScale=texel/m.unit, vScale=texel/p.spacing;
            transform.a=(lowerUnit[0]-lower[0])*uScale;
            transform.b=(lowerUnit[1]-lower[1])*uScale;
            transform.c=(lower[0]-upper[0])*vScale;
            transform.d=(lower[1]-upper[1])*vScale;
            const level=(k-1)*p.spacing/texel;
            transform.e=lower[0]+transform.c*level;
            transform.f=lower[1]+transform.d*level;
            const edgeOn=Math.abs(transform.a*transform.d-transform.b*transform.c)<1e-8;
            let facePattern=pattern;
            if(material==="photo"){
              facePattern=photoEdgePattern(c,m,d,line);
              const lower0=at(prev,0),lower1=at(prev,1),upper0=at(next,0);
              facePattern.setTransform(new DOMMatrix([lower1[0]-lower0[0],lower1[1]-lower0[1],upper0[0]-lower0[0],upper0[1]-lower0[1],lower0[0],lower0[1]]));
            }else if(!edgeOn)facePattern.setTransform(transform);
            c.beginPath();
            do{
              const a=runs[i+1],b=runs[i+2];
              c.moveTo(...at(prev,a));c.lineTo(...at(prev,b));
              c.lineTo(...at(next,b));c.lineTo(...at(next,a));c.closePath();
              i+=3;
            }while(i<runs.length&&runs[i]===line);
            c.fillStyle=edgeOn&&material!=="photo"?"#777":facePattern;c.fill();
          }
        }
      }
      apply(next);c.drawImage(slice.sprite,0,0);
      prev=next;
    }
  }
  c.setTransform(1,0,0,1,0,0);
  return {total,limit,height:Math.round(verticalSpan)};
}

function renderRelief(c,width,height,scale,entries,view,opts){
  const total=entries.reduce((sum,e)=>sum+e.model.reliefSlices.length,0);
  const spacing=view.reliefSpacing??3.5;
  const stackHeight=entries.reduce((sum,e)=>sum+e.model.h,0);
  const maxWidth=Math.max(1,...entries.map(e=>e.model.w));
  const maxDepth=Math.max(0,...entries.map(e=>e.model.reliefSlices.length-1))*spacing;
  const S=opts.worldScale??Math.min((width-48)/(maxWidth+maxDepth*1.4),(height-48)/(stackHeight+maxDepth*.8));
  const cx=width/2,cy=height/2;
  let baseY=cy+stackHeight*S/2;
  c.imageSmoothingEnabled=false;
  for(let block=0;block<entries.length;block++){
    const {model:m}=entries[block],count=Math.min(m.reliefSlices.length,Math.max(0,view.cut===100?m.reliefSlices.length:Math.ceil(m.reliefSlices.length*view.cut/100)));
    baseY-=m.h*S;
    for(let z=0;z<count;z++){
      const center=z-(m.reliefSlices.length-1)/2;
      const offset=center*spacing;
      const px=cx+Math.sin(view.yaw)*offset*1.4*scale;
      const py=baseY+m.h*S/2-Math.sin(view.pitch)*offset*.8*scale;
      c.setTransform(scale,0,0,scale,0,0);
      c.translate(px,py);
      c.scale(S*Math.cos(view.yaw*.45),S);
      const direction=view.modeDirection??1;
      c.drawImage(m.reliefSlices[direction>0?z:(m.reliefSlices.length-1-z)],-m.w/2,-m.h/2,m.w,m.h);
    }
  }
  c.setTransform(1,0,0,1,0,0);
  return {total,limit:total,height:Math.round(stackHeight)};
}
