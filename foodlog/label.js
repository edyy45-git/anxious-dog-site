// Reads a photo of a US Nutrition Facts panel, entirely on the device.
// readLabel(file, onProgress) -> {kcal, protein, carbs, fat, fiber, serving, grams, sure, fiberSure}; missing values are null.
// Text recognition is Tesseract (Apache-2.0), kept in /foodlog/ocr/ and loaded only when a photo is scanned.

/* ---------- text to numbers ---------- */
const FAT=[78,65],CARB=[275,300],FIBER=[28,25]; // grams behind "100% Daily Value", new and old labels
const digits=s=>s.replace(/[Oo]/g,'0').replace(/[Il|]/g,'1').replace(/S/g,'5').replace(/B/g,'8');
// "8g" is often misread as "89" or "8q", so every plausible reading is kept and scored later.
function readings(rest,dv){
  rest=rest.replace(/^\s*less\s*than/i,'<');
  const m=rest.match(/^[^\dOoIl|<%]{0,6}(<\s*)?([\dOIl|]*\d[\dOoIl|]*(?:[.,]\d)?|[Oo](?=\s*[g9q]))\s*(mg|[gq9])?(?![\d.])/);
  if(!m)return[];
  const n=digits(m[2]).replace(',','.'),v=+n,out=[];
  const pct=rest.slice(m[0].length).match(/^\D{0,5}(\d{1,3})\s*[%°]/);
  const add=(x,cost)=>{
    if(!(x>=0&&x<=400))return;
    if(dv&&pct)cost+=Math.min(...dv.map(d=>Math.abs(x/d*100-pct[1])))<=2.5?-2:2;
    out.push({v:x,cost});
  };
  if(m[1])add(.5,0);
  else{
    add(v,m[3]?0:1);
    if(!m[3]&&/\d9$/.test(n))add(+n.slice(0,-1),.6);
  }
  return out;
}
export function gather(text,c={fat:[],carbs:[],fiber:[],protein:[],kcal:[],serving:[],grams:[]}){
  const lines=text.split('\n').map(l=>l.replace(/[“”‘’'"*_~]/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean);
  const after=(re,l)=>{const m=l.match(re);return m?l.slice(m.index+m[0].length):null};
  lines.forEach((l,i)=>{
    let r;
    if((r=after(/t[o0]ta[l1i|]\s*fat/i,l))!=null)c.fat.push(...readings(r,FAT));
    if((r=after(/t[o0]ta[l1i|]\s*carb[a-z]*\.?/i,l))!=null)c.carbs.push(...readings(r,CARB));
    if((r=after(/f[il1|]ber/i,l))!=null)c.fiber.push(...readings(r,FIBER));
    if((r=after(/pr[o0]te[il1]n/i,l))!=null)c.protein.push(...readings(r,null));
    const k=l.match(/ca[l1i|][o0]r[il1]es/i);
    if(k&&!/calories a day|calorie diet|2,?000/i.test(l)){
      const tail=l.slice(k.index+k[0].length),num=s=>{const m=s.match(/^\D{0,4}([\dOoIl|]{1,4})(?![\d%.])/);return m&&/\d/.test(m[1])?+digits(m[1]):null};
      const v=/^\s*(from|per)/i.test(tail)?null:num(tail);
      if(v!=null)c.kcal.push({v,cost:0});
      else if(!/^\s*from/i.test(tail)){
        const near=[l.slice(0,k.index).match(/(\d{1,4})\s*$/),(lines[i+1]||'').match(/^\D{0,3}(\d{1,4})\b(?!\s*(%|g|mg))/),(lines[i-1]||'').match(/(?:^|\s)(\d{1,4})$/)];
        near.forEach((m,j)=>m&&c.kcal.push({v:+m[1],cost:.5+j*.3}));
      }
    }
    if((r=after(/serv[il1]ng\s*s[il1]ze:?/i,l))!=null){
      let s=r.trim();if(!/\d/.test(s)&&/\d/.test(lines[i+1]||'')&&!/calor|amount/i.test(lines[i+1]))s=(s+' '+lines[i+1]).trim();
      s=s.replace(/\(\s*([\dOo.]+)\s*[gq9]\s*\)?/,(_,n)=>`(${digits(n)}g)`).replace(/^[^\w½¼¾⅓⅔]+/,'').replace(/[^\w)½¼¾⅓⅔.]+$/,'').slice(0,60);
      if(/[\d½¼¾⅓⅔]/.test(s)){
        if(/^[\d.]+$/.test(s))return;c.serving.push(s);
        const g=s.match(/(\d+(?:\.\d+)?)\s*(g|ml)\b/i);if(g)c.grams.push(+g[1]);
      }
    }
  });
  return c;
}
// Calories should be about 4 x protein + 4 x carbs + 9 x fat, which settles most misreadings.
const off=(k,p,c,f)=>Math.abs(k-(4*p+4*c+9*f));
const agrees=(k,p,c,f)=>off(k,p,c,f)<=Math.max(25,k*.2);
export function choose(c){
  const tidy=a=>{const m=new Map();for(const x of a){const o=m.get(x.v);m.set(x.v,o==null?x.cost:Math.min(o,x.cost)-.5)}
    return m.size?[...m].map(([v,cost])=>({v,cost})).sort((a,b)=>a.cost-b.cost).slice(0,6):[{v:null,cost:0}]};
  let best=null;
  for(const k of tidy(c.kcal))for(const p of tidy(c.protein))for(const b of tidy(c.carbs))for(const f of tidy(c.fat)){
    const full=[k,p,b,f].every(x=>x.v!=null);
    const cost=k.cost+p.cost+b.cost+f.cost+(full?Math.min(12,off(k.v,p.v,b.v,f.v)/Math.max(12,k.v*.07)):0);
    if(!best||cost<best.cost)best={cost,kcal:k.v,protein:p.v,carbs:b.v,fat:f.v,sure:full&&agrees(k.v,p.v,b.v,f.v)};
  }
  const {cost,...out}=best;
  // Fiber is part of the carbs, so it can't be more; it is flagged unless a "g" was read after the number.
  const fib=tidy(c.fiber).find(x=>x.v!=null&&(out.carbs==null||x.v<=out.carbs))||{v:null};
  return{...out,fiber:fib.v,fiberSure:fib.v!=null&&c.fiber.some(x=>x.v===fib.v&&x.cost<=0),serving:c.serving[0]||'',grams:c.grams[0]??null};
}

/* ---------- photo to text ---------- */
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=Math.round(w);c.height=Math.round(h);return c};
function draw(img,box,target){
  const s=Math.min(target/box.w,2600/box.h,3),c=canvas(box.w*s,box.h*s),x=c.getContext('2d',{willReadFrequently:true});
  x.imageSmoothingQuality='high';x.drawImage(img,box.x,box.y,box.w,box.h,0,0,c.width,c.height);
  return{c,s};
}
// Black or white by comparison with the surrounding area, so shadows and glare drop out.
function flatten(src){
  const w=src.width,h=src.height,c=canvas(w,h),x=c.getContext('2d'),d=src.getContext('2d').getImageData(0,0,w,h),p=d.data;
  const g=new Float32Array(w*h),I=new Float64Array((w+1)*(h+1));
  for(let y=0;y<h;y++){let row=0;for(let i=0;i<w;i++){const j=(y*w+i)*4,v=g[y*w+i]=.3*p[j]+.59*p[j+1]+.11*p[j+2];row+=v;I[(y+1)*(w+1)+i+1]=I[y*(w+1)+i+1]+row}}
  const r=Math.round(w/28);
  for(let y=0;y<h;y++)for(let i=0;i<w;i++){
    const a=Math.max(0,i-r),b=Math.min(w,i+r+1),t=Math.max(0,y-r),u=Math.min(h,y+r+1);
    const m=(I[u*(w+1)+b]-I[t*(w+1)+b]-I[u*(w+1)+a]+I[t*(w+1)+a])/((b-a)*(u-t)),k=(g[y*w+i]/(m||1)-.62)/.28,j=(y*w+i)*4;
    p[j]=p[j+1]=p[j+2]=Math.max(0,Math.min(1,k))*255;
  }
  x.putImageData(d,0,0);return c;
}
let engine=null;
function start(progress){
  return engine||=(async()=>{
    if(!window.Tesseract)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='/foodlog/ocr/tesseract.min.js';s.onload=ok;s.onerror=()=>{s.remove();no(Error('load'))};document.head.append(s)});
    const w=await Tesseract.createWorker('eng',1,{workerPath:'/foodlog/ocr/worker.min.js',corePath:location.origin+'/foodlog/ocr',langPath:location.origin+'/foodlog/ocr',workerBlobURL:false,logger:m=>progress(m),errorHandler:()=>{}});
    await w.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'0'});
    return w;
  })().catch(e=>{engine=null;throw e});
}
let idle;
export async function readLabel(file,say=()=>{}){
  clearTimeout(idle);
  const img=await createImageBitmap(file);
  try{
    say('Getting the label reader ready. The first scan takes longest.');
    const w=await start(()=>{});
    const found=gather(''),whole={x:0,y:0,w:img.width,h:img.height};
    const pass=async(c,mode,blocks)=>{await w.setParameters({tessedit_pageseg_mode:mode});const {data}=await w.recognize(c,{rotateAuto:true},{text:true,blocks:!!blocks});gather(data.text,found);return data};
    say('Reading the label');
    const {c,s}=draw(img,whole,1500);
    const first=await pass(flatten(c),'11',true);
    let r=choose(found);
    // Zoom in on the panel itself: the area spanned by words only a nutrition label has.
    const words=(first.blocks||[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words))).filter(t=>/nutrition|facts|serving|calori|total|sodium|cholest|carbohy|protein|saturat|sugars|dietary|vitamin|calcium|potass/i.test(t.text)).map(t=>t.bbox);
    const box={...whole};
    if(words.length>4){
      const x0=Math.min(...words.map(b=>b.x0))/s,x1=Math.max(...words.map(b=>b.x1))/s,y0=Math.min(...words.map(b=>b.y0))/s,y1=Math.max(...words.map(b=>b.y1))/s,W=Math.max(x1-x0,(y1-y0)*.4);
      box.x=Math.max(0,x0-W*.12);box.y=Math.max(0,y0-W*.12);box.w=Math.min(img.width-box.x,W*1.75);box.h=Math.min(img.height-box.y,y1-y0+W*.35);
    }
    for(const [size,flat,mode] of [[1100,true,'6'],[1100,false,'6'],[1600,true,'4']]){
      if(r.sure&&r.serving)break;
      say('Taking a closer look');
      const z=draw(img,box,size).c;await pass(flat?flatten(z):z,mode);r=choose(found);
    }
    return r;
  }finally{
    img.close&&img.close();
    idle=setTimeout(async()=>{const e=engine;engine=null;try{(await e).terminate()}catch(x){}},120000); // frees the memory
  }
}
