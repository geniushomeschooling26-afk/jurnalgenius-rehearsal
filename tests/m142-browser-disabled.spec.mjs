import {test,expect} from '@playwright/test';
test('M-142B default OFF has no API requests',async({page})=>{const calls=[];page.on('request',r=>{if(r.url().includes('/api/'))calls.push(r.url());});await page.goto('/staff-preview/counselors');await expect(page.getByRole('heading',{name:'Administrasi konselor belum diaktifkan'})).toBeVisible();expect(calls).toEqual([]);});
