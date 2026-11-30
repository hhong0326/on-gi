'use client';

import dynamic from 'next/dynamic';

// 개발용 화면 피드백 툴바. 라이선스가 PolyForm Shield라 배포물에 넣지 않는다.
// NODE_ENV는 빌드 때 값으로 바뀌므로, 운영 빌드에서는 import 자체가 빠져 청크가 생기지 않는다.
export const AgentationLoader =
  process.env.NODE_ENV === 'development'
    ? dynamic(() => import('agentation').then((m) => ({ default: m.Agentation })), { ssr: false })
    : () => null;
