// 앱으로 설치 (PWA) — 브라우저마다 설치하는 길이 달라 환경을 먼저 가린다.
// - prompt: 안드로이드 크롬·삼성 인터넷·엣지. 브라우저가 준 설치 이벤트로 시스템 설치 창을 바로 띄운다
// - ios: 아이폰·아이패드 사파리. 설치 창 API가 없어 "공유 → 홈 화면에 추가" 안내를 보여 준다
// - inapp: 카카오톡 등 앱 안의 브라우저. 설치할 수 없어 바깥 브라우저로 열도록 안내한다
// - none: 이미 설치한 앱으로 열었거나, 설치 길이 없는 환경 → 아무것도 보이지 않는다

export type InstallKind = 'prompt' | 'ios' | 'inapp' | 'none';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

/** 설치 가능 여부가 바뀌면 부른다. 해제 함수를 돌려준다 */
export function onInstallChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
const notify = () => listeners.forEach((fn) => fn());

// 설치 이벤트는 페이지가 열리고 곧 한 번만 온다 → 모듈을 불러올 때 바로 받아 둔다
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // 브라우저 기본 안내 대신 우리 버튼에서 띄운다
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    notify();
  });
}

const IN_APP_UA = /KAKAOTALK|Instagram|FBAN|FBAV|FB_IAB|Line\/|NAVER\(inapp|DaumApps|everytimeApp|Twitter/i;

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIOS(): boolean {
  const ua = navigator.userAgent;
  // iPadOS는 맥처럼 보이지만 터치가 된다
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function isKakaoInApp(): boolean {
  return typeof navigator !== 'undefined' && /KAKAOTALK/i.test(navigator.userAgent);
}

function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}

export function detectInstallKind(): InstallKind {
  if (typeof window === 'undefined' || installed || isStandalone()) return 'none';
  if (IN_APP_UA.test(navigator.userAgent)) return 'inapp';
  if (deferred) return 'prompt';
  // 아이폰의 크롬·파이어폭스도 iOS 16.4부터 공유 메뉴에 "홈 화면에 추가"가 있다
  if (isIOS()) return 'ios';
  return 'none';
}

/** 시스템 설치 창을 띄운다. 설치했으면 true */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null; // 이벤트는 한 번만 쓸 수 있다
  await e.prompt();
  const { outcome } = await e.userChoice;
  notify();
  return outcome === 'accepted';
}

/** 앱 안의 브라우저에서 바깥 브라우저로 연다. 열 길이 없으면 false (주소 복사로 안내) */
export function openInExternalBrowser(url: string): boolean {
  if (isKakaoInApp()) {
    window.location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
    return true;
  }
  if (isAndroid()) {
    const u = new URL(url);
    window.location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;end`;
    return true;
  }
  return false;
}
