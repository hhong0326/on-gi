'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { HandsPraying } from '@phosphor-icons/react';
import { fetchPrayerContribution, levelProgress, type PrayerContribution } from '@/lib/church';
import { formatDuration, hasBatchim } from '@/lib/format';
import { addNationTopic, NATION_TOPIC_MAX, type NationTopicError } from '@/lib/nation';
import { createClient } from '@/lib/supabase/client';

interface PrayerCompleteModalProps {
  durationSeconds: number;
  prayerId: string | null;
  /** 기도를 마칠 때 함께 기도하던 다른 사람 수 */
  togetherCount: number;
  /** 나라를 위한 기도였으면 그 나라 — 마치면서 기도 제목을 바로 나눌 수 있다 (0022) */
  nation?: { code: string; name: string } | null;
  onClose: () => void;
  onFindChurch: () => void;
}

// 교회 기여·이번 주 기록이 있으면 읽을 시간이 더 필요해 자동 닫힘을 늘린다
const AUTO_CLOSE_MS = 3000;
const AUTO_CLOSE_WITH_CHURCH_MS = 5000;

// 하루 1행 규칙이라 이번 주 기도 행 수 = 이번 주 기도한 날 수
async function fetchWeekDays(): Promise<number | null> {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, error } = await createClient().rpc('get_my_prayer_stats', { p_period: 'week', p_timezone: timezone });
  if (error || !data) return null;
  const count = (data as { total_count?: number }).total_count;
  return typeof count === 'number' && count > 0 ? count : null;
}

export function PrayerCompleteModal({ durationSeconds, prayerId, togetherCount, nation = null, onClose, onFindChurch }: PrayerCompleteModalProps) {
  const t = useTranslations('prayer');
  const tn = useTranslations('nation');
  const locale = useLocale();
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<NationTopicError | null>(null);
  const th = useTranslations('history');
  const tch = useTranslations('church');
  const [contribution, setContribution] = useState<PrayerContribution | null>(null);
  const [weekDays, setWeekDays] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchWeekDays().then((n) => {
      if (!cancelled) setWeekDays(n);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!prayerId) return;
    let cancelled = false;
    fetchPrayerContribution(createClient(), prayerId).then((c) => {
      if (!cancelled) setContribution(c);
    });
    return () => { cancelled = true; };
  }, [prayerId]);

  const hasChurchInfo = (!!contribution && (!!contribution.church || contribution.neighborCount > 0)) || weekDays !== null;

  // 나라 기도는 기도 제목을 쓸 시간이 필요해 저절로 닫지 않는다
  useEffect(() => {
    if (nation) return;
    const timer = setTimeout(onClose, hasChurchInfo ? AUTO_CLOSE_WITH_CHURCH_MS : AUTO_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [onClose, hasChurchInfo, nation]);

  // 아멘: 기도 제목을 썼으면 나누고 닫는다. 비어 있으면 그냥 닫는다
  const handleAmen = async () => {
    const body = draft.trim();
    if (!nation || !body) {
      onClose();
      return;
    }
    if (posting) return;
    setPosting(true);
    setPostError(null);
    const err = await addNationTopic(createClient(), nation.code, body, locale);
    setPosting(false);
    if (err) {
      setPostError(err);
      return;
    }
    onClose();
  };

  const duration = formatDuration(durationSeconds, {
    seconds: th('seconds'),
    minutes: th('minutes'),
    hours: th('hours'),
  });
  const church = contribution?.church ?? null;
  const neighbors = contribution?.neighborCount ?? 0;

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-night/90">
      <div className="mx-8 flex w-full max-w-sm flex-col items-center rounded-3xl border border-gold/15 bg-night p-8 text-center">
        <HandsPraying size={48} weight="light" className="text-gold drop-shadow-glow" />
        <p className="mt-4 text-lg font-semibold text-ivory">
          {t('complete', {duration})}
        </p>
        <p className="mt-2 text-sm text-ivory/45">
          {t('completeMessage', { count: togetherCount })}
        </p>
        {weekDays !== null && (
          <p className="mt-4 rounded-full bg-gold/10 px-4 py-2 text-sm font-semibold text-gold-light">
            {t('weekDays', { count: weekDays })}
          </p>
        )}

        {church && (
          <div className="mt-6 flex w-full flex-col gap-2">
            <p className="text-sm font-semibold text-gold-light">{tch(hasBatchim(duration) ? 'added' : 'addedNoBatchim', { church: church.name, duration })}</p>
            <div className="h-1.5 overflow-hidden rounded-full bg-gold/15">
              <div className="h-full origin-left rounded-full bg-gold" style={{ transform: `scaleX(${levelProgress(church)})` }} />
            </div>
            {neighbors > 0 && <p className="text-xs text-ivory/45">{tch('neighbors', { count: neighbors })}</p>}
          </div>
        )}

        {!church && contribution && (
          <div className="mt-6 flex w-full flex-col items-center gap-3">
            {neighbors > 0 && <p className="text-sm text-gold-light">{tch('noChurchNeighbors', { count: neighbors })}</p>}
            <button
              onClick={onFindChurch}
              className="rounded-full px-3 py-2 text-xs text-gold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            >
              {tch('noChurchCta')}
            </button>
          </div>
        )}

        {nation && (
          <div className="mt-6 w-full rounded-2xl border border-gold/15 bg-gold/5 p-3 text-left">
            <label htmlFor="complete-nation-topic" className="text-xs text-ivory/45">{tn('completeTopicLabel')}</label>
            <textarea
              id="complete-nation-topic"
              value={draft}
              onChange={(e) => { setDraft(e.target.value.slice(0, NATION_TOPIC_MAX)); setPostError(null); }}
              placeholder={tn('completeTopicPlaceholder')}
              rows={2}
              maxLength={NATION_TOPIC_MAX}
              className="mt-1 w-full resize-none bg-transparent text-base text-ivory placeholder:text-ivory/30 focus:outline-none"
            />
            <div className="flex justify-end">
              <span className="font-mono text-xs text-ivory/30">{draft.length}/{NATION_TOPIC_MAX}</span>
            </div>
            {postError && <p className="mt-1 text-sm text-gold-light">{tn(`err.${postError}`)}</p>}
          </div>
        )}

        <div className="mt-6">
          <button
            onClick={handleAmen}
            disabled={posting}
            className="h-12 rounded-full border border-gold/30 bg-gold/10 px-8 text-base font-semibold text-gold-light transition-[background-color,transform] duration-300 ease-weighted hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98] disabled:opacity-40"
          >
            <span className={posting ? 'animate-pulse' : undefined}>{draft.trim() && nation ? tn('shareAndAmen') : t('amen')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
