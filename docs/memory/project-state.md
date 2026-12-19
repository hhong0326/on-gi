# 프로젝트 현재 상태

> 세션을 시작할 때 먼저 읽는 요약. 결정의 근거는 [docs/decisions/](../decisions/)에 있다.
> 작업을 마치면 이 파일을 갱신한다 (마지막 갱신: 2026-12-09).

## 한 줄 요약

실시간 글로벌 기도를 3D 지구본 위 따뜻한 빛으로 보여주는 기독교 기도 PWA. 베타(2026-06) 이후 다국어, 톤온톤 디자인, 우리 교회 세우기 MVP까지 운영 중.

## 지금 있는 기능

- **익명 온보딩**: Supabase 익명 인증 + 닉네임. 빈칸 타이핑 데모로 입력 안내. 뒤에 실제 지구본·불빛을 흐리게 깔고 "지금 N명 기도 중" 한 줄 ([0002](../decisions/0002-remove-invite-code-input.md), [0008](../decisions/0008-onboarding-typing-demo.md), [0019](../decisions/0019-onboarding-preview-prayer-location.md))
- **지구본**: Mapbox GL globe, 첫 터치까지 자동 회전, 회전 재개 버튼(줌 2 이하), 웜 톤 ([0001](../decisions/0001-map-engine-mapbox.md), [0007](../decisions/0007-globe-warm-tone.md))
- **기도**: 시작 시 내 위치로 flyTo(줌 8), 폴링(`get_prayer_feed`, 기도 중 3초·그 외 15초, `app_config` `polling`으로 조정, 화면 가려지면 쉼)으로 다른 사람 기도 표시, 백그라운드에서도 시간 유지, 잔광(7일 감쇠), 마커 탭 툴팁. 시작·마치기는 `start_prayer`/`end_prayer` RPC, 시간 상한은 서버 ([0014](../decisions/0014-prayer-writes-via-rpc.md)). 마치기 없이 닫아도 마지막으로 살아 있던 시각까지 저장 ([0018](../decisions/0018-save-prayer-on-exit.md)). 기도 위치는 첫 기도 때 안내 후 현재 위치 또는 지도에서 직접 고르기, 설정에서 변경 ([0019](../decisions/0019-onboarding-preview-prayer-location.md))
- **기도 음원**: 10분 루프, `features.audio` 플래그로 켜고 끔
- **기도 기록**: 기간별 통계와 목록
- **설정**: 우리 교회 카드, 닉네임, 초대 링크 복사, 언어
- **우리 교회 세우기 MVP**: 검색(거리순) · 지도 핀으로 세우기(근처 같은 이름 경고) · 내 교회(8단계, 진행바, 이번 주 함께 기도, 받은 온기) · 이웃 교회 온기 나눔 · 교회 없는 사용자 안내 ([0009](../decisions/0009-church-builder.md)~[0011](../decisions/0011-church-nudge.md))
- **지구본 교회 아이콘**: 모든 교회를 같은 선화 아이콘으로(내 교회만 밝게). 모양은 시안 G "불 켜진 창"(원판 + 교회 선화 + 금빛 아치 창), 탭하면 이름·한 줄 소개(세울 때 20자 이내 선택 입력) ([0015](../decisions/0015-church-icons-on-globe.md)). 축소하면 가까운 교회는 아이콘 하나 + 숫자로 묶이고(Mapbox cluster, 반경 40px, 줌 12부터 낱개), 묶음을 누르면 확대된다. 섬기는 교회는 묶음 숫자에 들어가되 아이콘은 늘 따로 맨 위
- **내 교회로 가는 빛**: 기도 중 내 불빛 → 내 교회 대권 곡선 위로 빛이 흐르고, 카메라가 둘을 함께 담는다 ([0016](../decisions/0016-church-route-light.md))
- **지도 글자 언어**: 기본 스타일 글자의 `name_en`을 `name_<언어>`(ko/es/fr/pt)로 바꿔 그린다, 없으면 영어 (`src/components/mapbox/map-language.ts`). 한국어 나라 이름은 Mapbox 데이터 그대로라 공식 이름(중화인민공화국 등)으로 보인다
- **앱으로 설치**: 설정의 "앱으로 설치"와 첫 기도 후 한 번 안내. 안드로이드는 시스템 설치 창, 아이폰은 공유→홈 화면에 추가 안내, 카카오톡 등 앱 안 브라우저는 바깥 브라우저로 열기 ([0025](../decisions/0025-install-guide.md))
- **나라를 위한 기도**: 땅을 누르면 나라 카드 → "이 땅을 위해 기도하기". 기도 중 내 불빛에서 그 나라 가운데로 빛이 흐르고(한 줄기 시간은 거리에 따라 약 4~8.5초)(교회·이웃 교회 빛은 끔), 최근 24시간 기도받은 나라는 영역 전체가 천천히 켜졌다 꺼진다(밝기 1~3단계, 숫자는 내보내지 않음). 처음 한 번 "나라를 누르면 그 땅을 위해 기도할 수 있어요" 안내(기기 로컬 기록 `ongi-nation-hint-seen`). 나라 기도 중에는 교회 안내를 띄우지 않음. 가운데 점·번짐 빛은 없음([0024](../decisions/0024-nation-glow-no-center-point.md)). 카드의 "기도 제목 보기"나 기도 중 "기도 제목 나누기" 버튼(입력창에 바로 포커스)으로 열린 기도 제목 목록. 나라 기도를 마칠 때 완료 창에서 바로 쓸 수 있음("나누고 아멘", 이때는 자동 닫힘 없음. 오늘(UTC) 그 나라에 이미 나눴으면 입력칸 없음 — 기기 기록 `ongi-nation-topic-posted`): 쓴 사람 이름 없이 최신순, 원문/번역 보기(글을 올리면 서버 `POST /api/nation-topics/{id}/translate`가 Cloudflare Workers AI로 4개 언어 번역을 한 번 저장, 쓴 사람만 요청, 하루 200개 상한, 실패하면 원문 — [0026](../decisions/0026-topic-translation-server.md). 글의 실제 언어는 서버가 글자·낱말로 가려 `lang`을 고친다 — [0027](../decisions/0027-topic-language-detection.md)), 신고(3번이면 숨김), 내 글 지우기. 글은 그 나라를 위해 기도하는 동안 100자, 링크 금지, 한 나라에 하루 1개. RPC `pray_for_nation`·`get_nation_glow`·`get_nation_topics`·`add_nation_topic`·`delete_nation_topic`·`report_nation_topic`, 테이블 `nation_prayers`·`nation_prayer_topics`·`nation_prayer_reports`(모두 직접 접근 불가) ([0022](../decisions/0022-nation-prayer.md), [0023](../decisions/0023-nation-boundaries-mapbox.md))
- **박해 지역 위치 숨김**: `app_config.hidden_nations`(Open Doors WWL 2026 상위 50) 안(국경·해안 약 10km 바깥까지)에서 시작한 기도와 세운 교회는 DB가 좌표를 null로 저장(`is_hidden_location`, 나라 모양 `nation_shapes` — Natural Earth). 기도는 "N명 기도 중"·나라 빛에는 더해지고 지구본에는 안 그림. 기도 중 "이 지역에서는 불빛을 지도에 표시하지 않아요" 한 줄. 목록을 바꾸면 `select apply_hidden_nations()` ([0028](../decisions/0028-hidden-locations.md), [app-config](../app-config.md))
- **이웃 교회로 가는 빛**: 기도 중 온기를 나눌 이웃 교회(최대 5곳, 10km)로 희미한 빛. 목록은 온기 트리거와 같은 규칙의 RPC `get_prayer_neighbors` ([0017](../decisions/0017-neighbor-church-lights.md))
- **교회 초대 링크**: `/join/{invite_code}` → 첫 화면에 초대한 교회와 최근 24시간 불 켠 사람 수, 이름을 적으면 그 교회로 등록. 기존 사용자는 섬길지 물음. 교회 없는 사람은 교회 등록을 권함 ([0020](../decisions/0020-church-invite-link.md))
- **다시 오게 하는 장치**: 완료 화면에 "이번 주 N일째 기도" (0020)
- **다국어**: ko(기본) / en / es / fr / pt ([0003](../decisions/0003-i18n-next-intl.md))
- **예루살렘 이스터에그**: 전구 마커 + 창립 이야기 모달
- **PWA**: 홈 화면 설치, 빌드마다 서비스 워커 캐시 버전 자동 갱신 (dev에서는 SW 미등록)
- **SEO**: robots, sitemap, OG 이미지, 봇 감지

