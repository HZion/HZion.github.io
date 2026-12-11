import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import remarkCallout from './src/remark-callout.mjs';

// 사이트 주소 (canonical, sitemap 기준)
export default defineConfig({
  site: 'https://bitorydev.com',
  integrations: [
    sitemap({
      i18n: { defaultLocale: 'ko', locales: { ko: 'ko-KR', en: 'en-US' } },
    }),
  ],
  i18n: {
    defaultLocale: 'ko',
    locales: ['ko', 'en'],
    routing: { prefixDefaultLocale: true },
  },
  markdown: {
    shikiConfig: { theme: 'github-dark' },
    remarkPlugins: [remarkCallout],
  },
});
