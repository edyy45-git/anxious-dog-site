// Searches the USDA survey foods in foods.json. Everything runs on the device.
const SKIP=new Set('a an and the of with w in on some my cup cups piece pieces slice slices bowl plate oz g'.split(' '));
const SAME={fries:'french fry',veggie:'vegetable',soda:'soft drink',oj:'orange juice',pb:'peanut butter',yoghurt:'yogurt',donut:'doughnut',omelette:'omelet',prawn:'shrimp',burger:'hamburger',coke:'soft drink cola',boba:'bubble tea',sambal:'hot thai sauce',sriracha:'hot thai sauce'};
const stem=w=>w.length>3?w.replace(/ies$/,'y').replace(/(ch|sh|x|ss|o)es$/,'$1').replace(/([^s])s$/,'$1'):w;
const split=s=>(s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/\p{L}+/gu)||[]).map(stem);
let ready=null;
export function loadFoods(){
  return ready||=fetch('/foodlog/foods.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(rows=>{
    const df=new Map(),list=rows.map(([name,kcal,protein,carbs,fat,por,typical,general,fiber])=>{
      const t=split(name);new Set(t).forEach(w=>df.set(w,(df.get(w)||0)+1));
      return{name,kcal,protein,carbs,fat,fiber,por,typical,general,t,parts:name.split(',').map(split).filter(p=>p.length)};
    });
    return{list,df};
  }).catch(e=>{ready=null;throw e});
}
export async function searchFoods(q,limit=12){
  const {list,df}=await loadFoods();
  const words=[...new Set(split(q.toLowerCase().replace(/\p{L}+/gu,w=>SAME[w]||SAME[stem(w)]||w)).filter(w=>w.length>1&&!SKIP.has(w)))];
  if(!words.length)return[];
  // rare words count for more: in "chicken adobo", adobo decides
  const weigh=w=>{let n=df.get(w);if(!n){n=0;for(const [k,c] of df)if(k.startsWith(w))n+=c}return n?Math.log(list.length/Math.min(n,list.length*.9))+.4:0};
  const ws=words.map(w=>[w,weigh(w)]),all=ws.reduce((a,x)=>a+x[1],0),unknown=ws.filter(x=>!x[1]).length;
  if(!all)return[];
  const out=[];
  for(const f of list){
    let s=0,hit=0;
    for(const [w,v] of ws){
      let i=f.t.indexOf(w),part=1;
      if(i<0&&w.length>2){i=f.t.findIndex(t=>t.startsWith(w));part=.75}
      if(i>=0){s+=v*part;hit++;if(i===0)s+=.5}
    }
    if(!hit||s<all*.5)continue;
    if(f.parts.some(p=>p.every(t=>words.includes(t))))s+=.8; // "Pizza, cheese" before "Pizza rolls"
    s-=(f.t.length-hit)*.12;if(f.general)s+=.45;if(f.t.includes('raw')&&/^(egg|chicken|beef|pork|fish)/i.test(f.name))s-=1;
    out.push([s,f]);
  }
  out.sort((a,b)=>b[0]-a[0]||a[1].name.length-b[1].name.length);
  return out.slice(0,limit).map(x=>x[1]);
}