## 인프라 · 배포

| 항목 | 내용 |
|---|---|
| 호스팅 | Vercel — `main` 푸시 시 자동 배포 (on-gi-five.vercel.app) |
| DB/인증 | Supabase 프로젝트 "Ongi" (도쿄 리전) |
| 지도 | Mapbox (`NEXT_PUBLIC_MAPBOX_TOKEN`) |
| CLI | `npx -y supabase@2.122.0` 고정 ([0012](../decisions/0012-pin-supabase-cli.md)) |
| 운영 튜닝 | `app_config` 테이블 ([docs/app-config.md](../app-config.md)) |
| 비용 | 모든 기능을 무료 티어 안에서 — 한도·가드레일 [docs/free-tier.md](../free-tier.md) ([0021](../decisions/0021-free-tier-only.md)) |

**보안 잠금 완료 (0014)**: 2026-11-22 `prayer_lockdown` 운영 적용 (`supabase/migrations/20261122000000_prayer_lockdown.sql`). 운영 로그에서 옛 폴링이 이틀간 0건인 것을 확인한 뒤 적용. `prayers`는 본인 행 읽기만, `churches`는 직접 접근 불가, `users`는 닉네임만 직접 수정. 이후 기도·교회 데이터는 RPC로만 다룬다.

**배포 순서 (DB 변경이 있을 때)**: 로컬 확인 → 실행 전 확인받기 → `npx -y supabase@2.122.0 db push` → 원격 적용 확인(`migration list --linked`) → `git push origin main` → Vercel 상태 확인.
반대로 하면 배포와 DB 적용 사이에 새 화면이 에러를 낸다.

