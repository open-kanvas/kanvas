import {defineConfig} from '@playwright/test';
import {resolve} from 'node:path';
export default defineConfig({testDir:'.',testMatch:'root-overview.spec.ts',workers:1,fullyParallel:false,timeout:60000,outputDir:process.env.KANVAS_OVERVIEW_EVIDENCE??'../../test-results/overview',reporter:[['list']],use:{baseURL:'http://127.0.0.1:8925',headless:true},webServer:{command:'./node_modules/.bin/vite --config tests/overview-browser/vite.config.ts --configLoader runner',cwd:resolve('.'),url:'http://127.0.0.1:8925',timeout:60000,reuseExistingServer:false}});
