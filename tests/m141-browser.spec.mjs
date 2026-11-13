import {test,expect} from '@playwright/test';
test('M-141 mobile login, bootstrap, scoped draft/edit/submit, logout and replay denial',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/counselor-preview/reports');
 await page.getByLabel('Nama pengguna').fill('synthetic.counselor');await page.getByLabel('Kata sandi').fill('M141-browser-synthetic');await page.getByRole('button',{name:'Masuk',exact:true}).click();
 await expect(page.getByRole('button',{name:'Keluar',exact:true})).toBeVisible();
 const cookies=await context.cookies(),session=cookies.find(x=>x.name==='__Host-jg_counselor_write_session');expect(session.httpOnly).toBe(true);expect(session.secure).toBe(true);expect(session.sameSite).toBe('Strict');
 await page.getByLabel('Bulan laporan').fill('2027-01');await page.getByRole('button',{name:'Muat siswa',exact:true}).click();await page.getByRole('button',{name:/Siswa Sintetis 141/}).click();
 await page.getByLabel('Deskripsi perilaku').fill('Pengamatan sintetis.');await page.getByLabel('Rencana tindak lanjut').fill('Tindak lanjut sintetis.');
 await page.getByRole('button',{name:'Simpan draft'}).click();await expect(page.getByText('Draft tersimpan.',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Siswa Sintetis 141 · draft',exact:true}).click();await expect(page.getByLabel('Deskripsi perilaku')).toHaveValue('Pengamatan sintetis.');
 await page.getByLabel('Deskripsi perilaku').fill('Pengamatan diperbarui.');await page.getByRole('button',{name:'Simpan draft'}).click();await expect(page.getByRole('button',{name:'Kirim laporan'})).toBeEnabled();
 await page.getByRole('button',{name:'Kirim laporan'}).click();await expect(page.getByText('Laporan dikirim dan otomatis masuk draft laporan orang tua.')).toBeVisible();await expect(page.getByLabel('Deskripsi perilaku')).toBeDisabled();
 await page.getByRole('button',{name:'Siswa Sintetis 141 · submitted',exact:true}).click();await expect(page.getByLabel('Deskripsi perilaku')).toHaveValue('Pengamatan diperbarui.');await expect(page.getByLabel('Deskripsi perilaku')).toBeDisabled();await expect(page.getByRole('button',{name:'Simpan draft'})).toHaveCount(0);
 await page.getByRole('button',{name:'Keluar',exact:true}).click();await expect(page.getByRole('button',{name:'Masuk',exact:true})).toBeVisible();await expect(page.getByText('Siswa Sintetis 141',{exact:true})).toHaveCount(0);
 await context.addCookies([session]);const replay=await page.evaluate(async()=>{const r=await fetch('/api/counselor/bootstrap',{headers:{'x-jg-counselor-mode':'preview'}});return r.status;});expect(replay).toBe(401);
 expect(await page.evaluate(()=>localStorage.length+sessionStorage.length)).toBe(0);
});
