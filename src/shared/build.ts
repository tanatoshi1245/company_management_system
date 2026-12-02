/**
 * いまデプロイされているのが、どのコミットか（短い ID）。ビルドのときに vite.config.ts が埋め込む
 * （Cloudflare のビルドではそのコミット、手元では HEAD）。テスト（vitest）と、埋め込みの無い実行では 'dev'。
 * 用途: テスト環境の左レールと /api/health（build）に出して、「push した変更が出ているか」を確かめる。
 */
declare const __BUILD_ID__: string | undefined;
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' && /^[0-9a-f]{7,40}$/.test(__BUILD_ID__) ? __BUILD_ID__.slice(0, 7) : 'dev';
