import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./tests',testMatch:/m144a3s2b-browser\.spec\.mjs/,workers:1,retries:0,timeout:30000,use:{headless:true,serviceWorkers:'block',screenshot:'only-on-failure',trace:'retain-on-failure'},outputDir:'test-results/m144a3s2-artifacts'});
