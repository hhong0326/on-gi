import type mapboxgl from 'mapbox-gl';

import { NATION_CENTERS } from '@/lib/nation-centers';
import type { NationGlow } from '@/lib/nation';

// 나라를 위한 기도 (0022) — 기도받는 나라가 온 땅 위에서 천천히 켜졌다 꺼진다.
// 나라 모양은 Mapbox Countries v1(무료 타일, 지도 로드에 포함), 가운데 빛은 대표점 heatmap.
// 국경 분쟁 지역은 worldview 필터로 한 가지 경계만 그린다 (0023).

const COUNTRIES_SOURCE = 'ongi-nations';
const CENTERS_SOURCE = 'ongi-nation-centers';
const HIT_LAYER = 'ongi-nation-hit';
const FILL_LAYER = 'ongi-nation-glow';
const HEAT_LAYER = 'ongi-nation-heat';
const SELECTED_LAYER = 'ongi-nation-selected';
const DEST_LAYER = 'ongi-nation-dest';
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
const FILL_OPACITY = [0, 0.14, 0.19, 0.25];

export interface NationLayer {
  /** style.load 뒤에 레이어를 (다시) 만든다 */
  setup: () => void;
  setGlow: (glow: NationGlow) => void;
  /** 고른 나라(카드가 열렸거나 기도 대상) — 국경선을 밝힌다 */
  setSelected: (code: string | null) => void;
  destroy: () => void;
}

function centersData(glow: NationGlow): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: Object.entries(glow).flatMap(([code, level]) => {
      const c = NATION_CENTERS[code];
      if (!c) return [];
      return [{ type: 'Feature', properties: { level, code }, geometry: { type: 'Point', coordinates: c } }];
    }),
  };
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
    map.setPaintProperty(HEAT_LAYER, 'heatmap-opacity', 0.35 + 0.65 * k);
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
    if (!map.getSource(CENTERS_SOURCE)) {
      map.addSource(CENTERS_SOURCE, { type: 'geojson', data: centersData(glow) });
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
    if (!map.getLayer(HEAT_LAYER)) {
      // 나라 가운데가 가장 밝고 바깥으로 옅어지는 빛
      map.addLayer({
        id: HEAT_LAYER,
        type: 'heatmap',
        source: CENTERS_SOURCE,
        paint: {
          'heatmap-weight': ['interpolate', ['linear'], ['get', 'level'], 1, 0.6, 3, 1],
          'heatmap-intensity': 1,
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 1, 36, 3, 80, 6, 200],
          'heatmap-color': [
            'interpolate', ['linear'], ['heatmap-density'],
            0, 'rgba(245, 217, 138, 0)',
            0.3, 'rgba(212, 164, 76, 0.22)',
            0.7, 'rgba(240, 200, 110, 0.5)',
            1, 'rgba(255, 232, 170, 0.75)',
          ],
          'heatmap-opacity': 0.8,
        },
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
    if (!map.getLayer(DEST_LAYER)) {
      // 빛의 종착지 — 누르면 그 나라 기도 제목
      map.addLayer({
        id: DEST_LAYER,
        type: 'circle',
        source: CENTERS_SOURCE,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 3, 6, 5],
          'circle-color': '#F5D98A',
          'circle-blur': 0.4,
          'circle-stroke-width': 6,
          'circle-stroke-color': 'rgba(245, 217, 138, 0.15)',
        },
      }, before);
    }
    startAnim();
  };

  const setGlow = (next: NationGlow) => {
    glow = next;
    const src = map.getSource(CENTERS_SOURCE) as mapboxgl.GeoJSONSource | undefined;
    src?.setData(centersData(glow));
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

export type NationClickTarget = 'land' | 'destination';

/** 땅을 누르면 그 나라 코드('land'), 빛의 종착지를 누르면 ('destination'), 바다를 누르면 null.
 *  교회 아이콘을 누르면 부르지 않는다. 해제 함수를 돌려준다 */
export function bindNationClick(
  map: mapboxgl.Map,
  onClick: (code: string | null, target: NationClickTarget) => void,
): () => void {
  const handler = (e: mapboxgl.MapMouseEvent) => {
    if (!map.getLayer(HIT_LAYER)) return;
    const churchLayers = CHURCH_LAYERS.filter((id) => map.getLayer(id));
    if (churchLayers.length > 0 && map.queryRenderedFeatures(e.point, { layers: churchLayers }).length > 0) return;
    // 작은 점이라 손가락 크기만큼 넓게 판정한다
    const pad = 16;
    const box: [mapboxgl.PointLike, mapboxgl.PointLike] = [[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]];
    const dest = map.getLayer(DEST_LAYER) ? map.queryRenderedFeatures(box, { layers: [DEST_LAYER] })[0] : undefined;
    const destCode = dest?.properties?.code;
    if (typeof destCode === 'string') {
      onClick(destCode, 'destination');
      return;
    }
    const hit = map.queryRenderedFeatures(e.point, { layers: [HIT_LAYER] })[0];
    const code = hit?.properties?.iso_3166_1;
    onClick(typeof code === 'string' && NATION_CENTERS[code] ? code : null, 'land');
  };
  map.on('click', handler);
  return () => { map.off('click', handler); };
}
