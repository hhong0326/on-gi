import mapboxgl from 'mapbox-gl';

import type { ChurchMarker } from '@/lib/church';

// 지구본 교회 아이콘 — 기도 불빛(둥근 빛)과 구분되는 교회 선화 아이콘을 GeoJSON 심볼 레이어로 그린다.
// DOM 마커가 아니라 레이어라 교회 수가 늘어도 가볍다. 다른 교회는 모두 같은 모양, 내 교회만 밝게 (0010).

const SOURCE_ID = 'ongi-churches';
const LAYER_ID = 'ongi-church-icons';
const MINE_SOURCE_ID = 'ongi-church-mine';
const MINE_LAYER_ID = 'ongi-church-mine-icon';
const CLUSTER_LAYER_ID = 'ongi-church-clusters';
const COUNT_LAYER_ID = 'ongi-church-cluster-count';
// 가까운 교회 묶기: 화면에서 40px 안이면 묶고, 줌 12부터는 모두 낱개로
const CLUSTER_RADIUS = 40;
const CLUSTER_MAX_ZOOM = 11;
const ICON = 'ongi-church';
const ICON_MINE = 'ongi-church-mine';
const ICON_PX = 24;
const PIXEL_RATIO = 2;

const GOLD = '#D4A44C';
const GOLD_LIGHT = '#F5D98A';
const NIGHT = 'rgba(19, 18, 9, 0.75)';

// 24×24 선화: 십자가 · 지붕 · 몸체 (시안 G — 불 켜진 창)
const GLYPH = 'M12 2.5v4M10.25 4.25h3.5M5.5 12l6.5-5 6.5 5M7.5 10.5V20h9v-9.5';
// 아치 창: 금빛으로 채워 교회에 빛이 머문 모습 (기도 빛이 닿는 곳)
const WINDOW = 'M10.6 19v-3.4a1.4 1.4 0 0 1 2.8 0V19z';

function drawIcon(mine: boolean): ImageData | null {
  const size = ICON_PX * PIXEL_RATIO;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);

  // 바다·대륙 위에서 선이 묻히지 않게 어두운 원판을 깐다
  ctx.beginPath();
  ctx.arc(12, 12, 11, 0, Math.PI * 2);
  ctx.fillStyle = NIGHT;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = mine ? GOLD_LIGHT : 'rgba(212, 164, 76, 0.45)';
  ctx.stroke();

  const path = new Path2D(GLYPH);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = mine ? 1.75 : 1.5;
  ctx.strokeStyle = mine ? GOLD_LIGHT : GOLD;
  ctx.shadowColor = mine ? GOLD_LIGHT : 'rgba(212, 164, 76, 0.55)';
  ctx.shadowBlur = mine ? 4 : 2;
  ctx.stroke(path);

  ctx.fillStyle = GOLD_LIGHT;
  ctx.shadowColor = GOLD_LIGHT;
  ctx.shadowBlur = mine ? 4 : 2;
  ctx.fill(new Path2D(WINDOW));

  return ctx.getImageData(0, 0, size, size);
}

function toGeoJSON(churches: ChurchMarker[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: churches.map((c) => ({
      type: 'Feature',
      id: c.id,
      geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
      properties: { name: c.name, description: c.description ?? '', mine: c.isMine },
    })),
  };
}

// 줌에 따른 아이콘 크기 (다른 교회 / 묶음 / 섬기는 교회)
const sizeByZoom = (z1: number, z6: number, z12: number): mapboxgl.ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], 1, z1, 6, z6, 12, z12];
const OPACITY_BY_ZOOM: mapboxgl.ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 1, 0.75, 4, 1];
const HAS_COUNT: mapboxgl.ExpressionSpecification = ['has', 'point_count'];

function setSource(map: mapboxgl.Map, id: string, data: GeoJSON.FeatureCollection, cluster: boolean) {
  const source = map.getSource(id) as mapboxgl.GeoJSONSource | undefined;
  if (source) {
    source.setData(data);
  } else {
    map.addSource(id, cluster
      ? { type: 'geojson', data, cluster: true, clusterRadius: CLUSTER_RADIUS, clusterMaxZoom: CLUSTER_MAX_ZOOM }
      : { type: 'geojson', data });
  }
}

