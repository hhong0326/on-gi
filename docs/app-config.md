# app_config — 배포 없이 앱 시스템 값 튜닝하기

`public.app_config` 테이블(key + jsonb value)의 값을 바꾸면 **배포 없이** 앱 동작을 조정할 수 있다.
사용자에게는 **다음 앱 로드부터** 반영된다 (실행 중인 세션에는 적용되지 않음).

## 동작 원리

- 코드에 하드코딩된 기본값이 항상 존재하고([src/lib/app-config.ts](../src/lib/app-config.ts)의 `DEFAULTS`), DB 값은 **override**로만 동작한다.
- 앱 초기 로드 시 다른 쿼리와 병렬로 1회 조회한다 (로딩 성능 영향 없음).
- DB 값은 **필드 단위로 검증**된다 — 형식이 잘못된 필드(예: hex가 아닌 색상)는 그 필드만 무시되고 기본값이 쓰인다. 값 실수로 앱이 깨지지 않는다.
- RLS: 모든 클라이언트가 읽기 가능, **쓰기 정책은 의도적으로 없음** — 수정은 Supabase Studio나 psql로만 한다.

## 값 변경 방법

### 클라우드 (프로덕션)

[Supabase Studio](https://supabase.com/dashboard) → 프로젝트 선택 → **SQL Editor**에서 아래 SQL 실행.
(Table Editor에서 `app_config` 테이블의 value 셀을 직접 편집해도 된다.)

### 로컬 (개발)

```bash
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres
```

## 설정 키와 예시

### `residual_colors` — 잔광 색상 팔레트

내(`mine`) / 남(`others`)의 잔광 색. 각각 `bloom`(바깥 블룸), `glow`(안쪽 글로우), `shadow`(코어 그림자) 3색, `#RRGGBB` 형식.

```sql
-- 내 잔광 블룸 색만 변경
update app_config
set value = jsonb_set(value, '{mine,bloom}', '"#FF4422"'), updated_at = now()
where key = 'residual_colors';

-- 내 잔광 팔레트 전체 교체
update app_config
set value = jsonb_set(value, '{mine}',
  '{"bloom": "#E8632F", "glow": "#FFA274", "shadow": "#F0703E"}'), updated_at = now()
where key = 'residual_colors';
```

참고: 잔광 코어의 중심 이미지 그라디언트는 SVG 파일(`public/잔상_중심*.svg`)이라 DB로 바꿀 수 없다.
색감 대부분은 bloom/glow/shadow가 결정하므로 보통은 이 세 값으로 충분하다.

### `decay` — 잔광 감쇠 곡선

`days`: 잔광이 완전히 희미해지기까지의 일수 (양수) / `minIntensity`: 최소 밝기 (0~1, 오래된 잔광도 이 밝기로는 남음).

```sql
update app_config
set value = '{"days": 14, "minIntensity": 0.15}', updated_at = now()
where key = 'decay';
```

### `features` — 기능 플래그

#### `audio` — 기도 음원 재생

기도 시작 시 앰비언트 음원(`public/audio/prayer-ambient-v2.m4a`, 10분 루프) 재생 여부.
`false`면 음원이 재생되지 않고 기도 중 음소거(🔊/🔇) 버튼도 숨겨진다.
플래그는 **앱 로드 시점에 1회 읽으므로**, 켠 뒤 사용자는 다음 접속부터 적용된다.

```sql
-- 음원 켜기
update app_config
set value = jsonb_set(value, '{audio}', 'true'), updated_at = now()
where key = 'features';

-- 음원 끄기 (문제 발생 시 즉시 비활성화 — 배포 불필요)
update app_config
set value = jsonb_set(value, '{audio}', 'false'), updated_at = now()
where key = 'features';
```

음원 파일 교체 시: 새 파일을 `public/audio/prayer-ambient-v3.m4a`처럼 버전을 올려 추가하고
`src/lib/audio.ts`의 `AUDIO_SRC` 상수를 변경해 배포한다 (파일명 버저닝은 immutable 캐시 때문에 필수).

### `church_levels` — 우리 교회 단계별 기준 시간

교회 성도 전체의 누적 기도 시간(초)이 이 값에 도달하면 다음 단계로 올라간다. 8단계: 초막 → 회막 → 가정교회 → 바실리카 → 로마네스크 → 고딕 대성당 → 사그라다 파밀리아 → 빛의 교회.
**다른 키와 달리 DB 함수가 매번 읽으므로 바꾸는 즉시 반영된다** (앱 재접속 불필요). 성장은 단계 계산 결과일 뿐이라 값을 늘리면 표시 단계가 내려갈 수 있다.

```sql
-- 기본값 (초안): LV1 0 / LV2 1h / LV3 5h / LV4 15h / LV5 40h / LV6 100h / LV7 250h / LV8 600h
update app_config
set value = '{"thresholds": [0, 3600, 18000, 54000, 144000, 360000, 900000, 2160000]}', updated_at = now()
where key = 'church_levels';

-- 테스트용: 30초마다 한 단계씩 (확인 후 반드시 위 기본값으로 되돌릴 것)
update app_config
set value = '{"thresholds": [0, 30, 60, 90, 120, 150, 180, 200]}', updated_at = now()
where key = 'church_levels';
```

단계 일러스트는 `public/churches/lv1.svg` ~ `lv8.svg` (viewBox 120×90). 디자이너가 파일만 교체하면 앱 전체에 반영된다.

### `church_sharing` — 이웃 교회 나눔

기도 시간이 저장될 때, 내 교회와 별개로 그 시간의 `ratio`만큼을 기도 위치 반경 `radiusKm` 안의 가까운 교회 최대 `maxChurches`곳에 "온기"로 나눠 더한다 (단계가 낮은 교회에 더 많이).
내 교회 몫은 줄지 않는다. **즉시 반영**되며, 이미 저장된 기도에는 그 기도가 다시 저장될 때 새 값이 적용된다.

```sql
update app_config
set value = '{"ratio": 0.1, "radiusKm": 10, "maxChurches": 5}', updated_at = now()
where key = 'church_sharing';
```

주의: 개인 기도 위치는 0.1도(약 11km) 격자로 흐려져 저장되므로 `radiusKm`를 10보다 작게 하면 이웃 교회가 거의 잡히지 않는다.

### `prayer_limits` — 기도 시간 상한

한 번 기도(시작 → 마치기)에서 인정하는 최대 시간(초). 기본 3시간(10800). 서버 `end_prayer`가 이번 기도 시간을 `min(클라이언트 측정, 서버 경과, maxSessionSeconds)`로 정한다 ([0014](decisions/0014-prayer-writes-via-rpc.md)).
서버에서만 읽는 값이라 클라이언트 `AppConfig`에는 없고 **즉시 반영**된다.

```sql
update app_config
set value = '{"maxSessionSeconds": 10800}', updated_at = now()
where key = 'prayer_limits';
```

## 현재 값 확인

```sql
select key, value, updated_at from app_config;
```

## 새 설정 키 추가 절차

1. [src/lib/app-config.ts](../src/lib/app-config.ts): `AppConfig` 타입 + `DEFAULTS` + `loadAppConfig`의 검증/병합 분기 추가
2. 시드 마이그레이션 생성: `npx supabase migration new <name>` → `insert into app_config ...`
3. 로컬 적용·확인: `npx supabase migration up`
4. 클라우드 적용: `npx supabase db push` (사전에 `npx supabase login` 필요)

### `polling` — 다른 사람 기도 가져오는 간격

`prayingMs`: 기도 중 간격, `idleMs`: 그 외 간격 (밀리초, 2000~300000 밖의 값은 무시). 기본 3000 / 15000.
Supabase 무료 티어의 나가는 데이터(월 5GB)를 아끼는 값이다 ([docs/free-tier.md](free-tier.md)). 화면이 가려지면 쉬고, 돌아오거나 기도를 시작하면 바로 한 번 받는다.

```sql
-- 사용량이 한도에 가까우면 쉴 때 간격을 늘린다
insert into app_config (key, value) values ('polling', '{"prayingMs": 3000, "idleMs": 30000}')
on conflict (key) do update set value = excluded.value, updated_at = now();
```

### `hidden_nations` — 위치를 숨기는 나라 (박해 지역)

`codes`: ISO 3166-1 alpha-2 코드 목록, `source`: 어떤 목록을 따랐는지 메모 ([0028](decisions/0028-hidden-locations.md)).
이 나라 안(국경·해안에서 약 10km 바깥까지)에서 시작한 기도와 세운 교회는 좌표를 저장하지 않는다. 기도는 "N명 기도 중"과 나라 빛에는 그대로 더해진다.
서버 전용 값이라 클라이언트 코드에는 쓰이지 않는다. 초기값은 Open Doors World Watch List 2026 상위 50개국이다. 해마다 1월 새 목록이 나오면 확인한다 (WWL 2027은 2027-01-13 발표 예정).

```sql
-- 목록을 바꾼 뒤에는 이미 저장된 좌표도 지운다 (지운 기도·교회 수를 돌려준다)
update app_config
set value = jsonb_set(value, '{codes}', value->'codes' || '["XX"]'::jsonb), updated_at = now()
where key = 'hidden_nations';
select public.apply_hidden_nations();
```

목록에서 빼도 이미 지운 좌표는 돌아오지 않는다 (다음 기도부터 다시 찍힌다).
