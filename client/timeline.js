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
function movieFor(seconds,id){
  const dir=path.join(dataDir,"drag-media");
  if(!Number.isFinite(seconds)||seconds<1/120||seconds>300)throw Error("Durasi MOGRT tidak didukung.");
  const file=path.join(dir,"NV_Duration_"+Math.round(seconds*1000)+"_"+id+".mov");
  if(!fs.existsSync(file)){
    fs.mkdirSync(dir,{recursive:true});
    const tmp=file+"."+require("crypto").randomBytes(8).toString("hex")+".tmp";
    try{fs.writeFileSync(tmp,nativeMovie(seconds),{flag:"wx"});fs.renameSync(tmp,file);}
    finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  }
  return file;
}
