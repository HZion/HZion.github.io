import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// 도메인 연결 전: https://<깃허브아이디>.github.io 로 바꿔주세요.
export default defineConfig({
  site: 'https://hzion.github.io',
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
  },
});
