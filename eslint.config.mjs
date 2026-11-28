import { defineConfig, globalIgnores } from 'eslint/config';
import base from '@pindakaasman/eslint-config';

export default defineConfig([
  ...base,
  globalIgnores(['dist/**', 'dist-site/**']),
]);
