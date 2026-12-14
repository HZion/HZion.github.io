import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// src/content/blog/{ko|en}/<slug>.md
// 같은 <slug> 파일이 ko/en 양쪽에 있으면 서로의 번역본으로 연결됩니다.
const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    // 카테고리 목록은 src/i18n.ts 의 categories 참고
    category: z.enum(['csharp', 'database', 'factory', 'infra', 'web', 'tools']),
    tags: z.array(z.string()).default([]),
    series: z.string().optional(), // 같은 이름끼리 시리즈로 묶임
    featured: z.boolean().default(false), // 홈 상단 배너
    pick: z.boolean().default(false), // 사이드바 추천 글
    draft: z.boolean().default(false),
  }),
});

export const collections = { blog };
