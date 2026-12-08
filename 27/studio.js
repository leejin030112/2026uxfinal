"use strict";
const $=id=>document.getElementById(id);
const defaults={face:"13",grid:56,layers:10,spacing:6.2,contrast:1.35,bright:0,core:.15,low:0,mid:0,high:0,twist:0,taper:0,baseWidth:1,mix:.25,rot:0,mirror:false,invert:false,color:"#34739d",sample:false,photoFill:true,walls:false,facade:"concrete",facadeColor:"#ffffff",windows:"none",door:"none",vents:false,lights:false};
let edit={...defaults}, fixed=[],draft=true,editingIndex=null,loadedTowerNumber=null,ready=false;
const camera={yaw:0,pitch:Math.PI/2,zoom:1,gap:0,cut:100,showBasePhoto:true,showPlates:true,mode:"extrusion"};
const faces=new Map(),models=new Map(), inputs=new Map();
let library=[],frame=0,drag=null,spinning=false,stackingAnimation=false,stackingStarted=0,onscreen=true,lastTime=0;
let skylineCache=new WeakMap();
const skylineViews=new Map();
let skylineConnected=false;
const parentOrigin=location.protocol==="file:"?"*":location.origin;
const storageKey="ux-face-tower-library-v1";
const hiddenPortraitsKey="ux-face-tower-hidden-portraits-v1";
const parentConfirmationRequests=new Map();
const pad=n=>String(n).padStart(2,"0");
const note=t=>{$("status").textContent=t;};
window.addEventListener("message",event=>{
  if(event.source!==window.parent||event.data?.type!=="ux-delete-confirm-response")return;
  const resolve=parentConfirmationRequests.get(event.data.requestId);if(!resolve)return;
  parentConfirmationRequests.delete(event.data.requestId);resolve(!!event.data.confirmed);
});
function confirmOnSection28(message){
  if(window.parent===window){note("Open the main project page to confirm deletion on section 28.");return Promise.resolve(false);}
  const requestId="delete-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8);
  return new Promise(resolve=>{
    const timeout=setTimeout(()=>{parentConfirmationRequests.delete(requestId);resolve(false);},120000);
    parentConfirmationRequests.set(requestId,confirmed=>{clearTimeout(timeout);resolve(confirmed);});
    window.parent.postMessage({type:"ux-delete-confirm-request",requestId,message},parentOrigin);
  });
}
const nameOf=id=>faces.get(id)?.name||"Portrait";
function updatePressed(el,value){el.setAttribute("aria-pressed",String(value));}
function invalidate(){if(ready && !frame && onscreen)frame=requestAnimationFrame(draw);}
function geometry(p){
  const key=JSON.stringify([p.face,p.grid,p.layers,p.contrast,p.bright,p.core,p.low,p.mid,p.high,p.mix,p.color,p.sample,p.photoFill,p.facadeColor,p.rot,p.mirror,p.invert]);
  if(!models.has(key)){
    const model=makeModel(faces.get(p.face).image,p);
    models.set(key,model);
    let cells=0;
    for(const [k,v] of [...models].reverse()){
      cells+=v.w*v.h*(v.floors+1);
      if(cells>10000000&&k!==key)models.delete(k);
    }
  }
  return models.get(key);
}
function active(){return editingIndex!==null?fixed.map((p,i)=>i===editingIndex?edit:p):draft?[...fixed,edit]:fixed;}
function entries(list){return list.map(p=>({p,model:geometry(p)}));}
function draw(time){
  frame=0;
  if(spinning&&!drag){camera.yaw+=Math.min((time-(lastTime||time))/1000,.05)*.38;}
  if(stackingAnimation){camera.cut=((time-stackingStarted)%6000)/6000*100;inputs.get("cut")(camera.cut);}
  lastTime=time;
  const stats=renderModel($("model"),entries(active()),camera);
  updatePressed($("baseView"),camera.showPlates);
  if(stats)$("stats").textContent=pad(active().length)+" BLOCKS  /  "+pad(stats.limit)+"F  /  Z "+stats.height;
  if(spinning||stackingAnimation)invalidate();
}
function stopStacking(){if(!stackingAnimation)return;stackingAnimation=false;camera.cut=100;inputs.get("cut")(100);updatePressed($("stackPlay"),false);$("stackPlay").textContent="▶";$("stackPlay").title="Play stacking animation";$("stackPlay").setAttribute("aria-label","Play stacking animation");}
function setDraft(){if(editingIndex===null)draft=true;stopStacking();camera.cut=100;syncAssembly();refreshAction();invalidate();}
function change(key,value){
  edit={...edit,[key]:value};
  setDraft();syncMaterials();
}
function slider(holder,key,label,min,max,step,format,onchange){
  const el=document.createElement("label");el.className="slider";
  const row=document.createElement("span");row.className="slrow";
  const title=document.createElement("span");title.textContent=label;
  const out=document.createElement("span");out.className="value";
  const input=document.createElement("input");input.type="range";input.min=min;input.max=max;input.step=step;input.id="range-"+key;
  row.append(title,out);el.append(row,input);$(holder).append(el);
  function sync(value){
    input.value=value;out.textContent=format(value);
    input.style.setProperty("--progress",100*(value-min)/(max-min)+"%");
  }
  input.oninput=()=>{const n=Number(input.value);sync(n);onchange(n);};
  inputs.set(key,sync);
}
const num=n=>String(n), signed=n=>n>0?"+"+n:String(n);
const ranges=[
  ["principal","layers","Floors",1,72,1,n=>n+" F"],
  ["principal","spacing","Floor height · Z",0,40,.2,n=>n.toFixed(1)+" u"],
  ["principal","grid","Pixel density",8,160,2,n=>n+" px"],
  ["principal","core","Core depth · remove shadows",0,.95,.01,n=>Math.round(n*100)+"%"],
  ["detail","low","Shadow height · eyes and lips",-100,100,1,signed],
  ["detail","mid","Midtone height",-100,100,1,signed],
  ["detail","high","Highlight height · brow and cheeks",-100,100,1,signed],
  ["detail","contrast","Contrast",0,6,.05,n=>n.toFixed(2)],
  ["detail","bright","Brightness",-1,1,.01,n=>signed(Math.round(n*100))+"%"],
  ["detail","twist","Twist by floor",-720,720,2,n=>n+"°"],
  ["detail","baseWidth","Lower width",.2,2.4,.01,n=>Math.round(n*100)+"%"],
  ["detail","taper","Upper width",-.9,1.8,.01,n=>signed(Math.round(n*100))+"%"]
];
for(const [holder,key,label,min,max,step,format] of ranges){
  slider(holder,key,label,min,max,step,format,n=>change(key,n));
}
slider("assemblySliders","gap","Gap between blocks",-240,240,1,n=>n+" u",n=>{camera.gap=n;fixed=fixed.map(({gapBefore,...p})=>p);if(editingIndex!==null){edit={...edit};delete edit.gapBefore;}invalidate();});
slider("assemblySliders","cut","Z cut · base at 0%",0,100,1,n=>n+"%",n=>{camera.cut=n;invalidate();});
function syncAssembly(){inputs.get("gap")(camera.gap);inputs.get("cut")(camera.cut);}
function refreshAction(){
  const editing=editingIndex!==null;
  $("fix").disabled=(!draft&&!editing)||!ready;
  $("fix").textContent=editing?"✓ Update selected block":draft?"＋ Fix current form":"✓ Block fixed";
  $("hint").textContent=editing?"Adjust this floor, then update the selected block.":draft?"Fix a form, then choose another portrait to build upward.":"Select a portrait or edit a floor in the assembly list.";
  $("updateTower").disabled=loadedTowerNumber===null||!ready;
}
function syncMaterials(){
  const photoFill=edit.photoFill??edit.sample;
  updatePressed($("sample"),edit.sample&&!photoFill);updatePressed($("solid"),!edit.sample&&!photoFill);updatePressed($("photoFill"),!!photoFill);
  $("color").value=edit.color;$("hex").textContent=edit.color.toUpperCase();$("walls").checked=edit.walls;
  for(const b of $("colors").children)updatePressed(b,!edit.sample&&!edit.photoFill&&b.dataset.color===edit.color);
  $("facades").disabled=!edit.walls;document.getElementById("facadeColors").style.opacity=edit.walls?"1":".45";
  $("facadeColor").value=edit.facadeColor||"#ffffff";
  const fittings = facadeFittings(edit);
  $("windows").value = fittings.windows;
  $("door").value = fittings.door;
  $("vents").checked = fittings.vents;
  $("lights").checked = fittings.lights;
  for(const b of document.querySelectorAll("[data-facade]")){
    const tile=b.dataset.facade==="portrait"?faces.get(edit.face)?.image:facadeTile(b.dataset.facade,edit.facadeColor||"#ffffff");
    const tileSrc=tile?(tile.src||tile.toDataURL()):"";
    b.querySelector("i").style.backgroundImage=tileSrc?"url("+tileSrc+")":"none";
  }
  for(const b of $("facadeColors").children)updatePressed(b,b.dataset.color===(edit.facadeColor||"#ffffff"));
  for(const b of document.querySelectorAll("[data-facade]")){
    updatePressed(b,b.dataset.facade===(edit.facade||"concrete"));
  }
  updatePressed($("mirror"),edit.mirror);updatePressed($("invert"),edit.invert);
}
function syncUI(){
  syncCutoutButton();
  for(const [,key] of ranges)inputs.get(key)(edit[key]);
  for(const b of $("faces").querySelectorAll(".face-choice"))updatePressed(b,b.dataset.id===edit.face);
  syncMaterials();syncAssembly();listBlocks();refreshAction();invalidate();
}
function button(label,callback,description){
  const b=document.createElement("button");b.textContent=label;b.onclick=callback;
  if(description){b.title=description;b.setAttribute("aria-label",description);}
  return b;
}
function selectFace(id){edit={...edit,face:id};setDraft();syncUI();}
function decodeFaceImage(src){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=src;});}
async function addFace(id,name,src,metadata={},signal){
  const img=new Image();img.src=src;await img.decode();
  if(faces.has(id))return;
  const originalSrc=metadata.originalSrc||src;
  const originalImage=originalSrc===src?img:await decodeFaceImage(originalSrc);
  signal?.throwIfAborted();
  faces.set(id,{name,src,image:img,originalSrc,originalImage,backgroundRemoved:!!metadata.backgroundRemoved});
  const card=document.createElement("div");card.className="face-card";card.dataset.id=id;
  const b=button("",()=>selectFace(id),"Select "+name);b.className="face-choice";
  const thumb=img.cloneNode();thumb.alt=name;b.append(thumb);b.dataset.id=id;updatePressed(b,id===edit.face);card.append(b);
  card.append(button("×",()=>deleteFace(id),"Delete "+name));
  $("faces").append(card);
}
async function deleteFace(id){
  if(!faces.has(id))return;
  if(faces.size<=1){note("Keep at least one portrait in the editor.");return;}
  const affected=library.filter(t=>t.blocks.some(p=>p.face===id));
  const message=affected.length
    ?`Delete this portrait and ${affected.length} saved tower${affected.length===1?"":"s"} that use it?`
    :"Delete this portrait?";
  if(!await confirmOnSection28(message))return;
  const nextLibrary=library.filter(t=>!t.blocks.some(p=>p.face===id));
  if(!saveRecords(nextLibrary))return;
  let persistenceWarning=false;
  if(!id.startsWith("u-")){
    try{const value=JSON.parse(localStorage.getItem(hiddenPortraitsKey)||"[]"),hidden=Array.isArray(value)?value:[];if(!hidden.includes(id))localStorage.setItem(hiddenPortraitsKey,JSON.stringify([...hidden,id]));}
    catch{persistenceWarning=true;}
  }
  faces.delete(id);$("faces").querySelector(`.face-card[data-id="${CSS.escape(id)}"]`)?.remove();
  fixed=fixed.filter(p=>p.face!==id);editingIndex=null;
  if(loadedTowerNumber!==null&&affected.some(t=>t.number===loadedTowerNumber))loadedTowerNumber=null;
  if(edit.face===id){const nextFace=faces.keys().next().value;if(nextFace)edit={...edit,face:nextFace};}
  if(!fixed.length){draft=true;loadedTowerNumber=null;}
  models.clear();skylineCache=new WeakMap();syncUI();
  note(persistenceWarning?"Portrait deleted for this session; browser storage could not save the change.":"Portrait deleted.");
}
async function replaceFaceImage(id,src,originalSrc,backgroundRemoved){
  const face=faces.get(id);if(!face)return;
  const image=await decodeFaceImage(src),restoreSrc=originalSrc||src;
  const originalImage=restoreSrc===src?image:await decodeFaceImage(restoreSrc);
  Object.assign(face,{src,image,originalSrc:restoreSrc,originalImage,backgroundRemoved});
  const thumb=$("faces").querySelector('[data-id="'+CSS.escape(id)+'"] img');if(thumb)thumb.src=src;
}

