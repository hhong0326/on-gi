import type { createClient } from '@/lib/supabase/client';
import { NATION_CENTERS } from '@/lib/nation-centers';

// 나라를 위한 기도 (0022) — 나라 이름·종착지와 DB RPC 래퍼.
// 나라 코드는 ISO 3166-1 alpha-2 (Mapbox Countries 타일의 iso_3166_1과 같다)

type SupabaseClient = ReturnType<typeof createClient>;

export interface Nation {
  code: string;
  lat: number;
  lng: number;
}

/** 빛나는 나라 → 밝기 단계(1~3) */
export type NationGlow = Record<string, number>;

export function nationOf(code: string | null | undefined): Nation | null {
  if (!code) return null;
  const c = NATION_CENTERS[code];
  return c ? { code, lng: c[0], lat: c[1] } : null;
}

// 나라 이름은 브라우저가 가진 언어별 이름을 쓴다 (데이터 파일 없이 5개 언어)
export function nationName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export async function prayForNation(supabase: SupabaseClient, code: string): Promise<void> {
  const { error } = await supabase.rpc('pray_for_nation', { p_code: code });
  if (error) throw error;
}

export async function fetchNationGlow(supabase: SupabaseClient): Promise<NationGlow> {
  const { data, error } = await supabase.rpc('get_nation_glow');
  if (error) throw error;
  const glow: NationGlow = {};
  for (const row of data ?? []) glow[row.nation_code] = row.level;
  return glow;
}

// ─── 나라 기도 제목 (0022 3단계) ───
// 쓴 사람 이름은 받지 않는다. 읽는 사람 언어의 번역이 있으면 body가 번역, original이 원문

export interface NationTopic {
  id: string;
  body: string;
  original: string;
  lang: string;
  translated: boolean;
  isMine: boolean;
  createdAt: string;
}

export const NATION_TOPIC_MAX = 100;
export const NATION_TOPICS_PAGE = 20;

export type NationTopicError = 'prayFirst' | 'oneDay' | 'links' | 'length' | 'generic';

export async function fetchNationTopics(
  supabase: SupabaseClient,
  code: string,
  lang: string,
  before?: string,
): Promise<NationTopic[]> {
  const { data, error } = await supabase.rpc('get_nation_topics', {
    p_code: code,
    p_lang: lang,
    p_before: before,
    p_limit: NATION_TOPICS_PAGE,
  });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    body: r.body,
    original: r.original,
    lang: r.lang,
    translated: r.translated,
    isMine: r.is_mine,
    createdAt: r.created_at,
  }));
}

// 오늘(UTC, 서버의 하루 1개 기준과 같다) 기도 제목을 나눈 나라 — 기기에만 남긴다.
// 이미 나눈 나라는 기도를 마칠 때 입력칸을 다시 보이지 않는다
const POSTED_KEY = 'ongi-nation-topic-posted';

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function readPosted(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(POSTED_KEY) ?? 'null') as { date?: string; codes?: unknown } | null;
    return raw?.date === todayUtc() && Array.isArray(raw.codes) ? raw.codes.filter((c): c is string => typeof c === 'string') : [];
  } catch {
    return [];
  }
}

function markTopicPosted(code: string): void {
  try {
    const codes = readPosted();
    if (!codes.includes(code)) codes.push(code);
    localStorage.setItem(POSTED_KEY, JSON.stringify({ date: todayUtc(), codes }));
  } catch {
    // 기록하지 못해도 서버가 하루 1개를 지킨다
  }
}

export function hasPostedTopicToday(code: string): boolean {
  return readPosted().includes(code);
}

// 올린 글을 서버가 다른 4개 언어로 옮겨 저장한다 (0026). 기다리지 않는다 — 실패하면 읽는 사람에게 원문이 보인다.
// keepalive: 완료 창이 바로 닫혀도 요청은 끝까지 간다
function requestTranslation(result: unknown): void {
  const id = (result as { id?: unknown } | null)?.id;
  if (typeof id !== 'string') return;
  fetch(`/api/nation-topics/${id}/translate`, { method: 'POST', keepalive: true }).catch(() => {});
}

/** 실패하면 사용자에게 보여 줄 이유를 돌려준다 */
export async function addNationTopic(
  supabase: SupabaseClient,
  code: string,
  body: string,
  lang: string,
): Promise<NationTopicError | null> {
  const { data, error } = await supabase.rpc('add_nation_topic', { p_code: code, p_body: body, p_lang: lang });
  if (!error) {
    markTopicPosted(code);
    requestTranslation(data);
    return null;
  }
  const m = error.message;
  if (m.includes('pray first')) return 'prayFirst';
  if (m.includes('one per day')) {
    markTopicPosted(code);
    return 'oneDay';
  }
  if (m.includes('links not allowed')) return 'links';
  if (m.includes('invalid length')) return 'length';
  return 'generic';
}

function unmarkTopicPosted(code: string): void {
  try {
    const codes = readPosted().filter((c) => c !== code);
    localStorage.setItem(POSTED_KEY, JSON.stringify({ date: todayUtc(), codes }));
  } catch {
    // 기록을 못 지우면 입력칸이 안 보일 뿐, 서버는 하루 1개만 지킨다
  }
}

/** 오늘(UTC) 쓴 글을 지우면 그 나라에 다시 나눌 수 있다 (서버의 하루 1개는 남은 글로 센다) */
export async function deleteNationTopic(
  supabase: SupabaseClient,
  topic: { id: string; createdAt: string },
  code: string,
): Promise<void> {
  const { error } = await supabase.rpc('delete_nation_topic', { p_id: topic.id });
  if (error) throw error;
  if (new Date(topic.createdAt).toISOString().slice(0, 10) === todayUtc()) {
    unmarkTopicPosted(code);
  }
}

export async function reportNationTopic(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.rpc('report_nation_topic', { p_id: id });
  if (error) throw error;
}
