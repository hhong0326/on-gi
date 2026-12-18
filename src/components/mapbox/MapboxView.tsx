'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';

import '@/components/mapbox/church-popup.css';
import '@/components/shared/prayer-light.css';
import { bindChurchPopup, syncChurchLayer } from '@/components/mapbox/church-layer';
import { createChurchRoute, type ChurchRoute } from '@/components/mapbox/church-route';
import { localizeMapLabels } from '@/components/mapbox/map-language';
import { bindNationClick, createNationLayer, type NationLayer } from '@/components/mapbox/nation-layer';
import { createPrayerLightElement } from '@/components/shared/prayer-light';
import { applyToneOnTone } from '@/lib/map-tone';
import type { ChurchMarker } from '@/lib/church';
import type { Nation, NationGlow } from '@/lib/nation';
import type { PrayerPoint } from '@/types/prayer';

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '';

export type MapboxStyle = 'dark' | 'light' | 'satellite' | 'satellite-streets' | 'streets' | 'outdoors';
export type FogPreset = 'dark' | 'warm' | 'blue' | 'ember';

const STYLE_URLS: Record<MapboxStyle, string> = {
  dark: 'mapbox://styles/mapbox/dark-v11',
  light: 'mapbox://styles/mapbox/light-v11',
  satellite: 'mapbox://styles/mapbox/satellite-v9',
  'satellite-streets': 'mapbox://styles/mapbox/satellite-streets-v12',
  streets: 'mapbox://styles/mapbox/streets-v12',
  outdoors: 'mapbox://styles/mapbox/outdoors-v12',
};

const FOG_PRESETS: Record<FogPreset, mapboxgl.FogSpecification> = {
  dark: {
    color: 'rgb(10, 10, 20)',
    'high-color': 'rgb(20, 20, 40)',
    'horizon-blend': 0.08,
    'space-color': 'rgb(5, 5, 15)',
    'star-intensity': 0.4,
  },
  warm: {
    color: 'rgb(30, 15, 10)',
    'high-color': 'rgb(50, 25, 15)',
    'horizon-blend': 0.1,
    'space-color': 'rgb(15, 8, 5)',
    'star-intensity': 0.3,
  },
  blue: {
    color: 'rgb(10, 20, 40)',
    'high-color': 'rgb(20, 40, 80)',
    'horizon-blend': 0.06,
    'space-color': 'rgb(5, 10, 25)',
    'star-intensity': 0.5,
  },
  // Tone-on-tone: 우주 배경을 앱 베이스(#131209)와 일치시키고 대기광을 골드 계열로
  ember: {
    color: 'rgb(28, 24, 12)',
    'high-color': 'rgb(48, 38, 16)',
    'horizon-blend': 0.08,
    'space-color': 'rgb(19, 18, 9)',
    'star-intensity': 0.35,
  },
};

interface MapboxViewProps {
  points: PrayerPoint[];
  churches?: ChurchMarker[];
  /** 기도 중 온기를 나누는 이웃 교회 위치 (0017) */
  neighborChurches?: { lat: number; lng: number }[];
  /** 기도받는 나라와 밝기 단계 (0022) */
  nationGlow?: NationGlow;
  /** 지금 기도하는 나라 — 있으면 교회 빛 대신 이 나라로 빛이 흐른다 */
  prayingNation?: Nation | null;
  /** 카드로 고른 나라 (국경선을 밝힌다) */
  selectedNation?: string | null;
  /** 땅을 누르면 나라 코드, 바다를 누르면 null */
  onNationClick?: (code: string | null) => void;
  mapStyle?: MapboxStyle;
  fogPreset?: FogPreset;
  hideLabels?: boolean;
  isPraying?: boolean;
  userPosition?: { lat: number; lng: number } | null;
  onEasterEggClick?: () => void;
  onSpinAvailableChange?: (available: boolean) => void;
  /** 지구본이 도는지 바뀔 때마다 알린다 (돌리기 버튼 켜짐/꺼짐과 맞춘다) */
  onSpinningChange?: (spinning: boolean) => void;
  /** 돌리기 버튼: 돌고 있으면 멈추고, 멈춰 있으면 돌린다 */
  resumeSpinRef?: React.RefObject<(() => void) | null>;
}