let portraitModelPromise;
const loadedCutoutScripts = new Set();

async function loadCutoutScript(file) {
  if (loadedCutoutScripts.has(file)) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "portrait-model/" + file;
    script.onload = resolve;
    script.onerror = () => { script.remove(); reject(new Error("Could not load the local portrait model.")); };
    document.head.append(script);
  });
  loadedCutoutScripts.add(file);
}

async function loadPortraitModel() {
  await loadCutoutScript("tf.min.js");
  await loadCutoutScript("body-pix.min.umd.js");
  await loadCutoutScript("weights.js");
  const tf = window.tf;
  await tf.setBackend("cpu");
  await tf.ready();
  const {graph, weights} = window.portraitModelData;
  const bytes = Uint8Array.from(atob(weights), char => char.charCodeAt(0));
  const modelUrl = tf.io.fromMemory({
    modelTopology: graph.modelTopology,
    weightSpecs: graph.weightsManifest[0].weights,
    weightData: bytes.buffer
  });
  return window["body-pix"].load({architecture:"MobileNetV1", multiplier:0.75, outputStride:16, quantBytes:2, modelUrl});
}

async function makeBackgroundTransparent(src, signal) {
  const photo = await decodeFaceImage(src);
  portraitModelPromise ??= loadPortraitModel().catch(error => {
    portraitModelPromise = null;
    throw error;
  });
  const model = await portraitModelPromise;
  signal?.throwIfAborted();
  const output = surface(photo.naturalWidth || photo.width, photo.naturalHeight || photo.height);
  const ctx = output.getContext("2d");
  ctx.drawImage(photo, 0, 0);
  const pixels = ctx.getImageData(0, 0, output.width, output.height);
  const input = window.tf.browser.fromPixels({data:new Uint8Array(pixels.data.buffer), width:output.width, height:output.height});
  let data;
  try {
    ({data} = await model.segmentPerson(input, {internalResolution:"full", segmentationThreshold:0.55}));
  } finally {
    input.dispose();
  }
  if (signal) {
    await new Promise(resolve => setTimeout(resolve, 0));
    signal.throwIfAborted();
  }
  if (!data.includes(1)) throw new Error("No person detected. Try a better-lit portrait.");
  if (!data.includes(0)) throw new Error("No background detected. Include some space around the face.");
  for (let i = 0; i < data.length; i++) {
    if (!data[i]) pixels.data[i * 4 + 3] = 0;
  }
  ctx.putImageData(pixels, 0, 0);
  return output.toDataURL("image/png");
}

