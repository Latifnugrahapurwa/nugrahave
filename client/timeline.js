// Local pixel reader for Premiere's compact timecode ruler. All coordinates
// are relative to the captured Premiere window until converted at the end.
function detectTimeline(data,w,h,ox,oy,info,dpi=96){
  if(!info || !info.count || !w || !h || data.length!==w*h)return null;
  const scale=dpi/96,W=Math.floor(w/scale),H=Math.floor(h/scale);
  const at=(x,y)=>data[Math.floor((y+.5)*scale)*w+Math.floor((x+.5)*scale)];
  const bright=(x,y)=>at(x,y)>100 && at(x,y)!==255;
  const bits=[0,1,1,2,1,2,2,3,1,2,2,3,2,3,3,4,1,2,2,3,2,3,3,4,2,3,3,4,3,4,4,5];
  const font=[
    [14,27,17,17,17,17,27,14],[12,28,4,4,4,4,4,31],[30,3,1,2,4,8,16,31],
    [30,3,3,14,3,1,3,30],[6,6,14,26,18,31,2,2],[15,24,24,30,3,1,19,30],
    [7,12,24,30,17,17,25,14],[31,1,3,2,6,4,12,8],[14,27,27,14,27,17,27,14],
    [14,27,17,19,15,3,6,28]];
  function glyph(x,y,n,blue=false){
    let row=0;
    for(let i=0;i<n;i++)row=row*2+Number(blue?at(x+i,y)>100:bright(x+i,y));
    return row;
  }
  function digitCosts(x,y){
    const result=font.map(()=>40);
    for(let shift=-1;shift<=1;shift++){
      const rows=font[0].map((_,j)=>glyph(x+shift,y+j,5));
      font.forEach((f,i)=>{
        let cost=Math.abs(shift)*2;
        for(let j=0;j<8;j++)cost+=bits[rows[j]^f[j]];
        result[i]=Math.min(result[i],cost);
      });
    }
    return result;
  }
  // Locate the blue handle by its width and the vertical line below it.
  const heads=[];
  for(let y=14;y<H-50;y++){
    for(let x=150;x<W-8;x++){
      if(at(x,y)!==255 || at(x-1,y)===255)continue;
      let end=x;while(end<W && at(end,y)===255)end++;
      if(end-x<7 || end-x>14)continue;
      const mid=Math.floor((x+end-1)/2);
      if(at(mid,y-1)===255 || at(mid,y+5)!==255)continue;
      let col=mid,best=0;
      for(let i=mid-2;i<=mid+2;i++){
        let n=0;for(let j=y+14;j<Math.min(y+110,H);j++)if(at(i,j)>=250)n++;
        if(n>best){best=n;col=i;}
      }
      if(best>=30)heads.push([col,y]);
    }
  }
  if(heads.length!==1)return null;
  const [head,top]=heads[0],ticks=[];
  for(let x=30;x<W-30;x++){
    let valid=true;
    for(let j=1;j<=9;j++)if(!bright(x,top+j) || bright(x-2,top+j) || bright(x+2,top+j)){valid=false;break;}
    if(valid){ticks.push(x);x++;}
  }
  // Require a repeated ruler grid, ignoring a major tick hidden by the head.
  let grid=[];
  for(let i=1;i<ticks.length;i++){
    const step=ticks[i]-ticks[i-1];
    if(step<66 || step>360)continue;
    const group=[{x:ticks[i-1],n:0},{x:ticks[i],n:1}];
    for(let k=i+1;k<ticks.length;k++){
      const last=group[group.length-1],d=ticks[k]-last.x;
      if(d>2*step+3)break;
      const skips=Math.round(d/step);
      if(skips>0 && Math.abs(d-skips*step)<=2)group.push({x:ticks[k],n:last.n+skips});
    }
    if(group.length>grid.length)grid=group;
  }
  if(grid.length<4)return null;
  const first=grid[0],last=grid[grid.length-1],step=(last.x-first.x)/last.n;
  if(head<first.x-step*1.2 || head>last.x+step*1.2 || grid.some(p=>Math.abs(first.x+p.n*step-p.x)>1.5))return null;
  const fps=Math.round(254016000000/info.unit);
  const candidates=[];
  const labels=grid.map(p=>[-11,-5,4,10,19,25].map(dx=>digitCosts(p.x+dx,top-11)));
  const intervals=new Set([1,2,3,4,5,6,8,10,12,15,20,24,25,30,50,...[1,2,3,4,5,10,15,20,30,60,120,300,600].map(s=>s*fps)]);
  const current=info.head+(info.zero||0);
  for(const interval of intervals){
    const base=Math.round(current/interval-(head-first.x)/step)*interval;
    if(base<0 || Math.abs(first.x+(current-base)*step/interval-head)>2.1)continue;
    let score=0;
    grid.forEach((p,i)=>{
      const frame=base+interval*p.n;
      const digits=[Math.floor(frame/fps/60)%60,Math.floor(frame/fps)%60,frame%fps]
        .map(n=>String(n).padStart(2,"0")).join("");
      for(let j=0;j<6;j++)score+=labels[i][j][Number(digits[j])];
    });
    candidates.push({score:score/grid.length,interval});
  }
  candidates.sort((a,b)=>a.score-b.score);
  if(!candidates.length || candidates[0].score>46 || (candidates[1] && candidates[1].score-candidates[0].score<3))return null;
  // Match the V glyph and the numeral 1. Only accept a continuous compact
  // stack above V1. Do not guess track numbers in a vertically scrolled view.
  const V=[99,34,34,54,20,28,28,8],one=[0,12,12,4,4,4,4,14];
  function maskCost(x,y,mask,n){
    let best=100;
    for(const blue of [false,true]){
      let c=0;
      for(let i=0;i<8;i++){
        const z=glyph(x,y+i,n,blue)^mask[i];c+=bits[z&31]+bits[z>>5];
      }
      best=Math.min(best,c);
    }
    return best;
  }
  const matches=[];
  for(let y=top+16;y<H-10;y++)for(let x=1;x<first.x-40;x++){
    if(at(x,y)<=100||at(x+5,y)<=100||bright(x+3,y))continue;
    if(maskCost(x,y,V,7)>9 || maskCost(x+7,y,one,5)>7)continue;
    // Read boundaries in the blank track header, independent of row height.
    function line(j){
      let votes=0;
      for(let dx=65;dx<120;dx+=3){
        const value=at(x+dx,j);
        if(value>=38 && value<86)votes++;
      }
      return votes>=13;
    }
    let bottom=y+4;
    while(bottom<H-3 && !(line(bottom)&&line(bottom+1)))bottom++;
    if(bottom-y>17 || bottom-y<9 || !line(bottom+2))continue;
    const boundaries=[bottom];
    for(let j=bottom-5;j>=top+11 && boundaries.length<=info.count;j--){
      if(!line(j))continue;
      if(boundaries[boundaries.length-1]-j<12)continue;
      boundaries.push(j);
    }
    if(boundaries.length!==info.count+1 || boundaries[1]>=y || boundaries[1]<y-38)continue;
    let evidence=0;
    for(let n=0;n<info.count;n++){
      const center=Math.floor((boundaries[n]+boundaries[n+1])/2);
      for(let d=-6;d<=-2;d++){
        if(maskCost(x,center+d,V,7)<=13){evidence++;break;}
      }
    }
    if(evidence>=Math.ceil(info.count*.55))matches.push({boundaries,x});
  }
  if(matches.length!==1)return null;
  const edges=matches[0].boundaries.map(j=>oy+Math.round(j*scale));
  const fpp=candidates[0].interval/step;
  let left=first.x,right=last.x;
  for(const side of [-1,1]){
    let miss=0;
    for(let x=side<0?left:right;x>0 && x<W;x+=side){
      if(bright(x,top+8) && !bright(x,top+4)){
        if(side<0)left=x;else right=x;miss=0;
      }else if(++miss>Math.min(step*.6,48))break;
    }
  }
  const points=[Math.max(left,head-info.head/fpp),right].map(x=>({x:ox+x*scale,frame:info.head+(x-head)*fpp}));
  return {points,edges,headerX:ox+Math.floor(matches[0].x*scale),count:info.count,key:info.key,unit:info.unit,top:oy+Math.round(top*scale)};
}
// QuickTime Photo-JPEG with one video chunk. Repeated independent frames
// let Premiere determine the drag outline from the actual media duration.
function nativeMovie(seconds){
  if(!Number.isFinite(seconds)||seconds<1/120||seconds>300)throw Error("Durasi MOGRT di luar batas preview.");
  const jpeg=Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAkAEADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAQF/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AiAG+sAAAAAAAAAAAAAAAAAAAAAAf/9k=","base64");
  const str=s=>Buffer.from(s,"ascii"),zero=n=>Buffer.alloc(n);
  const u32=(...values)=>{const b=zero(values.length*4);values.forEach((n,i)=>b.writeUInt32BE(n>>>0,i*4));return b;};
  const u16=(...values)=>{const b=zero(values.length*2);values.forEach((n,i)=>b.writeUInt16BE(n,i*2));return b;};
  const box=(type,...parts)=>Buffer.concat([u32(8+parts.reduce((s,p)=>s+p.length,0)),str(type),...parts]);
  const full=(type,...parts)=>box(type,u32(0),...parts);
  const frames=Math.max(1,Math.round(seconds*30)),scale=frames*1000,delta=Math.round(seconds*1000),duration=delta*frames;
  const matrix=u32(65536,0,0,0,65536,0,0,0,1073741824);
  const ft=box("ftyp",str("qt  "),u32(512),str("qt  "));
  const payload=Buffer.alloc(jpeg.length*frames,jpeg);
  const header=full("mvhd",u32(0,0,1000,delta,65536),u16(256),zero(10),matrix,zero(24),u32(2));
  const track=box("tkhd",u32(3,0,0,1,0,delta),zero(16),matrix,u32(64*65536,36*65536));
  const media=full("mdhd",u32(0,0,scale,duration),u16(0,0));
  const handler=full("hdlr",str("mhlrvide"),zero(12),Buffer.from([5]),str("Video"));
  const desc=box("jpeg",zero(6),u16(1),zero(16),u16(64,36),u32(72*65536,72*65536,0),u16(1),zero(32),u16(24,65535));
  const samples=box("stbl",full("stsd",u32(1),desc),full("stts",u32(1,frames,delta)),
    full("stsc",u32(1,1,frames,1)),full("stsz",u32(jpeg.length,frames)),full("stco",u32(1,ft.length+8)));
  const minf=box("minf",box("vmhd",u32(1,0,0)),full("hdlr",str("dhlralis"),zero(13)),
    box("dinf",full("dref",u32(1),box("alis",u32(1)))),samples);
  return Buffer.concat([ft,box("mdat",payload),box("moov",header,box("trak",track,box("mdia",media,handler,minf)))]);
}
function movieFor(seconds){
  const dir=path.join(dataDir,"drag-media");
  if(!Number.isFinite(seconds)||seconds<1/120||seconds>300)throw Error("Durasi MOGRT tidak didukung.");
  const file=path.join(dir,"NV_Duration_"+Math.round(seconds*1000)+".mov");
  if(!fs.existsSync(file)){
    fs.mkdirSync(dir,{recursive:true});
    const tmp=file+"."+require("crypto").randomBytes(8).toString("hex")+".tmp";
    try{fs.writeFileSync(tmp,nativeMovie(seconds),{flag:"wx"});fs.renameSync(tmp,file);}
    finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  }
  return file;
}
