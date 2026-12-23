// Talks to Supabase: sign-in by email and password, and sending and fetching changes.
// The database side is in tools/foodlog-supabase.sql.
import {url as URL_,key} from './sync-config.js';
const url=URL_.replace(/\/+$/,''),AUTH='foodlog-auth';
export const enabled=!!(url&&key);
export class SyncError extends Error{constructor(code,message){super(message||code);this.code=code}}
const lock=(name,fn)=>navigator.locks?navigator.locks.request('foodlog-'+name,fn):fn();

export function session(){try{return JSON.parse(localStorage.getItem(AUTH))}catch(e){return null}}
const keep=s=>{const v={access:s.access_token,refresh:s.refresh_token,exp:Date.now()+(s.expires_in||3600)*1000,uid:s.user.id,email:s.user.email};localStorage.setItem(AUTH,JSON.stringify(v));return v};
const forget=()=>{try{localStorage.removeItem(AUTH)}catch(e){}};

async function call(path,body,token){
  let r;
  try{r=await fetch(url+path,{method:'POST',headers:{apikey:key,'Content-Type':'application/json',...(token&&{Authorization:'Bearer '+token})},body:JSON.stringify(body||{}),signal:AbortSignal.timeout?AbortSignal.timeout(20000):undefined})}
  catch(e){throw new SyncError('offline')}
  const text=await r.text();let d=null;try{d=text?JSON.parse(text):null}catch(e){}
  if(!r.ok){const e=new SyncError(String(d&&(d.error_code||d.code)||r.status),d&&(d.msg||d.message||d.error_description));e.status=r.status;throw e}
  return d;
}
async function token(stale){
  return lock('token',async()=>{
    const s=session();if(!s)throw new SyncError('signed_out');
    if(s.access!==stale&&s.exp-Date.now()>60000)return s.access; // another tab may have renewed it already
    try{return keep(await call('/auth/v1/token?grant_type=refresh_token',{refresh_token:s.refresh})).access}
    catch(e){if([400,401,403].includes(e.status)){forget();throw new SyncError('signed_out')}throw e}
  });
}
async function rpc(name,body){
  let t=await token();
  try{return await call('/rest/v1/rpc/'+name,body,t)}
  catch(e){
    if(e.code==='23503'){forget();throw new SyncError('signed_out')} // the account was deleted on another device
    if(e.status!==401)throw e;t=await token(t);return call('/rest/v1/rpc/'+name,body,t);
  }
}
export const signIn=async(email,password)=>keep(await call('/auth/v1/token?grant_type=password',{email,password}));
// Gives the session, or null when the address has to be confirmed from an email first.
export async function signUp(email,password){
  const d=await call('/auth/v1/signup',{email,password});
  if(d.access_token)return keep(d);
  if(d.identities&&!d.identities.length)throw new SyncError('user_already_exists');
  return null;
}
export async function signOut(){const s=session();forget();if(s)await call('/auth/v1/logout?scope=local',{},s.access).catch(()=>{})}
export async function deleteAccount(){await rpc('foodlog_delete_account');forget()}

// store.read() -> {since, dirty:[{kind,id,data,t,deleted}]}; store.apply(sent, items, next) saves the answer.
export const exchange=store=>lock('sync',async()=>{
  for(let i=0;i<500;i++){
    const {since,dirty}=store.read(),sent=dirty.slice(0,200);
    const r=await rpc('foodlog_sync',{changes:sent,since});
    store.apply(sent,r.items,r.next);
    if(!r.more&&dirty.length<=200)return;
  }
});