let cutoutJob = null;
let restoringOriginal = false;
function syncCutoutButton() {
  const face = faces.get(edit.face);
  $("portraitCutout").disabled = !!cutoutJob || restoringOriginal || !face || face.backgroundRemoved;
  $("cancelCutout").disabled = restoringOriginal || (!cutoutJob && !face?.backgroundRemoved);
  $("cancelCutout").textContent = !cutoutJob && face?.backgroundRemoved ? "Restore original" : "Cancel";
}

$("portraitCutout").onclick = async () => {
  const id = edit.face, face = faces.get(id);
  if (!face || cutoutJob || restoringOriginal || face.backgroundRemoved) return;
  const job = new AbortController();
  cutoutJob = job;
  syncCutoutButton();
  $("cutoutStatus").textContent = "Removing background…";
  try {
    let copy = [...faces.entries()].find(([, item]) => item.backgroundRemoved && item.originalSrc === face.src)?.[0];
    if (!copy) {
      const src = await makeBackgroundTransparent(face.src, job.signal);
      if (!faces.has(id)) return;
      copy = "u-cut-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
      await addFace(copy, face.name + " (cutout)", src, {originalSrc:face.src, backgroundRemoved:true}, job.signal);
    }
    if (edit.face === id) {
      selectFace(copy);
      $("faces").querySelector('.face-choice[data-id="' + CSS.escape(copy) + '"]')?.scrollIntoView({block:"nearest", inline:"nearest"});
    }
    $("cutoutStatus").textContent = "Cutout added.";
  } catch (error) {
    if (!job.signal.aborted) $("cutoutStatus").textContent = error.message || "Could not remove the background.";
  } finally {
    if (cutoutJob === job) cutoutJob = null;
    syncCutoutButton();
  }
};

