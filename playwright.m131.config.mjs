import {defineConfig} from '@playwright/test';

// M-131: real local Chromium only. The HTTPS server is a test-only fixture;
// no school OAuth, hosted Supabase, DB password or app configuration is loaded.
const origin='https://127.0.0.1:4173';
export default defineConfig({
  testDir:'./tests',
  testMatch:/m(?:131|133)-browser(?:-disabled)?\.spec\.mjs/,
  timeout:45000,
  expect:{timeout:12000},
  workers:1,
  retries:0,
  fullyParallel:false,
  reporter:[['line'],['html',{open:'never',outputFolder:'test-results/m131-html'}]],
  outputDir:'test-results/m131-artifacts',
  use:{
    baseURL:origin,
    ignoreHTTPSErrors:true,
    headless:true,
    screenshot:'only-on-failure',
    trace:'retain-on-failure',
  },
  webServer:{
    command:'node tests/m131-browser-fixture-server.mjs',
    url:origin+'/__m131/health',
    ignoreHTTPSErrors:true,
    reuseExistingServer:false,
    timeout:30000,
    env:{...process.env,JG_M131_LOCAL_FIXTURE:'synthetic-only'},
  },
});
