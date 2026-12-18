// 기도 제목 번역 (0022 4단계, 0026) — 서버 전용.
// Cloudflare Workers AI `@cf/meta/m2m100-1.2b`를 REST로 부른다. 무료 할당은 계정당 하루 10,000 뉴런(UTC 0시 초기화).
// 100자 글을 4개 언어로 옮기면 약 25 뉴런 → 하루 200개로 묶으면 약 5,000 뉴런 (같은 계정의 다른 서비스 몫을 남긴다)

export const TOPIC_LANGS = ['ko', 'en', 'es', 'fr', 'pt'] as const;
export type TopicLang = (typeof TOPIC_LANGS)[number];

/** 하루(UTC)에 번역하는 기도 제목 수 상한 */
export const DAILY_TRANSLATE_LIMIT = 200;

const MODEL = '@cf/meta/m2m100-1.2b';
const TIMEOUT_MS = 8000;
// 번역이 원문보다 지나치게 길면 이상한 출력으로 본다 (원문은 100자)
const MAX_OUTPUT = 300;

export function isTranslateConfigured(): boolean {
  return Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_TOKEN);
}

interface RunResponse {
  success?: boolean;
  result?: { translated_text?: unknown };
}

async function translateOne(text: string, source: TopicLang, target: TopicLang): Promise<string | null> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_AI_TOKEN;
  if (!account || !token) return null;

  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, source_lang: source, target_lang: target }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) {
      // 한도 초과(429)·권한 오류 등 — 본문에 토큰이 없으니 상태만 남긴다
      console.warn(`[translate] ${source}->${target} failed: ${res.status}`);
      return null;
    }
    const json = (await res.json()) as RunResponse;
    const out = json.result?.translated_text;
    if (typeof out !== 'string') return null;
    const clean = out.replace(/\s+/g, ' ').trim();
    return clean && clean.length <= MAX_OUTPUT ? clean : null;
  } catch (e) {
    console.warn(`[translate] ${source}->${target} error: ${e instanceof Error ? e.name : 'unknown'}`);
    return null;
  }
}

/** 원문 언어를 뺀 4개 언어로 옮긴다. 실패한 언어는 빠진다 (읽는 사람에게는 원문이 보인다) */
export async function translateTopic(text: string, source: TopicLang): Promise<Partial<Record<TopicLang, string>>> {
  const targets = TOPIC_LANGS.filter((l) => l !== source);
  const results = await Promise.all(targets.map((t) => translateOne(text, source, t)));
  const out: Partial<Record<TopicLang, string>> = {};
  targets.forEach((t, i) => {
    const r = results[i];
    if (r) out[t] = r;
  });
  return out;
}
