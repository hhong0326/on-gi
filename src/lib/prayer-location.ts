// 기도 불빛을 밝힐 위치 선택 (0019). 기기마다 저장한다.
// 'gps'는 기도할 때마다 현재 위치를 묻고, 'manual'은 사용자가 지도에서 고른 곳을 쓴다.
// 어느 쪽이든 서버로는 0.1도 격자로 흐린 좌표만 보낸다 (0004)

export type PrayerLocation =
  | { mode: 'gps' }
  | { mode: 'manual'; lat: number; lng: number };

const KEY = 'ongi-prayer-location';

export function readPrayerLocation(): PrayerLocation | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as PrayerLocation;
    if (v.mode === 'gps') return v;
    if (v.mode === 'manual' && Number.isFinite(v.lat) && Number.isFinite(v.lng)) return v;
    return null;
  } catch {
    return null;
  }
}

export function writePrayerLocation(value: PrayerLocation) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // storage unavailable — 다음 기도 때 다시 묻는다
  }
}
