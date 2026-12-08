'use client'

import { useEffect, useRef, useState, useCallback, useSyncExternalStore } from 'react'
import { useRouter } from '@/i18n/navigation'
import { useTranslations } from 'next-intl'
import Image from 'next/image'
import dynamic from 'next/dynamic'
import { createClient } from '@/lib/supabase/client'
import { ensureAnonymousSession } from '@/lib/supabase/anonymous-auth'
import { LanguageSelector } from '@/components/ui/LanguageSelector'
import { hasBatchim } from '@/lib/format'
import { appConfig, loadAppConfig } from '@/lib/app-config'
import { fetchChurchInvite, setMyChurch, type ChurchInvite } from '@/lib/church'
import { clearPendingInvite, readPendingInvite } from '@/lib/church-invite'
import type { PrayerPoint } from '@/types/prayer'
import { feedRowToPoint } from '@/types/prayer'

// 이름을 받기 전에 이 앱이 무엇인지 보여 준다 — 실제 지구본과 실시간 불빛을 흐리게 깐다 (0019)
const MapboxView = dynamic(
  () => import('@/components/mapbox/MapboxView').then((m) => m.MapboxView),
  { ssr: false }
)
const HAS_MAP = !!process.env.NEXT_PUBLIC_MAPBOX_TOKEN
// 숫자가 작으면 빈 방처럼 읽혀서 숫자 없이 말한다 (로스트 2차)
const MIN_ACTIVE_TO_SHOW = 3
const MIN_RECENT_TO_SHOW = 30

// 닉네임 빈칸 타이핑 데모 — 입력란임을 안내 문구 없이 시각적으로 알려준다
const DEMO_START_MS = 600
const DEMO_TYPE_MS = 180
const DEMO_HOLD_MS = 1400
const DEMO_DELETE_MS = 90
const DEMO_PAUSE_MS = 500

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function subscribeReducedMotion(onChange: () => void) {
  const mql = window.matchMedia(REDUCED_MOTION_QUERY)
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  )
}

// 한글 등 전각 문자는 2ch로 계산해 밑줄 폭을 글자에 맞춘다
function widthInCh(text: string): number {
  return Math.max([...text].reduce((w, c) => w + (c.charCodeAt(0) > 255 ? 2 : 1), 0), 4)
}

