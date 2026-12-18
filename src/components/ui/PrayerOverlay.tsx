'use client';

import { useState } from 'react';
import Image from 'next/image';
import {useLocale, useTranslations} from 'next-intl';
import { ArrowsClockwise, GlobeHemisphereEast, PencilSimple, SpeakerHigh, SpeakerSlash, X } from '@phosphor-icons/react';
import { appConfig } from '@/lib/app-config';
import { getPrayerAudio } from '@/lib/audio';
import { hasBatchim } from '@/lib/format';

interface PrayerOverlayProps {
  prayerCount: number;
  isPraying: boolean;
  elapsedSeconds: number;
  onTogglePrayer: () => void;
  nickname?: string | null;
  showSpinButton?: boolean;
  onSpinClick?: () => void;
  /** 지구본이 지금 도는지 — 돌리기 버튼을 켜진/꺼진 모양으로 */
  spinning?: boolean;
  // 내 교회가 없는 사람이 기도를 시작했을 때 보여주는 안내 (기도는 막지 않음)
  showChurchNudge?: boolean;
  onChurchNudgeFind?: () => void;
  onChurchNudgeDismiss?: () => void;
  /** 처음 한 번 "나라를 누르면 기도할 수 있어요" (0022) */
  showNationHint?: boolean;
  onNationHintDismiss?: () => void;
  /** 첫 기도를 마친 뒤 한 번 "앱으로 설치" 안내 */
  showInstallNudge?: boolean;
  onInstall?: () => void;
  onInstallNudgeDismiss?: () => void;
  // 땅을 눌러 고른 나라 (0022) — 이름이 있으면 시작 버튼 대신 나라 카드
  selectedNationName?: string | null;
  onPrayForNation?: () => void;
  onCloseNation?: () => void;
  /** 지금 기도하는 나라 이름 (기도 중 버튼 위에 표시) */
  prayingNationName?: string | null;
  /** 나라 기도 제목 열기 (카드의 나라 또는 기도 중인 나라) */
  onOpenNationTopics?: () => void;
  /** 서버가 이 지역의 좌표를 저장하지 않았다 (0028) — 내 불빛이 지도에 없는 까닭을 한 줄로 알린다 */
  locationHidden?: boolean;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

const ICON_BUTTON =
  'absolute right-6 flex h-12 w-12 items-center justify-center rounded-full text-ivory/70 transition-[color,transform] duration-300 ease-weighted hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-95';

export function PrayerOverlay({
  prayerCount,
  isPraying,
  elapsedSeconds,
  onTogglePrayer,
  nickname,
  showSpinButton = false,
  onSpinClick,
  spinning = false,
  showChurchNudge = false,
  onChurchNudgeFind,
  onChurchNudgeDismiss,
  showNationHint = false,
  onNationHintDismiss,
  showInstallNudge = false,
  onInstall,
  onInstallNudgeDismiss,
  selectedNationName = null,
  onPrayForNation,
  onCloseNation,
  prayingNationName = null,
  locationHidden = false,
  onOpenNationTopics,
}: PrayerOverlayProps) {
  const tn = useTranslations('nation');
  const tinst = useTranslations('install');
  const locale = useLocale();
  // 한국어 조사: "북한을 / 미국을 / 브라질을 / 중국을" — 받침에 따라 을/를
  const forNation = (name: string) =>
    tn('prayingFor', { nation: name, particle: locale === 'ko' ? (hasBatchim(name) ? '을' : '를') : '' });
  const t = useTranslations('prayer');
  const tch = useTranslations('church');
  const tc = useTranslations('common');
  const [audioMuted, setAudioMuted] = useState(() =>
    typeof window === 'undefined' ? false : getPrayerAudio().isMuted()
  );

  const handleToggleMute = () => {
    const next = !audioMuted;
    getPrayerAudio().setMuted(next);
    setAudioMuted(next);
  };

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col">
      {/* Header */}
      <header className="pointer-events-auto flex items-center justify-between px-6 pt-16 pb-4">
        <div className="drop-shadow-glow-sm">
          <Image src="/logo-en-sm.svg" alt="ON-GI" width={57} height={20} />
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-gold" />
            </span>
            <span className="font-mono text-xs text-ivory/70">{prayerCount}</span>
          </div>
          {nickname && (
            <span className="text-xs text-ivory/45">{nickname}{tc('nicknameSuffix')}</span>
          )}
        </div>
      </header>

      {/* Spacer */}
      <div className="flex-1" />

      {/* 우리 교회 안내 */}
      {showChurchNudge && (
        <div className="pointer-events-auto mx-6 mb-3 flex items-center gap-3 rounded-2xl border border-gold/20 bg-night/80 py-3 pl-4 pr-2 backdrop-blur-md motion-safe:animate-[nudge-in_500ms_cubic-bezier(0.22,1,0.36,1)]">
          <p className="flex-1 text-sm text-ivory/70">{tch('nudge')}</p>
          <button
            onClick={onChurchNudgeFind}
            className="shrink-0 rounded-full bg-gold/15 px-3 py-2 text-xs font-semibold text-gold-light transition-colors duration-300 ease-weighted hover:bg-gold/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            {tch('nudgeCta')}
          </button>
          <button
            onClick={onChurchNudgeDismiss}
            aria-label={tch('nudgeDismiss')}
            className="shrink-0 rounded-full p-2 text-ivory/45 transition-colors duration-300 ease-weighted hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* 앱으로 설치 안내 (첫 기도를 마친 뒤 한 번) */}
      {showInstallNudge && !showChurchNudge && (
        <div className="pointer-events-auto mx-6 mb-3 flex items-center gap-3 rounded-2xl border border-gold/20 bg-night/80 py-3 pl-4 pr-2 backdrop-blur-md motion-safe:animate-[nudge-in_500ms_cubic-bezier(0.22,1,0.36,1)]">
          <p className="flex-1 text-sm text-ivory/70">{tinst('nudge')}</p>
          <button
            onClick={onInstall}
            className="h-12 shrink-0 rounded-full bg-gold/15 px-4 text-xs font-semibold text-gold-light transition-colors duration-300 ease-weighted hover:bg-gold/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            {tinst('nudgeCta')}
          </button>
          <button
            onClick={onInstallNudgeDismiss}
            aria-label={tinst('close')}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ivory/45 transition-colors duration-300 ease-weighted hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* 나라를 누를 수 있다는 안내 (처음 한 번) */}
      {showNationHint && !showChurchNudge && !showInstallNudge && (
        <div className="pointer-events-auto mx-6 mb-3 flex items-center gap-3 rounded-2xl border border-gold/20 bg-night/80 py-3 pl-4 pr-2 backdrop-blur-md motion-safe:animate-[nudge-in_500ms_cubic-bezier(0.22,1,0.36,1)]">
          <GlobeHemisphereEast size={20} className="shrink-0 text-gold" />
          <p className="flex-1 text-sm text-ivory/70">{tn('tapHint')}</p>
          <button
            onClick={onNationHintDismiss}
            aria-label={tn('close')}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ivory/45 transition-colors duration-300 ease-weighted hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* 나라 카드 — 땅을 누르면 그 나라를 위해 기도할지 묻는다 (0022) */}
      {selectedNationName && !isPraying && (
        <div className="pointer-events-auto mb-[env(safe-area-inset-bottom)] px-6 pb-24">
        <div
          role="dialog"
          aria-labelledby="nation-card-title"
          className="rounded-3xl border border-gold/20 bg-night/85 p-4 backdrop-blur-md motion-safe:animate-[nudge-in_500ms_cubic-bezier(0.22,1,0.36,1)]"
        >
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <h2 id="nation-card-title" className="text-lg font-semibold text-ivory">{selectedNationName}</h2>
              <p className="mt-1 text-sm text-ivory/70">{tn('cardHint')}</p>
            </div>
            <button
              onClick={onCloseNation}
              aria-label={tn('close')}
              className="-mr-2 -mt-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ivory/45 transition-colors duration-300 ease-weighted hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            >
              <X size={16} />
            </button>
          </div>
          <button
            onClick={onPrayForNation}
            className="mt-4 h-12 w-full rounded-full border border-gold/60 bg-gold/10 text-base font-semibold text-gold-light transition-[background-color,transform] duration-300 ease-weighted hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98]"
          >
            {tn('pray')}
          </button>
          <button
            onClick={onOpenNationTopics}
            className="mt-2 h-12 w-full rounded-full text-sm text-ivory/70 transition-colors duration-300 ease-weighted hover:bg-gold/10 hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            {tn('viewTopics')}
          </button>
        </div>
        </div>
      )}

      {/* 숨김 지역 안내 — 안전을 약속하지 않고 사실만 알린다 (0028) */}
      {isPraying && locationHidden && (
        <p className="mx-6 mb-2 self-center rounded-full bg-night/60 px-4 py-2 text-center text-xs text-ivory/70 backdrop-blur-md">{t('locationHidden')}</p>
      )}

      {/* 기도하는 나라 — 기도 제목은 기도하는 동안 바로 나눌 수 있다 */}
      {isPraying && prayingNationName && (
        <div className="pointer-events-auto mb-2 flex flex-col items-center gap-1">
          <p className="text-sm text-gold-light drop-shadow-glow-sm">{forNation(prayingNationName)}</p>
          <button
            onClick={onOpenNationTopics}
            className="flex h-12 items-center gap-2 rounded-full border border-gold/30 bg-night/60 px-5 text-sm font-semibold text-gold-light backdrop-blur-md transition-[background-color,border-color,transform] duration-300 ease-weighted hover:border-gold/60 hover:bg-gold/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98]"
          >
            <PencilSimple size={16} /> {tn('shareTopic')}
          </button>
        </div>
      )}

      {/* CTA Button — pb-24: 하단 플로팅 탭바(bottom-4 + 높이 64px) 위로 16px 간격 */}
      {!(selectedNationName && !isPraying) && (
      <div className="pointer-events-auto relative mb-[env(safe-area-inset-bottom)] flex items-center justify-center px-6 pb-24">
        <button
          onClick={onTogglePrayer}
          className={`h-12 rounded-full px-8 text-base font-semibold transition-[background-color,border-color,color,transform] duration-300 ease-weighted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98] ${
            isPraying
              ? 'bg-gold text-night'
              : 'border border-gold/30 bg-night/60 text-gold-light backdrop-blur-md hover:border-gold/60 hover:bg-gold/10'
          }`}
        >
          {isPraying ? t('stop', {time: formatTime(elapsedSeconds)}) : t('start')}
        </button>

        {/* Audio mute toggle (praying only, audio feature enabled) */}
        {isPraying && appConfig.features.audio && (
          <button
            onClick={handleToggleMute}
            className={ICON_BUTTON}
            aria-label={audioMuted ? t('soundOn') : t('soundOff')}
          >
            {audioMuted ? <SpeakerSlash size={24} /> : <SpeakerHigh size={24} />}
          </button>
        )}

        {/* Spin resume button */}
        {showSpinButton && !isPraying && (
          <button
            onClick={onSpinClick}
            className={spinning ? `${ICON_BUTTON.replace('text-ivory/70', 'text-gold')} drop-shadow-glow-sm` : ICON_BUTTON}
            aria-label={tc('spinGlobe')}
            aria-pressed={spinning}
          >
            <ArrowsClockwise size={24} />
          </button>
        )}
      </div>
      )}
    </div>
  );
}