## 알려진 함정

- 지도 래퍼의 `z-0`을 지우면 마커의 큰 z-index가 모달을 뚫는다
- Mapbox 마커 element에 custom transform 금지 (위치 흔들림)
- `mapbox-gl.css`가 `.mapboxgl-map`에 `position: relative`를 강제한다 → 지도 컨테이너에 `absolute inset-0` 대신 크기를 직접 지정
- `.gitignore`가 `*.png`를 막는다 → 새 PNG는 `!public/...` 허용 줄 필요
- DB 닉네임 기본값 `'기도자'`는 데이터 상수 (번역 비교 금지)
- 사용자에게 보이는 문구는 "지구본" 대신 "온 땅·이 땅"(en the earth / es la tierra / fr la terre / pt a terra). 코드·문서의 기술 용어 "지구본"은 그대로
- 교회는 "건물이 아니라 그리스도의 몸, 두세 사람이 주의 이름으로 모인 곳(마 18:20)"으로 설명한다 (교회 찾기·세우기 화면)
- 사용자 소속 교회는 "내 교회" 대신 "섬기는 교회"(교회는 그리스도의 것, 마 16:18). 세우는 이유는 "그리스도의 몸을 세우려 하심이라"(엡 4:12)
- 기도 기록은 **사용자당 하루 1행**이고 같은 날 다시 기도하면 그 행에 시간이 누적된다. 규칙과 누적(`prior_seconds`)은 서버 `start_prayer`/`end_prayer`가 지킨다
- `prayers`·`churches`는 클라이언트가 직접 읽거나 쓰지 않는다 (③ 이후 권한 없음). 새 화면이 필요하면 필요한 열만 돌려주는 RPC를 만든다
- 로컬 Supabase가 없을 때 마이그레이션 검증은 PGlite에 Supabase 역할·`auth.uid()`를 흉내 내서 돌렸다 (2026-11-13)
- 개인 기도 위치는 0.1도 격자라 반경 계산은 10km 이상에서만 의미가 있다
- `next start` 프로세스명은 `next-server`라 `pkill -f "next start"`로 안 죽는다 → 포트 기준으로 종료하고, 서빙 중인 청크에 새 코드가 있는지 확인 후 검증
- Playwright는 페이지를 떠난 뒤의 `keepalive` 요청을 잡지 못한다 → 페이지 안에서 `fetch`를 감싸 확인
- 운영 빌드에는 Agentation이 들어가지 않는다 (PolyForm Shield, 빌드 시점 `NODE_ENV`로 제외)
- 기도 완료 모달의 `onClose`는 `useCallback`으로 고정해야 한다 (아니면 리렌더마다 자동 닫힘 타이머가 재시작)

## 백로그

**우리 교회 2차 이후**
- [x] 지구본 교회 아이콘 (0015)
- [x] 기도 중 내 교회 항로선(대권 곡선) (0016)
- [x] 이웃 교회로 가는 약한 빛 (0017)
- [ ] 교회 한 줄 소개 수정 (지금은 세울 때만 입력, 기존 교회는 소개 없음)
- [ ] 교회가 많아지면 지도 교회 목록 범위 조회·클러스터링 (`get_church_map` 상한 5000)
- [ ] 단계 상승 연출
- [x] 교회 초대 링크로 바로 가입 (0020)
- [ ] 이름 신고·숨김, 중복 교회 병합
- [ ] 디자이너가 `public/churches/lv1~8.svg` 다듬어 교체 (톤온톤 규약)
- [ ] `church_sharing` 비율·반경 확정, 단계 기준 시간 실제 데이터 보고 조정
- [x] 성경 구절을 저작권이 끝난 번역으로 교체, fr 시편 96:6 바로잡음 — [0029](../decisions/0029-public-domain-bible-translations.md)

