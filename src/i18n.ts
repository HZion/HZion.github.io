import { getCollection, type CollectionEntry } from 'astro:content';

export const languages = { ko: '한국어', en: 'English' } as const;
export type Lang = keyof typeof languages;
export type Post = CollectionEntry<'blog'>;

export const categories = {
  csharp: { ko: 'C# / .NET', en: 'C# / .NET' },
  database: { ko: 'Database', en: 'Database' },
  factory: { ko: '공장자동화', en: 'Factory Automation' },
  infra: { ko: 'Infra', en: 'Infra' },
  web: { ko: 'Web', en: 'Web' },
  tools: { ko: 'Tools', en: 'Tools' },
} as const;
export type Category = keyof typeof categories;

export const ui = {
  ko: {
    siteTitle: 'Bitory Dev',
    heroTitle: '비트 단위로\n쌓는 개발 이야기',
    heroText: '공장자동화 현장의 C# 개발자가 겪고, 고치고, 배운 것을 쉽게 풀어 씁니다.',
    latest: '최신 글',
    series: '시리즈',
    seriesCount: (n: number) => `글 ${n}개`,
    all: '전체',
    categories: '카테고리',
    picks: '추천 글',
    tags: '태그',
    profile: 'C#으로 공장 설비와 MES를 만드는 개발자입니다.',
    noPosts: '아직 글이 없어요.',
    inSeries: '이 시리즈의 글',
    readMore: '읽기',
    more: '더 보기',
    home: '홈',
    toc: '목차',
    minRead: (n: number) => `${n}분 읽기`,
    prev: '이전 글',
    next: '다음 글',
    related: '같은 카테고리의 글',
    copy: '복사',
    copied: '복사됨',
  },
  en: {
    siteTitle: 'Bitory Dev',
    heroTitle: 'Dev stories,\nbuilt bit by bit',
    heroText: 'A C# developer in factory automation, writing up what broke, what fixed it, and what I learned.',
    latest: 'Latest',
    series: 'Series',
    seriesCount: (n: number) => `${n} posts`,
    all: 'All',
    categories: 'Categories',
    picks: 'Picks',
    tags: 'Tags',
    profile: 'I build factory equipment software and MES in C#.',
    noPosts: 'No posts yet.',
    inSeries: 'In this series',
    readMore: 'Read',
    more: 'See all',
    home: 'Home',
    toc: 'On this page',
    minRead: (n: number) => `${n} min read`,
    prev: 'Previous',
    next: 'Next',
    related: 'More in this category',
    copy: 'Copy',
    copied: 'Copied',
  },
};

// entry.id = "ko/hello-world" → { lang: "ko", slug: "hello-world" }
export function splitId(entry: Post) {
  const [lang, ...rest] = entry.id.split('/');
  return { lang: lang as Lang, slug: rest.join('/') };
}

export const postUrl = (p: Post) => {
  const { lang, slug } = splitId(p);
  return `/${lang}/blog/${slug}/`;
};

// 시리즈 표시 이름. frontmatter의 series 값(키)은 한/영 같게 두고, 화면에만 언어별 이름을 보여 준다
const seriesNames: Record<string, Partial<Record<Lang, string>>> = {
  '사내 서버망 구축 공부': { en: 'Building an In-House Server Network' },
};
export const seriesLabel = (name: string, lang: Lang) => seriesNames[name]?.[lang] ?? name;

// 공개 조건: draft가 아니고 pubDate가 빌드 시점 이전 (예약 발행)
// pubDate가 날짜만 있으면 UTC 0시 = 한국 시간 오전 9시. 매일 자동 빌드가 그날 글을 올린다.
// 검토용 미리보기는 SHOW_FUTURE=1 로 빌드하면 예약 글도 보인다 (배포에서는 쓰지 않음)
export const isPublished = (e: { data: { draft?: boolean; pubDate: Date } }) =>
  !e.data.draft && (process.env.SHOW_FUTURE === '1' || e.data.pubDate.valueOf() <= Date.now());

export async function getPosts(lang: Lang) {
  const all = await getCollection('blog', isPublished);
  return all
    .filter((e) => splitId(e).lang === lang)
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

export function formatDate(d: Date, lang: Lang) {
  return d.toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

// 시리즈 이름 → 글 목록(오래된 순)
export function groupSeries(posts: Post[]) {
  const map = new Map<string, Post[]>();
  for (const p of posts) {
    if (!p.data.series) continue;
    map.set(p.data.series, [...(map.get(p.data.series) ?? []), p]);
  }
  for (const list of map.values()) list.sort((a, b) => a.data.pubDate.valueOf() - b.data.pubDate.valueOf());
  return map;
}
