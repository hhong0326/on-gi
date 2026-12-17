'use client';

import { useEffect, useState } from 'react';

import { detectInstallKind, onInstallChange, type InstallKind } from '@/lib/install';

// 지금 환경에서 앱으로 설치하는 길 (설치 이벤트가 늦게 오거나 설치를 마치면 다시 계산)
export function useInstallKind(): InstallKind {
  const [kind, setKind] = useState<InstallKind>('none');
  useEffect(() => {
    const update = () => setKind(detectInstallKind());
    update();
    return onInstallChange(update);
  }, []);
  return kind;
}
