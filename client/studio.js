// Local preferences live separately from the asset manifest.
const studioFile = path.join(dataDir,"studio-v14.json");
const studio = Object.assign({usage:{},styles:[],confirm:true,limit:512},readJsonSafe(studioFile,{}));
const events = [], el = id => document.getElementById(id);
const work = el("workArea"), toolbox = el("toolBox");
let toolPage = "", captured = [], styleIndex = 0;

function recordEvent(message) {
  events.unshift(new Date().toLocaleTimeString()+"  "+String(message).slice(0,500));
  if (events.length > 150) events.pop();
}
function styleChange(mutator) {
  const previous = studio.styles.slice();
  mutator();
  if (persist()) return true;
  studio.styles = previous;
  return false;
}
function persist() {
  try { writeJsonSafe(studioFile,studio); return true; }
  catch (e) { setStatus("Preferensi gagal disimpan. "+e.message); return false; }
}
function usageOf(p) { return studio.usage["id:"+p.id] || {star:false,count:0,last:0}; }
function changeUsage(p,star) {
  const previous=studio.usage["id:"+p.id];
  const u={...usageOf(p)};
  if (star) u.star=!u.star;
  else { u.count++; u.last=Date.now(); }
  studio.usage["id:"+p.id]=u;
  if (!persist()) {
    if (previous) studio.usage["id:"+p.id]=previous;
    else delete studio.usage["id:"+p.id];
    return;
  }
  if (el("collection").value && el("collection").value!=="all") renderSidebarAndGrid();
}
function collectionItems(items) {
  const mode=el("collection").value;
  if (mode==="star") return items.filter(p=>usageOf(p).star);
  if (mode!=="recent" && mode!=="frequent") return items;
  const key=mode==="recent"?"last":"count";
  return items.filter(p=>usageOf(p).count).sort((a,b)=>usageOf(b)[key]-usageOf(a)[key]);
}
el("collection").addEventListener("change",()=>{
  selectedFolder="ALL"; focusFolder=""; renderSidebarAndGrid();
});
function forgetPresets(gone) {
  const ids=new Set(gone.map(p=>p.id));
  queue.pending=queue.pending.filter(p=>!ids.has(p.id));
  queue.failed=queue.failed.filter(f=>!ids.has(f.p.id));
  for (const id of ids) delete studio.usage["id:"+id];
  persist();
}

function node(tag,text,parent=work,cls="") {
  const x=document.createElement(tag);
  x.className=cls;
  if (text!=null) x.textContent=text;
  parent.appendChild(x);
  return x;
}
const row=()=>node("div",null,work,"studioRow");
function button(parent,title,action,primary=false) {
  const btn=node("button",title,parent,primary?"on":"");
  btn.addEventListener("click",async()=>{
    btn.disabled=true;
    try { await action(); } catch (e) { setStatus("Gagal. "+e.message); }
    finally { btn.disabled=false; }
  });
}
function check(label,state,change) {
  const wrap=node("label"), box=node("input",null,wrap);
  box.type="checkbox"; box.checked=state;
  box.addEventListener("change",()=>change(box.checked));
  node("span",label,wrap);
  return box;
}
function openTool(page) {
  closeMenu();
  toolPage=page;
  toolbox.hidden=false;
  document.querySelectorAll("[data-page]").forEach(b=>b.classList.toggle("on",b.dataset.page===page));
  work.innerHTML="";
  ({styles:stylePage,queue:queuePage,library:libraryPage,diag:diagnostics})[page]();
}
function closeTool() { toolbox.hidden=true; toolPage=""; }
document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>openTool(b.dataset.page)));
el("closeTool").addEventListener("click",closeTool);
el("toolsBtn").addEventListener("click",()=>toolPage?closeTool():openTool("library"));
el("stylesBtn").addEventListener("click",()=>openTool("styles"));
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeTool();});
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",closeTool));

