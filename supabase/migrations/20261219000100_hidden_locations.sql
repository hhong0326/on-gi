-- 박해 지역 위치 숨김 (0022 5단계, 0028).
-- 숨김 나라 안(국경에서 약 10km 바깥까지)에서 시작한 기도와 세운 교회는 좌표를 저장하지 않는다 (null).
-- 가까운 안전 지역으로 옮기지 않는다. 기도는 "N명 기도 중"과 나라 빛에는 그대로 더해진다.
-- 숨김 나라 목록은 app_config 'hidden_nations'에서 운영자가 관리한다 (docs/app-config.md).
-- 목록을 바꾼 뒤에는 apply_hidden_nations()를 한 번 실행해 이미 저장된 좌표도 지운다.
-- 앞으로 위치를 저장하거나 내보내는 기능을 더할 때도 is_hidden_location을 거친다.

-- ─────────────────────────────────────────────
-- 0. 숨김 나라 목록 (초기값)
--    Open Doors World Watch List 2026 상위 50개국, 순위 순서. 2026-12-19에 공식 사이트 두 곳과 대조했다.
--    해마다 1월 새 목록이 나오면 운영자가 갱신한다 (WWL 2027은 2027-01-13 발표 예정)
-- ─────────────────────────────────────────────
insert into public.app_config (key, value) values
  ('hidden_nations', '{
    "codes": ["KP","SO","YE","SD","ER","SY","NG","PK","LY","IR","AF","IN","SA","MM","ML","BF","CN","IQ","MV","DZ",
              "MR","CF","MA","CU","UZ","NE","TJ","LA","CD","MX","TN","NI","BD","BT","TM","ET","CM","OM","MZ","KG",
              "TR","EG","KM","QA","KZ","NP","CO","TD","JO","BN"],
    "source": "Open Doors World Watch List 2026 상위 50 (2026-12-19 확인)"
  }')
on conflict (key) do nothing;

-- ─────────────────────────────────────────────
-- 1. 판정 함수 (서버 전용)
-- ─────────────────────────────────────────────
create or replace function public.hidden_nation_codes()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select array_agg(upper(c))
     from public.app_config a, jsonb_array_elements_text(a.value -> 'codes') as c
     where a.key = 'hidden_nations'),
    '{}'::text[]
  );
$$;

-- 점과 그 둘레 8점(사방 0.1도 ≈ 10km) 중 하나라도 숨김 나라 안이면 숨긴다.
-- 나라 모양을 단순화한 오차(0.02도)와 0.1도 격자 반올림을 덮고, 국경·해안 가까이는 숨기는 쪽으로 기운다
create or replace function public.is_hidden_location(p_lat float8, p_lng float8)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_lat is not null and p_lng is not null and exists (
    select 1
    from public.nation_shapes s
    cross join (values (0.0, 0.0), (0.1, 0.0), (-0.1, 0.0), (0.0, 0.1), (0.0, -0.1),
                       (0.1, 0.1), (0.1, -0.1), (-0.1, 0.1), (-0.1, -0.1)) as o(dx, dy)
    where s.code = any(public.hidden_nation_codes())
      and point(p_lng + o.dx::float8, p_lat + o.dy::float8) <@ s.bbox
      and point(p_lng + o.dx::float8, p_lat + o.dy::float8) <@ s.shape
  );
$$;

revoke execute on function public.hidden_nation_codes() from public, anon, authenticated;
revoke execute on function public.is_hidden_location(float8, float8) from public, anon, authenticated;

-- ─────────────────────────────────────────────
-- 2. 좌표를 비울 수 있게
--    prayers: 피드(get_prayer_feed)는 좌표 없는 기도도 내보낸다 → 화면은 세기만 하고 그리지 않는다.
--    이웃 교회 온기·이웃 교회 빛은 좌표가 없으면 이미 건너뛴다 (recompute_prayer_warmth, get_prayer_neighbors).
--    churches.lat/lng는 처음부터 null을 허용하고, get_church_map 등은 null을 이미 거른다
-- ─────────────────────────────────────────────
alter table public.prayers alter column lat drop not null;
alter table public.prayers alter column lng drop not null;