function Starfield() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animationId: number

    const stars: { x: number; y: number; r: number; opacity: number; speed: number }[] = []

    function resize() {
      if (!canvas) return
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
    }

    function initStars() {
      stars.length = 0
      const count = Math.floor((canvas!.width * canvas!.height) / 4000)
      for (let i = 0; i < count; i++) {
        stars.push({
          x: Math.random() * canvas!.width,
          y: Math.random() * canvas!.height,
          r: Math.random() * 1.2 + 0.3,
          opacity: Math.random() * 0.6 + 0.2,
          speed: Math.random() * 0.005 + 0.002,
        })
      }
    }

    function draw() {
      if (!ctx || !canvas) return
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      const now = Date.now()
      for (const star of stars) {
        const flicker = Math.sin(now * star.speed) * 0.3 + 0.7
        ctx.beginPath()
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255, 255, 240, ${star.opacity * flicker})`
        ctx.fill()
      }

      animationId = requestAnimationFrame(draw)
    }

    resize()
    initStars()
    draw()

    window.addEventListener('resize', () => {
      resize()
      initStars()
    })

    return () => {
      cancelAnimationFrame(animationId)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-0 pointer-events-none"
    />
  )
}

export default function OnboardingPage() {
  const t = useTranslations('onboarding')
  const tc = useTranslations('common')
  const [nickname, setNickname] = useState('')
  const [loading, setLoading] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [previewPoints, setPreviewPoints] = useState<PrayerPoint[]>([])
  // 교회 초대 링크로 왔으면 그 교회 (0020)
  const [invite, setInvite] = useState<ChurchInvite | null>(null)
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)

  // 데모는 사용자가 빈칸에 처음 포커스하는 순간 영구 중단
  const [demoStopped, setDemoStopped] = useState(false)
  const [demoText, setDemoText] = useState('')
  const reducedMotion = usePrefersReducedMotion()
  const demoNamesKey = (t.raw('demoNames') as string[]).join('\n')
  const demoActive = !demoStopped && nickname === ''

  useEffect(() => {
    if (!demoActive || reducedMotion) return
    const names = demoNamesKey.split('\n').filter(Boolean)
    if (names.length === 0) return

    let timer: ReturnType<typeof setTimeout>
    let nameIndex = 0
    let length = 0
    let deleting = false

    const tick = () => {
      const chars = [...names[nameIndex]]
      if (!deleting) {
        length += 1
        setDemoText(chars.slice(0, length).join(''))
        if (length === chars.length) {
          deleting = true
          timer = setTimeout(tick, DEMO_HOLD_MS)
        } else {
          timer = setTimeout(tick, DEMO_TYPE_MS)
        }
      } else {
        length -= 1
        setDemoText(chars.slice(0, length).join(''))
        if (length === 0) {
          deleting = false
          nameIndex = (nameIndex + 1) % names.length
          timer = setTimeout(tick, DEMO_PAUSE_MS)
        } else {
          timer = setTimeout(tick, DEMO_DELETE_MS)
        }
      }
    }

    timer = setTimeout(tick, DEMO_START_MS)
    return () => clearTimeout(timer)
  }, [demoActive, reducedMotion, demoNamesKey])

  // 모션 축소 설정이면 애니메이션 없이 첫 예시 이름을 흐리게 고정 표시
  const shownDemo = reducedMotion ? demoNamesKey.split('\n')[0] : demoText
  const sentenceName = nickname || (demoActive ? shownDemo : '')

  useEffect(() => {
    async function init() {
      const session = await ensureAnonymousSession()
      if (!session) return

      // Already onboarded → go to main
      const supabase = createClient()
      const { data } = await supabase
        .from('users')
        .select('nickname')
        .eq('id', session.user.id)
        .single()

      if (data && data.nickname !== '기도자') {
        router.replace('/')
        return
      }

      setAuthReady(true)

      // 미리보기 피드·초대한 교회 — 실패해도 온보딩은 그대로
      const inviteCode = readPendingInvite()
      const [, { data: feed }, invited] = await Promise.all([
        loadAppConfig(supabase),
        supabase.rpc('get_prayer_feed'),
        inviteCode ? fetchChurchInvite(supabase, inviteCode) : Promise.resolve(null),
      ])
      if (feed && feed.length > 0) setPreviewPoints([...feed].reverse().map(feedRowToPoint))
      if (invited) setInvite(invited)
      else if (inviteCode) clearPendingInvite()
    }
    init()
  }, [router])

  const handleSubmit = useCallback(async () => {
    const trimmed = nickname.trim()
    if (!trimmed || loading || !authReady) return

    setLoading(true)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('No user session')

      const { error } = await supabase
        .from('users')
        .update({ nickname: trimmed })
        .eq('id', user.id)

      if (error) throw error
      // 초대받은 교회를 섬기는 교회로 — 실패해도 가입은 진행 (교회는 나중에 찾을 수 있다)
      if (invite) {
        await setMyChurch(supabase, invite.id).catch(() => {})
        clearPendingInvite()
      }
      router.push('/')
    } catch (err) {
      console.error('Failed to update nickname:', err)
      setLoading(false)
    }
  }, [nickname, loading, authReady, router, invite])

  const isValid = nickname.trim().length >= 1
  const activeNow = previewPoints.filter((p) => p.isActive).length
  const recentCount = previewPoints.length

  return (
    <div className="relative min-h-dvh flex flex-col items-center justify-center bg-night px-6">
      {HAS_MAP ? (
        <>
          <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
            <MapboxView points={previewPoints} hideLabels />
          </div>
          <div className="pointer-events-none fixed inset-0 z-0 bg-night/60" aria-hidden="true" />
        </>
      ) : (
        <Starfield />
      )}

      <div className="relative z-10 flex flex-col items-center text-center w-full max-w-sm">
        {/* Logo */}
        <div className="mb-10 drop-shadow-glow">
          <Image src="/logo-en-lg.svg" alt="ON-GI" width={113} height={40} priority />
        </div>

        {/* 초대 링크로 왔으면 그 교회, 아니면 지금 지구본 위의 기도 */}
        {invite ? (
          <div className="mb-4 flex flex-col items-center gap-1">
            <p className="flex items-center gap-2 text-sm font-semibold text-gold-light">
              <span className="h-2 w-2 animate-pulse rounded-full bg-gold drop-shadow-glow" aria-hidden="true" />
              {t('invitedBy', { church: invite.name })}
            </p>
            {invite.litRecent > 0 && (
              <p className="text-xs text-ivory/45">{t('invitedLit', { count: invite.litRecent })}</p>
            )}
          </div>
        ) : (
        <p className={`mb-4 flex items-center gap-2 text-sm text-gold-light transition-opacity duration-300 ease-weighted ${recentCount > 0 ? 'opacity-100' : 'opacity-0'}`}>
          <span className="h-2 w-2 animate-pulse rounded-full bg-gold drop-shadow-glow" aria-hidden="true" />
          {activeNow >= MIN_ACTIVE_TO_SHOW
            ? t('liveNow', { count: activeNow })
            : recentCount >= MIN_RECENT_TO_SHOW
              ? t('liveRecent', { count: recentCount, days: appConfig.decay.days })
              : t('liveQuiet')}
        </p>
        )}

        {/* Description */}
        <p className="text-base text-ivory/70 mb-12">
          {t('tagline1')}
          <br />
          {t('tagline2')}
        </p>

        {/* Nickname input as inline Bible verse */}
        <div className="flex items-baseline justify-center flex-wrap gap-x-1 text-lg text-ivory mb-2">
          <label className="relative inline-flex justify-center">
            <input
              ref={inputRef}
              type="text"
              value={nickname}
              onChange={(e) => {
                if ([...e.target.value].length <= 10) setNickname(e.target.value)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSubmit()
              }}
              onFocus={() => setDemoStopped(true)}
              className="max-w-40 border-b-2 border-gold/60 bg-transparent text-center text-lg text-gold-light caret-gold-light outline-none transition-colors duration-300 ease-weighted focus:border-gold"
              // 입력(또는 데모) 길이에 따라 실시간으로 늘어나는 폭 — 동적 값이라 style 유지
              // 데모 중엔 깜빡이는 캐럿이 밑줄 밖으로 나가지 않게 1ch 여유
              style={{ width: `${widthInCh(sentenceName) + (demoActive && !reducedMotion ? 1 : 0)}ch` }}
            />
            {demoActive && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center text-lg text-gold-light/50"
              >
                {shownDemo}
                {!reducedMotion && <span className="ml-0.5 h-6 w-0.5 animate-pulse bg-gold-light/70" />}
              </span>
            )}
          </label>
          <span>{t(hasBatchim(sentenceName) ? 'verseBatchim' : 'verse')}</span>
        </div>

        {/* Bible verse reference */}
        <p className="text-xs text-ivory/30 mb-16">
          {t('verseRef')}
        </p>

        {/* Submit button */}
        <button
          onClick={handleSubmit}
          disabled={!isValid || loading || !authReady}
          className={`h-12 rounded-full border px-8 text-base font-semibold transition-[background-color,border-color,color,opacity,transform] duration-300 ease-weighted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/60 active:scale-[0.98] disabled:cursor-default ${
            isValid
              ? 'border-gold/60 bg-gold/10 text-gold-light hover:bg-gold/15'
              : 'border-gold/15 text-ivory/30'
          } ${isValid && authReady ? 'opacity-100' : 'opacity-40'}`}
        >
          <span className={loading ? 'animate-pulse' : undefined}>{t('join')}</span>
        </button>
      </div>

      {/* Language selector */}
      <div className="absolute bottom-8 z-10">
        <LanguageSelector />
      </div>
    </div>
  )
}
