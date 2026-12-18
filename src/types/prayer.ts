import { appConfig } from '@/lib/app-config';

export interface PrayerPoint {
  id: string;
  lat: number;
  lng: number;
  intensity: number;
  isUser: boolean;
  isActive: boolean; // true: 기도 중, false: 잔상 (7일 후 사라짐)
  prayedAt: string;
  /** 박해 지역 등 위치를 숨긴 기도 (0028). 지구본에 그리지 않고 "N명 기도 중"에만 센다. 이때 lat/lng는 의미 없음 */
  hidden?: boolean;
}

export interface PrayerRow {
  id: string;
  user_id: string;
  church_id: string | null;
  lat: number;
  lng: number;
  prayed_at: string;
  duration_seconds: number | null;
}

// get_prayer_feed RPC 응답 — 남의 user_id·church_id·기도 시간은 오지 않는다
export interface PrayerFeedRow {
  id: string;
  lat: number | null; // 위치를 숨긴 기도는 null (0028)
  lng: number | null;
  prayed_at: string;
  updated_at: string;
  is_active: boolean;
  is_mine: boolean;
}

const THIRTY_MINUTES_MS = 30 * 60 * 1000;

// 감쇠 곡선 파라미터(days, minIntensity)는 DB app_config로 배포 없이 튜닝 가능
export function calculateIntensity(prayedAt: string): number {
  const decayMs = appConfig.decay.days * 24 * 60 * 60 * 1000;
  const elapsed = Date.now() - new Date(prayedAt).getTime();
  return Math.max(appConfig.decay.minIntensity, 1 - elapsed / decayMs);
}

// 격자 스냅 패턴 완화: id 기반 결정적 오프셋 (±0.04도 ≈ ±4km)
// DB 좌표는 10km 격자 그대로 — 렌더링 위치만 흩뿌림 (프라이버시 동일)
export function hashJitter(id: string): { dLat: number; dLng: number } {
  let h1 = 0, h2 = 0;
  for (let i = 0; i < id.length; i++) {
    h1 = (h1 * 31 + id.charCodeAt(i)) >>> 0;
    h2 = (h2 * 37 + id.charCodeAt(i)) >>> 0;
  }
  return {
    dLat: ((h1 % 1000) / 1000 - 0.5) * 0.08,
    dLng: ((h2 % 1000) / 1000 - 0.5) * 0.08,
  };
}

// 기도 중이라도 30분이 지나면 비활성 (미종료 방치 방지) — 서버 is_active와 같은 기준
export function isWithinActiveWindow(prayedAt: string): boolean {
  return Date.now() - new Date(prayedAt).getTime() < THIRTY_MINUTES_MS;
}

export function feedRowToPoint(row: PrayerFeedRow): PrayerPoint {
  const { dLat, dLng } = hashJitter(row.id);
  const hidden = row.lat === null || row.lng === null;
  return {
    id: row.id,
    lat: hidden ? 0 : row.lat! + dLat,
    lng: hidden ? 0 : row.lng! + dLng,
    hidden,
    intensity: calculateIntensity(row.prayed_at),
    isUser: row.is_mine,
    isActive: row.is_active && isWithinActiveWindow(row.prayed_at),
    prayedAt: row.prayed_at,
  };
}
