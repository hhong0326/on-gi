'use client';

import { useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { ArrowLeft, Crosshair, MapPin, X } from '@phosphor-icons/react';

import { requestPosition } from '@/lib/bridge';
import { readPrayerLocation, writePrayerLocation } from '@/lib/prayer-location';

const ChurchPinMap = dynamic(
  () => import('@/components/church/ChurchPinMap').then((m) => m.ChurchPinMap),
  { ssr: false }
);

// 지도 고르기 첫 중심 — 이전에 고른 곳이 없으면 서울 (그대로 저장되지 않고 사용자가 핀을 맞춘다)
const DEFAULT_CENTER = { lat: 37.5665, lng: 126.978 };
const PICK_ZOOM = 5;

type LatLng = { lat: number; lng: number };

interface PrayerLocationSheetProps {
  /** 'map'이면 바로 지도 고르기로 연다 (현재 위치를 못 가져왔을 때) */
  initialStep?: 'intro' | 'map';
  /** 버튼을 누른 순간(await 이전)에 불린다 — iOS는 제스처 안에서만 소리 재생을 허용한다 */
  onGesture?: () => void;
  onChoose: (position: LatLng) => void;
  onClose: () => void;
}

// 기도 위치 안내 + 현재 위치 / 지도에서 직접 고르기 (0019).
// 권한 창을 띄우기 전에 왜 필요한지, 얼마나 흐리게 저장되는지 먼저 말한다
export function PrayerLocationSheet({ initialStep = 'intro', onGesture, onChoose, onClose }: PrayerLocationSheetProps) {
  const t = useTranslations('location');
  const [step, setStep] = useState<'intro' | 'map'>(initialStep);
  const [locating, setLocating] = useState(false);
  const [denied, setDenied] = useState(initialStep === 'map');
  const centerRef = useRef<LatLng | null>(null);
  const [mapCenter] = useState<LatLng>(() => {
    const saved = readPrayerLocation();
    return saved?.mode === 'manual' ? { lat: saved.lat, lng: saved.lng } : DEFAULT_CENTER;
  });

  const useCurrent = async () => {
    onGesture?.();
    setLocating(true);
    const pos = await requestPosition();
    setLocating(false);
    if (!pos) {
      setDenied(true);
      setStep('map');
      return;
    }
    writePrayerLocation({ mode: 'gps' });
    onChoose(pos);
  };

  const confirmMap = () => {
    onGesture?.();
    const c = centerRef.current ?? mapCenter;
    writePrayerLocation({ mode: 'manual', lat: c.lat, lng: c.lng });
    onChoose(c);
  };

  const buttonBase =
    'flex h-12 w-full items-center justify-center gap-2 rounded-full text-base font-semibold transition-[background-color,transform] duration-300 ease-weighted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98] disabled:opacity-40';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby="prayer-location-title">
      <div className="fixed inset-0 bg-night/80" onClick={onClose} />
      <div className="relative mx-4 mb-4 w-full max-w-sm rounded-3xl border border-gold/15 bg-night p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mb-4 flex items-center justify-between">
          {step === 'map' && !denied ? (
            <button
              onClick={() => setStep('intro')}
              aria-label={t('back')}
              className="-ml-2 flex h-12 w-12 items-center justify-center rounded-full text-ivory/70 transition-colors duration-300 ease-weighted hover:bg-gold/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98]"
            >
              <ArrowLeft size={20} weight="light" />
            </button>
          ) : (
            <MapPin size={24} weight="light" className="text-gold drop-shadow-glow" />
          )}
          <button
            onClick={onClose}
            aria-label={t('close')}
            className="-mr-2 flex h-12 w-12 items-center justify-center rounded-full text-ivory/45 transition-colors duration-300 ease-weighted hover:bg-gold/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98]"
          >
            <X size={20} weight="light" />
          </button>
        </div>

        <h2 id="prayer-location-title" className="text-lg font-semibold text-ivory">{t('title')}</h2>

        {step === 'intro' ? (
          <>
            <p className="mt-2 text-sm text-ivory/70">{t('body')}</p>
            <div className="mt-8 flex flex-col gap-2">
              <button
                onClick={useCurrent}
                disabled={locating}
                className={`${buttonBase} border border-gold/60 bg-gold/10 text-gold-light hover:bg-gold/15`}
              >
                <Crosshair size={20} weight="light" />
                <span className={locating ? 'animate-pulse' : undefined}>{locating ? t('locating') : t('useCurrent')}</span>
              </button>
              <button
                onClick={() => setStep('map')}
                className={`${buttonBase} text-gold hover:bg-gold/5`}
              >
                <MapPin size={20} weight="light" />
                {t('pickOnMap')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-ivory/70">{denied ? t('denied') : t('mapHint')}</p>
            <div className="mt-4">
              <ChurchPinMap center={mapCenter} centerRef={centerRef} zoom={PICK_ZOOM} />
            </div>
            <p className="mt-2 text-xs text-ivory/45">{t('privacy')}</p>
            <button
              onClick={confirmMap}
              className={`${buttonBase} mt-6 border border-gold/60 bg-gold/10 text-gold-light hover:bg-gold/15`}
            >
              {t('confirm')}
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
