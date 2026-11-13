// Disposable fixture only. The actual application entry/route/UI is built,
// replacing exactly the two pinned origins for local TLS, never hosted code.
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
const app='https://localhost:49174',provider='https://127.0.0.1:49173';
if(process.env.GITHUB_REPOSITORY!=='geniushomeschooling26-afk/jurnalgenius-rehearsal'||process.env.GITHUB_ACTIONS!=='true'||process.env.JG_S3_BROWSER_FIXTURE!=='synthetic-only')throw Error('S3F_FIXTURE_ONLY');
export default defineConfig({
 plugins:[{name:'s3f-local-origin-fixture',enforce:'pre',transform(code,id){
  if(!id.endsWith('/src/features/admin/auth/supabaseAcademicConsent.js'))return null;
  const replacements=[
   ["export const SUPABASE_AUTH_ORIGIN = 'https://jbalmcdlclnipljkurpe.supabase.co';","export const SUPABASE_AUTH_ORIGIN = '"+provider+"';"],
   ["export const ACADEMIC_PREVIEW_ORIGIN = 'https://jurnalgenius-git-fea-f30501-geniushomeschooling26-afks-projects.vercel.app';","export const ACADEMIC_PREVIEW_ORIGIN = '"+app+"';"],
  ];
  for(const [from,to] of replacements){if(code.split(from).length!==2)throw Error('S3F_ORIGIN_REPLACEMENT');code=code.replace(from,to);}
  return code;
 }},react()],
 build:{emptyOutDir:true},
});
