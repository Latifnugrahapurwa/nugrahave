// Run with Chrome on PATH. No additional npm packages or Adobe installation.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {execFileSync}=require("node:child_process");
const {pathToFileURL}=require("node:url");
const source=path.resolve(__dirname,"../client");
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"nugrahave-ui-"));
function mock(){
  window.SystemPath={};
  window.CSInterface=class {
    getSystemPath(){return "/mock"}
    addEventListener(){}
    evalScript(s,reply){reply(JSON.stringify({ok:true,clipName:"Selected clip with a very long name",target:"c",components:[
      {displayName:"Templates (MOGRT)",index:0,isGraphicComp:true,properties:[
        {kind:"number",displayName:"Opacity",value:100,index:0},
        {kind:"point2d",displayName:"Position",value:[.5,.5],index:1},
        {kind:"mogrt_text",displayName:"Source Text",value:"Title",font:"Example",fontSize:24,index:2}
      ]}],effects:["Blur"],transitions:["Crossfade"]}))}
  };
  window.process={env:{},platform:"win32"};
  window.require=()=>({promises:{},join:(...x)=>x.join("/"),resolve:(...x)=>x.join("/"),
    extname:x=>x.slice(x.lastIndexOf(".")),existsSync:()=>false,readdirSync:()=>[]});
  window.addEventListener("error",e=>document.body.dataset.failed=e.message);
}
async function check(){
  try {
    const fits=selector=>{
      const item=document.querySelector(selector);
      if(!item||!item.clientWidth||item.scrollWidth>item.clientWidth+2) throw Error("Overflow "+selector);
    };
    allPresets=Array.from({length:100},(_,i)=>({id:String(i),name:"Title "+i,type:"mogrt",folder:"Demo",assetPath:"test.mogrt"}));
    renderSidebarAndGrid();
    if(document.querySelector("#timelineDrop"))throw Error("Unexpected drop zone");
    fits(".topbar");fits(".pane-header");fits("#presetList");
    toggleFolders(false);
    document.querySelector('#folderNav [title="Demo"]').click();
    if(selectedFolder!=="Demo" || !document.querySelector('#folderNav [title="Title 0"]'))throw Error("Folder selection");
    document.querySelector(".nav-more").click();
    fits(".ctx-menu");closeMenu();
    const add=document.querySelector(".add-overlay button"),original=applyPreset;
    let clicked=0;
    applyPreset=()=>clicked++;add.disabled=false;add.click();applyPreset=original;
    if(clicked!==1)throw Error("Add button");
    toggleFolders(innerWidth<=400);
    revealCard("99"); if(!cardById.has("99"))throw Error("Last card missing");
    document.querySelector("#tabEffects").click();
    await syncSelectedClipEffects(true);await Promise.resolve();
    fits(".adobe-prop-header");fits("#effectsContainer");fits(".vec-group");
    document.querySelector("#tabFx").click();await Promise.resolve();fits(".fx-bar");
    for(const page of ["queue","library","styles","diag"]){openTool(page);fits(".toolNav");fits("#workArea")}
    if(!document.body.dataset.failed)document.body.dataset.layout="passed";
  } catch(e){ document.body.dataset.failed=String(e); }
}
try {
  for(const name of fs.readdirSync(source))if(/\.(js|css)$/.test(name))fs.copyFileSync(path.join(source,name),path.join(temp,name));
  fs.writeFileSync(path.join(temp,"CSInterface.js"),"("+mock.toString()+")()");
  const file=path.join(temp,"index.html");
  fs.writeFileSync(file,fs.readFileSync(path.join(source,"index.html"),"utf8").replace("</body>","<script>("+check.toString()+")()</script></body>"));
  for(const width of [320,380,420,680,720]){
    const html=execFileSync(process.env.CHROME||"google-chrome",["--headless","--disable-gpu","--user-data-dir="+path.join(temp,"profile"),"--window-size="+width+",640","--virtual-time-budget=1000","--dump-dom",pathToFileURL(file).href],{encoding:"utf8",timeout:30000,stdio:["ignore","pipe","pipe"]});
    if(!html.includes('data-layout="passed"')||html.includes('data-failed='))throw Error(width+"px "+html.match(/<body[^>]*>/)?.[0]);
    console.log(width+"px OK");
  }
} finally {fs.rmSync(temp,{recursive:true,force:true});}