async function styleCall(action,fields,token) {
  const body=escapeJsString(JSON.stringify({action,fields,token}));
  const res=await evalHost(`nugrahaveStyle('${body}')`);
  if (!res || !res.ok) throw Error((res&&res.error)||"Host tidak merespons.");
  return res;
}
function stylePage() {
  node("h3","Preset parameter");
  node("p","Ambil parameter klip pertama. Pilih kolom yang ingin disalin, lalu simpan. Isi teks dan keyframe tidak ikut disalin.");
  const top=row();
  button(top,"Ambil dari klip",async()=>{
    captured=(await styleCall("capture")).fields;
    if (!captured.length) setStatus("Tidak ada parameter statis yang cocok.");
    if (toolPage==="styles") openTool("styles");
  },true);
  if (captured.length) {
    const line=row(), name=node("input",null,line,"studioInput");
    name.placeholder="Nama gaya"; name.maxLength=80;
    const chosen=new Set();
    button(line,"Simpan",()=>{
      if (!name.value.trim() || !chosen.size) throw Error("Isi nama dan centang parameter.");
      if (!styleChange(()=>studio.styles.push({name:name.value.trim(),fields:Array.from(chosen)}))) return;
      styleIndex=studio.styles.length-1;
      captured=[]; openTool("styles");
    },true);
    button(line,"Batal",()=>{ captured=[]; openTool("styles"); });
    const all=captured.map(f=>check(f.label+" · "+String(f.value).slice(0,50),false,
      on=>on?chosen.add(f):chosen.delete(f)));
    button(top,"Pilih semua",()=>all.forEach((box,i)=>{ box.checked=true; chosen.add(captured[i]); }));
    return;
  }
  if (!studio.styles.length) return;
  const line=row(), select=node("select",null,line,"studioInput");
  studio.styles.forEach((s,i)=>{node("option",s.name+" ("+s.fields.length+")",select).value=i;});
  select.selectedIndex=styleIndex;
  select.addEventListener("change",()=>{styleIndex=select.selectedIndex;openTool("styles");});
  const style=studio.styles[styleIndex];
  button(line,"Hapus",()=>{
    if (!window.confirm("Hapus gaya "+style.name+"?")) return;
    if (!styleChange(()=>studio.styles.splice(styleIndex,1))) return;
    styleIndex=0; openTool("styles");
  });
  button(row(),"Terapkan ke pilihan",async()=>{
    const plan=await styleCall("preview",style.fields);
    const summary=plan.matched+"/"+plan.total+" klip cocok · "+plan.count+" properti berubah · "+plan.skipped+" kolom dilewati";
    if (!plan.count) return setStatus(summary);
    if (!window.confirm(summary+"\nTerapkan "+style.name+"?")) return;
    const done=await styleCall("apply",style.fields,plan.token);
    closeTool(); await syncSelectedClipEffects(true);
    setStatus(done.count+" properti diterapkan. Gunakan Undo di Edit untuk membatalkan.");
  },true);
  style.fields.forEach(f=>node("div",f.label+" · "+f.value,work,"logLine"));
}

