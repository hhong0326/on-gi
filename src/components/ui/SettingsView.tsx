'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import {useTranslations} from 'next-intl';
import { CaretRight } from '@phosphor-icons/react';
import { churchArtSrc, churchInviteUrl, type MyChurch } from '@/lib/church';
import { readPrayerLocation } from '@/lib/prayer-location';
import type { InstallKind } from '@/lib/install';
import { createClient } from '@/lib/supabase/client';
import { LanguageSelector } from '@/components/ui/LanguageSelector';

interface SettingsViewProps {
  nickname: string | null;
  church: MyChurch | null;
  onOpenChurch: () => void;
  onNicknameSaved: (nickname: string) => void;
  onChangePrayerLocation: () => void;
  /** 앱으로 설치하는 길 — 'none'이면 줄을 숨긴다 */
  installKind?: InstallKind;
  onInstall?: () => void;
  onClose: () => void;
}

export function SettingsView({ nickname, church, onOpenChurch, onNicknameSaved, onChangePrayerLocation, installKind = 'none', onInstall, onClose }: SettingsViewProps) {
  const t = useTranslations('settings');
  const ti = useTranslations('install');
  const tch = useTranslations('church');
  const levelNames = (tch.raw('levels') as { name: string }[]).map((l) => l.name);
  const tc = useTranslations('common');
  const [editingNickname, setEditingNickname] = useState(false);
  const [newNickname, setNewNickname] = useState('');
  const [nicknameSaving, setNicknameSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  // 위치 시트가 닫히면 부모가 다시 그려 새 값을 읽는다
  const prayerLocation = readPrayerLocation();
  const prayerLocationLabel = !prayerLocation
    ? t('prayerLocationUnset')
    : prayerLocation.mode === 'gps' ? t('prayerLocationGps') : t('prayerLocationManual');

  const handleNicknameUpdate = async () => {
    const trimmed = newNickname.trim();
    if (!trimmed || trimmed.length > 10 || nicknameSaving) return;
    setNicknameSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await supabase.from('users').update({ nickname: trimmed }).eq('id', user.id);
      onNicknameSaved(trimmed);
    }
    setNicknameSaving(false);
    setEditingNickname(false);
  };

  // 교회가 없으면 먼저 교회 등록을 권한다 — 나중에 / 앱 링크만 복사도 고를 수 있다 (0020)
  const [inviteChoice, setInviteChoice] = useState(false);

  const handleShareInvite = () => {
    if (!church) {
      setInviteChoice(true);
      return;
    }
    copyLink(churchInviteUrl(window.location.origin, church.inviteCode));
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    // HistoryView와 동일 프레임 — 전체 화면 + 스크롤 영역 pb-24로 플로팅 탭바 공간 확보
    <div className="absolute inset-0 z-30 flex flex-col bg-night">
      {/* Header */}
      <header className="flex items-center justify-between px-6 pt-16 pb-4">
        <h2 className="text-lg font-semibold text-ivory">{t('title')}</h2>
        <button onClick={onClose} className="rounded-full px-3 py-2 text-sm text-ivory/45 transition-colors duration-300 ease-weighted hover:text-ivory focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60">{t('close')}</button>
      </header>

      <div className="flex-1 overflow-y-auto px-6 pb-24">
        {/* 우리 교회 */}
        <button
          onClick={onOpenChurch}
          className="mb-4 flex w-full items-center gap-4 rounded-2xl border border-gold/10 bg-gold/5 p-4 text-left transition-colors duration-300 ease-weighted hover:bg-gold/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
        >
          <Image src={churchArtSrc(church?.level ?? 1)} alt="" width={64} height={48} unoptimized className={`h-12 w-16 shrink-0 ${church ? '' : 'opacity-40'}`} />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-gold">{tch('title')}</p>
            {church ? (
              <>
                <p className="truncate text-base font-semibold text-ivory">{church.name}</p>
                <p className="text-xs text-ivory/45">{tch('levelLabel', { level: church.level, name: levelNames[church.level - 1] ?? '' })}</p>
              </>
            ) : (
              <p className="text-sm text-ivory/70">{tch('settingsNone')}</p>
            )}
          </div>
          {church ? (
            <CaretRight size={16} className="shrink-0 text-ivory/45" />
          ) : (
            <span className="shrink-0 rounded-full bg-gold px-3 py-2 text-xs font-semibold text-night">{tch('settingsFind')}</span>
          )}
        </button>

        {/* Account */}
        <div className="mb-4 rounded-2xl border border-gold/10 bg-gold/5 p-4">
          <p className="mb-3 text-xs font-semibold text-gold">{t('account')}</p>

          {/* Nickname */}
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm text-ivory/70">{t('nickname')}</span>
            {editingNickname ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newNickname}
                  onChange={(e) => { if ([...e.target.value].length <= 10) setNewNickname(e.target.value); }}
                  className="w-24 rounded-full border border-gold/30 bg-night px-3 py-2 text-xs text-ivory caret-gold-light outline-none focus-visible:border-gold/60"
                  autoFocus
                  onKeyDown={(e) => { if (e.key === 'Enter') handleNicknameUpdate(); }}
                />
                <button onClick={handleNicknameUpdate} className="rounded-full bg-gold px-3 py-2 text-xs font-semibold text-night transition-opacity duration-300 ease-weighted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98] disabled:opacity-40" disabled={nicknameSaving}>
                  <span className={nicknameSaving ? 'animate-pulse' : undefined}>{t('save')}</span>
                </button>
                <button onClick={() => setEditingNickname(false)} className="rounded-full bg-gold/10 px-3 py-2 text-xs text-ivory/70 transition-colors duration-300 ease-weighted hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60">
                  {t('cancel')}
                </button>
              </div>
            ) : (
              <button
                onClick={() => { setNewNickname(nickname ?? ''); setEditingNickname(true); }}
                className="rounded-full bg-gold/10 px-3 py-2 text-xs text-ivory/70 transition-colors duration-300 ease-weighted hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60"
              >
                {nickname}{tc('nicknameSuffix')}
              </button>
            )}
          </div>

          {/* Invite link share */}
          <div className="flex items-center justify-between">
            <span className="text-sm text-ivory/70">{t('invite')}</span>
            <button onClick={handleShareInvite} className="rounded-full bg-gold/10 px-3 py-2 text-xs text-ivory/70 transition-colors duration-300 ease-weighted hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60">
              {copied ? t('inviteCopied') : t('inviteCopy')}
            </button>
          </div>
        </div>

        {/* Language */}
        <div className="mb-4 rounded-2xl border border-gold/10 bg-gold/5 p-4">
          <p className="mb-3 text-xs font-semibold text-gold">{t('language')}</p>
          <div className="flex items-center justify-between">
            <span className="text-sm text-ivory/70">{t('appLanguage')}</span>
            <LanguageSelector variant="inline" />
          </div>
          {installKind !== 'none' && (
            <div className="mt-3 flex items-center justify-between">
              <span className="text-sm text-ivory/70">{ti('settingsLabel')}</span>
              <button onClick={onInstall} className="rounded-full bg-gold/10 px-3 py-2 text-xs text-ivory/70 transition-colors duration-300 ease-weighted hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98]">
                {installKind === 'prompt' ? ti('install') : ti('howTo')}
              </button>
            </div>
          )}
        </div>

        {/* Privacy notice */}
        <div className="mb-4 rounded-2xl border border-gold/10 bg-gold/5 p-4">
          <p className="mb-3 text-xs font-semibold text-gold">{t('privacy')}</p>
          <div className="mb-3 flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-sm text-ivory/70">{t('prayerLocation')}</span>
              <span className="text-xs text-ivory/45">{prayerLocationLabel}</span>
            </div>
            <button onClick={onChangePrayerLocation} className="rounded-full bg-gold/10 px-3 py-2 text-xs text-ivory/70 transition-colors duration-300 ease-weighted hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98]">
              {t('prayerLocationChange')}
            </button>
          </div>
          <p className="text-xs text-ivory/45">
            {t('privacyNotice')}
          </p>
        </div>
      </div>

      {inviteChoice && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby="invite-choice-title">
          <div className="fixed inset-0 bg-night/80" onClick={() => setInviteChoice(false)} />
          <div className="relative mx-4 mb-4 w-full max-w-sm rounded-3xl border border-gold/15 bg-night p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <h2 id="invite-choice-title" className="text-lg font-semibold text-ivory">{tch('inviteNoChurchTitle')}</h2>
            <p className="mt-2 text-sm text-ivory/70">{tch('inviteNoChurchBody')}</p>
            <div className="mt-8 flex flex-col gap-2">
              <button
                onClick={() => { setInviteChoice(false); onOpenChurch(); }}
                className="flex h-12 w-full items-center justify-center rounded-full border border-gold/60 bg-gold/10 text-base font-semibold text-gold-light transition-[background-color,transform] duration-300 ease-weighted hover:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98]"
              >
                {tch('inviteNoChurchFind')}
              </button>
              <button
                onClick={() => { setInviteChoice(false); copyLink(window.location.origin); }}
                className="flex h-12 w-full items-center justify-center rounded-full text-base text-gold transition-[background-color,transform] duration-300 ease-weighted hover:bg-gold/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98]"
              >
                {tch('inviteAppOnly')}
              </button>
              <button
                onClick={() => setInviteChoice(false)}
                className="flex h-12 w-full items-center justify-center rounded-full text-base text-ivory/45 transition-[background-color,transform] duration-300 ease-weighted hover:bg-gold/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98]"
              >
                {tch('inviteLater')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
