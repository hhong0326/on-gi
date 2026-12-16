'use client';

import { useCallback, useEffect, useState } from 'react';

import { fetchNationGlow, type NationGlow } from '@/lib/nation';
import { createClient } from '@/lib/supabase/client';

// 지금 빛나는 나라 (0022). 1분마다, 화면이 다시 보일 때 읽는다 (나라 빛은 천천히 바뀐다).
// 실패하면 빛만 생략 — 기도 흐름을 막지 않는다
const REFRESH_MS = 60_000;
const NONE: NationGlow = {};

export function useNationGlow(enabled: boolean) {
  const [glow, setGlow] = useState<NationGlow>(NONE);

  const refresh = useCallback(async () => {
    try {
      setGlow(await fetchNationGlow(createClient()));
    } catch {
      // 다음 주기에 다시 읽는다
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const load = () => {
      if (document.visibilityState !== 'hidden') refresh();
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [enabled, refresh]);

  return { glow, refresh };
}
