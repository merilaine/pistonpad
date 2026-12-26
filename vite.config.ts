import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // relative paths: the site works at name.github.io/pistonpad and in any other folder
  base: './',
  plugins: [react()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1400 },
});