const queue={pending:[],failed:[],current:null,paused:false,running:false,done:0,cancelled:0};
function refreshQueue() { if (toolPage==="queue") openTool("queue"); }
function renderInBackground(items) {
  if (!items.length) return setStatus("Preview sudah lengkap.");
  if (queue.running && !queue.current && !queue.pending.length) return setStatus("Menyelesaikan cache. Coba lagi sebentar.");
  if (!findAerender()) return setStatus("Perlu After Effects dan aerender.exe di Windows.");
  if (activeJob && activeJob!=="Render AE") return setStatus(activeJob+" masih berjalan.");
  const ids=new Set(queue.pending.map(p=>p.id));
  if (queue.current) ids.add(queue.current.id);
  for (const p of items) if (!ids.has(p.id)) { ids.add(p.id); queue.pending.push(p); }
  queue.failed=queue.failed.filter(f=>!ids.has(f.p.id));
  refreshQueue();
  return pumpQueue();
}
async function pumpQueue() {
  if (queue.running || queue.paused || !queue.pending.length) return;
  if (activeJob) { queue.paused=true; refreshQueue(); return setStatus("Tunggu "+activeJob+" lalu lanjutkan."); }
  queue.running=true;
  try {
    await exclusiveJob("Render AE",async()=>{
      while (!queue.paused && queue.pending.length) {
        const p=queue.current=queue.pending.shift();
        refreshQueue();
        setStatus("Render AE · "+p.name+" · tersisa "+queue.pending.length);
        try {
          if (!allPresets.some(item=>item.id===p.id)) throw Error("Preset dihapus.");
          await renderOne(p);
          queue.done++;
        } catch(e) {
          queue.failed.push({p,error:e.message});
          recordEvent(p.name+" · "+e.message);
        } finally { queue.current=null; }
      }
      if (studio.limit>0) await trimCache(studio.limit*1048576);
      drawGrid(true);
      setStatus((queue.paused?"Jeda · ":"")+"AE sesi ini · "+queue.done+" selesai, "+queue.failed.length+" gagal.");
    });
  } finally { queue.running=false; refreshQueue(); }
}
function cancelRemaining() {
  queue.cancelled+=queue.pending.length;
  queue.pending=[];
  queue.paused=false;
  refreshQueue();
}
function queuePage() {
  node("h3",queue.current?"Render · "+queue.current.name:queue.paused?"Dijeda":"Antrean render AE");
  const complete=queue.done+queue.failed.length+queue.cancelled;
  const bar=node("progress");
  bar.max=Math.max(1,complete+queue.pending.length+Number(!!queue.current)); bar.value=complete;
  node("p",queue.done+" selesai · "+queue.pending.length+" menunggu · "+queue.failed.length+" gagal · "+queue.cancelled+" dibatalkan");
  const actions=row();
  button(actions,queue.paused?"Lanjut":"Jeda",()=>{
    queue.paused=!queue.paused; refreshQueue(); return pumpQueue();
  });
  button(actions,"Batalkan sisa",cancelRemaining);
  if (queue.failed.length) button(actions,"Ulangi gagal",()=>renderInBackground(queue.failed.map(f=>f.p)),true);
  node("p","Jeda dan batal berlaku setelah render aktif selesai. Antrean berlaku selama panel terbuka.");
  queue.failed.forEach(f=>node("div",f.p.name+" · "+f.error,work,"logLine"));
  queue.pending.forEach(p=>node("div",p.name,work,"logLine"));
}

