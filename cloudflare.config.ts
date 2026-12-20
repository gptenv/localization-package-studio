import {defineConfig} from 'cf/config';
export default defineConfig({worker:{name:'localization-package-studio',entrypoint:'./worker.mjs',compatibilityDate:'2026-12-20',compatibilityFlags:['nodejs_compat']}});
