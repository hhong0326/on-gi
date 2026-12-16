# 0023. 나라 경계는 Mapbox Countries, 이름은 브라우저 언어

- 상태: 채택 (0022의 "국경은 Natural Earth" 부분을 대체)
- 날짜: 2026-12-17

## 배경
0022에서는 Natural Earth 국경 파일을 앱에 넣기로 했다. 만들어 보니 Mapbox가 같은 일을 하는 무료 타일을 이미 준다.

## 결정
- 나라 모양·누르기 판정은 Mapbox Countries v1(`mapbox.country-boundaries-v1`). 지도 로드에 포함되어 추가 비용이 없고, 앱에 국경 파일을 넣지 않는다
- 분쟁 지역은 `worldview` 필터 `US` 기준 한 가지 경계만 그리고, `disputed` 폴리곤은 고를 수 없다
- 빛의 종착지(나라 가운데 한 점)는 Natural Earth 1:50m의 LABEL_X/Y(공개 도메인)를 `src/lib/nation-centers.ts`에 둔다. 남극은 뺀다
- 나라 이름은 `Intl.DisplayNames`로 사용자 언어에 맞춘다 (번역 파일 없음)
- 나라 코드는 ISO 3166-1 alpha-2

## 이유
- 앱 용량이 늘지 않고(국경 파일 수백 KB 대신 대표점 5KB), 고해상도 경계를 쓴다
- worldview는 Mapbox가 관리하는 기준이라 운영자가 경계를 하나씩 판단하지 않아도 된다

## 영향 · 후속
- 다른 worldview가 필요하면 `nation-layer.ts`의 `WORLDVIEW` 한 곳만 바꾼다
