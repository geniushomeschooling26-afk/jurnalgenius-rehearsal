import {test,expect} from '@playwright/test';
const origin='https://127.0.0.1:4173';
const KEY='m131-only-local-synthetic-control';
test('M-133 real Chromium login link starts fixed OIDC authorization and logout revokes synthetic cookie',async({page})=>{
  const res=await page.context().request.post(origin+'/__m131/session',{
    headers:{'x-m131-test-key':KEY},data:{mode:'reset'},
  });expect(res.ok()).toBeTruthy();
  await page.goto('/staff-preview/students');
  await expect(page.locator('.jg-staff-preview-table tbody tr')).toHaveCount(20);
  const login=page.getByRole('link',{name:'Masuk dengan akun staf'});
  await expect(login).toHaveAttribute('href','/api/admin/staff-oidc/start');
  // Separate loopback HTTPS provider: no external DNS, no intercept of a redirect.
  await Promise.all([page.waitForURL('https://127.0.0.2:4174/authorize?**'),login.click()]);
  await expect(page.getByText('Synthetic IdP boundary')).toBeVisible();
  const url=new URL(page.url());
  expect(url.searchParams.get('redirect_uri')).toBe(origin+'/api/admin/staff-oidc/callback');
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  await page.goto(origin+'/staff-preview/students');
  await expect(page.locator('.jg-staff-preview-table tbody tr')).toHaveCount(20);
  const [reply]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/admin/staff-oidc/logout'&&r.request().method()==='POST'),
    page.getByRole('button',{name:'Keluar sesi staf'}).click(),
  ]);
  expect(reply.status()).toBe(200);
  await expect(page.getByText('Sesi staf telah diakhiri.')).toBeVisible();
  await expect(page.locator('.jg-staff-preview-table tbody tr')).toHaveCount(0);
  const cookies=await page.context().cookies(origin);
  expect(cookies.some(x=>x.name==='__Host-jg_staff_session')).toBe(false);
  await page.reload();
  await expect(page.getByRole('alert').filter({hasText:'Sesi staf berakhir'})).toBeVisible();
});
