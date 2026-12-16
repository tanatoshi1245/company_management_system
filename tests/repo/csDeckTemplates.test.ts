import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CS_DECK_TEMPLATES } from '../../src/shared/csDeck/schema';
import { TEMPLATE_NAME } from '../../src/shared/csDeck/presets';

/** 月次レポートのテンプレートの置き方（src/app/features/csDeck/slides/README.md）: 1 枚 = 1 フォルダ */
describe('月次レポートのテンプレートのフォルダ', () => {
  it('テンプレートは 1 枚 = 1 フォルダ: Slide.tsx・text.ts（日本語 / 英語）・README.md（入る型つき）がある', () => {
    const CHAPTER: Record<string, string> = { review: '02_review', plan: '03_plan', guide: '04_guide', renewal: '05_renewal' };
    const root = join(process.cwd(), 'src/app/features/csDeck/slides');
    for (const id of CS_DECK_TEMPLATES) {
      const [chapter, name] = id.includes('.') ? id.split('.') : ['', id];
      const dir = join(root, chapter ? CHAPTER[chapter] : '01_cover', name);
      for (const f of ['Slide.tsx', 'text.ts', 'README.md']) expect(existsSync(join(dir, f)), `${id}: ${f}`).toBe(true);
      const text = readFileSync(join(dir, 'text.ts'), 'utf8');
      expect(text, id).toMatch(/\bja: \{/);
      expect(text, id).toMatch(/\ben: \{/);
      const readme = readFileSync(join(dir, 'README.md'), 'utf8');
      expect(readme, id).toContain(`# \`${id}\` — ${TEMPLATE_NAME[id].ja}`);
      for (const h of ['## 役割', '## 入る型', '## 依存するデータ']) expect(readme, `${id}: ${h}`).toContain(h);
      expect(readme, id).not.toMatch(/税込|CV 率/);
    }
  });
});
