// 회사·고객사 정보 노출 방지 검사 (빌드 전에 실행)
// 금지어 목록은 공개 저장소에 두지 않는다.
//   - GitHub Actions: 저장소 Secret `BLOCKED_WORDS` (한 줄에 하나 또는 쉼표 구분)
//   - 로컬: `.private-words.txt` (gitignore 됨)
// 공백·하이픈·대소문자 차이는 무시하고 찾는다. 하나라도 걸리면 빌드 실패.
//   - `#`으로 시작하는 줄은 주석
//   - `ip:10.10.0.0/16`처럼 쓰면 그 대역 안의 IPv4 주소 모양만 찾는다 (숫자 오탐 방지)
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const raw = process.env.BLOCKED_WORDS ?? (existsSync('.private-words.txt') ? readFileSync('.private-words.txt', 'utf8') : '');
const norm = (s) => s.toLowerCase().replace(/[\s\-_.]/g, '');
const entries = raw
  .split('\n')
  .filter((line) => !line.trim().startsWith('#'))
  .flatMap((line) => line.split(','))
  .map((w) => w.trim())
  .filter(Boolean);
const toInt = (ip) => ip.split('.').reduce((a, o) => a * 256 + Number(o), 0);
const cidrs = entries.filter((w) => w.toLowerCase().startsWith('ip:')).map((w) => {
  const [base, bits = '32'] = w.slice(3).trim().split('/');
  const size = 2 ** (32 - Number(bits));
  const start = Math.floor(toInt(base) / size) * size;
  return [start, start + size];
});
const words = entries.filter((w) => !w.toLowerCase().startsWith('ip:'));
const IPV4 = /(?<![\d.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\d])/g;
const inBlockedRange = (line) => {
  for (const m of line.matchAll(IPV4)) {
    if (m.slice(1).some((o) => Number(o) > 255)) continue;
    const n = toInt(m.slice(1).join('.'));
    if (cidrs.some(([a, b]) => n >= a && n < b)) return true;
  }
  return false;
};

if (entries.length === 0) {
  if (process.env.CI) {
    console.error('✖ BLOCKED_WORDS 비어 있음: 저장소 Secret을 설정하기 전에는 배포하지 않습니다.');
    process.exit(1);
  }
  console.warn('⚠ 금지어 목록 없음 (.private-words.txt) — 검사를 건너뜁니다.');
  process.exit(0);
}

const TEXT = new Set(['.md', '.mdx', '.astro', '.ts', '.js', '.mjs', '.json', '.html', '.css', '.svg', '.txt', '.xml', '.yml']);
function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (TEXT.has(extname(p))) yield p;
  }
}

const hits = [];
for (const dir of ['src', 'public']) {
  for (const f of files(dir)) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      const l = norm(line);
      if (words.some((w) => l.includes(norm(w))) || inBlockedRange(line)) hits.push(`${f}:${i + 1}`);
    });
  }
}

if (hits.length) {
  // 어떤 단어인지는 로그(공개)에 남기지 않는다
  console.error(`✖ 금지어가 들어간 곳 ${hits.length}군데:\n  ${hits.join('\n  ')}`);
  process.exit(1);
}
console.log(`✔ 금지어 ${words.length}개, IP 대역 ${cidrs.length}개 검사 통과`);
