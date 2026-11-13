import {supabaseRest} from './supabase.js';
import {staffSessionDigestFromRequest} from './staffIndividualSession.js';

// M-049 dormant CI-only adapter. Requires database-side per-object verification
// and atomic auditing. The corresponding RPC functions are NOT migrations,
// and no existing application route imports this module.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const ACTIONS=new Set(['read','write','export']);
const TYPES=new Set(['student','draft_archive','counselor_report']);
const REQUEST_ID=/^[A-Za-z0-9._-]{8,80}$/;
function deny(){throw new Error('M049_OBJECT_SCOPE_UNAVAILABLE');}
async function call(rest,name,params){
  try{
    const response=await rest('rpc/'+name,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(params),timeoutMs:5000,
    });
    if(response?.ok!==true||response.status!==200)deny();
    return await response.json();
  }catch{deny();}
}
export function makeAcademicObjectScopeStore({rest=supabaseRest}={}){
  if(typeof rest!=='function')deny();
  return Object.freeze({
    async authorize(digest,type,id,action){
      if(!/^[a-f0-9]{64}$/.test(String(digest||''))
        ||!TYPES.has(type)||!UUID.test(String(id||''))
        ||!ACTIONS.has(action))deny();
      const result=await call(rest,'m049_authorize_scoped_object',{
        p_session_digest:digest,p_resource_type:type,p_resource_id:id,
        p_action:action,
      });
      if(typeof result!=='boolean')deny();
      return result;
    },
    async readNote(digest,studentId){
      if(!/^[a-f0-9]{64}$/.test(String(digest||''))
        ||!UUID.test(String(studentId||'')))deny();
      const value=await call(rest,'m049_get_synthetic_student_note',{
        p_session_digest:digest,p_student_id:studentId,
      });
      if(value===null)return null;
      if(!value||Array.isArray(value)||typeof value!=='object'
        ||Object.keys(value).sort().join(',')!=='note,revision,studentId'
        ||value.studentId!==studentId
        ||typeof value.note!=='string'||value.note.length>2000
        ||!Number.isSafeInteger(value.revision)||value.revision<1)deny();
      return Object.freeze(value);
    },
    // M-050: synthetic-only compare-and-set + idempotent audit RPC.
    // Never use a separate preflight scope check as a substitute for the
    // authorization performed atomically inside the database write.
    async saveNoteOnce(digest,studentId,requestId,expectedRevision,note){
      if(!/^[a-f0-9]{64}$/.test(String(digest||''))
        ||!UUID.test(String(studentId||''))
        ||!REQUEST_ID.test(String(requestId||''))
        ||!Number.isSafeInteger(expectedRevision)||expectedRevision<1
        ||typeof note!=='string'||note.length<1||note.length>2000)deny();
      const value=await call(rest,'m050_save_synthetic_note_once',{
        p_session_digest:digest,p_student_id:studentId,
        p_request_id:requestId,p_expected_revision:expectedRevision,
        p_note:note,
      });
      if(value===null)return null;
      if(!value||Array.isArray(value)||typeof value!=='object'
        ||Object.keys(value).sort().join(',')!=='revision,status,studentId'
        ||value.studentId!==studentId
        ||!['created','reused'].includes(value.status)
        ||!Number.isSafeInteger(value.revision)||value.revision<2)deny();
      return Object.freeze({studentId:value.studentId,
        revision:value.revision,status:value.status});
    },
    async saveNote(digest,studentId,requestId,note){
      if(!/^[a-f0-9]{64}$/.test(String(digest||''))
        ||!UUID.test(String(studentId||''))
        ||!REQUEST_ID.test(String(requestId||''))
        ||typeof note!=='string'||note.length<1||note.length>2000)deny();
      const value=await call(rest,'m049_save_synthetic_student_note',{
        p_session_digest:digest,p_student_id:studentId,
        p_request_id:requestId,p_note:note,
      });
      if(value===null)return null;
      if(!value||Array.isArray(value)||typeof value!=='object'
        ||Object.keys(value).sort().join(',')!=='revision,studentId'
        ||value.studentId!==studentId
        ||!Number.isSafeInteger(value.revision)||value.revision<1)deny();
      return Object.freeze(value);
    },
  });
}

// Route scoping must be derived from the URL/method that passed M-048,
// never from a caller-controlled "studentId" unrelated to the actual object.
export function academicObjectFromRequest(req){
  if(!req||typeof req.url!=='string'||typeof req.method!=='string')return null;
  const path=req.url.split('?')[0];
  if(!path.startsWith('/api/admin/')||path.includes('%')
    ||path.includes('\\')||path.includes('//')||path.includes('/./')
    ||path.includes('/../')||path.length>1024)return null;
  const method=req.method;
  let type,id,action;
  if(path==='/api/admin/student-report-preview'&&method==='GET'){
    type='student';id=req.query?.studentId;action='read';
  }else if(path==='/api/admin/report-draft-archives'){
    if(method!=='GET'&&method!=='POST')return null;
    type='student';id=method==='GET'?req.query?.studentId:req.body?.studentId;
    action=method==='GET'?'read':'write';
  }else{
    const archive=/^\/api\/admin\/report-draft-archives\/([a-fA-F0-9-]{36})\/export$/.exec(path);
    const counselor=/^\/api\/admin\/counselor-reports\/([a-fA-F0-9-]{36})\/review$/.exec(path);
    const profile=/^\/api\/admin\/student-profiles\/([a-fA-F0-9-]{36})$/.exec(path);
    if(archive&&method==='GET'){
      type='draft_archive';id=archive[1];action='export';
    }else if(counselor&&method==='POST'){
      type='counselor_report';id=counselor[1];action='write';
    }else if(profile&&['GET','PUT'].includes(method)){
      type='student';id=profile[1];action=method==='GET'?'read':'write';
    }else if(path==='/api/admin/student-attitudes'&&['GET','PUT'].includes(method)){
      type='student';id=req.query?.studentId;
      action=method==='GET'?'read':'write';
    }else return null;
  }
  if(typeof id!=='string'||!UUID.test(id))return null;
  return Object.freeze({type,id:id.toLowerCase(),action});
}

// Called strictly AFTER M-048's route+role+CSRF guard. This prototype still
// re-validates the *same* live session at the database RPC before accepting
// object scope. An object-level check is NOT equivalent to mutation permission:
// writes MUST be implemented in one transaction alongside audit and DB locks.
export async function authorizeAcademicObjectFromRequest(req,{store}={}){
  const scope=academicObjectFromRequest(req);
  const digest=staffSessionDigestFromRequest(req);
  if(!scope||!digest||typeof store?.authorize!=='function')return false;
  try{
    const allowed=await store.authorize(digest,scope.type,scope.id,scope.action);
    return allowed===true;
  }catch{return false;}
}