const NO_CHURCHES: ChurchMarker[] = [];
const NO_NEIGHBORS: { lat: number; lng: number }[] = [];
const NO_GLOW: NationGlow = {};

// Jerusalem easter egg marker
const JERUSALEM: [number, number] = [35.2137, 31.7683];

function createBulbMarkerElement(onClick?: () => void): HTMLElement {
  const el = document.createElement('div');
  el.style.cssText = 'pointer-events:auto; cursor:pointer; display:flex; align-items:center; justify-content:center;';

  const img = document.createElement('img');
  img.src = '/icon-bulb-sm.svg';
  img.style.cssText = `
    width:6px; height:9px;
    filter: brightness(1.5) drop-shadow(0 0 4px #D4A44C) drop-shadow(0 0 8px #D4A44C80);
    pointer-events:none;
  `;
  el.appendChild(img);

  if (onClick) {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
  }

  return el;
}

export function MapboxView({ points, churches = NO_CHURCHES, neighborChurches = NO_NEIGHBORS, nationGlow = NO_GLOW, prayingNation = null, selectedNation = null, onNationClick, mapStyle = 'dark', fogPreset = 'ember', hideLabels = false, isPraying = false, userPosition = null, onEasterEggClick, onSpinAvailableChange, onSpinningChange, resumeSpinRef }: MapboxViewProps) {
  const t = useTranslations('common');
  const ttime = useTranslations('time');
  // 지도 글자를 앱 언어로 (스타일을 불러올 때마다 적용)
  const locale = useLocale();
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const tprayer = useTranslations('prayer');
  const tchurch = useTranslations('church');
  const mineLabelRef = useRef('');
  mineLabelRef.current = tchurch('popupMine');
  const churchesRef = useRef(churches);
  const styleReadyRef = useRef(false);
  const routeRef = useRef<ChurchRoute | null>(null);
  const neighborRouteRef = useRef<ChurchRoute | null>(null);
  const nationRouteRef = useRef<ChurchRoute | null>(null);
  const nationLayerRef = useRef<NationLayer | null>(null);
  const onNationClickRef = useRef(onNationClick);
  onNationClickRef.current = onNationClick;
  churchesRef.current = churches;
  const tooltipLabelsRef = useRef({justNow: '', minutesAgo: '', hoursAgo: '', daysAgo: '', prayedAt: ''});
  tooltipLabelsRef.current = {
    justNow: ttime('justNow'),
    minutesAgo: ttime('minutesAgo', {n: '{n}'}),
    hoursAgo: ttime('hoursAgo', {n: '{n}'}),
    daysAgo: ttime('daysAgo', {n: '{n}'}),
    prayedAt: tprayer('prayedAt', {time: '{time}'}),
  };
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef(new globalThis.Map<string, { marker: mapboxgl.Marker; isActive: boolean }>());
  const easterMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const onEasterEggClickRef = useRef(onEasterEggClick);
  onEasterEggClickRef.current = onEasterEggClick;
  const onSpinAvailableChangeRef = useRef(onSpinAvailableChange);
  onSpinAvailableChangeRef.current = onSpinAvailableChange;
  const currentStyleRef = useRef(mapStyle);
  const spinningRef = useRef(true);
  const onSpinningChangeRef = useRef(onSpinningChange);
  onSpinningChangeRef.current = onSpinningChange;
  // 도는 상태는 이 함수로만 바꿔 버튼과 늘 같게 한다
  const setSpinning = useCallback((next: boolean) => {
    if (spinningRef.current === next) return;
    spinningRef.current = next;
    onSpinningChangeRef.current?.(next);
  }, []);
  const animFrameRef = useRef<number | null>(null);

  // Initialize map
  useEffect(() => {
    if (!containerRef.current || !MAPBOX_TOKEN) return;

    mapboxgl.accessToken = MAPBOX_TOKEN;

    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: STYLE_URLS[mapStyle],
      center: [126.978, 37.5665],
      zoom: 1.5,
      projection: 'globe',
      attributionControl: false,
    });

    map.on('style.load', () => {
      map.setFog(FOG_PRESETS[fogPreset]);
      if (mapStyle === 'dark') applyToneOnTone(map);
      localizeMapLabels(map, localeRef.current);
      if (hideLabels) {
        map.getStyle().layers?.forEach((layer) => {
          if (layer.type === 'symbol' && !layer.id.startsWith('ongi-')) {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
          }
        });
      }
      styleReadyRef.current = true;
      syncChurchLayer(map, churchesRef.current);
      nationLayerRef.current?.setup();
      routeRef.current?.restore();
      neighborRouteRef.current?.restore();
      nationRouteRef.current?.restore();
    });
    routeRef.current = createChurchRoute(map);
    neighborRouteRef.current = createChurchRoute(map, 'neighbors');
    nationRouteRef.current = createChurchRoute(map, 'nation');
    nationLayerRef.current = createNationLayer(map);
    const unbindChurchPopup = bindChurchPopup(map, () => mineLabelRef.current);
    const unbindNationClick = bindNationClick(map, (code) => onNationClickRef.current?.(code));

    // Auto-spin: only on initial load, stops permanently on first touch
    function spin() {
      if (map && spinningRef.current) {
        const center = map.getCenter();
        center.lng += 0.05;
        map.easeTo({ center, duration: 0, easing: (t: number) => t });
      }
      animFrameRef.current = requestAnimationFrame(spin);
    }

    // Stop spin on user interaction (resumable via 💫 button)
    const stopSpin = () => setSpinning(false);
    map.on('mousedown', stopSpin);
    map.on('touchstart', stopSpin);

    // Expose resume function to parent (💫 button)
    if (resumeSpinRef) {
      resumeSpinRef.current = () => setSpinning(!spinningRef.current);
    }

    // Track zoom: spin button only available at globe-scale zoom (<= 1.6)
    const notifySpinAvailable = () => {
      onSpinAvailableChangeRef.current?.(map.getZoom() <= 2);
    };
    map.on('zoom', notifySpinAvailable);
    notifySpinAvailable();

    // Jerusalem easter egg marker (fixed, always visible)
    const bulbEl = createBulbMarkerElement(() => onEasterEggClickRef.current?.());
    easterMarkerRef.current = new mapboxgl.Marker({ element: bulbEl, anchor: 'center' })
      .setLngLat(JERUSALEM)
      .addTo(map);

    mapRef.current = map;
    currentStyleRef.current = mapStyle;
    animFrameRef.current = requestAnimationFrame(spin);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (resumeSpinRef) resumeSpinRef.current = null;
      easterMarkerRef.current?.remove();
      easterMarkerRef.current = null;
      unbindChurchPopup();
      unbindNationClick();
      nationLayerRef.current?.destroy();
      nationLayerRef.current = null;
      nationRouteRef.current?.hide();
      nationRouteRef.current = null;
      routeRef.current?.hide();
      routeRef.current = null;
      neighborRouteRef.current?.hide();
      neighborRouteRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update style when changed
  useEffect(() => {
    const map = mapRef.current;
    if (!map || currentStyleRef.current === mapStyle) return;

    currentStyleRef.current = mapStyle;
    styleReadyRef.current = false;
    map.setStyle(STYLE_URLS[mapStyle]);

    map.once('style.load', () => {
      map.setFog(FOG_PRESETS[fogPreset]);
      if (mapStyle === 'dark') applyToneOnTone(map);
      localizeMapLabels(map, localeRef.current);
      if (hideLabels) {
        map.getStyle().layers?.forEach((layer) => {
          if (layer.type === 'symbol' && !layer.id.startsWith('ongi-')) {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
          }
        });
      }
      styleReadyRef.current = true;
      syncChurchLayer(map, churchesRef.current);
      nationLayerRef.current?.setup();
      routeRef.current?.restore();
      neighborRouteRef.current?.restore();
      nationRouteRef.current?.restore();
      // Re-add markers after style change
      markersRef.current.forEach(({ marker }) => marker.addTo(map));
      easterMarkerRef.current?.addTo(map);
    });
  }, [mapStyle, fogPreset, hideLabels]);

  // Update fog when preset changes (without style reload)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    try {
      map.setFog(FOG_PRESETS[fogPreset]);
    } catch {
      // style not loaded yet
    }
  }, [fogPreset]);

  // 내 교회와 지금 켜진 내 기도 불빛 — 원시값으로 뽑아 effect가 목록 갱신마다 다시 돌지 않게 한다
  const myChurch = churches.find((c) => c.isMine);
  const myChurchLat = myChurch?.lat;
  const myChurchLng = myChurch?.lng;
  // 위치를 숨긴 기도(0028)는 출발점이 없어 교회·나라로 가는 빛도 그리지 않는다
  const myLight = isPraying ? points.find((p) => p.isUser && p.isActive && !p.hidden) : undefined;
  const myLightLat = myLight?.lat;
  const myLightLng = myLight?.lng;

  // 나라를 위해 기도하면 교회 대신 그 나라 가운데가 빛의 종착지 (0022)
  const targetLat = prayingNation ? prayingNation.lat : myChurchLat;
  const targetLng = prayingNation ? prayingNation.lng : myChurchLng;

  // Handle prayer state: 내 위치로 이동. 기도하는 나라나 내 교회가 있으면 내 위치와 함께 보이게 맞춘다
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (isPraying && userPosition) {
      setSpinning(false);
      if (targetLat !== undefined && targetLng !== undefined) {
        // 날짜변경선 너머 목적지도 가까운 쪽으로 감싸도록 경도를 편다
        let toLng = targetLng;
        while (toLng - userPosition.lng > 180) toLng -= 360;
        while (toLng - userPosition.lng < -180) toLng += 360;
        map.fitBounds(
          [
            [Math.min(userPosition.lng, toLng), Math.min(userPosition.lat, targetLat)],
            [Math.max(userPosition.lng, toLng), Math.max(userPosition.lat, targetLat)],
          ],
          { padding: { top: 160, bottom: 240, left: 56, right: 56 }, maxZoom: 8, duration: 2000 },
        );
      } else {
        map.flyTo({
          center: [userPosition.lng, userPosition.lat],
          zoom: 8,
          duration: 2000,
        });
      }
    } else if (!isPraying) {
      map.flyTo({ zoom: 1.5, duration: 2000 });
    }
  }, [isPraying, userPosition, targetLat, targetLng, setSpinning]);

  // 기도 중 내 불빛 → 내 교회로 가는 빛 (0016)
  useEffect(() => {
    const route = routeRef.current;
    if (!route || !styleReadyRef.current) return;
    if (
      isPraying && !prayingNation
      && myLightLat !== undefined && myLightLng !== undefined
      && myChurchLat !== undefined && myChurchLng !== undefined
    ) {
      route.show({ lat: myLightLat, lng: myLightLng }, [{ lat: myChurchLat, lng: myChurchLng }]);
    } else {
      route.hide();
    }
  }, [isPraying, prayingNation, myLightLat, myLightLng, myChurchLat, myChurchLng]);

  // 기도 중 내 불빛 → 기도하는 나라의 가운데 (0022). 이때 교회·이웃 교회 빛은 끈다
  useEffect(() => {
    const route = nationRouteRef.current;
    if (!route || !styleReadyRef.current) return;
    if (isPraying && myLightLat !== undefined && myLightLng !== undefined && targetLat !== undefined && targetLng !== undefined && prayingNation) {
      route.show({ lat: myLightLat, lng: myLightLng }, [{ lat: targetLat, lng: targetLng }]);
    } else {
      route.hide();
    }
  }, [isPraying, prayingNation, myLightLat, myLightLng, targetLat, targetLng]);

  // 나라 빛 — 지금 기도하는 나라는 서버 집계가 오기 전에도 바로 빛나게 한다
  const glowKey = Object.entries(nationGlow).sort().map(([c, l]) => `${c}:${l}`).join(',');
  const prayingNationCode = isPraying ? prayingNation?.code ?? null : null;
  useEffect(() => {
    const layer = nationLayerRef.current;
    if (!layer) return;
    const glow: NationGlow = {};
    for (const part of glowKey ? glowKey.split(',') : []) {
      const [c, l] = part.split(':');
      glow[c] = Number(l);
    }
    if (prayingNationCode && !glow[prayingNationCode]) glow[prayingNationCode] = 1;
    layer.setGlow(glow);
  }, [glowKey, prayingNationCode]);

  useEffect(() => {
    nationLayerRef.current?.setSelected(selectedNation ?? prayingNationCode);
  }, [selectedNation, prayingNationCode]);

  // 기도 중 내 불빛 → 이웃 교회들로 가는 희미한 빛 (0017). 좌표 문자열로 바꿔 같은 목록이면 다시 그리지 않는다
  const neighborKey = neighborChurches.map((n) => `${n.lat},${n.lng}`).join(';');
  useEffect(() => {
    const route = neighborRouteRef.current;
    if (!route || !styleReadyRef.current) return;
    if (isPraying && !prayingNation && myLightLat !== undefined && myLightLng !== undefined && neighborKey) {
      const to = neighborKey.split(';').map((s) => {
        const [lat, lng] = s.split(',').map(Number);
        return { lat, lng };
      });
      route.show({ lat: myLightLat, lng: myLightLng }, to);
    } else {
      route.hide();
    }
  }, [isPraying, prayingNation, myLightLat, myLightLng, neighborKey]);

  // Update label visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    try {
      map.getStyle().layers?.forEach((layer) => {
        if (layer.type === 'symbol' && !layer.id.startsWith('ongi-')) {
          map.setLayoutProperty(layer.id, 'visibility', hideLabels ? 'none' : 'visible');
        }
      });
    } catch {
      // style not loaded yet
    }
  }, [hideLabels]);

  // 교회 아이콘 데이터 갱신 (스타일 로드 전이면 style.load에서 그린다)
  useEffect(() => {
    const map = mapRef.current;
    if (map && styleReadyRef.current) syncChurchLayer(map, churches);
  }, [churches]);

  // Update markers (diff-based, re-create on isActive change)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // 위치를 숨긴 기도(0028)는 지구본에 그리지 않는다
    const visible = points.filter((p) => !p.hidden);
    const pointMap = new globalThis.Map(visible.map((p) => [p.id, p]));
    const existing = markersRef.current;

    // Remove deleted or changed markers
    existing.forEach((markerData, id) => {
      const point = pointMap.get(id);
      if (!point) {
        markerData.marker.remove();
        existing.delete(id);
      } else if (point.isActive !== markerData.isActive) {
        // isActive changed — remove and re-create
        markerData.marker.remove();
        existing.delete(id);
      }
    });

    const limited = visible.length > 60 ? visible.slice(-60) : visible;
    limited.forEach((p) => {
      if (existing.has(p.id)) return;

      const el = createPrayerLightElement({
        weight: p.intensity,
        isUser: p.isUser,
        isActive: p.isActive,
        lat: p.lat,
        lng: p.lng,
        prayedAt: p.prayedAt,
        context: 'map',
        tooltipLabels: tooltipLabelsRef.current,
      });

      // 같은 위치에 겹칠 때 가장 최근 기도가 위로 (터치 우선)
      el.style.zIndex = String(Math.floor(new Date(p.prayedAt).getTime() / 1000) - 1_700_000_000);

      const marker = new mapboxgl.Marker({ element: el, anchor: 'center' })
        .setLngLat([p.lng, p.lat])
        .addTo(map);

      existing.set(p.id, { marker, isActive: p.isActive });
    });
  }, [points]);

  if (!MAPBOX_TOKEN) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-night">
        <p className="text-sm text-ivory/45">{t('mapboxError')}</p>
      </div>
    );
  }

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />;
}
