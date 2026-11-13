import {test,expect} from '@playwright/test';
test('M-141 default OFF sends no API request',async({page})=>{const calls=[];page.on('request',r=>{if(r.url().includes('/api/'))calls.push(r.url());});await page.goto('/counselor-preview/reports');await expect(page.getByText('Akses konselor individual belum diaktifkan.')).toBeVisible();expect(calls).toEqual([]);});
