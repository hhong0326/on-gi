'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useLocale } from 'next-intl';
import { useRouter } from '@/i18n/navigation';

import { usePrayerState, type ViewTab } from '@/hooks/usePrayerState';
import { useChurchMap } from '@/hooks/useChurchMap';
import { usePrayerNeighbors } from '@/hooks/usePrayerNeighbors';
import { useMyChurch } from '@/hooks/useMyChurch';
import { useNationGlow } from '@/hooks/useNationGlow';
import { appConfig } from '@/lib/app-config';
import { getPrayerAudio } from '@/lib/audio';
import { requestPosition } from '@/lib/bridge';
import { readPrayerLocation } from '@/lib/prayer-location';
import { promptInstall } from '@/lib/install';
import { useInstallKind } from '@/hooks/useInstallKind';
import { hasPostedTopicToday, nationName, nationOf, prayForNation } from '@/lib/nation';
import { fetchChurchInvite, setMyChurch, type ChurchInvite } from '@/lib/church';
import { clearPendingInvite, readPendingInvite } from '@/lib/church-invite';
import { createClient } from '@/lib/supabase/client';
import { LogoPulse } from '@/components/ui/LogoPulse';
import { PrayerOverlay } from '@/components/ui/PrayerOverlay';
import { TabBar } from '@/components/ui/TabBar';
import { HistoryView } from '@/components/ui/HistoryView';
import { PrayerCompleteModal } from '@/components/ui/PrayerCompleteModal';
import { SettingsView } from '@/components/ui/SettingsView';
import { EasterEggModal } from '@/components/ui/EasterEggModal';
import { ChurchView } from '@/components/church/ChurchView';
import { PrayerLocationSheet } from '@/components/ui/PrayerLocationSheet';
import { NationTopicsSheet } from '@/components/ui/NationTopicsSheet';
import { InstallGuideSheet } from '@/components/ui/InstallGuideSheet';
import { ChurchInviteSheet } from '@/components/church/ChurchInviteSheet';

// 내 교회가 없는 사람에게 기도 시작 시 안내는 하루 한 번만 (기기 로컬 기록)
const CHURCH_NUDGE_KEY = 'ongi-church-nudge-date';
const CHURCH_NUDGE_MS = 6000;

function takeDailyChurchNudge(): boolean {
  try {
    const today = new Date().toDateString();
    if (localStorage.getItem(CHURCH_NUDGE_KEY) === today) return false;
    localStorage.setItem(CHURCH_NUDGE_KEY, today);
    return true;
  } catch {
    return false;
  }
}

// 앱으로 설치 안내는 첫 기도를 마친 뒤 기기마다 한 번만
const INSTALL_NUDGE_KEY = 'ongi-install-nudge-seen';
const INSTALL_NUDGE_MS = 8000;

