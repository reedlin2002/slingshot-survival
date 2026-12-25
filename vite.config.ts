import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 用相對路徑，dist/ 丟到任何子目錄都能開
  base: './',
  // 開在區網上，手機連同一個 Wi-Fi 就能玩
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: { target: 'es2022' },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
