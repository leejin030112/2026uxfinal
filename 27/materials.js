"use strict";
const facadeTiles=new Map();
const facadePatterns=new WeakMap();
const photoEdgePatterns=new WeakMap();
const portraitFacadePatterns=new WeakMap();
const facadeFiles={concrete:"m27-1",ribs:"m27-2",brick:"m27-3",white:"m27-4",perforated:"m27"};
const facadeImages=new Map();
async function loadFacadeMaps(){
  await Promise.all(Object.entries(facadeFiles).map(async([name,file])=>{
    const image=new Image();image.src=FACE_TOWER_MAPS[file];await image.decode();facadeImages.set(name,image);
  }));
}
function facadeTile(material,color="#ffffff",shaded=false){
  const key=material+":"+color+":"+shaded;
  if(facadeTiles.has(key))return facadeTiles.get(key);
  const tile=surface(256,192),ctx=tile.getContext("2d");
  const image=facadeImages.get(material);
  if(material==="solid"){
    ctx.fillStyle=color;ctx.fillRect(0,0,tile.width,tile.height);
  }else if(material==="photo"){
    const colors=["#172b3d","#34739d","#d5c2a5","#a55242","#e0c48d","#252c32"];
    colors.forEach((sample,i)=>{ctx.fillStyle=sample;ctx.fillRect(i*tile.width/colors.length,0,tile.width/colors.length+1,tile.height);});
  }else if(image){
    ctx.drawImage(image,0,0,tile.width,tile.height);
    if(color!=="#ffffff"){
      ctx.globalCompositeOperation="multiply";ctx.fillStyle=color;ctx.fillRect(0,0,tile.width,tile.height);
      ctx.globalCompositeOperation="destination-in";ctx.drawImage(image,0,0,tile.width,tile.height);
      ctx.globalCompositeOperation="source-over";
    }
  }else{
    ctx.fillStyle=color;ctx.fillRect(0,0,tile.width,tile.height);
  }
  if(shaded){ctx.fillStyle="rgba(9,12,15,.28)";ctx.fillRect(0,0,tile.width,tile.height);}
  facadeTiles.set(key,tile);return tile;
}
function facadePattern(context,material,color,shaded){
  if(!facadePatterns.has(context))facadePatterns.set(context,new Map());
  const cache=facadePatterns.get(context),key=material+":"+color+":"+shaded;
  if(!cache.has(key))cache.set(key,context.createPattern(facadeTile(material,color,shaded),"repeat"));
  return cache.get(key);
}
function photoEdgePattern(context,model,direction,line){
  let contextCache=photoEdgePatterns.get(context);
  if(!contextCache){contextCache=new WeakMap();photoEdgePatterns.set(context,contextCache);}
  let modelCache=contextCache.get(model);
  if(!modelCache){modelCache=new Map();contextCache.set(model,modelCache);}
  const key=direction+":"+line;
  if(modelCache.has(key))return modelCache.get(key);
  const horizontal=direction<2,width=horizontal?model.w:model.h;
  const strip=surface(width,1),ctx=strip.getContext("2d"),pixels=ctx.createImageData(width,1);
  const fixed=horizontal?Math.max(0,Math.min(model.h-1,line-(direction===1?1:0))):Math.max(0,Math.min(model.w-1,line-(direction===3?1:0)));
  for(let u=0;u<width;u++){
    const x=horizontal?u:fixed,y=horizontal?fixed:u,source=(y*model.w+x)*4,target=u*4;
    pixels.data[target]=model.rgba[source];pixels.data[target+1]=model.rgba[source+1];pixels.data[target+2]=model.rgba[source+2];pixels.data[target+3]=model.rgba[source+3];
  }
  ctx.putImageData(pixels,0,0);
  const pattern=context.createPattern(strip,"repeat");modelCache.set(key,pattern);return pattern;
}
function portraitFacadePattern(context,model){
  let cache=portraitFacadePatterns.get(context);
  if(!cache){cache=new WeakMap();portraitFacadePatterns.set(context,cache);}
  if (!cache.has(model)) {
    // Transparent parts of a cutout show the wall beneath the printed face.
    const print = surface(model.plane.width, model.plane.height);
    const ink = print.getContext("2d");
    ink.fillStyle = "#656766";
    ink.fillRect(0, 0, print.width, print.height);
    ink.drawImage(model.plane, 0, 0);
    cache.set(model, context.createPattern(print, "no-repeat"));
  }
  return cache.get(model);
}
