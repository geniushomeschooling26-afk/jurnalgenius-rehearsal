// Real Chromium and actual SDK, no outbound browser network: every HTTP request fulfilled or aborted.
import {test,expect} from '@playwright/test';
import {resolve,sep} from 'node:path';
import {readFile} from 'node:fs/promises';
import {ACADEMIC_PREVIEW_ORIGIN as app,SUPABASE_AUTH_ORIGIN as provider} from '../src/features/admin/auth/supabaseAcademicConsent.js';
const id='01234567-89ab-cdef-0123-456789abcdef',userId='47000000-0000-4000-8000-000000000001',clientId='m144s2-synthetic-client';
const callback=app+'/api/admin/staff-oidc/callback',codeUrl=callback+'?code=synthetic-code&state='+'A'.repeat(43);
const user={id:userId,aud:'authenticated',role:'authenticated',email:'admin@example.test',app_metadata:{},user_metadata:{role:'academic_admin'},created_at:'2026-01-01T00:00:00Z',is_anonymous:false};
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const jwt=b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:userId,exp:Math.floor(Date.now()/1000)+3600,role:'authenticated'})+'.synthetic';
const root=resolve('dist');
// Existing global stylesheet import, served locally as an empty CSS response.
// Never forward the request or relax the strict unknown-network assertion.
const fontStylesheet="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Space+Grotesk:wght@700;800&family=JetBrains+Mono:wght@400;600&display=swap";
async function isolate(context,{mode='approve'}={}){
 const calls=[],unexpected=[],callbacks=[];
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method();
  if(req.url()===fontStylesheet&&method==='GET'&&req.resourceType()==='stylesheet'){
   return route.fulfill({status:200,contentType:'text/css',body:'/* synthetic font fixture; no remote font resources */'});
  }
  if(u.origin===app){
   if(u.pathname==='/api/admin/staff-oidc/callback'){callbacks.push(u.href);return route.fulfill({status:200,contentType:'text/plain',body:'Synthetic callback only'});}
   if(['/oauth/consent','/auth/staff-login'].includes(u.pathname))return route.fulfill({status:200,contentType:'text/html',body:await readFile(resolve(root,'index.html'),'utf8')});
   const file=resolve(root,'.'+u.pathname);
   if(file.startsWith(root+sep)){try{return await route.fulfill({status:200,path:file});}catch{}}
   unexpected.push(req.url());return route.abort();
  }
  if(u.origin===provider){
   const headers={'Access-Control-Allow-Origin':app,'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info,x-supabase-api-version','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
   if(method==='OPTIONS')return route.fulfill({status:204,headers});
   calls.push([method,u.pathname,u.search]);
   const answer=body=>route.fulfill({status:200,contentType:'application/json',headers,body:JSON.stringify(body)});
   if(u.pathname==='/auth/v1/token'&&u.search==='?grant_type=password'&&method==='POST'){
    expect(req.postDataJSON()).toMatchObject({email:'admin@example.test',password:'synthetic-password'});
    return answer({access_token:jwt,token_type:'bearer',expires_in:3600,refresh_token:'synthetic-refresh',user});
   }
   if(u.pathname==='/auth/v1/user'&&method==='GET')return answer(user);
   if(u.pathname==='/auth/v1/oauth/authorizations/'+id&&method==='GET'){
    if(mode==='repeat')return answer({redirect_url:codeUrl});
    return answer({authorization_id:id,client:{id:mode==='foreign'?'foreign-client':clientId,name:'Synthetic'},user:{id:userId,email:user.email},scope:'openid',redirect_uri:callback});
   }
   if(u.pathname==='/auth/v1/oauth/authorizations/'+id+'/consent'&&method==='POST'){
    const action=req.postDataJSON().action;
    return answer({redirect_url:mode==='evil'?'https://evil.example/?code=synthetic':action==='deny'?callback+'?error=access_denied&state='+'A'.repeat(43):codeUrl});
   }
  }
  unexpected.push(req.url());return route.abort();
 });
 return {calls,unexpected,callbacks};
}
const enabled=process.env.JG_S2_BROWSER_MODE==='enabled';
test('S2B default-OFF or malformed route never performs provider request',async({page,context})=>{
 const x=await isolate(context);
 await page.goto(app+'/oauth/consent?authorization_id='+id+(enabled?'&next=/admin':''));
 await expect(page.getByRole('heading',{name:'Login admin akademik belum tersedia'})).toBeVisible();
 expect(x.calls).toEqual([]);expect(x.callbacks).toEqual([]);expect(x.unexpected).toEqual([]);
});
test('S2B exact entry route uses existing OIDC start only',async({page,context})=>{
 test.skip(!enabled,'enabled build only');const x=await isolate(context);
 await page.goto(app+'/auth/staff-login');
 await expect(page.getByRole('link',{name:'Mulai login admin akademik'})).toHaveAttribute('href','/api/admin/staff-oidc/start');
 expect(x.calls).toEqual([]);expect(x.callbacks).toEqual([]);expect(x.unexpected).toEqual([]);
});
async function login(page){
 await page.goto(app+'/oauth/consent?authorization_id='+id);
 await page.getByLabel('Email admin akademik').fill('admin@example.test');
 await page.getByLabel('Password',{exact:true}).fill('synthetic-password');
 await page.getByRole('button',{name:'Masuk',exact:true}).click();
}
for(const mode of ['approve','deny','evil','foreign','repeat']){
 test('S2B actual SDK/browser '+mode+' with synthetic provider',async({page,context})=>{
  test.skip(!enabled,'enabled build only');const x=await isolate(context,{mode});
  await login(page);
  if(['foreign','repeat'].includes(mode)){
   await expect(page.getByRole('alert')).toContainText('Login tidak dapat diproses');expect(x.calls.filter(c=>c[1].endsWith('/consent'))).toHaveLength(0);
  }else{
   await expect(page.getByRole('heading',{name:'Izinkan autentikasi?'})).toBeVisible();
   expect(x.calls.filter(c=>c[1].endsWith('/consent'))).toHaveLength(0);
   const storage=await page.evaluate(()=>[Object.keys(localStorage),Object.keys(sessionStorage)]);
   expect(storage).toEqual([[],[]]);
   await page.getByRole('button',{name:mode==='deny'?'Tolak':'Izinkan'}).click();
   if(mode==='approve'){await expect(page).toHaveURL(codeUrl);expect(x.callbacks).toEqual([codeUrl]);}
   else if(mode==='deny')await expect(page.getByRole('alert')).toContainText('Permintaan ditolak');
   else await expect(page.getByRole('alert')).toContainText('Login tidak dapat diproses');
  }
  if(mode!=='approve')expect(x.callbacks).toEqual([]);
  expect(x.unexpected).toEqual([]);
 });
}
