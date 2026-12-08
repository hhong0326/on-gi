-- 교회 초대 링크 (0020).
-- 섬기는 교회 화면에서 공유한 링크(/join/{invite_code})로 들어온 사람에게
-- 그 교회의 이름과 "최근 24시간 동안 불을 켠 사람 수"만 보여 준다.
-- 초대 코드를 가진 사람에게만 보이고, 누적 시간·성도 수·다른 교회와의 비교는 내보내지 않는다 (0010).
-- 가입 자체는 기존 set_my_church(id)를 쓴다. 초대코드 입력 화면은 만들지 않는다 (0002).

create or replace function public.get_church_invite(p_code text)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_church public.churches%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into v_church
  from public.churches
  where invite_code = btrim(coalesce(p_code, ''));

  if not found then
    return null;
  end if;

  return json_build_object(
    'id', v_church.id,
    'name', v_church.name,
    'lit_recent', (select count(distinct p.user_id) from public.prayers p
                   where p.church_id = v_church.id
                     and p.prayed_at >= now() - interval '24 hours')
  );
end;
$$;

revoke execute on function public.get_church_invite(text) from public, anon;
grant execute on function public.get_church_invite(text) to authenticated;
