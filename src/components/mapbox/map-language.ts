import type mapboxgl from 'mapbox-gl';

// 지도 글자(나라·도시 이름)를 앱 언어로. Mapbox Streets v8 타일에는 name_ko·name_es·name_fr·name_pt가 있다.
// 기본 스타일의 text-field 식에서 ['get', 'name_en']을 ['coalesce', ['get', 'name_<언어>'], ['get', 'name_en']]로 바꾼다.
// 그 언어 이름이 없는 곳은 지금처럼 영어로 남는다. 새 의존성·추가 요청 없음

const SUPPORTED = new Set(['ko', 'es', 'fr', 'pt']);

function localize(expr: unknown, field: string): unknown {
  if (!Array.isArray(expr)) return expr;
  if (expr.length === 2 && expr[0] === 'get' && expr[1] === 'name_en') {
    return ['coalesce', ['get', field], expr];
  }
  return expr.map((e) => localize(e, field));
}

export function localizeMapLabels(map: mapboxgl.Map, locale: string): void {
  if (!SUPPORTED.has(locale)) return;
  const field = `name_${locale}`;
  map.getStyle().layers?.forEach((layer) => {
    if (layer.type !== 'symbol' || layer.id.startsWith('ongi-')) return;
    const text = map.getLayoutProperty(layer.id, 'text-field');
    if (!Array.isArray(text)) return;
    const next = localize(text, field);
    if (JSON.stringify(next) !== JSON.stringify(text)) {
      map.setLayoutProperty(layer.id, 'text-field', next as mapboxgl.ExpressionSpecification);
    }
  });
}
