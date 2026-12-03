import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // "@/" → src: đường dẫn mặc định của component shadcn/ui (UI.md U9)
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Cùng origin khi dev, như rewrite /api của Vercel khi chạy thật (API_GD2 §1.1)
  server: { proxy: { '/api': 'http://localhost:4000' } },
  // Tách chunk thư viện nền để giảm kích thước bundle tải đầu và tận dụng cache trình duyệt
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('recharts') || id.includes('d3-') || id.includes('victory-vendor')) return 'charts-vendor';
          if (id.includes('radix-ui') || id.includes('lucide-react')) return 'ui-vendor';
          if (id.includes('@tanstack') || id.includes('react-hook-form') || id.includes('zod')) return 'data-vendor';
          if (id.includes('react-router') || id.includes('react-dom') || /[\\/]react[\\/]/.test(id)) return 'react-vendor';
          return undefined;
        },
      },
    },
  },
  // e2e/ chạy bằng Playwright (`npm run test:e2e`), không qua Vitest
  test: { environment: 'jsdom', setupFiles: ['./tests/setup.js'], exclude: ['**/node_modules/**', 'e2e/**'] },
});
