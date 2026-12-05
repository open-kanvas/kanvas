import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';
// Component acceptance fixture: real Overview and renderers; only account transport is substituted.
export default defineConfig({root:resolve('tests/overview-browser'),cacheDir:resolve(process.env.KANVAS_OVERVIEW_CACHE??'.cache/overview-vite'),plugins:[react()],server:{host:'127.0.0.1',port:8925,strictPort:true,fs:{allow:[resolve('.')]}}});
