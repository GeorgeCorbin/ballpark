import {defineConfig} from '@playwright/test';
import {existsSync} from 'node:fs';
const baseURL=process.env.PLAYWRIGHT_BASE_URL??'http://localhost:3000';
const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE??(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
export default defineConfig({
 testDir:'tests/e2e',
 use:{baseURL,browserName:'chromium',launchOptions:{executablePath,args:['--no-sandbox']}},
 workers:1,
 webServer:[
  {command:'node scripts/testing/smtp-server.mjs',url:'http://127.0.0.1:11026/health',reuseExistingServer:!process.env.CI,timeout:15000},
  {command:process.env.PLAYWRIGHT_SERVER_COMMAND??'npm run dev',url:baseURL,reuseExistingServer:!process.env.CI,timeout:60000,env:{SMTP_URL:'smtp://127.0.0.1:11025',SMTP_FROM:'suggestions@example.test'}}
 ]
});
