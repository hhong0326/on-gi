const FALLBACK_POSITION = { lat: 37.5665, lng: 126.978 }; // Seoul

export async function getCurrentPosition(): Promise<{ lat: number; lng: number }> {
  if (typeof window === 'undefined' || !navigator.geolocation) {
    return FALLBACK_POSITION;
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      () => {
        resolve(FALLBACK_POSITION);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}

// 기도 위치용 — 실패(거부·시간 초과)하면 서울로 대신하지 않고 null을 돌려준다 (0019)
export async function requestPosition(): Promise<{ lat: number; lng: number } | null> {
  if (typeof window === 'undefined' || !navigator.geolocation) return null;

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  });
}