// 스타일 로드(style.load) 이후에만 호출한다 — 이미지·소스·레이어가 없으면 만들고, 있으면 데이터만 바꾼다.
// isStyleLoaded()는 타일을 받는 동안 false라 가드로 쓰지 않는다.
// 축소하면 가까운 교회끼리 숫자 하나로 묶인다. 섬기는 교회는 숫자에 들어가되 아이콘은 늘 맨 위에 따로 그린다
export function syncChurchLayer(map: mapboxgl.Map, churches: ChurchMarker[]) {
  for (const [id, mine] of [[ICON, false], [ICON_MINE, true]] as const) {
    if (map.hasImage(id)) continue;
    const image = drawIcon(mine);
    if (image) map.addImage(id, image, { pixelRatio: PIXEL_RATIO });
  }

  // 묶음 숫자에는 섬기는 교회도 센다. 아이콘은 묶음과 상관없이 MINE 레이어가 따로 그린다
  setSource(map, SOURCE_ID, toGeoJSON(churches), true);
  setSource(map, MINE_SOURCE_ID, toGeoJSON(churches.filter((c) => c.isMine)), false);

  if (!map.getLayer(CLUSTER_LAYER_ID)) {
    map.addLayer({
      id: CLUSTER_LAYER_ID,
      type: 'symbol',
      source: SOURCE_ID,
      filter: HAS_COUNT,
      layout: {
        'icon-image': ICON,
        'icon-size': sizeByZoom(0.52, 0.8, 1.04),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': OPACITY_BY_ZOOM },
    });
  }
  if (!map.getLayer(COUNT_LAYER_ID)) {
    map.addLayer({
      id: COUNT_LAYER_ID,
      type: 'symbol',
      source: SOURCE_ID,
      filter: HAS_COUNT,
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
        'text-size': 11,
        'text-offset': [0.9, -0.9],
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': GOLD_LIGHT,
        'text-halo-color': NIGHT,
        'text-halo-width': 1.5,
      },
    });
  }
  if (!map.getLayer(LAYER_ID)) {
    map.addLayer({
      id: LAYER_ID,
      type: 'symbol',
      source: SOURCE_ID,
      filter: ['all', ['!', HAS_COUNT], ['!', ['get', 'mine']]],
      layout: {
        'icon-image': ICON,
        'icon-size': sizeByZoom(0.45, 0.7, 0.9),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': OPACITY_BY_ZOOM },
    });
  }
  if (!map.getLayer(MINE_LAYER_ID)) {
    map.addLayer({
      id: MINE_LAYER_ID,
      type: 'symbol',
      source: MINE_SOURCE_ID,
      layout: {
        'icon-image': ICON_MINE,
        'icon-size': sizeByZoom(0.7, 1, 1.2),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-opacity': OPACITY_BY_ZOOM },
    });
  }
}

function buildPopup(name: string, description: string, mineLabel: string | null): HTMLElement {
  const root = document.createElement('div');
  root.className = 'ongi-church-popup-body';
  // 팝업 안에서 스크롤할 때 지도가 같이 움직이지 않게
  for (const type of ['wheel', 'touchstart', 'touchmove'] as const) {
    root.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  }
  // 사용자 입력이므로 textContent로만 넣는다 (innerHTML 금지)
  if (mineLabel) {
    const tag = document.createElement('p');
    tag.className = 'ongi-church-popup-tag';
    tag.textContent = mineLabel;
    root.appendChild(tag);
  }
  const title = document.createElement('p');
  title.className = 'ongi-church-popup-name';
  title.textContent = name;
  root.appendChild(title);
  if (description) {
    const desc = document.createElement('p');
    desc.className = 'ongi-church-popup-desc';
    desc.textContent = description;
    root.appendChild(desc);
  }
  return root;
}

// 탭하면 이름·설명 팝업. 레이어 id에 묶인 핸들러라 스타일이 바뀌어도 한 번만 등록하면 된다
export function bindChurchPopup(map: mapboxgl.Map, getMineLabel: () => string) {
  const popup = new mapboxgl.Popup({
    className: 'ongi-church-popup',
    closeButton: false,
    offset: 14,
    maxWidth: 'none',
  });

  const onClick = (e: mapboxgl.MapLayerMouseEvent) => {
    const feature = e.features?.[0];
    if (!feature || feature.geometry.type !== 'Point') return;
    const { name, description, mine } = feature.properties as { name: string; description: string; mine: boolean };
    popup
      .setLngLat(feature.geometry.coordinates as [number, number])
      .setDOMContent(buildPopup(name, description, mine ? getMineLabel() : null))
      .addTo(map);
  };
  // 묶음을 누르면 갈라지는 줌까지 확대
  const onClusterClick = (e: mapboxgl.MapLayerMouseEvent) => {
    // 섬기는 교회 아이콘이 묶음 위에 겹쳐 있으면 그 교회 팝업이 먼저 (확대는 손가락으로)
    if (map.queryRenderedFeatures(e.point, { layers: [MINE_LAYER_ID] }).length > 0) return;
    const feature = e.features?.[0];
    if (!feature || feature.geometry.type !== 'Point') return;
    const clusterId = feature.properties?.cluster_id as number | undefined;
    const source = map.getSource(SOURCE_ID) as mapboxgl.GeoJSONSource | undefined;
    if (clusterId === undefined || !source) return;
    const center = feature.geometry.coordinates as [number, number];
    source.getClusterExpansionZoom(clusterId, (err, zoom) => {
      if (err || zoom == null) return;
      map.easeTo({ center, zoom, duration: 500 });
    });
  };
  const onEnter = () => { map.getCanvas().style.cursor = 'pointer'; };
  const onLeave = () => { map.getCanvas().style.cursor = ''; };

  const iconLayers = [LAYER_ID, MINE_LAYER_ID];
  const allLayers = [...iconLayers, CLUSTER_LAYER_ID];
  iconLayers.forEach((id) => map.on('click', id, onClick));
  map.on('click', CLUSTER_LAYER_ID, onClusterClick);
  allLayers.forEach((id) => {
    map.on('mouseenter', id, onEnter);
    map.on('mouseleave', id, onLeave);
  });

  return () => {
    iconLayers.forEach((id) => map.off('click', id, onClick));
    map.off('click', CLUSTER_LAYER_ID, onClusterClick);
    allLayers.forEach((id) => {
      map.off('mouseenter', id, onEnter);
      map.off('mouseleave', id, onLeave);
    });
    popup.remove();
  };
}
