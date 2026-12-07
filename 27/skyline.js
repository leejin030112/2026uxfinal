"use strict";
(() => {
  const studio=document.getElementById("tower-studio");
  const skyline=document.getElementById("skyline");
  const row=skyline.querySelector(".skyline-row");
  const peopleCanvas=document.getElementById("skyPeople"),peopleContext=peopleCanvas.getContext("2d");
  const localFile=location.protocol==="file:";
  const target=localFile?"*":location.origin;
  const layoutKey="face-tower-skyline-layout-v1";
  let buildings=[],positions={},drag=null,selected=null,crowd=[],crowdFrame=0,crowdVisible=true,lastCrowdTime=0,frontOrderCounter=20,sceneScale=null,hasReceivedSkyline=false;
  const monoKey="face-tower-skyline-monochrome-v1";
  let monochrome=localStorage.getItem(monoKey)==="true";
  const clothing=["#f2dc37","#34739d","#e7755a","#e6e1d0","#8c6bb5","#65a782"];
  try{positions=JSON.parse(localStorage.getItem(layoutKey)||"{}");}catch{}
  skyline.parentElement.addEventListener("pointerdown",event=>{
    if(!event.target.closest(".sky-building")&&!event.target.closest(".sky-profile-dialog"))setSelected(null);
  });
  const monoButton=document.getElementById("skyMono");
  function setMonochrome(value){
    monochrome=!!value;skyline.classList.toggle("monochrome",monochrome);
    monoButton.setAttribute("aria-pressed",String(monochrome));monoButton.classList.toggle("active",monochrome);
    localStorage.setItem(monoKey,String(monochrome));
  }
  setMonochrome(monochrome);

  function positionFor(item,index){
    return {x:(index+.5)/Math.max(1,buildings.length),y:0,scale:1,view:"front",frontOrder:0,...(positions[item.number]||{})};
  }
  function setBuildingView(card,view){
    const number=card.dataset.number,index=Array.from(row.children).indexOf(card),item=buildings[index];
    if(!item)return;
    const p=positionFor(item,index);p.view=view;positions[number]=p;
    for(const button of card.querySelectorAll(".sky-view-button"))button.setAttribute("aria-pressed",String(button.dataset.view===view));
    persist();studio.contentWindow.postMessage({type:"face-tower:set-skyline-view",number:Number(number),view},target);
  }
  function setSelected(card){
    selected=card?.dataset.number||null;
    for(const child of row.children){
      const isSelected=child.dataset.number===selected;
      child.classList.toggle("selected",isSelected);child.setAttribute("aria-selected",String(isSelected));
    }
    document.getElementById("skyDelete").disabled=!selected;
  }
  function seedCrowd(){
    crowd=Array.from({length:13},(_,i)=>({u:Math.random(),direction:Math.random()<.5?-1:1,speed:.018+Math.random()*.025,size:.72+Math.random()*.48,color:clothing[i%clothing.length],skin:["#e7b993","#c98e68","#f0cdb0","#9c674d"][i%4],phase:Math.random()*7,state:"walk",timer:1+Math.random()*6,target:null,afterRush:"wow"}));
  }
  function resizePeopleCanvas(){
    const width=skyline.clientWidth,height=skyline.clientHeight;if(!width||!height)return;
    const dpr=Math.min(window.devicePixelRatio||1,2),w=Math.round(width*dpr),h=Math.round(height*dpr);
    if(peopleCanvas.width!==w||peopleCanvas.height!==h){peopleCanvas.width=w;peopleCanvas.height=h;}
    peopleContext.setTransform(dpr,0,0,dpr,0,0);
  }
  function drawPerson(person,time,width,height){
    const ctx=peopleContext,s=person.size*Math.max(.78,Math.min(1.3,height/440)),x=person.u*width,ground=height-7;
    const walk=person.state==="walk"||person.state==="rush",swing=walk?Math.sin(time*.012+person.phase)*3:0,bob=walk?Math.abs(Math.sin(time*.012+person.phase))*1.1:0;
    ctx.save();ctx.translate(x,ground);ctx.scale(person.direction*s,s);
    ctx.fillStyle="rgba(0,0,0,.34)";ctx.beginPath();ctx.ellipse(0,1,4.5,1.4,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle="#191817";ctx.lineWidth=1.8;ctx.lineCap="round";
    ctx.beginPath();ctx.moveTo(-1,-6-bob);ctx.lineTo(-2+swing*.42,-1);ctx.moveTo(1,-6-bob);ctx.lineTo(2-swing*.42,-1);ctx.stroke();
    ctx.strokeStyle=person.color;ctx.lineWidth=3.5;ctx.beginPath();ctx.moveTo(0,-13-bob);ctx.lineTo(0,-6-bob);ctx.stroke();
    ctx.strokeStyle=person.skin;ctx.lineWidth=1.3;ctx.beginPath();
    if(person.state==="photo"){
      ctx.moveTo(-1,-12);ctx.lineTo(2,-15);ctx.moveTo(1,-12);ctx.lineTo(4,-14);
    }else{
      ctx.moveTo(-1,-12);ctx.lineTo(-3-swing*.35,-8);ctx.moveTo(1,-12);ctx.lineTo(3+swing*.35,-8);
    }
    ctx.stroke();
    ctx.fillStyle=person.skin;ctx.beginPath();ctx.arc(0,-16-bob,2.5,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#211d1b";ctx.beginPath();ctx.arc(0,-17.2-bob,2.55,Math.PI,Math.PI*2);ctx.fill();
    if(person.state==="photo"){
      ctx.fillStyle="#111";ctx.fillRect(3,-15,4,3);ctx.fillStyle="#ddd";ctx.fillRect(4,-14.5,1,1);
      if(Math.sin(time*.045+person.phase)>.15){ctx.fillStyle="#fff5b4";ctx.font="8px Suit,Arial,sans-serif";ctx.fillText("✦",7,-17);}
    }
    ctx.restore();
    if(person.state==="wow"){
      const bx=x-12*s,by=ground-31*s,wowWidth=27*s,boxHeight=11*s;
      ctx.save();ctx.fillStyle="#fff9df";ctx.beginPath();ctx.roundRect(bx,by,wowWidth,boxHeight,3*s);ctx.fill();
      ctx.fillStyle="#191919";ctx.font=`600 ${7*s}px Suit,Arial,sans-serif`;ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("wow~",bx+wowWidth/2,by+boxHeight/2);ctx.restore();
    }
  }
  function drawCrowd(time){
    const width=skyline.clientWidth,height=skyline.clientHeight;if(!width||!height)return;
    peopleContext.clearRect(0,0,width,height);for(const person of crowd)drawPerson(person,time,width,height);
  }
  function animateCrowd(time){
    crowdFrame=0;if(!crowdVisible||document.hidden)return;
    const dt=Math.min(.05,(time-(lastCrowdTime||time))/1000);lastCrowdTime=time;
    for(const person of crowd){
      person.timer-=dt;
      if(person.state==="rush"){
        const delta=person.target-person.u,step=(person.rushSpeed||.28)*dt;
        person.u=Math.abs(delta)<=step?person.target:person.u+Math.sign(delta)*step;
        if(person.u===person.target){person.state=person.afterRush;person.timer=person.state==="photo"?1.8:1.35;}
      }else if(person.state==="walk"){
        person.u+=person.direction*person.speed*dt;if(person.u>1.05)person.u=-.05;if(person.u<-.05)person.u=1.05;
        if(person.timer<=0){const r=Math.random();person.state=r<.18?"look":r<.36?"photo":r<.49?"wow":"walk";person.timer=person.state==="walk"?3+Math.random()*5:1+Math.random()*1.8;}
      }else if(person.timer<=0){person.state="walk";person.direction=Math.random()<.5?-1:1;person.timer=3+Math.random()*5;}
    }
    drawCrowd(time);crowdFrame=requestAnimationFrame(animateCrowd);
  }
  function targetU(number){
    const card=Array.from(row.children).find(item=>item.dataset.number===String(number));if(!card)return .5;
    const rect=card.getBoundingClientRect(),box=skyline.getBoundingClientRect();return Math.max(.04,Math.min(.96,(rect.left+rect.width/2-box.left)/Math.max(1,box.width)));
  }
  function rushCrowdTo(number){
    const target=targetU(number),nearest=[...crowd].sort((a,b)=>Math.abs(a.u-target)-Math.abs(b.u-target)).slice(0,5);
    nearest.forEach((person,i)=>{person.state="rush";person.target=Math.max(.03,Math.min(.97,target+(i-2)*.025));person.direction=person.target>=person.u?1:-1;person.rushSpeed=.22+Math.random()*.2;person.afterRush=i%2?"photo":"wow";person.timer=3;});
  }
  function wowCrowdAt(number){
    const target=targetU(number),nearest=[...crowd].sort((a,b)=>Math.abs(a.u-target)-Math.abs(b.u-target)).slice(0,3);
    nearest.forEach((person,i)=>{person.state="rush";person.target=Math.max(.03,Math.min(.97,target+(i-1)*.035));person.direction=person.target>=person.u?1:-1;person.rushSpeed=.25+Math.random()*.18;person.afterRush="wow";person.timer=2;});
  }
  function openBuildingProfile(item,card,badge){
    setSelected(card);
    const p=positionFor(item,Array.from(row.children).indexOf(card));
    const dialog=document.createElement("dialog");dialog.className="sky-profile-dialog";
    dialog.dataset.number=String(item.number);
    const cardContent=document.createElement("section");cardContent.className="sky-profile-card";
    const header=document.createElement("header"),headingWrap=document.createElement("div"),kicker=document.createElement("span"),heading=document.createElement("h2"),close=document.createElement("button");
    kicker.className="sky-profile-kicker";kicker.textContent="Tower profile";heading.textContent=item.name||("Tower "+String(item.number).padStart(2,"0"));
    close.type="button";close.textContent="×";close.setAttribute("aria-label","Close profile card");close.addEventListener("click",()=>dialog.close());
    headingWrap.append(kicker,heading);header.append(headingWrap,close);
    const body=document.createElement("div");body.className="sky-profile-body";
    const face=new Image();face.src=item.faceSrc||item.src;face.alt=(item.name||"Tower")+" portrait";
    const details=document.createElement("dl"),viewName={front:"Front",back:"Back",left:"Left",right:"Right"};
    const rows=[["Floors",(item.floors||0)+" floors"],["Footprint",Math.round(item.width)+" × "+Math.round(item.height)],["Scale",Math.round((p.scale||1)*100)+"%"],["Elevation",(viewName[p.view||"front"]||"Front")]];
    for(const [label,value] of rows){const div=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=label;dd.textContent=value;div.append(dt,dd);details.append(div);}
    body.append(face,details);cardContent.append(header,body);dialog.append(cardContent);
    const host=skyline.parentElement;host.append(dialog);
    dialog.addEventListener("close",()=>dialog.remove(),{once:true});
    dialog.addEventListener("pointerdown",event=>event.stopPropagation());
    dialog.show();
    const hostRect=host.getBoundingClientRect(),box=dialog.getBoundingClientRect(),rect=badge.getBoundingClientRect(),offset=(host.querySelectorAll(".sky-profile-dialog").length-1)*12;
    dialog.style.left=Math.max(12,Math.min(host.clientWidth-box.width-12,rect.right-hostRect.left+10+offset))+"px";
    dialog.style.top=Math.max(12,Math.min(host.clientHeight-box.height-12,rect.top-hostRect.top+offset))+"px";
  }
  function createBuilding(item,index){
    const card=document.createElement("div");
    card.className="sky-building";card.dataset.number=item.number;card.tabIndex=0;
    card.setAttribute("role","listitem");card.setAttribute("aria-selected","false");card.setAttribute("aria-label",(item.name||("Tower "+item.number))+", "+item.floors+" floors. Drag to move.");
    const img=new Image();img.src=item.src;img.alt="Tower "+item.number;img.draggable=false;img.className="sky-tower-image";
    const badge=document.createElement("button");badge.type="button";badge.className="sky-label";
    const face=new Image();face.src=item.faceSrc||"";face.alt="";face.className="sky-face";
    const meta=document.createElement("span");meta.className="sky-meta";
    const name=document.createElement("b");name.textContent=item.name||("Tower "+String(item.number).padStart(2,"0"));
    const floors=document.createElement("small");floors.textContent=(item.floors||0)+" floors";
    meta.append(name,floors);badge.append(face,meta);
    badge.setAttribute("aria-label","Open profile for "+name.textContent);badge.addEventListener("click",event=>{event.stopPropagation();openBuildingProfile(item,card,badge);});
    const controls=document.createElement("div");controls.className="sky-controls";
    const scaleWrap=document.createElement("label");scaleWrap.className="sky-scale-wrap";scaleWrap.title="Scale selected tower";
    const scaleLabel=document.createElement("span");scaleLabel.textContent="Scale";
    const range=document.createElement("input");range.type="range";range.min="40";range.max="220";range.step="1";range.className="sky-scale";range.setAttribute("aria-label","Tower scale");
    const value=document.createElement("output");value.className="sky-scale-value";
    const saved=positionFor(item,index);frontOrderCounter=Math.max(frontOrderCounter,saved.frontOrder||0);range.value=Math.round((saved.scale||1)*100);value.value=range.value+"%";
    if(saved.frontOrder)card.style.zIndex=String(saved.frontOrder);
    range.addEventListener("input",()=>{
      const p=positionFor(item,index),previousScale=p.scale||1;p.scale=Number(range.value)/100;positions[item.number]=p;value.value=range.value+"%";sizeBuildings();persist();
      const now=performance.now();if(p.scale>previousScale+.003&&now-Number(card.dataset.lastWow||0)>550){card.dataset.lastWow=String(now);wowCrowdAt(item.number);}
    });
    scaleWrap.append(scaleLabel,range,value);
    const frontButton=document.createElement("button");frontButton.type="button";frontButton.className="sky-front-button";frontButton.textContent="Bring to front";
    frontButton.addEventListener("click",event=>{event.stopPropagation();setSelected(card);const p=positionFor(item,index);p.frontOrder=++frontOrderCounter;positions[item.number]=p;card.style.zIndex=String(p.frontOrder);persist();});
    const directions=document.createElement("div");directions.className="sky-view-controls";directions.setAttribute("role","group");directions.setAttribute("aria-label","Choose elevation");
    for(const [view,glyph,title] of [["left","◀","Left elevation"],["front","▲","Front elevation"],["back","▼","Back elevation"],["right","▶","Right elevation"]]){
      const button=document.createElement("button");button.type="button";button.className="sky-view-button";button.dataset.view=view;button.textContent=glyph;button.title=title;button.setAttribute("aria-label",title);button.setAttribute("aria-pressed",String((saved.view||"front")===view));
      button.addEventListener("click",event=>{event.stopPropagation();setBuildingView(card,view);});directions.append(button);
    }
    controls.append(frontButton,scaleWrap,directions);card.append(img,badge,controls);
    card.addEventListener("pointerdown",startDrag);
    card.addEventListener("keydown",moveByKey);
    card.addEventListener("focus",()=>setSelected(card));
    return card;
  }
  function sizeBuildings(){
    if(!buildings.length){sceneScale=null;resizePeopleCanvas();drawCrowd(performance.now());return;}
    if(sceneScale===null){
      const tallest=buildings.reduce((h,item)=>Math.max(h,item.height),1);
      sceneScale=Math.min(Math.max(96,skyline.clientWidth*.18)/180,skyline.clientHeight*.58/tallest);
    }
    for(let i=0;i<buildings.length;i++){
      const item=buildings[i],card=row.children[i],p=positionFor(item,i);
      const scale=sceneScale*(p.scale||1);
      card.style.width=(item.width*scale)+"px";card.style.height=(item.height*scale)+"px";
      const range=card.querySelector(".sky-scale"),value=card.querySelector(".sky-scale-value");
      if(document.activeElement!==range)range.value=Math.round((p.scale||1)*100);
      value.value=Math.round((p.scale||1)*100)+"%";
    }
    placeBuildings();resizePeopleCanvas();drawCrowd(performance.now());
  }
  window.addEventListener("message",event=>{
    if(event.source!==studio.contentWindow||(!localFile&&event.origin!==location.origin))return;
    if(event.data?.type!=="face-tower:skyline"||!Array.isArray(event.data.buildings))return;
    const addedNumbers=hasReceivedSkyline
      ?event.data.buildings.filter(item=>!buildings.some(existing=>String(existing.number)===String(item.number))).map(item=>item.number)
      :[];
    buildings=event.data.buildings;
    hasReceivedSkyline=true;
    row.replaceChildren(...buildings.map(createBuilding));
    if(selected&&!buildings.some(item=>String(item.number)===selected))selected=null;
    sizeBuildings();persist();
    document.getElementById("skyCount").textContent=buildings.length+" tower"+(buildings.length===1?"":"s");
    if(selected)setSelected(row.querySelector('[data-number="'+CSS.escape(selected)+'"]'));
    else setSelected(null);
    for(const number of addedNumbers)wowCrowdAt(number);
  });
  function placeBuildings(){
    for(let i=0;i<row.children.length;i++){
      const card=row.children[i],p=positionFor(buildings[i],i);
      card.style.left=(p.x*skyline.clientWidth-card.offsetWidth/2)+"px";
      // All towers share the same fixed ground line. Ignore stale saved elevations.
      card.style.bottom="0px";
    }
  }
  function persist(){
    const items={};
    for(let i=0;i<row.children.length;i++){
      const card=row.children[i],rect=card.getBoundingClientRect(),box=skyline.getBoundingClientRect();
      const previous=positionFor(buildings[i],i);
      items[card.dataset.number]={x:(rect.left+rect.width/2-box.left)/box.width,y:0,scale:previous.scale||1,view:previous.view||"front",frontOrder:previous.frontOrder||0};
    }
    positions=items;localStorage.setItem(layoutKey,JSON.stringify(positions));
  }
  function startDrag(e){
    if(e.target.closest(".sky-controls,.sky-label"))return;
    const card=e.currentTarget;setSelected(card);
    drag={card,x:e.clientX,y:e.clientY,moved:false};card.setPointerCapture(e.pointerId);card.style.cursor="var(--cursor-grabbing)";e.preventDefault();
    card.onpointermove=moveDrag;card.onpointerup=endDrag;card.onlostpointercapture=endDrag;
  }
  function moveDrag(e){
    if(!drag)return;
    const box=skyline.getBoundingClientRect(),card=drag.card;
    if(Math.abs(e.clientX-drag.x)>1||Math.abs(e.clientY-drag.y)>1)drag.moved=true;
    const left=Math.max(0,Math.min(box.width-card.offsetWidth,card.offsetLeft+e.clientX-drag.x));
    card.style.left=left+"px";card.style.bottom="0px";drag.x=e.clientX;drag.y=e.clientY;
  }
  function endDrag(){
    if(!drag)return;const card=drag.card,moved=drag.moved;card.style.cursor="var(--cursor-grab)";card.onpointermove=null;card.onpointerup=null;card.onlostpointercapture=null;drag=null;persist();if(moved)rushCrowdTo(card.dataset.number);
  }
  function moveByKey(e){
    if(e.target.matches("input")||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
    e.preventDefault();const step=e.shiftKey?30:10,card=e.currentTarget,box=skyline.getBoundingClientRect();
    const p=positionFor(buildings.find(item=>String(item.number)===card.dataset.number),Array.from(row.children).indexOf(card));
    if(e.key==="ArrowLeft")p.x-=step/box.width;if(e.key==="ArrowRight")p.x+=step/box.width;
    positions[card.dataset.number]={...p,x:Math.max(0,Math.min(1,p.x)),y:0};placeBuildings();persist();rushCrowdTo(card.dataset.number);
  }
  function saveImage(){
    const canvas=document.createElement("canvas"),w=skyline.clientWidth,h=skyline.clientHeight,dpr=2;
    canvas.width=w*dpr;canvas.height=h*dpr;const c=canvas.getContext("2d");
    c.scale(dpr,dpr);c.fillStyle=getComputedStyle(skyline.parentElement).backgroundColor;c.fillRect(0,0,w,h);if(monochrome)c.filter="grayscale(1)";
    const box=skyline.getBoundingClientRect();
    for(const card of row.children){
      const rect=card.getBoundingClientRect(),img=card.querySelector(".sky-tower-image"),face=card.querySelector(".sky-face");
      c.drawImage(img,rect.left-box.left,rect.top-box.top,rect.width,rect.height);
      const labelX=rect.left-box.left,labelY=rect.top-box.top-34,labelW=Math.max(136,Math.min(240,rect.width+22));
      c.fillStyle="rgba(0,0,0,.86)";c.fillRect(labelX,labelY,labelW,30);
      if(face.complete&&face.naturalWidth)c.drawImage(face,labelX+3,labelY+3,24,24);
      c.fillStyle="#f2dc37";c.font="600 11px Suit, Arial, sans-serif";c.textBaseline="top";
      const text=card.querySelector(".sky-meta");
      c.fillText(text.children[0].textContent.slice(0,26),labelX+32,labelY+3,labelW-35);
      c.font="500 10px Suit, Arial, sans-serif";c.fillText(text.children[1].textContent,labelX+32,labelY+16,labelW-35);
    }
    if(peopleCanvas.width)c.drawImage(peopleCanvas,0,0,w,h);
    const a=document.createElement("a");a.download="face-tower-skyline.png";a.href=canvas.toDataURL("image/png");a.click();
  }
  document.getElementById("skyshot").onclick=saveImage;
  monoButton.addEventListener("click",()=>setMonochrome(!monochrome));
  document.getElementById("skyDelete").addEventListener("click",()=>{
    if(!selected)return;
    const number=Number(selected);
    skyline.parentElement.querySelectorAll(".sky-profile-dialog").forEach(dialog=>{if(dialog.dataset.number===selected)dialog.close();});
    delete positions[selected];localStorage.setItem(layoutKey,JSON.stringify(positions));
    setSelected(null);
    studio.contentWindow.postMessage({type:"face-tower:delete-city-tower",number},target);
  });
  function requestBuildings(){
    const views=Object.fromEntries(Object.entries(positions).map(([number,position])=>[number,position.view||"front"]));
    studio.contentWindow.postMessage({type:"face-tower:request-skyline",views},target);
  }
  seedCrowd();studio.addEventListener("load",requestBuildings);requestBuildings();
  new ResizeObserver(sizeBuildings).observe(skyline);
  const crowdObserver=new IntersectionObserver(([entry])=>{
    crowdVisible=entry.isIntersecting;
    if(crowdVisible&&!crowdFrame)crowdFrame=requestAnimationFrame(animateCrowd);
    else if(!crowdVisible&&crowdFrame){cancelAnimationFrame(crowdFrame);crowdFrame=0;}
  });crowdObserver.observe(skyline);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&crowdVisible&&!crowdFrame)crowdFrame=requestAnimationFrame(animateCrowd);});
})();
