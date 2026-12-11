import { getCollection, type CollectionEntry } from 'astro:content';

export const languages = { ko: '한국어', en: 'English' } as const;
export type Lang = keyof typeof languages;

export const ui = {
  ko: { siteTitle: 'Bitory Dev', posts: '글 목록', noPosts: '아직 글이 없어요.' },
  en: { siteTitle: 'Bitory Dev', posts: 'Posts', noPosts: 'No posts yet.' },
} satisfies Record<Lang, Record<string, string>>;

// entry.id = "ko/hello-world" → { lang: "ko", slug: "hello-world" }
export function splitId(entry: CollectionEntry<'blog'>) {
  const [lang, ...rest] = entry.id.split('/');
  return { lang: lang as Lang, slug: rest.join('/') };
}

export async function getPosts(lang: Lang) {
  const all = await getCollection('blog', (e) => !e.data.draft);
  return all
    .filter((e) => splitId(e).lang === lang)
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}
