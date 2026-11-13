// M-131: production UI bundle in a *real Chromium browser*, strictly
// synthetic HTTPS fixture with actual API adapters but no real school IdP.
import {test,expect} from '@playwright/test';
const origin='https://127.0.0.1:4173';
const KEY='m131-only-local-synthetic-control';
const ID='20000000-0000-4000-8000-000000000001';
async function control(page,action,more={}){
  const response=await page.context().request.post(origin+'/__m131/control',{
    headers:{'x-m131-test-key':KEY},
    data:{action,...more},
  });
  expect(response.ok()).toBeTruthy();
  return response.json();
}
async function login(page){
  const response=await page.context().request.post(origin+'/__m131/session',{
    headers:{'x-m131-test-key':KEY},data:{mode:'reset'},
  });
  expect(response.ok()).toBeTruthy();
}
async function open(page){
  const responses=[];
  page.on('response',response=>{
    const url=new URL(response.url());
    if(url.pathname.startsWith('/api/admin/'))
      responses.push(response.status()+' '+url.pathname);
  });
  await page.goto('/staff-preview/students');
  await expect(page.getByRole('heading',{
    name:'Kelola siswa dalam lingkup izin staf',
  })).toBeVisible();
  try{
    await expect(page.locator('.jg-staff-preview-table tbody tr'))
      .toHaveCount(20,{timeout:7000});
  }catch(error){
    const alerts=await page.locator('[role="alert"]').allTextContents();
    const data=await control(page,'stats');
    console.log('M131_SYNTHETIC_BROWSER_DIAGNOSTIC',JSON.stringify({
      responses,alerts,rpcs:data.requests.map(x=>x.rpc),
      active:data.active,role:data.role,
    }));
    throw error;
  }
}
test.beforeEach(async({page})=>{
  await login(page);
});
test('M-131 desktop: session cookie is HttpOnly/Secure, list keyset is bounded and unscoped row never appears',async({page})=>{
  const cookies=await page.context().cookies(origin);
  const session=cookies.find(x=>x.name==='__Host-jg_staff_session');
  expect(session).toBeTruthy();
  expect(session.httpOnly).toBe(true);
  expect(session.secure).toBe(true);
  expect(session.sameSite).toBe('Strict');
  await open(page);
  await expect(page.getByText('Siswa Rahasia Tanpa Izin')).toHaveCount(0);
  await expect(page.getByText('Siswa Sintetis 01')).toBeVisible();
  await expect(page.getByText('Siswa Sintetis 20')).toBeVisible();
  await expect(page.getByRole('button',{name:'Berikutnya'})).toBeEnabled();
  await page.getByRole('button',{name:'Berikutnya'}).click();
  await expect(page.locator('.jg-staff-preview-table tbody tr')).toHaveCount(3);
  await expect(page.getByText('Halaman 2 · maksimal 20 siswa')).toBeVisible();
  await expect(page.getByText('Siswa Sintetis 23')).toBeVisible();
  await expect(page.getByRole('button',{name:'Berikutnya'})).toBeDisabled();
  await page.getByRole('button',{name:'Sebelumnya'}).click();
  await expect(page.locator('.jg-staff-preview-table tbody tr')).toHaveCount(20);
  const stats=await control(page,'stats');
  expect(stats.writes).toBe(0);
  expect(stats.requests.filter(x=>x.rpc==='rpc/m129_scoped_student_list').length).toBe(3);
});
test('M-131 edit and explicit status confirmation use fresh M-128 revisions; never silent retry',async({page})=>{
  await open(page);
  await page.locator('.jg-staff-preview-table tbody tr').first()
    .getByRole('button',{name:'Detail'}).click();
  await expect(page.getByText('Revisi CAS #5')).toBeVisible();
  await page.getByRole('button',{name:'Edit data'}).click();
  await page.getByLabel('Nama siswa').fill('Siswa Sintetis Diubah');
  await page.getByRole('button',{name:'Simpan perubahan'}).click();
  await expect(page.getByRole('status').filter({
    hasText:'Data siswa berhasil diperbarui.',
  })).toBeVisible();
  await expect(page.getByText('Revisi CAS #6')).toBeVisible();
  await page.getByRole('button',{name:'Nonaktifkan…'}).click();
  await expect(page.getByText('Konfirmasi perubahan status untuk')).toBeVisible();
  await page.getByRole('button',{name:'Batal'}).click();
  let stats=await control(page,'stats');
  expect(stats.writes).toBe(1);
  await page.getByRole('button',{name:'Nonaktifkan…'}).click();
  await page.getByRole('button',{name:'Ya, ubah status'}).click();
  await expect(page.getByText('Revisi CAS #7')).toBeVisible();
  await expect(page.getByRole('status').filter({
    hasText:'Status siswa berhasil diperbarui.',
  })).toBeVisible();
  stats=await control(page,'stats');
  expect(stats.writes).toBe(2);
  expect(stats.audits).toBe(2);
  expect(stats.requests.filter(x=>x.rpc==='rpc/m126_guarded_student_mutate').length).toBe(2);
});
test('M-131 concurrent revision bump denies stale edit with a single PATCH and visible safe error',async({page})=>{
  await open(page);
  await page.locator('.jg-staff-preview-table tbody tr').first()
    .getByRole('button',{name:'Detail'}).click();
  await expect(page.getByText('Revisi CAS #5')).toBeVisible();
  await page.getByRole('button',{name:'Edit data'}).click();
  await control(page,'bump',{studentId:ID});
  await page.getByLabel('Nama siswa').fill('Nama Perubahan Kedaluwarsa');
  await page.getByRole('button',{name:'Simpan perubahan'}).click();
  await expect(page.getByRole('alert').filter({
    hasText:'Data siswa sudah berubah',
  })).toBeVisible();
  await expect(page.getByRole('button',{name:'Simpan perubahan'})).toHaveCount(0);
  const stats=await control(page,'stats');
  expect(stats.writes).toBe(0);
  expect(stats.audits).toBe(0);
  expect(stats.requests.filter(x=>x.rpc==='rpc/m126_guarded_student_mutate').length).toBe(1);
});
test('M-131 expired session during detail request clears cached student rows',async({page})=>{
  await open(page);
  await control(page,'expire');
  await page.locator('.jg-staff-preview-table tbody tr').first()
    .getByRole('button',{name:'Detail'}).click();
  await expect(page.getByRole('alert').filter({
    hasText:'Sesi staf berakhir',
  })).toBeVisible();
  await expect(page.locator('.jg-staff-preview-table tbody tr')).toHaveCount(0);
  await expect(page.getByText('Siswa Sintetis 01')).toHaveCount(0);
  await page.getByRole('button',{name:'Muat ulang'}).click();
  await expect(page.getByRole('alert').filter({
    hasText:'Sesi staf berakhir',
  })).toBeVisible();
  const stats=await control(page,'stats');
  expect(stats.writes).toBe(0);
});
test('M-131 revoked per-student grant hides detail and newly reloaded scoped listing',async({page})=>{
  await open(page);
  await control(page,'revoke',{studentId:ID});
  await page.locator('.jg-staff-preview-table tbody tr').first()
    .getByRole('button',{name:'Detail'}).click();
  await expect(page.getByRole('alert').filter({
    hasText:'Izin staf untuk data siswa tidak tersedia',
  })).toBeVisible();
  await expect(page.locator('.jg-staff-preview-table tbody tr')).toHaveCount(0);
  await page.getByRole('button',{name:'Muat ulang'}).click();
  await expect(page.locator('.jg-staff-preview-table tbody tr')).toHaveCount(20);
  await expect(page.getByText('Siswa Sintetis 01')).toHaveCount(0);
  await expect(page.getByText('Siswa Sintetis 02')).toBeVisible();
  const stats=await control(page,'stats');
  expect(stats.writes).toBe(0);
});
test('M-131 absent CSRF, alternate mode and forged query cannot bypass guarded API',async({page})=>{
  await open(page);
  const findings=await page.evaluate(async()=>{
    const paths=[
      '/api/admin/students?limit=20',
      '/api/admin/students?limit=20&actorId=forged',
    ];
    const output=[];
    for(const path of paths){
      const response=await fetch(path,{
        method:'GET',credentials:'same-origin',cache:'no-store',
        headers:{'X-JG-Student-Mode':'preview'},
      });
      output.push({status:response.status,body:await response.json()});
    }
    const wrong=await fetch('/api/admin/students?limit=20',{
      method:'GET',credentials:'same-origin',cache:'no-store',
      headers:{'X-JG-Student-Mode':'legacy'},
    });
    output.push({status:wrong.status,body:await wrong.json()});
    return output;
  });
  expect(findings.map(x=>x.status)).toEqual([403,422,403]);
  for(const value of findings){
    expect(value.body.success).toBe(false);
    expect(JSON.stringify(value.body)).not.toMatch(/Siswa Sintetis|actorId|service_role/);
  }
  const stats=await control(page,'stats');
  expect(stats.writes).toBe(0);
});
test('M-131 mobile: responsive panels, semantic form labels and keyboard detail navigation',async({browser})=>{
  const context=await browser.newContext({
    viewport:{width:390,height:844},
    isMobile:true,hasTouch:true,ignoreHTTPSErrors:true,
  });
  try{
    const page=await context.newPage();
    await login(page);
    await open(page);
    await expect(page.getByRole('region',{
      name:'Daftar siswa terotorisasi',
    })).toBeVisible();
    const detail=page.locator('.jg-staff-preview-table tbody tr').first()
      .getByRole('button',{name:'Detail'});
    await detail.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Revisi CAS #5')).toBeVisible();
    await expect(page.getByRole('button',{name:'Edit data'})).toBeVisible();
    await page.getByRole('button',{name:'Edit data'}).click();
    await expect(page.getByLabel('Nama siswa')).toBeVisible();
    await expect(page.getByLabel('Kode siswa')).toBeVisible();
    const width=await page.evaluate(()=>({
      viewport:document.documentElement.clientWidth,
      page:document.documentElement.scrollWidth,
    }));
    expect(width.page).toBeLessThanOrEqual(width.viewport+2);
  }finally{
    await context.close();
  }
});
