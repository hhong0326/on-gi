import type { createClient } from '@/lib/supabase/client';
import { NATION_CENTERS } from '@/lib/nation-centers';

// 나라를 위한 기도 (0022) — 나라 이름·종착지와 DB RPC 래퍼.
// 나라 코드는 ISO 3166-1 alpha-2 (Mapbox Countries 타일의 iso_3166_1과 같다)

type SupabaseClient = ReturnType<typeof createClient>;

export interface Nation {
  code: string;
  lat: number;
  lng: number;
}

/** 빛나는 나라 → 밝기 단계(1~3) */
export type NationGlow = Record<string, number>;

export function nationOf(code: string | null | undefined): Nation | null {
  if (!code) return null;
  const c = NATION_CENTERS[code];
  return c ? { code, lng: c[0], lat: c[1] } : null;
}

// 나라 이름은 브라우저가 가진 언어별 이름을 쓴다 (데이터 파일 없이 5개 언어)
export function nationName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export async function prayForNation(supabase: SupabaseClient, code: string): Promise<void> {
  const { error } = await supabase.rpc('pray_for_nation', { p_code: code });
  if (error) throw error;
}

export async function fetchNationGlow(supabase: SupabaseClient): Promise<NationGlow> {
  const { data, error } = await supabase.rpc('get_nation_glow');
  if (error) throw error;
  const glow: NationGlow = {};
  for (const row of data ?? []) glow[row.nation_code] = row.level;
  return glow;
}
