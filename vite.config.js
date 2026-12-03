import { defineConfig } from 'vite';
export default defineConfig({
  // relative asset paths: works both at https://<user>.github.io/vit-space/ and at the vit.space root
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  server: { port: 5199, host: true },
});
