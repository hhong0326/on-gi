'use client';

import { useEffect } from 'react';

import { useRouter } from '@/i18n/navigation';
import { savePendingInvite } from '@/lib/church-invite';

// 초대 코드를 기기에 맡기고 메인으로 — 처음 온 사람은 메인이 온보딩으로 보내고,
// 온보딩·메인이 코드를 읽어 교회를 보여 준다 (0020)
export function JoinRedirect({ code }: { code: string }) {
  const router = useRouter();

  useEffect(() => {
    savePendingInvite(decodeURIComponent(code));
    router.replace('/');
  }, [code, router]);

  return null;
}
