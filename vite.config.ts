import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';
import { execFileSync } from 'node:child_process';

/** ビルドするコミットの ID（src/shared/build.ts）。Cloudflare のビルドは WORKERS_CI_COMMIT_SHA、手元は git の HEAD。どちらも無ければ 'dev' */
function buildId(): string {
  const fromCi = (process.env.WORKERS_CI_COMMIT_SHA ?? '').trim();
  if (/^[0-9a-f]{7,40}$/.test(fromCi)) return fromCi;
  try {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return /^[0-9a-f]{40}$/.test(head) ? head : 'dev';
  } catch {
    return 'dev';
  }
}

export default defineConfig({
  plugins: [react(), cloudflare()],
  define: { __BUILD_ID__: JSON.stringify(buildId()) },
  build: {
    chunkSizeWarningLimit: 400,
    rollupOptions: {
      output: {
        // React 本体は別チャンクにして、画面側の変更でキャッシュが無駄にならないようにする
        manualChunks: { react: ['react', 'react-dom'] },
      },
    },
  },
});