**무료 티어 가드레일 (0021)**
- [x] 폴링 간격을 상황에 맞게 — 기도 중 3초, 그 외 15초 (2026-12-17, 0022)
- [ ] (보류) Supabase 일시 정지 방지 예약 작업 — 운영자가 매일 직접 써서 1주일 무활동이 생기지 않음. 운영자가 쓰지 않게 되면 착수
- [ ] 매달 사용량 확인 (Supabase · Vercel · Mapbox)

**기술 부채**
- [ ] `src/hooks/usePrayerStats.ts` 린트 에러 (effect 안 동기 setState)
- [x] 오늘 기도 조회 406 — `start_prayer` RPC로 대체되며 해소
- [x] 기도 시간 서버측 검증 — `end_prayer` 상한 (0014)
- [ ] 계정당 하루 기도 상한, 익명 가입 남용 방지(CAPTCHA)
- [x] GPS 거부 시 서울 좌표로 저장되는 문제 — 지도에서 직접 고르기로 해소 (0019)
- [ ] 마커 60개 제한 → GeoJSON 레이어 전환, 교회 누적값 캐시 (확장성)
- [ ] Supabase CLI 3.x 대응 (`config.toml`의 `[inbucket]` → `[local_smtp]`)
- [ ] `supabase/seed.sql`이 없어진 `invite_codes`를 참조해 로컬 `supabase start`가 실패 — 시드를 고치거나 비운다 (2026-12-19 확인, 그동안은 `SUPABASE_DB_SEED_ENABLED=false`로 시작)
- [ ] Mapbox 콘솔 오류 `Cannot read properties of undefined (reading 'isIndoorEnabled')` — 2026-12-19 운영 흐름 점검 3번 중 1번, 화면 영향 없음. 다시 보이면 원인 추적
- [ ] 운영 Supabase 익명 가입 한도(IP당 시간당) 확인 — 교회 와이파이에서 한꺼번에 가입하면 막힐 수 있음 ([free-tier.md](../free-tier.md))
- [ ] 기도 음원(7.5MB)이 iOS PWA에서 캐시되는지 실기기 확인 — 안 되면 Vercel 전송량 100GB가 가장 먼저 닿음 ([free-tier.md](../free-tier.md))
- [ ] Vercel Hobby는 비상업적 사용만 — 후원·수익이 생기면 플랜 검토
- [ ] WWL 2027(2027-01-13 발표)이 나오면 `hidden_nations` 갱신 후 `apply_hidden_nations()`
- [x] 운영 DB 시험 데이터 정리 — 2026-12-19 닉네임 `검증`(43)·`기도자`(159, 기도 0건) 계정과 그 기도 20건, 나라 기도 제목 9개 삭제

**로스트(2026-12-08) 후속**
- [x] 완료 화면 이번 주 N일째 (0020). [ ] 연속 기록
- [ ] 기도 알림(웹 푸시) — 계획: [specs/2026-12-09-push-notifications-design.md](../superpowers/specs/2026-12-09-push-notifications-design.md)
- [x] 셀 단위 교회 초대 링크 (0020). [ ] 7일 실험: 셀 리더 1명에게 링크, 7일간 이틀 이상 기도한 인원 측정
- [ ] 교회 검색의 `getCurrentPosition()` 서울 대체도 `requestPosition()`으로 정리

**예정**
- [ ] 나라를 위한 기도 · 글로벌 출시 ([0022](../decisions/0022-nation-prayer.md)) — 순서: ~~폴링 간격 조절~~ → ~~나라 빛~~ → ~~기도 제목~~ → ~~번역~~ → ~~박해 지역 위치 숨김~~([0028](../decisions/0028-hidden-locations.md), 2026-12-19 운영 적용) → 출시 점검. 기획 [specs/2026-12-17-nation-prayer-design.md](../superpowers/specs/2026-12-17-nation-prayer-design.md)
- [ ] 네이티브 앱 웹뷰 임베딩 (`src/lib/bridge.ts` 브릿지 교체)
