import type mapboxgl from 'mapbox-gl';

import { NATION_CENTERS } from '@/lib/nation-centers';
import type { NationGlow } from '@/lib/nation';

// 나라를 위한 기도 (0022) — 기도받는 나라가 온 땅 위에서 천천히 켜졌다 꺼진다.
// 나라 모양은 Mapbox Countries v1(무료 타일, 지도 로드에 포함). 나라 전체가 고르게 숨 쉰다 (가운데 점·번짐 없음).
// 국경 분쟁 지역은 worldview 필터로 한 가지 경계만 그린다 (0023).

const COUNTRIES_SOURCE = 'ongi-nations';
const HIT_LAYER = 'ongi-nation-hit';
const FILL_LAYER = 'ongi-nation-glow';
const SELECTED_LAYER = 'ongi-nation-selected';
const WORLDVIEW = 'US';
const BREATH_MS = 4800; // 한 번 켜졌다 꺼지는 시간
const FRAME_MS = 50; // 숨쉬기 갱신 간격 (매 프레임 그리지 않는다)

// 교회·빛줄기보다 아래에 깐다
const BELOW = ['ongi-neighbor-route-base', 'ongi-church-route-base', 'ongi-church-clusters', 'ongi-church-icons'];
const CHURCH_LAYERS = ['ongi-church-icons', 'ongi-church-mine-icon', 'ongi-church-clusters'];

const COUNTRY_FILTER: mapboxgl.FilterSpecification = [
  'all',
  ['==', ['get', 'disputed'], 'false'],
  ['any', ['==', 'all', ['get', 'worldview']], ['in', WORLDVIEW, ['get', 'worldview']]],
];

// 단계별 나라 바탕 밝기 (숨쉬기 최대치)
const FILL_OPACITY = [0, 0.22, 0.3, 0.4];

export interface NationLayer {
  /** style.load 뒤에 레이어를 (다시) 만든다 */
  setup: () => void;
  setGlow: (glow: NationGlow) => void;
  /** 고른 나라(카드가 열렸거나 기도 대상) — 국경선을 밝힌다 */
  setSelected: (code: string | null) => void;
  destroy: () => void;
}

function fillOpacity(glow: NationGlow, k: number): mapboxgl.ExpressionSpecification | number {
  const entries = Object.entries(glow).filter(([code]) => NATION_CENTERS[code]);
  if (entries.length === 0) return 0;
  const match: unknown[] = ['match', ['get', 'iso_3166_1']];
  for (const [code, level] of entries) match.push(code, FILL_OPACITY[Math.min(Math.max(level, 1), 3)] * k);
  match.push(0);
  return match as mapboxgl.ExpressionSpecification;
}

export function createNationLayer(map: mapboxgl.Map): NationLayer {
  let glow: NationGlow = {};
  let selected: string | null = null;
  let frame: number | null = null;
  let lastFrame = 0;
  const reducedMotion = typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ready = () => !!map.getLayer(FILL_LAYER);

  const paint = (k: number) => {
    if (!ready()) return;
    map.setPaintProperty(FILL_LAYER, 'fill-opacity', fillOpacity(glow, k));
  };

  const stopAnim = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };

  const startAnim = () => {
    stopAnim();
    if (Object.keys(glow).length === 0) return;
    if (reducedMotion) { paint(0.8); return; }
    const t0 = performance.now();
    const tick = (now: number) => {
      if (!ready()) { frame = null; return; }
      if (now - lastFrame >= FRAME_MS) {
        lastFrame = now;
        // 0.4 ↔ 1 사이를 부드럽게 오간다
        const k = 0.7 - 0.3 * Math.cos(((now - t0) / BREATH_MS) * Math.PI * 2);
        paint(k);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };

  const setup = () => {
    if (!map.getSource(COUNTRIES_SOURCE)) {
      map.addSource(COUNTRIES_SOURCE, { type: 'vector', url: 'mapbox://mapbox.country-boundaries-v1' });
    }
    const before = BELOW.find((id) => map.getLayer(id));
    if (!map.getLayer(HIT_LAYER)) {
      // 누르기 판정용 — 보이지 않는다
      map.addLayer({
        id: HIT_LAYER,
        type: 'fill',
        source: COUNTRIES_SOURCE,
        'source-layer': 'country_boundaries',
        filter: COUNTRY_FILTER,
        paint: { 'fill-color': '#000000', 'fill-opacity': 0 },
      }, before);
    }
    if (!map.getLayer(FILL_LAYER)) {
      map.addLayer({
        id: FILL_LAYER,
        type: 'fill',
        source: COUNTRIES_SOURCE,
        'source-layer': 'country_boundaries',
        filter: COUNTRY_FILTER,
        paint: { 'fill-color': '#E8B85C', 'fill-opacity': fillOpacity(glow, 0.7) },
      }, before);
    }
    if (!map.getLayer(SELECTED_LAYER)) {
      map.addLayer({
        id: SELECTED_LAYER,
        type: 'line',
        source: COUNTRIES_SOURCE,
        'source-layer': 'country_boundaries',
        filter: ['all', COUNTRY_FILTER, ['==', ['get', 'iso_3166_1'], selected ?? '']],
        paint: { 'line-color': 'rgba(245, 217, 138, 0.7)', 'line-width': 1.2, 'line-blur': 0.5 },
      }, before);
    }
    startAnim();
  };

  const setGlow = (next: NationGlow) => {
    glow = next;
    if (ready()) startAnim();
  };

  const setSelected = (code: string | null) => {
    selected = code;
    if (map.getLayer(SELECTED_LAYER)) {
      map.setFilter(SELECTED_LAYER, ['all', COUNTRY_FILTER, ['==', ['get', 'iso_3166_1'], selected ?? '']]);
    }
  };

  return { setup, setGlow, setSelected, destroy: stopAnim };
}

/** 땅을 누르면 그 나라 코드, 바다를 누르면 null.
 *  교회 아이콘·기도 불빛(DOM 마커, 자체 click에서 전파를 막는다)을 누르면 부르지 않는다. 해제 함수를 돌려준다 */
export function bindNationClick(
  map: mapboxgl.Map,
  onClick: (code: string | null) => void,
): () => void {
  const handler = (e: mapboxgl.MapMouseEvent) => {
    if (!map.getLayer(HIT_LAYER)) return;
    const churchLayers = CHURCH_LAYERS.filter((id) => map.getLayer(id));
    if (churchLayers.length > 0 && map.queryRenderedFeatures(e.point, { layers: churchLayers }).length > 0) return;
    const hit = map.queryRenderedFeatures(e.point, { layers: [HIT_LAYER] })[0];
    const code = hit?.properties?.iso_3166_1;
    onClick(typeof code === 'string' && NATION_CENTERS[code] ? code : null);
  };
  map.on('click', handler);
  return () => { map.off('click', handler); };
}
