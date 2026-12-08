import type { Metadata } from 'next';
import { setRequestLocale, getTranslations } from 'next-intl/server';

import { JoinRedirect } from '@/components/church/JoinRedirect';
import { LogoPulse } from '@/components/ui/LogoPulse';

interface JoinPageProps {
  params: Promise<{ locale: string; code: string }>;
}

// 교회 초대 링크 (0020). 공유 미리보기는 일반 문구 — 교회 이름은 로그인 뒤 RPC로만 본다
export async function generateMetadata({ params }: JoinPageProps): Promise<Metadata> {
  const { locale, code } = await params;
  const t = await getTranslations({ locale, namespace: 'meta' });
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://on-gi-five.vercel.app';

  return {
    title: t('title'),
    description: t('churchInviteDescription'),
    robots: { index: false },
    openGraph: {
      title: t('title'),
      description: t('churchInviteDescription'),
      url: `${siteUrl}/${locale}/join/${code}`,
      siteName: t('title'),
      type: 'website',
      images: [{ url: `${siteUrl}/og-image.png`, width: 1200, height: 630, alt: t('title') }],
    },
    twitter: {
      card: 'summary_large_image',
      title: t('title'),
      description: t('churchInviteDescription'),
      images: [`${siteUrl}/og-image.png`],
    },
  };
}

export default async function JoinPage({ params }: JoinPageProps) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-night px-6">
      <LogoPulse />
      <JoinRedirect code={code} />
    </div>
  );
}
