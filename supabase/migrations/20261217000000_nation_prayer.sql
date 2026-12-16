-- 나라를 위한 기도 (0022).
-- 기도를 시작할 때 "이 나라를 위해 기도함"을 따로 남긴다. start_prayer는 그대로 둔다.
-- 나라 빛은 최근 24시간에 그 나라를 위해 기도한 사람 수를 단계(1~3)로만 내보낸다.
-- 나라별 숫자·순위는 클라이언트로 보내지 않는다 (0010).

create table public.nation_prayers (
  user_id uuid not null references public.users(id) on delete cascade,
  nation_code text not null check (nation_code ~ '^[A-Z]{2}$'), -- ISO 3166-1 alpha-2
  prayed_on date not null default (now() at time zone 'UTC')::date,
  prayed_at timestamptz not null default now(),
  primary key (user_id, nation_code, prayed_on)
);

create index nation_prayers_prayed_at_idx on public.nation_prayers (prayed_at);

-- 정책 없음: 클라이언트는 직접 읽거나 쓰지 못하고 아래 RPC로만 다룬다 (0014)
alter table public.nation_prayers enable row level security;

-- 이 나라를 위해 기도함. 한 사람이 한 나라에 하루 1행(다시 기도하면 시각만 갱신),
-- 하루에 기도할 수 있는 나라는 20곳까지
create or replace function public.pray_for_nation(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_today date := (now() at time zone 'UTC')::date;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if v_code !~ '^[A-Z]{2}$' then
    raise exception 'invalid nation';
  end if;

  if not exists (
    select 1 from public.nation_prayers
    where user_id = v_uid and nation_code = v_code and prayed_on = v_today
  ) and (
    select count(*) from public.nation_prayers
    where user_id = v_uid and prayed_on = v_today
  ) >= 20 then
    raise exception 'too many nations today';
  end if;

  insert into public.nation_prayers (user_id, nation_code, prayed_on)
  values (v_uid, v_code, v_today)
  on conflict (user_id, nation_code, prayed_on) do update set prayed_at = now();
end;
$$;

-- 지금 빛나는 나라: 최근 24시간에 기도받은 나라와 밝기 단계만
create or replace function public.get_nation_glow()
returns table (nation_code text, level int)
language sql
stable
security definer
set search_path = ''
as $$
  select n.nation_code,
         case when count(distinct n.user_id) >= 20 then 3
              when count(distinct n.user_id) >= 5 then 2
              else 1 end as level
  from public.nation_prayers n
  where n.prayed_at >= now() - interval '24 hours'
  group by n.nation_code;
$$;

revoke execute on function public.pray_for_nation(text) from public, anon;
revoke execute on function public.get_nation_glow() from public, anon;
grant execute on function public.pray_for_nation(text) to authenticated;
grant execute on function public.get_nation_glow() to authenticated;
