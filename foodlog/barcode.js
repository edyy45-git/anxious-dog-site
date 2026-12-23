// Reads a product barcode from a photo, on the device, and looks the number up on Open Food Facts.
// The reader is zxing-wasm (MIT), kept in /foodlog/barcode/ and loaded only when a photo is scanned.
let engine=null;
function start(){
  return engine||=(async()=>{
    if(!window.ZXingWASM)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='/foodlog/barcode/zxing-reader.js';s.onload=ok;s.onerror=()=>{s.remove();no(Error('load'))};document.head.append(s)});
    await ZXingWASM.prepareZXingModule({overrides:{locateFile:()=>'/foodlog/barcode/zxing_reader.wasm'},fireImmediately:true});
    return ZXingWASM;
  })().catch(e=>{engine=null;throw e});
}
// The last digit of a barcode checks the others.
const valid=s=>/^(\d{8}|\d{12,14})$/.test(s)&&[...s].reverse().reduce((a,d,i)=>a+d*(i%2?3:1),0)%10===0;
// Small packages use a short UPC-E code that stands for a 12-digit one.
function widen(s){
  const [n,a,b,c,d,e,f,k]=s;
  return n+(f<'3'?a+b+f+'0000'+c+d+e:f==='3'?a+b+c+'00000'+d+e:f==='4'?a+b+c+d+'00000'+e:a+b+c+d+e+'0000'+f)+k;
}
// Tidies a typed or scanned number; null if it can't be a product barcode.
export function tidyCode(s,short){
  s=String(s).replace(/\D/g,'');
  if(s.length===8&&(short||!valid(s))&&/^[01]/.test(s)&&valid(widen(s)))s=widen(s);
  return valid(s)?s:null;
}
export const sameCode=(a,b)=>!!a&&!!b&&a.replace(/^0+/,'')===b.replace(/^0+/,'');
export async function readBarcode(file){
  const img=await createImageBitmap(file);
  try{
    const z=await start();
    for(const size of [1400,2600,800]){
      const s=Math.min(1,size/Math.max(img.width,img.height)),c=document.createElement('canvas');
      c.width=Math.round(img.width*s);c.height=Math.round(img.height*s);
      const x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(img,0,0,c.width,c.height);
      const found=await z.readBarcodes(x.getImageData(0,0,c.width,c.height),{formats:['EAN13','EAN8','UPCA','UPCE'],tryHarder:true,tryRotate:true,tryDenoise:true,maxNumberOfSymbols:4});
      for(const r of found){const code=r.isValid!==false&&tidyCode(r.text,r.format==='UPCE');if(code)return code}
      if(s===1&&size>1400)break;
    }
    return null;
  }finally{img.close&&img.close()}
}

const FIELDS='product_name,product_name_en,brands,serving_size,serving_quantity,serving_quantity_unit,nutrition_data_per,nutriments';
const n=v=>{if(v===''||v==null)return null;v=Number(v);return Number.isFinite(v)&&v>=0?v:null};
// Turns their record into one of ours, for one serving. Null if it has no name.
export function toFood(p){
  let name=String(p.product_name_en||p.product_name||'').trim();
  const brand=String(p.brands||'').split(',')[0].trim();
  if(name&&brand&&!name.toLowerCase().includes(brand.toLowerCase()))name=brand+' '+name;
  if(!name)name=brand;
  if(!name)return null;
  const u=p.nutriments||{},per=k=>n(u[k+'_100g']);
  const size=n(p.serving_quantity),unit=/ml/i.test(p.serving_quantity_unit||'')||(!p.serving_quantity_unit&&/\d\s*ml\b/i.test(p.serving_size||''))?'ml':'g';
  let serving=String(p.serving_size||'').trim().slice(0,60);
  const m=serving.match(/(\d+(?:\.\d+)?)\s*(g|ml)\b/i),has=size>0;
  // our own weight wins if theirs reads differently, so grams always match the numbers
  if(!has)serving='100'+unit;else if(!m||Math.abs(m[1]-size)>.6||m[2].toLowerCase()!==unit)serving=size+unit;
  const x=has?size/100:1,get=(...ks)=>{for(const k of ks){const v=per(k)!=null?per(k)*x:has?n(u[k+'_serving']):null;if(v!=null)return Math.round(v*10)/10}return null};
  let kcal=get('energy-kcal');if(kcal==null){const kj=get('energy-kj','energy');kcal=kj==null?null:kj/4.184}
  return{name:name.slice(0,120),serving,kcal:kcal==null?null:Math.round(kcal),protein:get('proteins'),carbs:get('carbohydrates-total','carbohydrates'),fat:get('fat'),fiber:get('fiber')};
}
// The product, or null if nobody has listed it. Only the barcode number is sent.
export async function findProduct(code){
  const r=await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=${FIELDS}`,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout?AbortSignal.timeout(15000):undefined});
  if(r.status===404)return null;
  if(!r.ok)throw Error(r.status);
  const d=await r.json();
  return d&&d.product&&d.status!==0?toFood(d.product):null;
}