-- ─────────────────────────────────────────────
-- 3. start_prayer: 숨김 지역이면 좌표 없이 저장, 응답의 lat/lng도 null
--    (20261113090000_prayer_rpc.sql과 같고 좌표 부분만 다르다)
-- ─────────────────────────────────────────────
create or replace function public.start_prayer(
  p_lat float8,
  p_lng float8,
  p_timezone text default 'UTC'
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_day_start timestamptz;
  v_row public.prayers%rowtype;
  v_lat float8;
  v_lng float8;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'invalid location';
  end if;

  if public.is_hidden_location(p_lat, p_lng) then
    v_lat := null;
    v_lng := null;
  else
    v_lat := round(p_lat::numeric, 1)::float8;
    v_lng := round(p_lng::numeric, 1)::float8;
  end if;

  begin
    v_day_start := date_trunc('day', now() at time zone p_timezone) at time zone p_timezone;
  exception when others then
    v_day_start := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  end;

  -- 같은 사용자의 동시 시작을 직렬화 (하루 1행 보장)
  perform 1 from public.users where id = v_uid for update;

  select * into v_row
  from public.prayers
  where user_id = v_uid and prayed_at >= v_day_start
  order by prayed_at desc
  limit 1;

  if found then
    -- 오늘 이미 마친 기도가 있으면 그 시간을 prior로 옮기고 다시 시작.
    -- 마치지 못한(방치된) 기도는 prior를 그대로 둔다 (이전 누적 보존)
    update public.prayers
    set lat = v_lat,
        lng = v_lng,
        prayed_at = now(),
        prior_seconds = coalesce(v_row.duration_seconds, v_row.prior_seconds),
        duration_seconds = null
    where id = v_row.id
    returning * into v_row;
  else
    insert into public.prayers (user_id, lat, lng)
    values (v_uid, v_lat, v_lng)
    returning * into v_row;
  end if;

  return json_build_object(
    'id', v_row.id,
    'lat', v_row.lat,
    'lng', v_row.lng,
    'prayed_at', v_row.prayed_at
  );
end;
$$;

-- ─────────────────────────────────────────────
-- 4. create_church: 숨김 지역이면 좌표 없이 만든다 (지구본·이웃 교회에 나오지 않음, 초대 링크로는 들어올 수 있음)
--    (20261119050000_church_map.sql과 같고 좌표 부분만 다르다)
-- ─────────────────────────────────────────────
create or replace function public.create_church(
  p_name text,
  p_lat float8,
  p_lng float8,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_hidden boolean;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'invalid location';
  end if;
  if v_description is not null and char_length(v_description) > 20 then
    raise exception 'description too long';
  end if;
  if (select count(*) from public.churches
      where created_by = v_uid and created_at > now() - interval '1 day') >= 3 then
    raise exception 'daily church limit reached';
  end if;

  v_hidden := public.is_hidden_location(p_lat, p_lng);

  insert into public.churches (name, description, lat, lng, created_by)
  values (
    btrim(p_name), v_description,
    case when v_hidden then null else p_lat end,
    case when v_hidden then null else p_lng end,
    v_uid
  )
  returning id into v_id;

  perform public.set_my_church(v_id);
  return v_id;
end;
$$;

-- ─────────────────────────────────────────────
-- 5. 이미 저장된 좌표 지우기 — 목록을 바꾼 뒤 운영자가 SQL로 실행한다 (클라이언트 불가)
--    돌려주는 값: 지운 기도 수, 지운 교회 수
-- ─────────────────────────────────────────────
create or replace function public.apply_hidden_nations()
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prayers int;
  v_churches int;
begin
  update public.prayers set lat = null, lng = null
  where lat is not null and public.is_hidden_location(lat, lng);
  get diagnostics v_prayers = row_count;

  update public.churches set lat = null, lng = null
  where lat is not null and public.is_hidden_location(lat, lng);
  get diagnostics v_churches = row_count;

  return json_build_object('prayers', v_prayers, 'churches', v_churches);
end;
$$;

revoke execute on function public.apply_hidden_nations() from public, anon, authenticated;

-- 지금 있는 좌표에도 한 번 적용
select public.apply_hidden_nations();