$("cancelCutout").onclick = async () => {
  if (cutoutJob) {
    cutoutJob.abort();
    cutoutJob = null;
    $("cutoutStatus").textContent = "Background removal canceled.";
    syncCutoutButton();
    return;
  }
  const id = edit.face, face = faces.get(id);
  if (!face?.backgroundRemoved || restoringOriginal) return;
  restoringOriginal = true;
  syncCutoutButton();
  try {
    let original = [...faces].find(([, item]) => !item.backgroundRemoved && item.src === face.originalSrc)?.[0];
    if (!original) {
      original = "u-original-" + id;
      await addFace(original, face.name.replace(/ \(cutout\)$/, ""), face.originalSrc);
    }
    if (edit.face === id) {
      selectFace(original);
      $("faces").querySelector('.face-choice[data-id="' + CSS.escape(original) + '"]')?.scrollIntoView({block:"nearest", inline:"nearest"});
      $("cutoutStatus").textContent = "Original selected.";
    }
  } catch {
    $("cutoutStatus").textContent = "Could not open the original photo.";
  } finally {
    restoringOriginal = false;
    syncCutoutButton();
  }
};
function listBlocks(){
  $("blockCount").textContent=fixed.length;
  const list=$("blocks");list.replaceChildren();
  if(!fixed.length){
    const p=document.createElement("p");p.className="note";p.textContent="Fix forms here, then arrange their stacking order.";list.append(p);
  }
  fixed.forEach((p,i)=>{
    const r=document.createElement("div");r.className="block"+(editingIndex===i?" selected":"");r.draggable=true;r.dataset.index=i;
    const img=faces.get(p.face).image.cloneNode();img.alt="";
    const t=button(pad(i+1)+" · "+nameOf(p.face),()=>editBlock(i),"Edit floor "+pad(i+1));t.className="block-select";updatePressed(t,editingIndex===i);
    function move(d){moveBlock(i,i+d);}
    const down=button("↓",()=>move(-1),"Move down"),up=button("↑",()=>move(1),"Move up");
    down.disabled=i===0;up.disabled=i===fixed.length-1;
    const plateLabel=document.createElement("label");plateLabel.className="plate-toggle";
    const plate=document.createElement("input");plate.type="checkbox";plate.checked=p.showPlate!==false;plate.setAttribute("aria-label","Block "+pad(i+1)+" support plate");
    plate.onchange=()=>{fixed[i]={...fixed[i],showPlate:plate.checked};if(editingIndex===i)edit={...edit,showPlate:plate.checked};invalidate();};
    plateLabel.append(plate,document.createTextNode("Plate"));
    const del=button("×",()=>{fixed.splice(i,1);if(editingIndex===i){editingIndex=null;draft=false;}else if(editingIndex!==null&&editingIndex>i)editingIndex--;if(!fixed.length&&editingIndex===null)draft=true;syncUI();},"Remove block");
    r.addEventListener("click",e=>{if(e.target.closest("button,label,input"))return;editBlock(i);});
    r.addEventListener("dragstart",e=>{if(e.target.closest("button,label,input")){e.preventDefault();return;}e.dataTransfer.setData("text/plain",String(i));e.dataTransfer.effectAllowed="move";});
    r.addEventListener("dragover",e=>{e.preventDefault();});
    r.addEventListener("drop",e=>{e.preventDefault();const raw=e.dataTransfer.getData("text/plain");if(raw==="")return;const from=Number(raw);if(Number.isInteger(from)&&from!==i)moveBlock(from,i);});
    r.append(img,t,plateLabel,down,up,del);list.append(r);
  });
}
function moveBlock(from,to){
  if(from<0||to<0||from>=fixed.length||to>=fixed.length||from===to)return;
  if(editingIndex===from)editingIndex=to;
  else if(editingIndex!==null&&from<to&&editingIndex>from&&editingIndex<=to)editingIndex--;
  else if(editingIndex!==null&&from>to&&editingIndex>=to&&editingIndex<from)editingIndex++;
  const [block]=fixed.splice(from,1);fixed.splice(to,0,block);syncUI();
}
function editBlock(index){
  editingIndex=index;draft=false;edit={...fixed[index]};
  camera.cut=100;syncAssembly();syncUI();tab("form");note("Editing floor "+pad(index+1)+".");
}
function tab(id){
  for(const b of document.querySelectorAll("[data-tab]")){
    const selected=b.dataset.tab===id;updatePressed(b,selected);$(b.dataset.tab).hidden=!selected;
  }
  document.querySelector(".panels").scrollTop=0;
}
for(const b of document.querySelectorAll("[data-tab]"))b.onclick=()=>tab(b.dataset.tab);
for(const color of ["#ffffff","#d5d0c2","#34739d","#c45b3e","#242b35"]){
  const b=button("",()=>change("facadeColor",color),color.toUpperCase());b.className="swatch";b.style.setProperty("--swatch",color);b.dataset.color=color;$("facadeColors").append(b);
}
$("facadeColor").oninput=e=>change("facadeColor",e.target.value);
for(const color of ["#34739d","#f49e72","#94c6e2","#b5a2d0","#f2f0e6","#343831"]){
  const b=button("",()=>{edit={...edit,sample:false,photoFill:false};change("color",color);},color.toUpperCase());
  b.className="swatch";b.style.setProperty("--swatch",color);b.dataset.color=color;$("colors").append(b);
}
$("color").oninput=e=>{edit={...edit,sample:false,photoFill:false};change("color",e.target.value);};
$("solid").onclick=()=>{edit={...edit,sample:false,photoFill:false};change("sample",false);};
$("sample").onclick=()=>{edit={...edit,sample:true,photoFill:false};change("sample",true);};
$("photoFill").onclick=()=>{edit={...edit,sample:false,photoFill:true};change("photoFill",true);};
$("walls").onchange=e=>change("walls",e.target.checked);
for (const id of ["windows", "door"]) $(id).onchange = event => change(id, event.target.value);
for (const id of ["vents", "lights"]) $(id).onchange = event => change(id, event.target.checked);
for(const b of document.querySelectorAll("[data-facade]"))b.onclick=()=>change("facade",b.dataset.facade);
$("rot").onclick=()=>change("rot",(edit.rot+1)%4);
$("mirror").onclick=()=>change("mirror",!edit.mirror);$("invert").onclick=()=>change("invert",!edit.invert);
$("reset").onclick=()=>{edit={...defaults,face:edit.face};setDraft();syncUI();};
$("fix").onclick=()=>{
  if(!ready)return;
  if(editingIndex!==null){fixed[editingIndex]={...edit};editingIndex=null;draft=false;syncUI();note("Floor updated.");return;}
  if(!draft)return;fixed.push({...edit});draft=false;syncUI();note(fixed.length+" block fixed.");
};
$("newTower").onclick=()=>{stopStacking();fixed=[];editingIndex=null;loadedTowerNumber=null;edit={...defaults};draft=true;camera.gap=0;camera.cut=100;$("towerName").value="";setMode("extrusion");resetView();syncUI();tab("form");note("New tower started.");};
$("upload").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=url;await image.decode();
    const scale=Math.min(1,420/Math.max(image.width,image.height));
    const c=surface(Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)));
    c.getContext("2d").drawImage(image,0,0,c.width,c.height);
    const id="u-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7);
    await addFace(id,file.name.replace(/\.[^.]+$/,""),c.toDataURL("image/png"));selectFace(id);$("faces").lastChild.scrollIntoView({block:"nearest",inline:"nearest"});
  }catch{note("Could not open image. Choose a JPG, PNG, or WebP file.");}
  finally{URL.revokeObjectURL(url);}
};
let webcamStream=null,pendingWebcamPhoto=null;
function syncWebcamZoom(){
  const zoom=Number($("webcamZoom").value||1);
  $("webcamZoomValue").textContent=zoom.toFixed(1)+"×";
  $("webcamVideo").style.setProperty("--capture-zoom",String(zoom));
}
$("webcamZoom").oninput=syncWebcamZoom;
syncWebcamZoom();
function stopWebcam(){
  if(webcamStream){for(const track of webcamStream.getTracks())track.stop();webcamStream=null;}
  $("webcamVideo").srcObject=null;pendingWebcamPhoto=null;
  $("webcamZoom").value="1";syncWebcamZoom();$("webcamZoomControl").hidden=false;
  $("webcamVideo").hidden=false;$("webcamVideoFrame").hidden=false;$("webcamPreview").hidden=true;$("webcamPreview").removeAttribute("src");
  $("webcamQuestion").hidden=true;$("captureWebcam").hidden=false;
  $("retakeWebcam").hidden=true;$("useWebcamPhoto").hidden=true;$("removeWebcamBackground").hidden=true;
  $("webcamTitle").textContent="Capture a portrait";
}
$("webcam").onclick=async()=>{
  if(!navigator.mediaDevices?.getUserMedia){note("Camera capture needs a secure browser connection.");return;}
  try{
    stopWebcam();webcamStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"user"}},audio:false});
    const video=$("webcamVideo");video.style.transform="scaleX(-1)";syncWebcamZoom();video.srcObject=webcamStream;
    await video.play();$("webcamDialog").showModal();
  }catch(error){stopWebcam();note(error.name==="NotAllowedError"?"Allow camera access to capture a portrait.":"Could not open the camera. Check that it is connected and available.");}
};
$("closeWebcam").onclick=()=>$("webcamDialog").close();
$("webcamDialog").addEventListener("close",stopWebcam);
$("captureWebcam").onclick=async()=>{
  const video=$("webcamVideo");if(!video.videoWidth||!video.videoHeight){note("Camera is not ready yet.");return;}
  const crop=Math.min(video.videoWidth,video.videoHeight)/Number($("webcamZoom").value||1),scale=420/crop;
  const c=surface(Math.max(1,Math.round(crop*scale)),Math.max(1,Math.round(crop*scale)));
  const sx=(video.videoWidth-crop)/2,sy=(video.videoHeight-crop)/2;
  const context=c.getContext("2d");context.setTransform(-1,0,0,1,c.width,0);context.drawImage(video,sx,sy,crop,crop,0,0,c.width,c.height);
  pendingWebcamPhoto=c.toDataURL("image/jpeg",.9);
  $("webcamPreview").src=pendingWebcamPhoto;$("webcamVideo").hidden=true;$("webcamVideoFrame").hidden=true;$("webcamZoomControl").hidden=true;$("webcamPreview").hidden=false;
  $("webcamTitle").textContent="Remove the background?";$("webcamQuestion").textContent="Remove the background from this photo?";$("webcamQuestion").hidden=false;
  $("captureWebcam").hidden=true;$("retakeWebcam").hidden=false;$("useWebcamPhoto").hidden=false;$("removeWebcamBackground").hidden=false;
};
$("retakeWebcam").onclick=()=>{
  pendingWebcamPhoto=null;$("webcamVideo").hidden=false;$("webcamVideoFrame").hidden=false;$("webcamPreview").hidden=true;$("webcamPreview").removeAttribute("src");
  $("webcamZoomControl").hidden=false;
  $("webcamQuestion").hidden=true;$("webcamTitle").textContent="Capture a portrait";
  $("captureWebcam").hidden=false;$("retakeWebcam").hidden=true;$("useWebcamPhoto").hidden=true;$("removeWebcamBackground").hidden=true;
};
async function finishWebcamCapture(removeBackground){
  if(!pendingWebcamPhoto)return;
  const photo=pendingWebcamPhoto,buttons=["closeWebcam","retakeWebcam","useWebcamPhoto","removeWebcamBackground"];
  buttons.forEach(id=>$(id).disabled=true);
  try{
    if(removeBackground)$("webcamQuestion").textContent="Removing background…";
    const src=removeBackground?await makeBackgroundTransparent(photo):photo;
    if (!$("webcamDialog").open || pendingWebcamPhoto !== photo) return;
    const id="u-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,7);
    await addFace(id,"Webcam portrait",src,{originalSrc:photo,backgroundRemoved:removeBackground});
    selectFace(id);$("faces").lastElementChild?.scrollIntoView({block:"nearest",inline:"nearest"});
    $("webcamDialog").close();note(removeBackground?"Portrait added with background removed.":"Webcam portrait added.");
  }catch(error){
    console.error("Could not finish webcam capture:",error);
    $("webcamQuestion").textContent=(error.message || "Could not process this photo.")+" Retake or use the original photo.";
  }finally{buttons.forEach(id=>$(id).disabled=false);}
}
$("useWebcamPhoto").onclick=()=>finishWebcamCapture(false);
$("removeWebcamBackground").onclick=()=>finishWebcamCapture(true);
function saveRecords(next){
  const assets={};
  for(const tower of next)for(const p of tower.blocks){
    const face=faces.get(p.face);if(!face||assets[p.face])continue;
    if(!p.face.startsWith("u-")&&!face.backgroundRemoved)continue;
    assets[p.face]={name:face.name,src:face.src,originalSrc:face.originalSrc,backgroundRemoved:face.backgroundRemoved};
  }
  try{
    localStorage.setItem(storageKey,JSON.stringify({assets,towers:next}));
    library=next;listShelf();return true;
  }catch{note("Browser storage is full. Remove saved towers or check your browser storage settings.");return false;}
}
function citySignature(blocks,gap,mode,showPlates){
  return JSON.stringify({blocks,gap,mode,showPlates});
}
$("addToCity").onclick=()=>{
  if(!ready)return;
  const blocks=active().map(p=>({...p}));if(!blocks.length){note("Generate a building before adding it to the city.");return;}
  const signature=citySignature(blocks,camera.gap,camera.mode,camera.showPlates);
  if(library.some(t=>citySignature(t.blocks,t.gap,t.mode||"extrusion",t.showPlates!==false)===signature)){
    note("This generated building is already in the city.");return;
  }
  const number=Math.max(0,...library.map(t=>t.number))+1,thumb=surface(144,112);
  renderModel(thumb,entries(blocks),{...camera,cut:100,zoom:.92,pitch:.66},{width:144,height:112});
  const name=$("towerName").value.trim()||"Tower "+pad(number);
  if(saveRecords([...library,{number,name,blocks,gap:camera.gap,mode:camera.mode,showPlates:camera.showPlates,thumb:thumb.toDataURL("image/jpeg",.77)}]))note(name+" added to the city.");
};
window.addEventListener("message",event=>{
  if(parent===window||event.source!==parent||(parentOrigin!=="*"&&event.origin!==parentOrigin))return;
  if(event.data?.type!=="face-tower:delete-city-tower")return;
  const number=Number(event.data.number);if(!Number.isFinite(number))return;
  const next=library.filter(t=>t.number!==number);
  if(next.length===library.length)return;
  saveRecords(next);
});
$("save").onclick=()=>{
  if(!ready)return;
  const blocks=active().map(p=>({...p})), number=Math.max(0,...library.map(t=>t.number))+1;
  const thumb=surface(144,112);
  renderModel(thumb,entries(blocks),{...camera,cut:100,zoom:.92,pitch:.66},{width:144,height:112});
  const name=$("towerName").value.trim()||"Tower "+pad(number);
  if(saveRecords([...library,{number,name,blocks,gap:camera.gap,mode:camera.mode,showPlates:camera.showPlates,thumb:thumb.toDataURL("image/jpeg",.77)}])){
    $("towerName").value=name;loadedTowerNumber=number;fixed=blocks;editingIndex=null;draft=false;syncUI();note(name+" saved in this browser.");
    $("shelf").scrollLeft=$("shelf").scrollWidth;
  }
};
$("updateTower").onclick=()=>{
  if(!ready||loadedTowerNumber===null)return;
  const existing=library.find(t=>t.number===loadedTowerNumber);if(!existing)return;
  const blocks=active().map(p=>({...p}));if(!blocks.length)return;
  const thumb=surface(144,112);
  renderModel(thumb,entries(blocks),{...camera,cut:100,zoom:.92,pitch:.66},{width:144,height:112});
  const name=$("towerName").value.trim()||existing.name||"Tower "+pad(existing.number);
  const updated={...existing,name,blocks,gap:camera.gap,mode:camera.mode,showPlates:camera.showPlates,thumb:thumb.toDataURL("image/jpeg",.77)};
  if(saveRecords(library.map(t=>t.number===existing.number?updated:t))){
    fixed=blocks;editingIndex=null;draft=false;loadedTowerNumber=updated.number;$("towerName").value=name;syncUI();note(name+" updated.");
  }
};
// Render a near-frontal elevation against transparency. Keep its world dimensions
// so the gallery can align every building on one ground line at a shared scale.
function skylineElevation(tower){
  if(skylineCache.has(tower))return skylineCache.get(tower);
  const blocks=entries(tower.blocks), pitch=.13;
  const angles={front:-.19,right:Math.PI/2-.19,back:Math.PI-.19,left:-Math.PI/2-.19};
  const yaw=angles[skylineViews.get(String(tower.number))||"front"];
  let radius=1,minZ=0,maxZ=0,stackTop=0;
  blocks.forEach(({p,model:m},i)=>{
    const baseWidth=p.baseWidth??1;
    radius=Math.max(radius,Math.hypot(m.w,m.h)*m.unit*.5*Math.max(baseWidth,1.08,1+p.taper));
    const base=i?stackTop+(p.gapBefore??tower.gap):0,end=base+m.floors*p.spacing;
    minZ=Math.min(minZ,base,end);maxZ=Math.max(maxZ,base,end);stackTop=end;
  });
  const worldWidth=2*radius+4, worldHeight=(maxZ-minZ)*Math.cos(pitch)+2*radius*Math.sin(pitch)+4;
  const scale=Math.min(2.5,960/worldHeight,840/worldWidth);
  const w=Math.max(4,Math.ceil(worldWidth*scale)+4),h=Math.max(4,Math.ceil(worldHeight*scale)+4);
  const canvas=surface(w,h);
  renderModel(canvas,blocks,{yaw,pitch,zoom:1,cut:100,gap:tower.gap,mode:tower.mode||"extrusion",showPlates:camera.showPlates},
    {width:w,height:h,worldScale:scale,groundY:h-2-(radius*Math.sin(pitch)+2)*scale+minZ*Math.cos(pitch)*scale,transparent:true});
  const pixels=canvas.getContext("2d").getImageData(0,0,w,h).data;
  let left=w,right=-1,top=h,bottom=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(pixels[(y*w+x)*4+3]===0)continue;
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  const crop=surface(Math.max(1,right-left+1),Math.max(1,bottom-top+1));
  crop.getContext("2d").drawImage(canvas,-left,-top);
  const topBlock=tower.blocks[tower.blocks.length-1],portrait=topBlock&&faces.get(topBlock.face);
  const result={number:tower.number,name:tower.name||("Tower "+pad(tower.number)),floors:blocks.reduce((sum,e)=>sum+e.model.floors,0),faceSrc:portrait?.src||"",width:crop.width/scale,height:crop.height/scale,src:crop.toDataURL("image/png")};
  skylineCache.set(tower,result);
  return result;
}
function publishSkyline(){
  if(ready&&skylineConnected){
    parent.postMessage({type:"face-tower:skyline",buildings:library.map(skylineElevation)},parentOrigin);
  }
}
window.addEventListener("message",event=>{
  if(parent===window||event.source!==parent||(parentOrigin!=="*"&&event.origin!==parentOrigin))return;
  if(event.data?.type==="face-tower:request-skyline"){
    for(const [number,view] of Object.entries(event.data.views||{}))if(["left","front","back","right"].includes(view))skylineViews.set(String(number),view);
    skylineCache=new WeakMap();skylineConnected=true;publishSkyline();
  }else if(event.data?.type==="face-tower:set-skyline-view"){
    const number=String(event.data.number),view=event.data.view;
    if(!["left","front","back","right"].includes(view))return;
    skylineViews.set(number,view);skylineCache=new WeakMap();publishSkyline();
  }
});
function listShelf(){
  publishSkyline();
  $("count").textContent=pad(library.length);const shelf=$("shelf");shelf.replaceChildren();
  if(!library.length){
    const box=document.createElement("div");box.className="empty";box.innerHTML="<i aria-hidden='true'>▤</i><span>Your saved towers appear here.</span>";shelf.append(box);return;
  }
  library.forEach(t=>{
    const card=document.createElement("article");card.className="saved";
    const thumb=new Image();thumb.src=t.thumb;thumb.alt="Saved tower preview";
    const name=t.name||("Tower "+pad(t.number)), title=document.createElement("strong");title.textContent=name;
    const body=document.createElement("div"), actions=document.createElement("div");
    function load(append){
      const base=append?active().map(p=>({...p})):[];
      const added=t.blocks.map((p,i)=>({...p,baseWidth:p.baseWidth??1,showPlate:p.showPlate!==false,gapBefore:i===0?camera.gap:(p.gapBefore??t.gap)}));
      fixed=[...base,...added];draft=false;editingIndex=null;loadedTowerNumber=append?null:t.number;edit={...fixed[fixed.length-1]};delete edit.gapBefore;
      if(!append)camera.gap=t.gap;
      $("towerName").value=append?"":name;camera.cut=100;setMode(t.mode||"extrusion");syncUI();tab("assembly");note(name+(append?" stacked above current tower.":" loaded."));
    }
    actions.append(button("Open",()=>load(false),"Open "+name),button("Stack",()=>load(true),"Stack "+name),button("×",async()=>{if(await confirmOnSection28("Delete "+name+"?")&&saveRecords(library.filter(x=>x!==t))){if(loadedTowerNumber===t.number){loadedTowerNumber=null;refreshAction();}note(name+" deleted.");}},name+" Delete"));
    body.append(title,actions);card.append(thumb,body);shelf.append(card);
  });
}
function syncView(){updatePressed($("plan"),camera.pitch===Math.PI/2);updatePressed($("iso"),camera.pitch!==Math.PI/2);updatePressed($("spin"),spinning);invalidate();}
function setMode(mode){
  camera.mode=mode;
  camera.yaw=0;camera.pitch=mode==="relief"?0:Math.PI/2;camera.zoom=1;spinning=false;
  updatePressed($("extrusionMode"),mode==="extrusion");updatePressed($("reliefMode"),mode==="relief");syncView();
}
$("extrusionMode").onclick=()=>setMode("extrusion");$("reliefMode").onclick=()=>setMode("relief");
function resetView(){camera.yaw=0;camera.pitch=camera.mode==="relief"?0:Math.PI/2;camera.zoom=1;spinning=false;syncView();}
$("baseView").onclick=()=>{camera.showPlates=!camera.showPlates;updatePressed($("baseView"),camera.showPlates);skylineCache=new WeakMap();publishSkyline();invalidate();};
$("stackPlay").onclick=()=>{
  if(stackingAnimation){stopStacking();}
  else{stackingAnimation=true;stackingStarted=performance.now();camera.cut=0;inputs.get("cut")(0);updatePressed($("stackPlay"),true);$("stackPlay").textContent="Ⅱ";$("stackPlay").title="Pause stacking animation";$("stackPlay").setAttribute("aria-label","Pause stacking animation");}
  invalidate();
};
$("iso").onclick=()=>{camera.cut=100;syncAssembly();resetView();};$("fit").onclick=resetView;
$("plan").onclick=()=>{spinning=false;camera.pitch=Math.PI/2;camera.yaw=0;camera.zoom=1;syncView();};
$("spin").onclick=()=>{spinning=!spinning;lastTime=0;syncView();};
function zoom(by){camera.zoom=bounded(camera.zoom*by,.25,4);invalidate();}
$("zoomIn").onclick=()=>zoom(1.15);$("zoomOut").onclick=()=>zoom(1/1.15);
const cv=$("model");
cv.onpointerdown=e=>{if(drag)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};cv.setPointerCapture(e.pointerId);};
cv.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;camera.yaw-=(e.clientX-drag.x)*.009;camera.pitch=bounded(camera.pitch+(e.clientY-drag.y)*.007,.12,Math.PI/2);drag.x=e.clientX;drag.y=e.clientY;syncView();};
cv.onlostpointercapture=()=>{drag=null;};
cv.addEventListener("wheel",e=>{e.preventDefault();zoom(Math.exp(-bounded(e.deltaY,-180,180)*.0018));},{passive:false});
cv.onkeydown=e=>{switch(e.key){case "ArrowLeft":camera.yaw-=.1;break;case "ArrowRight":camera.yaw+=.1;break;case "ArrowUp":camera.pitch=bounded(camera.pitch+.08,.12,Math.PI/2);break;case "ArrowDown":camera.pitch=bounded(camera.pitch-.08,.12,Math.PI/2);break;case "+":case "=":zoom(1.15);break;case "-":zoom(1/1.15);break;default:return;}e.preventDefault();syncView();};
new ResizeObserver(invalidate).observe(cv);
new IntersectionObserver(([entry])=>{onscreen=entry.isIntersecting;if(onscreen)invalidate();}).observe(cv);
let libraryRead=0;
async function readLibrary(){
  const version=++libraryRead;
  try{
    const raw=localStorage.getItem(storageKey);
    const data=raw?JSON.parse(raw):{assets:{},towers:[]};
    for(const [id,a] of Object.entries(data.assets)){
      if(!faces.has(id))await addFace(id,a.name,a.src,a);
      else if(a.backgroundRemoved)await replaceFaceImage(id,a.src,a.originalSrc||a.src,true);
    }
    if(version!==libraryRead)return;
    library=data.towers.filter(t=>t.blocks.length&&t.blocks.every(p=>faces.has(p.face)));
    if(ready)listShelf();
  }catch{note("Could not load saved towers in this browser.");}
}
window.addEventListener("storage",event=>{
  if(event.key===storageKey||event.key===null)readLibrary();
});
async function start(){
  $("fix").disabled=true;$("save").disabled=true;
  await loadFacadeMaps();
  let hidden=[];try{const value=JSON.parse(localStorage.getItem(hiddenPortraitsKey)||"[]");hidden=Array.isArray(value)?value:[];}catch{}
  for(const f of PORTRAITS)if(!hidden.includes(f.id))await addFace(f.id,"Portrait "+f.id,f.src);
  await readLibrary();
  ready=true;$("save").disabled=false;listShelf();syncUI();
}
start().catch(error=>{console.error(error);note("Could not load editor: "+error.message);});

