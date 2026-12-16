-- 나라를 위한 기도 제목 (0022 3단계).
-- 누구나 읽는 열린 기도 제목. 쓴 사람 이름은 내보내지 않는다 (박해 지역 사용자 보호).
-- 남용 방지: 100자, 링크 금지, 그 나라를 위해 최근 24시간 안에 기도한 사람만,
-- 한 사람이 한 나라에 하루 1개, 신고 3번이면 자동 숨김, 운영자는 hidden을 직접 켠다.
-- 번역(translations)은 글을 올린 뒤 서버 함수가 채운다 (4단계, 서비스 역할).

-- ─────────────────────────────────────────────
-- 0. 쓰지 않는 옛 테이블 정리 (운영 확인: prayer_topics 0행, invite_codes 베타 코드 1행, 참조 없음)
-- ─────────────────────────────────────────────
drop table if exists public.prayer_topics;
drop table if exists public.invite_codes;

-- ─────────────────────────────────────────────
-- 1. 테이블 (정책 없음: 클라이언트 직접 접근 불가, RPC로만)
-- ─────────────────────────────────────────────
create table public.nation_prayer_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  nation_code text not null check (nation_code ~ '^[A-Z]{2}$'),
  body text not null check (char_length(body) between 1 and 100),
  lang text not null check (lang in ('ko', 'en', 'es', 'fr', 'pt')),
  translations jsonb not null default '{}'::jsonb, -- {"en": "...", "es": "..."}
  report_count int not null default 0,
  hidden boolean not null default false,
  created_on date not null default (now() at time zone 'UTC')::date,
  created_at timestamptz not null default now(),
  unique (user_id, nation_code, created_on)
);

create index nation_prayer_topics_list_idx
  on public.nation_prayer_topics (nation_code, created_at desc)
  where not hidden;

alter table public.nation_prayer_topics enable row level security;

create table public.nation_prayer_reports (
  topic_id uuid not null references public.nation_prayer_topics(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (topic_id, user_id)
);

alter table public.nation_prayer_reports enable row level security;

-- ─────────────────────────────────────────────
-- 2. 목록 읽기: 숨기지 않은 글을 최신순으로. 읽는 사람 언어의 번역이 있으면 그것을 준다
-- ─────────────────────────────────────────────
create or replace function public.get_nation_topics(
  p_code text,
  p_lang text default 'en',
  p_before timestamptz default null,
  p_limit int default 20
)
returns table (
  id uuid,
  body text,
  original text,
  lang text,
  translated boolean,
  is_mine boolean,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id,
         coalesce(case when t.lang <> p_lang then t.translations ->> p_lang end, t.body) as body,
         t.body as original,
         t.lang,
         (t.lang <> p_lang and t.translations ? p_lang) as translated,
         (t.user_id = auth.uid()) as is_mine,
         t.created_at
  from public.nation_prayer_topics t
  where auth.uid() is not null
    and t.nation_code = upper(btrim(coalesce(p_code, '')))
    and not t.hidden
    and (p_before is null or t.created_at < p_before)
  order by t.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- ─────────────────────────────────────────────
-- 3. 글 올리기
-- ─────────────────────────────────────────────
create or replace function public.add_nation_topic(p_code text, p_body text, p_lang text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  -- 줄바꿈·연속 공백은 한 칸으로
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_row public.nation_prayer_topics%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if v_code !~ '^[A-Z]{2}$' then
    raise exception 'invalid nation';
  end if;
  if p_lang is null or p_lang not in ('ko', 'en', 'es', 'fr', 'pt') then
    raise exception 'invalid lang';
  end if;
  if char_length(v_body) < 1 or char_length(v_body) > 100 then
    raise exception 'invalid length';
  end if;
  -- 링크 금지: 주소, www, 흔한 도메인 끝, @아이디
  if v_body ~* '(https?://|www\.|[a-z0-9-]+\.(com|net|org|io|kr|me|ly|co|xyz|app|link|info|biz)(\M|/)|@[a-z0-9_]{2,})' then
    raise exception 'links not allowed';
  end if;
  -- 그 나라를 위해 최근 24시간 안에 기도한 사람만
  if not exists (
    select 1 from public.nation_prayers
    where user_id = v_uid and nation_code = v_code and prayed_at >= now() - interval '24 hours'
  ) then
    raise exception 'pray first';
  end if;

  begin
    insert into public.nation_prayer_topics (user_id, nation_code, body, lang)
    values (v_uid, v_code, v_body, p_lang)
    returning * into v_row;
  exception when unique_violation then
    raise exception 'one per day';
  end;

  return json_build_object('id', v_row.id, 'created_at', v_row.created_at);
end;
$$;

-- ─────────────────────────────────────────────
-- 4. 내 글 지우기
-- ─────────────────────────────────────────────
create or replace function public.delete_nation_topic(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  delete from public.nation_prayer_topics where id = p_id and user_id = auth.uid();
end;
$$;

-- ─────────────────────────────────────────────
-- 5. 신고: 한 사람이 한 글에 1번, 3번 쌓이면 숨김. 내 글은 신고하지 않는다
-- ─────────────────────────────────────────────
create or replace function public.report_nation_topic(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_inserted int;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if not exists (select 1 from public.nation_prayer_topics where id = p_id and user_id <> v_uid) then
    return;
  end if;

  insert into public.nation_prayer_reports (topic_id, user_id)
  values (p_id, v_uid)
  on conflict do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted > 0 then
    update public.nation_prayer_topics
    set report_count = report_count + 1,
        hidden = hidden or report_count + 1 >= 3
    where id = p_id;
  end if;
end;
$$;

revoke execute on function public.get_nation_topics(text, text, timestamptz, int) from public, anon;
revoke execute on function public.add_nation_topic(text, text, text) from public, anon;
revoke execute on function public.delete_nation_topic(uuid) from public, anon;
revoke execute on function public.report_nation_topic(uuid) from public, anon;
grant execute on function public.get_nation_topics(text, text, timestamptz, int) to authenticated;
grant execute on function public.add_nation_topic(text, text, text) to authenticated;
grant execute on function public.delete_nation_topic(uuid) to authenticated;
grant execute on function public.report_nation_topic(uuid) to authenticated;
