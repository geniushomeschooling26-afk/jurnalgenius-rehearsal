// M-131 first build: unset VITE_JG_STAFF_STUDENT_UI_MODE, real Chromium.
// Verify no data request is made even if a user navigates directly to URL.
import {test,expect} from '@playwright/test';

test('M-131 default-off release build shows locked page and makes zero student API calls',async({page})=>{
  const calls=[];
  page.on('request',request=>{
    if(request.url().includes('/api/admin/'))calls.push(request.url());
  });
  await page.goto('/staff-preview/students');
  await expect(page.getByRole('heading',{
    name:'Navigasi siswa belum diaktifkan',
  })).toBeVisible();
  await expect(page.getByRole('link',{name:'Kembali ke beranda'})).toBeVisible();
  await expect(page.getByRole('heading',{
    name:'Kelola siswa dalam lingkup izin staf',
  })).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(calls).toEqual([]);
});
