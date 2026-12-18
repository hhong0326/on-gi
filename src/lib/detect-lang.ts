// 기도 제목의 실제 언어를 가린다 (0027). 앱 언어와 글 언어가 다를 수 있다 — 예: 한국어 앱에서 영어로 쓴 글.
// 새 의존성 없이 글자 체계와 흔한 낱말·악센트로만 본다. 100자 안팎의 짧은 글이라 확신이 없으면 앱 언어를 믿는다.

export type DetectLang = 'ko' | 'en' | 'es' | 'fr' | 'pt';
type Latin = Exclude<DetectLang, 'ko'>;

const LATIN_LANGS: Latin[] = ['en', 'es', 'fr', 'pt'];

// 낱말 하나에 1점. 여러 언어에 같은 낱말이 있으면 모두에 더한다
const WORDS: Record<Latin, string[]> = {
  en: ['the', 'and', 'for', 'to', 'of', 'that', 'is', 'are', 'be', 'may', 'our', 'their', 'his', 'with', 'people', 'god', 'lord', 'pray', 'church', 'all', 'peace', 'who', 'will', 'country', 'nation', 'in', 'from', 'jesus', 'christ', 'please'],
  es: ['el', 'la', 'los', 'las', 'y', 'que', 'por', 'para', 'del', 'en', 'una', 'un', 'su', 'sus', 'dios', 'iglesia', 'señor', 'oremos', 'pueblo', 'con', 'paz', 'todos', 'nuestro', 'nuestra', 'país', 'jesús', 'cristo', 'es', 'se', 'al', 'muy', 'también', 'nuestros'],
  fr: ['le', 'la', 'les', 'et', 'que', 'pour', 'des', 'du', 'une', 'un', 'en', 'sur', 'leur', 'leurs', 'dieu', 'église', 'seigneur', 'prions', 'peuple', 'avec', 'paix', 'tous', 'notre', 'nos', 'pays', 'jésus', 'christ', 'est', 'qui', 'au', 'aux', 'dans'],
  pt: ['o', 'a', 'os', 'as', 'e', 'que', 'por', 'para', 'do', 'da', 'dos', 'das', 'em', 'uma', 'um', 'seu', 'sua', 'deus', 'igreja', 'senhor', 'oremos', 'povo', 'com', 'paz', 'todos', 'nosso', 'nossa', 'país', 'jesus', 'cristo', 'é', 'no', 'na', 'ao', 'pela', 'pelo', 'pelos', 'pelas', 'não', 'também'],
};

// 악센트 글자 하나에 더하는 점수
const MARKS: [RegExp, Partial<Record<Latin, number>>][] = [
  [/[ñ¿¡]/g, { es: 3 }],
  [/[ãõ]/g, { pt: 3 }],
  [/ç/g, { fr: 1, pt: 1.5 }],
  [/[èêàùâîôœë]/g, { fr: 2 }],
  [/é/g, { fr: 1, es: 0.5, pt: 0.5 }],
  [/[áíóú]/g, { es: 1, pt: 1 }],
];

const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힣]/g;
const LATIN_LETTER = /[a-zà-öø-ÿœ]/gi;
const ANY_LETTER = /\p{L}/gu;

function scoreLatin(text: string): Record<Latin, number> {
  const lower = text.toLowerCase();
  const score: Record<Latin, number> = { en: 0, es: 0, fr: 0, pt: 0 };
  const words = lower.match(/[a-zà-öø-ÿœ']+/g) ?? [];
  for (const w of words) {
    for (const l of LATIN_LANGS) if (WORDS[l].includes(w)) score[l] += 1;
  }
  for (const [re, add] of MARKS) {
    const n = lower.match(re)?.length ?? 0;
    if (!n) continue;
    for (const l of LATIN_LANGS) score[l] += (add[l] ?? 0) * n;
  }
  return score;
}

/**
 * 글의 언어. 앱이 지원하지 않는 글자 체계(한자·키릴 등)가 대부분이면 null — 번역하지 않는다
 * @param fallback 글을 쓸 때의 앱 언어
 */
export function detectTopicLang(text: string, fallback: DetectLang): DetectLang | null {
  const letters = text.match(ANY_LETTER)?.length ?? 0;
  if (letters === 0) return fallback;
  const hangul = text.match(HANGUL)?.length ?? 0;
  const latin = text.match(LATIN_LETTER)?.length ?? 0;

  // 한글이 글자의 20% 이상이면 한국어 (영어 낱말이 섞여도)
  if (hangul / letters >= 0.2) return 'ko';
  if (latin / letters < 0.5) return null;

  const score = scoreLatin(text);
  const best = LATIN_LANGS.reduce((a, b) => (score[b] > score[a] ? b : a));

  // 한국어 앱에서 라틴 글자로 썼으면 가장 그럴듯한 언어, 단서가 없으면 영어
  if (fallback === 'ko') return score[best] > 0 ? best : 'en';
  // 라틴 언어 앱이면 다른 언어가 2점 이상 앞설 때만 바꾼다
  return score[best] >= score[fallback] + 2 ? best : fallback;
}