async function cacheIndex() {
  const files=[];
  if (!fs.existsSync(previewsDir)) return files;
  if ((await io.lstat(previewsDir)).isSymbolicLink()) throw Error("Folder cache berupa tautan.");
  for (const entry of await io.readdir(previewsDir,{withFileTypes:true})) {
    if (!entry.isFile() || !/\.sprite\.jpg(?:\.key)?$/i.test(entry.name)) continue;
    const file=path.join(previewsDir,entry.name);
    const stat=await io.stat(file);
    files.push({file,size:stat.size,time:stat.mtimeMs});
  }
  return files;
}
async function trimCache(limit) {
  const files=await cacheIndex();
  const groups=new Map();
  let total=0;
  for (const f of files) {
    const base=f.file.replace(/\.key$/i,"");
    if (!groups.has(base)) groups.set(base,{time:f.time,files:[]});
    groups.get(base).files.push(f);
    total+=f.size;
  }
  for (const group of Array.from(groups.values()).sort((a,b)=>a.time-b.time)) {
    if (limit && total<=limit) break;
    for (const f of group.files) { await io.unlink(f.file); total-=f.size; }
  }
  infoCache.clear();
  return total;
}
async function exportPack(items,folder) {
  if (!items.length) throw Error("Koleksi kosong.");
  const dest=await io.mkdtemp(path.join(folder,"Nugrahave-Pack-"));
  const manifest=[];
  try {
    for (const p of items) {
      const parts=p.folder.split("/").map(safeName);
      const directory=path.join(dest,...parts);
      if (!directory.startsWith(dest+path.sep)) throw Error("Nama folder tidak valid.");
      await io.mkdir(directory,{recursive:true});
      const ext=path.extname(p.assetPath);
      const stem=safeName(p.name);
      let base=path.join(directory,stem);
      for (let i=2;fs.existsSync(base+ext)||PREVIEW_EXT.some(e=>fs.existsSync(base+e));i++)
        base=path.join(directory,stem+" ("+i+")");
      await io.copyFile(p.assetPath,base+ext,fs.constants.COPYFILE_EXCL);
      for (const src of sidecars(p.assetPath))
        await io.copyFile(src,base+path.extname(src),fs.constants.COPYFILE_EXCL);
      manifest.push({name:p.name,file:path.relative(dest,base+ext).split(path.sep).join("/")});
    }
    writeJsonSafe(path.join(dest,"pack.json"),{version:1,items:manifest});
    return dest;
  } catch(e) {
    if (io.rm) await io.rm(dest,{recursive:true,force:true});
    throw e;
  }
}
function libraryPage() {
  node("h3","Penempatan MOGRT");
  check("Konfirmasi track dan waktu sebelum Add",studio.confirm,on=>{studio.confirm=on;persist();});
  node("p","Track diperiksa ulang sebelum impor. Sisakan ruang kosong hingga akhir pada track video atas dan satu track audio.");
  node("h3","Preset pack");
  node("p","Ekspor hasil Browse saat ini ("+gridItems.length+" aset) ke folder baru bersama preview pendamping. Untuk impor, pilih folder pack.");
  const actions=row();
  button(actions,"Ekspor pack",()=>exclusiveJob("Ekspor",async()=>{
    const items=gridItems.slice();
    const picked=await pickFolderNativeExplorer();
    if (!picked.ok) return;
    const dest=await exportPack(items,picked.path);
    setStatus("Pack tersimpan di "+dest);
    showInExplorer(dest);
  }),true);
  button(actions,"Impor pack",()=>{if(activeJob) return setStatus(activeJob+" masih berjalan.");closeTool();el("importBtn").click();});
  node("h3","Cache preview");
  const summary=node("p","Menghitung ukuran…");
  cacheIndex().then(files=>{
    const size=files.reduce((n,f)=>n+f.size,0);
    summary.textContent=(size/1048576).toFixed(2)+" MB · Hanya cache internal. File di samping preset tetap disimpan.";
  }).catch(e=>{summary.textContent=e.message;});
  const line=row();
  const limit=node("select",null,line,"studioInput");
  [0,128,256,512,1024,2048].forEach(n=>{node("option",n?"Batas "+n+" MB":"Tanpa batas",limit).value=n;});
  limit.value=studio.limit;
  limit.addEventListener("change",()=>{studio.limit=Number(limit.value);persist();});
  button(line,"Bersihkan",()=>exclusiveJob("Cache",async()=>{
    if (!window.confirm("Hapus semua preview render internal?")) return;
    await trimCache(0); drawGrid(true); if(toolPage==="library")openTool("library");
    setStatus("Cache dibersihkan.");
  }));
  node("p","Setelah antrean render selesai, cache terlama dihapus jika batas terlampaui.");
}
function diagnostics() {
  node("h3","Nugrahave 14.0 · "+process.platform);
  const missing=allPresets.filter(p=>!fs.existsSync(p.assetPath));
  node("p",allPresets.length+" preset · "+missing.length+" hilang\nAE · "+(findAerender()||"tidak ditemukan")+"\nProses · "+(activeJob||"siap"));
  const actions=row();
  button(actions,"Periksa ulang",()=>openTool("diag"));
  button(actions,"Simpan log",()=>{
    const file=path.join(dataDir,"diagnostics-"+Date.now()+".json");
    writeJsonSafe(file,{version:"14.1.0",platform:process.platform,ae:!!findAerender(),missing:missing.map(p=>p.name),events});
    showInExplorer(dataDir); setStatus("Log lokal disimpan.");
  });
  button(actions,"Kosongkan",()=>{events.length=0;openTool("diag");});
  missing.forEach(p=>node("div","Hilang · "+p.name,work,"logLine"));
  events.forEach(msg=>node("div",msg,work,"logLine"));
}
