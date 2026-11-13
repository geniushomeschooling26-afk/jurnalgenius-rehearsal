import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { getGasConfig, requireGasConfig, withGasApiSecret } from '../server/api/_lib/gasConfig.js';
import { sendJournalToGas } from '../server/api/_lib/journalSheetMirror.js';

const previousUrl = process.env.GAS_WEB_APP_URL;
const previousSecret = process.env.GAS_API_SECRET;
const previousFetch = globalThis.fetch;
const testSecret = 'a'.repeat(64);

try {
  delete process.env.GAS_WEB_APP_URL;
  delete process.env.GAS_API_SECRET;
  assert.equal(getGasConfig().configured, false);
  assert.throws(() => requireGasConfig(), /GAS_WEB_APP_URL_MISSING/);

  process.env.GAS_WEB_APP_URL = 'https://script.google.com/macros/s/test/exec';
  assert.throws(() => requireGasConfig(), /GAS_API_SECRET_MISSING/);

  process.env.GAS_API_SECRET = 'short';
  assert.equal(getGasConfig().configured, false);
  assert.throws(() => requireGasConfig(), /GAS_API_SECRET_TOO_SHORT/);

  process.env.GAS_API_SECRET = testSecret;
  const config = requireGasConfig();
  assert.equal(config.configured, true);
  assert.deepEqual(withGasApiSecret({ recordType: 'fasilitas' }, config.apiSecret), {
    recordType: 'fasilitas',
    apiSecret: testSecret,
  });

  globalThis.fetch = async (url, options) => {
    assert.equal(url, process.env.GAS_WEB_APP_URL);
    const body = JSON.parse(options.body);
    assert.equal(body.apiSecret, testSecret);
    assert.equal(body.sessionKey, 'security-smoke');
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  };
  await sendJournalToGas({ sessionKey: 'security-smoke' });

  const gasSource = fs.readFileSync(new URL('../gas/Code.gs', import.meta.url), 'utf8');
  const context = vm.createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (name) => (name === 'GAS_API_SECRET' ? testSecret : 'spreadsheet-id'),
      }),
    },
    SpreadsheetApp: { BorderStyle: { SOLID_MEDIUM: 'SOLID_MEDIUM' } },
    ContentService: {
      MimeType: { JSON: 'JSON', CSV: 'CSV' },
      createTextOutput: (text) => ({ text, setMimeType() { return this; } }),
    },
  });
  vm.runInContext(gasSource, context);

  const legacy = vm.runInContext('doGet()', context);
  assert.equal(JSON.parse(legacy.text).code, 'GONE');
  const denied = vm.runInContext(`doPost({postData:{contents:'${JSON.stringify({ sessionKey: 'x' })}'}})`, context);
  assert.equal(JSON.parse(denied.text).code, 'UNAUTHORIZED');
  assert.equal(vm.runInContext(`gasRequestAuthorized_({apiSecret:'${testSecret}'})`, context), true);

  const summaryRow = vm.runInContext(`buildSessionSummaryRow_({
    kakakPengajar:'Kak A', tanggal:'2026-08-20', mataPelajaran:'Matematika', materiPelajaran:'Pecahan',
    siswa:[{status:'Hadir',hadir:true},{status:'Sakit'},{status:'Izin'},{status:'Alpa'}]
  }, 'session-smoke', 'Jurnal Agustus 2026', new Date('2026-08-20T03:00:00Z'))`, context);
  assert.equal(summaryRow[4], 4);
  assert.deepEqual(Array.from(summaryRow.slice(5, 9)), [1, 1, 1, 1]);
  assert.equal(summaryRow[11], 'session-smoke');

  const typedColumnFormatResult = vm.runInContext(`(function() {
    var calls = 0;
    var range = {
      setNumberFormat: function() {
        calls += 1;
        throw new Error("Exception: You can't set the number format of cells in a typed column.");
      }
    };
    return { applied: setNumberFormatSafely_(range, 'yyyy-mm-dd'), calls: calls };
  })()`, context);
  assert.equal(typedColumnFormatResult.applied, false);
  assert.equal(typedColumnFormatResult.calls, 1);
  assert.throws(
    () => vm.runInContext(`setNumberFormatSafely_({setNumberFormat:function(){throw new Error('OTHER_FORMAT_ERROR');}}, '0.00')`, context),
    /OTHER_FORMAT_ERROR/
  );

  let capturedFontColors = null;
  context.fakeSheet = {
    getRange: () => ({
      setBackgrounds() { return this; },
      setFontColors(value) { capturedFontColors = value; return this; },
      setFontWeights() { return this; },
      setFontSizes() { return this; },
      setWraps() { return this; },
      setBorder() { return this; },
    }),
    setRowHeights() {},
  };
  vm.runInContext(`applyAutoStyling(fakeSheet, 2, 2, [
    {hadir:true,status:'Hadir',nilai:'90'},
    {hadir:true,status:'Hadir',nilai:'80'}
  ], SESSION_COLORS[0])`, context);
  assert.equal(capturedFontColors[0][0], '#0F172A');
  assert.equal(capturedFontColors[1][0], '#EFF6FF');

  console.log('P26 SECURITY + SHEET REGRESSION GATE PASSED');
} finally {
  globalThis.fetch = previousFetch;
  if (previousUrl === undefined) delete process.env.GAS_WEB_APP_URL;
  else process.env.GAS_WEB_APP_URL = previousUrl;
  if (previousSecret === undefined) delete process.env.GAS_API_SECRET;
  else process.env.GAS_API_SECRET = previousSecret;
}
