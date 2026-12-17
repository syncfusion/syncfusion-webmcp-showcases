import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // One copy of React and of the Syncfusion base library, even when packages bring their own.
  resolve: { dedupe: ['react', 'react-dom', '@syncfusion/ej2-base'] },
  // The Syncfusion controls make one large bundle; the warning limit is raised to match.
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 8000 },
});
