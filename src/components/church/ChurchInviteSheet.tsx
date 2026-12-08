'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { Church } from '@phosphor-icons/react';

import type { ChurchInvite } from '@/lib/church';

interface ChurchInviteSheetProps {
  invite: ChurchInvite;
  /** 지금 섬기는 교회 이름 (있으면 바뀐다는 걸 알려 준다) */
  currentChurchName: string | null;
  onAccept: () => Promise<void>;
  onDismiss: () => void;
}

// 이미 가입한 사람이 교회 초대 링크로 들어왔을 때 (0020)
export function ChurchInviteSheet({ invite, currentChurchName, onAccept, onDismiss }: ChurchInviteSheetProps) {
  const t = useTranslations('church');
  const [joining, setJoining] = useState(false);
  const [failed, setFailed] = useState(false);

  const accept = async () => {
    setJoining(true);
    setFailed(false);
    try {
      await onAccept();
    } catch {
      setFailed(true);
      setJoining(false);
    }
  };

  const buttonBase =
    'flex h-12 w-full items-center justify-center rounded-full text-base font-semibold transition-[background-color,transform] duration-300 ease-weighted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98] disabled:opacity-40';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby="church-invite-title">
      <div className="fixed inset-0 bg-night/80" onClick={onDismiss} />
      <div className="relative mx-4 mb-4 w-full max-w-sm rounded-3xl border border-gold/15 bg-night p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <Church size={24} weight="light" className="text-gold drop-shadow-glow" />
        <h2 id="church-invite-title" className="mt-4 text-lg font-semibold text-ivory">
          {t('inviteTitle', { church: invite.name })}
        </h2>
        {invite.litRecent > 0 && (
          <p className="mt-2 text-sm text-gold-light">{t('inviteLit', { count: invite.litRecent })}</p>
        )}
        {currentChurchName && (
          <p className="mt-2 text-sm text-ivory/45">{t('inviteSwitch', { church: currentChurchName })}</p>
        )}
        {failed && <p className="mt-2 text-sm text-gold-light">{t('loadFailed')}</p>}
        <div className="mt-8 flex flex-col gap-2">
          <button
            onClick={accept}
            disabled={joining}
            className={`${buttonBase} border border-gold/60 bg-gold/10 text-gold-light hover:bg-gold/15`}
          >
            <span className={joining ? 'animate-pulse' : undefined}>{t('setMine')}</span>
          </button>
          <button onClick={onDismiss} className={`${buttonBase} text-ivory/45 hover:bg-gold/5`}>
            {t('inviteLater')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
