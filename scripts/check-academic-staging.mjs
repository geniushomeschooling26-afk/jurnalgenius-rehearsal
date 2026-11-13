// Read-only smoke check for a separately provisioned staging deployment.
// Requires explicit expected and production hosts. No data, credentials or cookies.
const TARGETS = Object.freeze([
  '/api/admin/academic-session',
  '/api/admin/counselor-reports?month=2026-10',
  '/api/admin/student-attitudes?studentId=20000000-0000-4000-8000-000000000001&month=2026-10',
  '/api/admin/student-profiles/20000000-0000-4000-8000-000000000001',
  '/api/admin/student-report-preview?studentId=20000000-0000-4000-8000-000000000001&month=2026-10',
  '/api/admin/report-draft-archives?studentId=20000000-0000-4000-8000-000000000001&month=2026-10',
  '/api/admin/report-draft-archives/30000000-0000-4000-8000-000000000001/export?format=pdf',
  '/api/counselor/reports?month=2026-10',
]);

export function verifyStagingTarget({baseUrl,expectedHost,productionHost}) {
  if(!baseUrl||!expectedHost||!productionHost)
    throw new Error('STAGING_TARGET_NOT_EXPLICITLY_CONFIGURED');
  let stage;
  try{stage=new URL(baseUrl);}
  catch{throw new Error('STAGING_URL_INVALID');}
  const expected=String(expectedHost).trim().toLowerCase();
  const production=String(productionHost).trim().toLowerCase();
  if(!expected||!production||expected===production)
    throw new Error('STAGING_HOST_IS_PRODUCTION');
  if(stage.protocol!=='https:' || stage.username||stage.password||
    stage.port||stage.pathname!=='/'||stage.search||stage.hash)
    throw new Error('STAGING_URL_MUST_BE_HTTPS_ORIGIN');
  if(stage.hostname.toLowerCase()!==expected)
    throw new Error('STAGING_HOST_MISMATCH');
  if(stage.hostname.toLowerCase()===production)
    throw new Error('STAGING_HOST_IS_PRODUCTION');
  return stage.origin;
}
export async function checkStagingReadOnly(config,{fetchImpl=fetch}={}) {
  const origin=verifyStagingTarget(config);
  const results=[];
  for(const path of TARGETS){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),7000);
    try{
      const response=await fetchImpl(origin+path,{
        method:'GET',
        redirect:'manual',
        cache:'no-store',
        headers:{Accept:'application/json','Cache-Control':'no-store'},
        signal:controller.signal,
      });
      if(response.status!==401)
        throw new Error('PRIVATE_ROUTE_NOT_DENIED '+path+' status='+response.status);
      const contentType=response.headers?.get?.('content-type')||'';
      if(!contentType.toLowerCase().includes('application/json'))
        throw new Error('PRIVATE_ROUTE_UNEXPECTED_FORMAT '+path);
      results.push({path:path.split('?')[0],status:response.status});
    }finally{clearTimeout(timeout);}
  }
  return {origin,tests:results.length,results};
}
const direct=process.argv[1] && import.meta.url===new URL('file://'+process.argv[1]).href;
if(direct){
  try{
    const result=await checkStagingReadOnly({
      baseUrl:process.env.JG_STAGING_BASE_URL,
      expectedHost:process.env.JG_STAGING_EXPECTED_HOST,
      productionHost:process.env.JG_PRODUCTION_HOST,
    });
    console.log('PASS: '+result.tests+' private routes denied anonymous access on '+result.origin);
  }catch(error){
    console.error('FAIL staging read-only checks: '+error.message);
    process.exitCode=1;
  }
}
