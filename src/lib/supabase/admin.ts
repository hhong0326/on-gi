import { createClient } from '@supabase/supabase-js'

// 서버 전용 서비스 역할 클라이언트 — RLS를 건너뛴다.
// Route Handler 안에서만 쓴다. 키는 Vercel 서버 환경변수(SUPABASE_SERVICE_ROLE_KEY)에만 있고
// NEXT_PUBLIC_이 아니라 브라우저 번들에는 들어가지 않는다 (0026)
export function createAdminClient() {
  if (typeof window !== 'undefined') {
    throw new Error('createAdminClient is server-only')
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