function takeInstallNudge(): boolean {
  try {
    if (localStorage.getItem(INSTALL_NUDGE_KEY)) return false;
    localStorage.setItem(INSTALL_NUDGE_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

// 나라를 누를 수 있다는 안내는 기기마다 처음 한 번만
const NATION_HINT_KEY = 'ongi-nation-hint-seen';
const NATION_HINT_DELAY_MS = 2500;
const NATION_HINT_MS = 7000;

function takeNationHint(): boolean {
  try {
    if (localStorage.getItem(NATION_HINT_KEY)) return false;
    localStorage.setItem(NATION_HINT_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

const MapboxView = dynamic(
  () => import('@/components/mapbox/MapboxView').then((m) => m.MapboxView),
  { ssr: false }
);

export default function MainPage() {
  const state = usePrayerState('home');
  const router = useRouter();
  const locale = useLocale();
  // 땅을 눌러 고른 나라(카드)와 지금 기도하는 나라 (0022)
  const [selectedNation, setSelectedNation] = useState<string | null>(null);
  const [prayerNationCode, setPrayerNationCode] = useState<string | null>(null);
  const [topicsNation, setTopicsNation] = useState<string | null>(null);
  const prayerNation = useMemo(() => nationOf(prayerNationCode), [prayerNationCode]);
  const [showSettings, setShowSettings] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [completedDuration, setCompletedDuration] = useState<number | null>(null);
  const [completedPrayerId, setCompletedPrayerId] = useState<string | null>(null);
  const [completedTogether, setCompletedTogether] = useState(0);
  const [completedNation, setCompletedNation] = useState<string | null>(null);
  // 기도 위치 고르기 시트 — 'start'는 고른 뒤 바로 기도 시작, 'settings'는 저장만 (0019)
  const [locationSheet, setLocationSheet] = useState<{ purpose: 'start' | 'settings'; step: 'intro' | 'map' } | null>(null);
  const [showChurch, setShowChurch] = useState(false);
  const [showChurchNudge, setShowChurchNudge] = useState(false);
  const [showEasterEgg, setShowEasterEgg] = useState(false);
  const [spinAvailable, setSpinAvailable] = useState(true);
  const [spinning, setSpinning] = useState(true);
  // 앱으로 설치 — 환경(설치 창/아이폰 안내/앱 안 브라우저)에 맞춰
  const installKind = useInstallKind();
  const [installGuide, setInstallGuide] = useState<'ios' | 'inapp' | null>(null);
  const [showInstallNudge, setShowInstallNudge] = useState(false);
  const startInstall = async () => {
    setShowInstallNudge(false);
    if (installKind === 'prompt') await promptInstall();
    else if (installKind === 'ios' || installKind === 'inapp') setInstallGuide(installKind);
  };
  const resumeSpinRef = useRef<(() => void) | null>(null);


  const handleTabChange = (tab: ViewTab) => {
    setShowChurch(false);
    if (tab === 'settings') {
      setShowSettings((v) => !v);
      setShowHistory(false);
    } else if (tab === 'history') {
      setShowHistory(true);
      setShowSettings(false);
    } else {
      setShowHistory(false);
      setShowSettings(false);
      state.setActiveTab(tab);
    }
  };

  // nation이 있으면 그 나라를 위한 기도, 없으면 일반 기도
  const handleTogglePrayer = async (nation: string | null = null) => {
    if (state.isPraying) {
      const endedNation = prayerNationCode;
      setPrayerNationCode(null);
      getPrayerAudio().stop();
      // Capture elapsed before state resets
      const elapsed = state.elapsedSeconds;
      // 마치는 순간 함께 기도하던 다른 사람 수 (완료 문구용)
      const together = state.points.filter((p) => p.isActive && !p.isUser).length;
      setShowChurchNudge(false);
      const endedPrayerId = await state.handleTogglePrayer();
      if (elapsed > 0) {
        setCompletedPrayerId(endedPrayerId);
        setCompletedTogether(together);
        // 오늘 이 나라에 이미 기도 제목을 나눴으면 완료 창에 입력칸을 두지 않는다
        setCompletedNation(endedNation && !hasPostedTopicToday(endedNation) ? endedNation : null);
        setCompletedDuration(elapsed);
      }
      refreshChurch();
      return;
    }
    setSelectedNation(null);
    setPrayerNationCode(nation);
    // 기도 위치: 처음이면 안내 시트, 현재 위치를 못 가져오면 지도 고르기로 (서울로 대신하지 않는다)
    const saved = readPrayerLocation();
    if (!saved) {
      setLocationSheet({ purpose: 'start', step: 'intro' });
      return;
    }
    if (saved.mode === 'manual') {
      await startPrayerAt({ lat: saved.lat, lng: saved.lng }, false, nation);
      return;
    }
    // 위치를 기다리는 동안 iOS 제스처 허용이 끝날 수 있어 음악은 먼저 튼다
    startAudio();
    const pos = await requestPosition();
    if (!pos) {
      getPrayerAudio().stop();
      setLocationSheet({ purpose: 'start', step: 'map' });
      return;
    }
    await startPrayerAt(pos, true, nation);
  };

  // 사용자 제스처 콜스택 안에서(await 이전) 재생해야 iOS 자동재생 정책을 통과한다
  // features.audio 플래그(app_config)로 배포 없이 켜고 끌 수 있다
  const startAudio = () => {
    if (appConfig.features.audio) getPrayerAudio().play();
  };

  // 나라를 위한 기도에는 교회 안내를 띄우지 않는다 (나라 이름·기도 제목 버튼과 겹친다)
  const startPrayerAt = async (pos: { lat: number; lng: number }, audioStarted = false, nation: string | null = null) => {
    if (!audioStarted) startAudio();
    if (!nation && churchLoaded && !myChurch && takeDailyChurchNudge()) setShowChurchNudge(true);
    await state.handleTogglePrayer(pos);
  };

  // 시트의 버튼을 누른 순간 음악을 튼다 (위치를 기다린 뒤엔 iOS가 막는다)
  const handleLocationGesture = () => {
    if (locationSheet?.purpose === 'start') startAudio();
  };

  const handleLocationChosen = (pos: { lat: number; lng: number }) => {
    const purpose = locationSheet?.purpose;
    setLocationSheet(null);
    if (purpose === 'start') startPrayerAt(pos, true, prayerNationCode);
  };

  const handleLocationClose = () => {
    // 현재 위치를 못 가져와 지도 고르기에서 닫으면 미리 튼 음악도 멈춘다
    if (locationSheet?.purpose === 'start') {
      getPrayerAudio().stop();
      setPrayerNationCode(null);
    }
    setLocationSheet(null);
  };

  const closeCompleteModal = useCallback(() => {
    setCompletedDuration(null);
    setCompletedPrayerId(null);
    setCompletedTogether(0);
    setCompletedNation(null);
    // 첫 기도를 마치면 "홈 화면에 두면 매일 기도하기 쉬워요"를 한 번
    if (installKind !== 'none' && takeInstallNudge()) setShowInstallNudge(true);
  }, [installKind, setShowInstallNudge]);
  useEffect(() => {
    if (!showInstallNudge) return;
    const hide = setTimeout(() => setShowInstallNudge(false), INSTALL_NUDGE_MS);
    return () => clearTimeout(hide);
  }, [showInstallNudge]);

  const openChurch = () => {
    setShowChurchNudge(false);
    setShowHistory(false);
    setShowSettings(true);
    setShowChurch(true);
  };

  useEffect(() => {
    if (!showChurchNudge) return;
    const timer = setTimeout(() => setShowChurchNudge(false), CHURCH_NUDGE_MS);
    return () => clearTimeout(timer);
  }, [showChurchNudge]);

  // 어떤 경로로든 기도가 끝나면 음악도 반드시 멈춘다 (버튼 핸들러의 stop은 즉시성용, 이건 상태 기반 보장)
  useEffect(() => {
    if (!state.isPraying) getPrayerAudio().stop();
  }, [state.isPraying]);

  useEffect(() => {
    return () => getPrayerAudio().stop();
  }, []);

  useEffect(() => {
    if (state.ready && !state.nickname) {
      router.push('/onboarding');
    }
  }, [state.ready, state.nickname, router]);

  // Render map immediately so the Mapbox chunk/WebGL/tiles load in parallel
  // with Supabase auth + data queries; only overlay UI waits for readiness.
  const uiReady = state.ready && !!state.nickname;

  // 처음 들어온 사람에게 "나라를 누르면 기도할 수 있어요"를 한 번 보여 준다
  const [showNationHint, setShowNationHint] = useState(false);
  useEffect(() => {
    if (!uiReady || state.isPraying) return;
    const show = setTimeout(() => {
      if (takeNationHint()) setShowNationHint(true);
    }, NATION_HINT_DELAY_MS);
    return () => clearTimeout(show);
  }, [uiReady, state.isPraying]);
  useEffect(() => {
    if (!showNationHint) return;
    const hide = setTimeout(() => setShowNationHint(false), NATION_HINT_MS);
    return () => clearTimeout(hide);
  }, [showNationHint]);

  const { church: myChurch, loaded: churchLoaded, refresh: refreshChurch } = useMyChurch(uiReady);
  const { churches: churchMarkers, refresh: refreshChurchMap } = useChurchMap(uiReady);
  const activePrayerId = state.isPraying ? state.points.find((p) => p.isUser && p.isActive)?.id ?? null : null;
  const neighborChurches = usePrayerNeighbors(activePrayerId);
  const { glow: nationGlow, refresh: refreshNationGlow } = useNationGlow(uiReady);

  // 기도가 시작되면 그 나라를 위해 기도했다고 남긴다.
  // 기도 행은 사용자당 하루 1개라 id가 하루 내내 같다 → 기도 id와 나라를 함께 보고 한 번씩만
  const recordedPrayerRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activePrayerId || !prayerNationCode) return;
    const key = `${activePrayerId}:${prayerNationCode}`;
    if (recordedPrayerRef.current === key) return;
    recordedPrayerRef.current = key;
    prayForNation(createClient(), prayerNationCode)
      .then(refreshNationGlow)
      .catch(() => {}); // 기록이 실패해도 기도는 그대로
  }, [activePrayerId, prayerNationCode, refreshNationGlow]);

  // 땅을 누르면 (기도 중이 아닐 때) 나라 카드. 기도 제목은 카드나 기도 중 라벨에서 연다
  const isPraying = state.isPraying;
  const handleNationClick = useCallback((code: string | null) => {
    setShowNationHint(false);
    if (isPraying) return;
    setSelectedNation(code);
  }, [isPraying, setShowNationHint]);
  const handleChurchChanged = async () => {
    await Promise.all([refreshChurch(), refreshChurchMap()]);
  };

  // 이미 가입한 사람이 교회 초대 링크로 들어왔으면 그 교회를 섬길지 묻는다 (0020)
  const [churchInvite, setChurchInvite] = useState<ChurchInvite | null>(null);
  const myChurchId = myChurch?.id ?? null;
  useEffect(() => {
    if (!uiReady || !churchLoaded) return;
    const code = readPendingInvite();
    if (!code) return;
    let cancelled = false;
    fetchChurchInvite(createClient(), code).then((inv) => {
      if (cancelled) return;
      if (!inv || inv.id === myChurchId) {
        clearPendingInvite();
        return;
      }
      setChurchInvite(inv);
    });
    return () => { cancelled = true; };
  }, [uiReady, churchLoaded, myChurchId]);

  const acceptChurchInvite = async () => {
    if (!churchInvite) return;
    await setMyChurch(createClient(), churchInvite.id);
    clearPendingInvite();
    setChurchInvite(null);
    await handleChurchChanged();
  };

  const dismissChurchInvite = () => {
    clearPendingInvite();
    setChurchInvite(null);
  };

  // Splash cover: 신규 유저(닉네임 없음)는 커버가 유지된 채 온보딩으로 넘어가
  // 지구본 깜빡임을 보지 않는다. uiReady 후 페이드아웃 → DOM 제거.
  const [splashGone, setSplashGone] = useState(false);
  useEffect(() => {
    if (!uiReady) return;
    const timeout = setTimeout(() => setSplashGone(true), 600);
    return () => clearTimeout(timeout);
  }, [uiReady]);

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-night">
      <div className="absolute inset-0 z-0">
        <MapboxView
          points={state.points}
          churches={churchMarkers}
          neighborChurches={neighborChurches}
          nationGlow={nationGlow}
          prayingNation={state.isPraying ? prayerNation : null}
          selectedNation={selectedNation}
          onNationClick={handleNationClick}
          isPraying={state.isPraying}
          userPosition={state.userPosition}
          onEasterEggClick={() => setShowEasterEgg(true)}
          onSpinAvailableChange={setSpinAvailable}
          onSpinningChange={setSpinning}
          resumeSpinRef={resumeSpinRef}
        />
      </div>

      {showSettings && (
        <SettingsView
          nickname={state.nickname}
          church={myChurch}
          onOpenChurch={() => setShowChurch(true)}
          onNicknameSaved={state.setNickname}
          onChangePrayerLocation={() => setLocationSheet({ purpose: 'settings', step: 'intro' })}
          installKind={installKind}
          onInstall={startInstall}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showChurch && (
        <ChurchView
          church={myChurch}
          onChurchChanged={handleChurchChanged}
          onClose={() => setShowChurch(false)}
        />
      )}

      {showHistory && (
        <HistoryView onClose={() => setShowHistory(false)} />
      )}

      {showEasterEgg && (
        <EasterEggModal onClose={() => setShowEasterEgg(false)} />
      )}

      {completedDuration !== null && (
        <PrayerCompleteModal
          durationSeconds={completedDuration}
          prayerId={completedPrayerId}
          togetherCount={completedTogether}
          nation={completedNation ? { code: completedNation, name: nationName(completedNation, locale) } : null}
          onClose={closeCompleteModal}
          onFindChurch={() => {
            closeCompleteModal();
            openChurch();
          }}
        />
      )}

      {churchInvite && (
        <ChurchInviteSheet
          invite={churchInvite}
          currentChurchName={myChurch?.name ?? null}
          onAccept={acceptChurchInvite}
          onDismiss={dismissChurchInvite}
        />
      )}

      {installGuide && <InstallGuideSheet kind={installGuide} onClose={() => setInstallGuide(null)} />}

      {topicsNation && (
        <NationTopicsSheet
          key={topicsNation}
          code={topicsNation}
          name={nationName(topicsNation, locale)}
          canWrite={state.isPraying && prayerNationCode === topicsNation}
          onClose={() => setTopicsNation(null)}
        />
      )}

      {locationSheet && (
        <PrayerLocationSheet
          key={`${locationSheet.purpose}-${locationSheet.step}`}
          initialStep={locationSheet.step}
          onGesture={handleLocationGesture}
          onChoose={handleLocationChosen}
          onClose={handleLocationClose}
        />
      )}

      {!splashGone && (
        <div
          className={`absolute inset-0 z-50 flex items-center justify-center bg-night transition-opacity duration-500 ease-weighted ${
            uiReady ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <LogoPulse />
        </div>
      )}

      {uiReady && (
        <div className="pointer-events-none absolute inset-0 z-10">
          <PrayerOverlay
            prayerCount={state.points.filter((p) => p.isActive).length}
            isPraying={state.isPraying}
            elapsedSeconds={state.elapsedSeconds}
            onTogglePrayer={() => handleTogglePrayer()}
            selectedNationName={selectedNation ? nationName(selectedNation, locale) : null}
            onPrayForNation={() => handleTogglePrayer(selectedNation)}
            onCloseNation={() => setSelectedNation(null)}
            onOpenNationTopics={() => setTopicsNation(state.isPraying ? prayerNationCode : selectedNation)}
            prayingNationName={state.isPraying && prayerNationCode ? nationName(prayerNationCode, locale) : null}
            locationHidden={state.locationHidden}
            nickname={state.nickname}
            showSpinButton={spinAvailable}
            onSpinClick={() => resumeSpinRef.current?.()}
            spinning={spinning}
            showChurchNudge={showChurchNudge}
            onChurchNudgeFind={openChurch}
            onChurchNudgeDismiss={() => setShowChurchNudge(false)}
            showNationHint={showNationHint && !state.isPraying && !selectedNation}
            onNationHintDismiss={() => setShowNationHint(false)}
            showInstallNudge={showInstallNudge && !state.isPraying}
            onInstall={startInstall}
            onInstallNudgeDismiss={() => setShowInstallNudge(false)}
          />
        </div>
      )}

      {/* 플로팅 탭바 — 기록/설정 패널(z-30) 위, 모달(z-50) 아래 */}
      {uiReady && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-40 mb-[env(safe-area-inset-bottom)] flex justify-center">
          <TabBar
            activeTab={showSettings ? 'settings' : showHistory ? 'history' : state.activeTab}
            onTabChange={handleTabChange}
          />
        </div>
      )}
    </div>
  );
}
