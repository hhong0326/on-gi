import { NextResponse } from 'next/server';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { detectTopicLang } from '@/lib/detect-lang';
import { DAILY_TRANSLATE_LIMIT, TOPIC_LANGS, isTranslateConfigured, translateTopic, type TopicLang } from '@/lib/translate';

// 기도 제목을 올린 사람이 바로 부른다 (0026). 글 id만 받고 글 내용은 DB에서 읽는다
// → 아무 글이나 번역시키는 통로가 되지 않는다. 한 글은 한 번만 번역한다

interface TopicRow {
  user_id: string;
  body: string;
  lang: string;
  translations: Record<string, unknown> | null;
  hidden: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isTopicLang(v: string): v is TopicLang {
  return (TOPIC_LANGS as readonly string[]).includes(v);
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ status: 'invalid' }, { status: 400 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ status: 'unauthorized' }, { status: 401 });

  const admin = createAdminClient();
  if (!admin || !isTranslateConfigured()) {
    return NextResponse.json({ status: 'disabled' }, { status: 503 });
  }

  const { data, error } = await admin
    .from('nation_prayer_topics')
    .select('user_id, body, lang, translations, hidden')
    .eq('id', id)
    .maybeSingle();
  if (error) return NextResponse.json({ status: 'error' }, { status: 500 });
  const topic = data as TopicRow | null;
  if (!topic || topic.user_id !== user.id) return NextResponse.json({ status: 'not_found' }, { status: 404 });
  if (topic.hidden || !isTopicLang(topic.lang)) return NextResponse.json({ status: 'skipped' });
  if (topic.translations && Object.keys(topic.translations).length > 0) {
    return NextResponse.json({ status: 'done' });
  }

  // 글의 실제 언어를 가린다 (0027) — 한국어 앱에서 영어로 쓴 글 등. 앱 언어가 기본값
  const detected = detectTopicLang(topic.body, topic.lang);

  // 먼저 "시도함" 표시를 건다 — 같은 글로 여러 번 불러도 번역은 한 번만 (실패해도 다시 시도하지 않음).
  // "_" 키는 언어가 아니라 목록 RPC(get_nation_topics)가 무시한다. 번역을 저장한 뒤에도 남겨 둔다.
  // 언어가 다르게 판별되면 함께 고친다 → 읽는 사람이 원문 언어로 쓰면 원문, 아니면 번역을 본다
  const { data: claimed, error: claimError } = await admin
    .from('nation_prayer_topics')
    .update(detected && detected !== topic.lang ? { translations: { _: 1 }, lang: detected } : { translations: { _: 1 } })
    .eq('id', id)
    .is('translations->>_', null)
    .select('id');
  if (claimError) {
    console.warn('[translate] claim failed');
    return NextResponse.json({ status: 'error' }, { status: 500 });
  }
  if (!claimed || claimed.length === 0) return NextResponse.json({ status: 'done' });
  // 앱이 지원하지 않는 글자 체계(한자·키릴 등) → 번역하지 않고 원문만
  if (!detected) return NextResponse.json({ status: 'unsupported' });

  // 하루 상한: 오늘(UTC) 올라온 글 수로 센다. 글마다 번역은 한 번이라 대략 같다
  const today = new Date().toISOString().slice(0, 10);
  const { count } = await admin
    .from('nation_prayer_topics')
    .select('id', { count: 'exact', head: true })
    .eq('created_on', today);
  if ((count ?? 0) > DAILY_TRANSLATE_LIMIT) return NextResponse.json({ status: 'limit' });

  const translations = await translateTopic(topic.body, detected);
  const langs = Object.keys(translations);
  if (langs.length === 0) return NextResponse.json({ status: 'failed' });

  const { error: saveError } = await admin
    .from('nation_prayer_topics')
    .update({ translations: { ...translations, _: 1 } })
    .eq('id', id);
  if (saveError) {
    console.warn('[translate] save failed');
    return NextResponse.json({ status: 'error' }, { status: 500 });
  }

  return NextResponse.json({ status: 'done', lang: detected, langs });
}
