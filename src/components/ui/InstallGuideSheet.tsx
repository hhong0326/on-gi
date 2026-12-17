'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { Export, PlusSquare, X } from '@phosphor-icons/react';

import { openInExternalBrowser } from '@/lib/install';

interface InstallGuideSheetProps {
  kind: 'ios' | 'inapp';
  onClose: () => void;
}

// 설치 창을 띄울 수 없는 환경의 안내 — 아이폰은 "공유 → 홈 화면에 추가", 앱 안 브라우저는 바깥 브라우저로
export function InstallGuideSheet({ kind, onClose }: InstallGuideSheetProps) {
  const t = useTranslations('install');
  const [copied, setCopied] = useState(false);

  const url = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '';

  const openExternal = () => {
    if (!openInExternalBrowser(url)) copyLink();
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // 복사가 막히면 주소를 직접 고르게 둔다
    }
  };

  const primary =
    'h-12 w-full rounded-full border border-gold/60 bg-gold/10 text-base font-semibold text-gold-light transition-[background-color,transform] duration-300 ease-weighted hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98]';
  const secondary =
    'mt-2 h-12 w-full rounded-full text-sm text-ivory/70 transition-colors duration-300 ease-weighted hover:bg-gold/10 hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby="install-guide-title">
      <div className="fixed inset-0 bg-night/80" onClick={onClose} />
      <div className="relative mx-4 mb-4 w-full max-w-sm rounded-3xl border border-gold/15 bg-night p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start gap-2">
          <h2 id="install-guide-title" className="flex-1 text-lg font-semibold text-ivory">
            {kind === 'ios' ? t('iosTitle') : t('inappTitle')}
          </h2>
          <button
            onClick={onClose}
            aria-label={t('close')}
            className="-mr-2 -mt-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ivory/45 transition-colors duration-300 ease-weighted hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            <X size={16} />
          </button>
        </div>

        {kind === 'ios' ? (
          <ol className="mt-4 flex flex-col gap-3 text-sm text-ivory/70">
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold/10 text-gold"><Export size={18} /></span>
              {t('iosStep1')}
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold/10 text-gold"><PlusSquare size={18} /></span>
              {t('iosStep2')}
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold/10 font-mono text-xs text-gold">3</span>
              {t('iosStep3')}
            </li>
          </ol>
        ) : (
          <>
            <p className="mt-2 text-sm text-ivory/45">{t('inappBody')}</p>
            <div className="mt-6">
              <button onClick={openExternal} className={primary}>{t('openExternal')}</button>
              <button onClick={copyLink} className={secondary}>{copied ? t('copied') : t('copyLink')}</button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
