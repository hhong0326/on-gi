'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocale, useTranslations } from 'next-intl';
import { Flag, Trash, X } from '@phosphor-icons/react';

import { formatRelativeTime } from '@/lib/format';
import {
  addNationTopic,
  deleteNationTopic,
  fetchNationTopics,
  NATION_TOPIC_MAX,
  NATION_TOPICS_PAGE,
  reportNationTopic,
  type NationTopic,
  type NationTopicError,
} from '@/lib/nation';
import { createClient } from '@/lib/supabase/client';
import { LogoPulse } from '@/components/ui/LogoPulse';

interface NationTopicsSheetProps {
  code: string;
  name: string;
  /** 지금 이 나라를 위해 기도 중이면 기도 제목을 나눌 수 있다 */
  canWrite: boolean;
  onClose: () => void;
}

// 나라를 위한 열린 기도 제목 (0022). 쓴 사람 이름 없이, 읽는 사람 언어로
export function NationTopicsSheet({ code, name, canWrite, onClose }: NationTopicsSheetProps) {
  const t = useTranslations('nation');
  const ttime = useTranslations('time');
  const locale = useLocale();
  const [topics, setTopics] = useState<NationTopic[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<NationTopicError | null>(null);
  const [showOriginal, setShowOriginal] = useState<Set<string>>(new Set());
  const [confirmReport, setConfirmReport] = useState<string | null>(null);
  const [reported, setReported] = useState<Set<string>>(new Set());

  const timeLabels = {
    justNow: ttime('justNow'),
    minutesAgo: ttime('minutesAgo', { n: '{n}' }),
    hoursAgo: ttime('hoursAgo', { n: '{n}' }),
    daysAgo: ttime('daysAgo', { n: '{n}' }),
  };

  const load = useCallback(async (before?: string) => {
    try {
      const page = await fetchNationTopics(createClient(), code, locale, before);
      setTopics((prev) => (before && prev ? [...prev, ...page] : page));
      setHasMore(page.length === NATION_TOPICS_PAGE);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
      setTopics((prev) => prev ?? []);
    }
  }, [code, locale]);

  // 처음 열 때 첫 페이지
  useEffect(() => {
    let cancelled = false;
    fetchNationTopics(createClient(), code, locale)
      .then((page) => {
        if (cancelled) return;
        setTopics(page);
        setHasMore(page.length === NATION_TOPICS_PAGE);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadFailed(true);
        setTopics([]);
      });
    return () => { cancelled = true; };
  }, [code, locale]);

  const post = async () => {
    const body = draft.trim();
    if (!body || posting) return;
    setPosting(true);
    setPostError(null);
    const err = await addNationTopic(createClient(), code, body, locale);
    setPosting(false);
    if (err) {
      setPostError(err);
      return;
    }
    setDraft('');
    await load();
  };

  const remove = async (topic: NationTopic) => {
    try {
      await deleteNationTopic(createClient(), topic, code);
      setTopics((prev) => prev?.filter((x) => x.id !== topic.id) ?? null);
    } catch {
      // 다시 시도할 수 있게 그대로 둔다
    }
  };

  const report = async (id: string) => {
    setConfirmReport(null);
    try {
      await reportNationTopic(createClient(), id);
      setReported((prev) => new Set(prev).add(id));
    } catch {
      // 다시 시도할 수 있게 그대로 둔다
    }
  };

  const toggleOriginal = (id: string) => {
    setShowOriginal((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const smallButton =
    'flex h-12 items-center gap-1 rounded-full px-3 text-xs text-ivory/45 transition-colors duration-300 ease-weighted hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby="nation-topics-title">
      <div className="fixed inset-0 bg-night/80" onClick={onClose} />
      <div className="relative mx-4 mb-4 flex max-h-[80dvh] w-full max-w-sm flex-col rounded-3xl border border-gold/15 bg-night pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start gap-2 p-6 pb-4">
          <div className="flex-1">
            <h2 id="nation-topics-title" className="text-lg font-semibold text-ivory">{t('topicsTitle', { nation: name })}</h2>
            <p className="mt-1 text-sm text-ivory/45">{t('topicsHint')}</p>
          </div>
          <button
            onClick={onClose}
            aria-label={t('close')}
            className="-mr-2 -mt-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ivory/45 transition-colors duration-300 ease-weighted hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
          >
            <X size={16} />
          </button>
        </div>

        {/* 나누기 */}
        <div className="px-6">
          {canWrite ? (
            <div className="rounded-2xl border border-gold/15 bg-gold/5 p-3">
              <label htmlFor="nation-topic-input" className="sr-only">{t('composePlaceholder')}</label>
              <textarea
                id="nation-topic-input"
                value={draft}
                onChange={(e) => { setDraft(e.target.value.slice(0, NATION_TOPIC_MAX)); setPostError(null); }}
                placeholder={t('composePlaceholder')}
                rows={2}
                maxLength={NATION_TOPIC_MAX}
                // 기도 중 "기도 제목 나누기"로 열었을 때 바로 쓸 수 있게
                autoFocus
                className="w-full resize-none bg-transparent text-base text-ivory placeholder:text-ivory/30 focus:outline-none"
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-ivory/30">{draft.length}/{NATION_TOPIC_MAX}</span>
                <button
                  onClick={post}
                  disabled={!draft.trim() || posting}
                  className="h-12 rounded-full border border-gold/60 bg-gold/10 px-6 text-sm font-semibold text-gold-light transition-[background-color,transform] duration-300 ease-weighted hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98] disabled:opacity-40"
                >
                  <span className={posting ? 'animate-pulse' : undefined}>{t('post')}</span>
                </button>
              </div>
              {postError && <p className="mt-2 text-sm text-gold-light">{t(`err.${postError}`)}</p>}
            </div>
          ) : (
            <p className="rounded-2xl border border-gold/10 px-4 py-3 text-sm text-ivory/45">{t('prayToShare')}</p>
          )}
        </div>

        {/* 목록 */}
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto px-6">
          {topics === null ? (
            <div className="flex justify-center py-8"><LogoPulse /></div>
          ) : topics.length === 0 ? (
            <p className="py-8 text-center text-sm text-ivory/45">{loadFailed ? t('loadFailed') : t('topicsEmpty')}</p>
          ) : (
            <ul className="flex flex-col">
              {topics.map((topic) => {
                const original = showOriginal.has(topic.id);
                return (
                  <li key={topic.id} className="border-t border-gold/10 py-3 first:border-t-0">
                    <p className="text-base leading-relaxed text-ivory" lang={original || !topic.translated ? topic.lang : locale}>
                      {original ? topic.original : topic.body}
                    </p>
                    <div className="-ml-3 mt-1 flex flex-wrap items-center">
                      <span className="px-3 text-xs text-ivory/30">{formatRelativeTime(topic.createdAt, timeLabels)}</span>
                      {topic.translated && (
                        <button onClick={() => toggleOriginal(topic.id)} className={smallButton}>
                          {original ? t('showTranslation') : t('showOriginal')}
                        </button>
                      )}
                      {topic.isMine ? (
                        <button onClick={() => remove(topic)} className={smallButton}>
                          <Trash size={14} /> {t('delete')}
                        </button>
                      ) : reported.has(topic.id) ? (
                        <span className="px-3 text-xs text-ivory/30">{t('reportDone')}</span>
                      ) : confirmReport === topic.id ? (
                        <>
                          <button onClick={() => report(topic.id)} className={`${smallButton} text-gold-light`}>{t('reportConfirm')}</button>
                          <button onClick={() => setConfirmReport(null)} className={smallButton}>{t('cancel')}</button>
                        </>
                      ) : (
                        <button onClick={() => setConfirmReport(topic.id)} className={smallButton} aria-label={t('report')}>
                          <Flag size={14} /> {t('report')}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {hasMore && topics && topics.length > 0 && (
            <button
              onClick={() => load(topics[topics.length - 1].createdAt)}
              className="mb-2 h-12 w-full rounded-full text-sm text-ivory/70 transition-colors duration-300 ease-weighted hover:bg-gold/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
            >
              {t('more')}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
