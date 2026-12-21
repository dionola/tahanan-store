import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { imageURL, mediaURL } from '../lib/cms'
import { getBanners } from '../services/banner'
import type { Banner } from '../types/product'

const FALLBACK = {
  title: 'The Art of Living Well',
  eyebrow: 'Home essentials',
  body: 'A curated selection of home essentials designed for longevity, utility, and aesthetic permanence.',
  linkLabel: 'Shop the edit',
  linkUrl: '/#collection',
}

export function Hero() {
  const [banner, setBanner] = useState<Banner | null>(null)
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    getBanners()
      .then((banners) => setBanner(banners[0] ?? null))
      .catch(() => setBanner(null))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return (
      <section className="pt-32 pb-20 px-6 max-w-[1400px] mx-auto animate-pulse">
        <div className="h-24 w-4/5 bg-secondary mb-12" />
        <div className="h-[60vh] w-full bg-secondary" />
      </section>
    )
  }

  const content = banner
    ? {
        title: banner.title,
        eyebrow: banner.eyebrow ?? FALLBACK.eyebrow,
        body: banner.body ?? FALLBACK.body,
        linkLabel: banner.linkLabel ?? FALLBACK.linkLabel,
        linkUrl: banner.linkUrl ?? FALLBACK.linkUrl,
        image: banner.externalImageUrl
          ? imageURL(banner.externalImageUrl)
          : mediaURL(banner.image),
      }
    : { ...FALLBACK, image: null }

  return (
    <section className="pt-32 pb-20 px-6 max-w-[1400px] mx-auto">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-12 items-end">
        <div className="md:col-span-8">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-muted-foreground mb-4">
            {content.eyebrow}
          </p>
          <h1 className="text-6xl md:text-8xl lg:text-9xl font-bold tracking-tighter leading-[0.85] uppercase">
            {content.title}
          </h1>
        </div>
        <div className="md:col-span-4 pb-4">
          <p className="text-lg text-muted-foreground max-w-xs uppercase tracking-tight leading-snug">
            {content.body}
          </p>
        </div>
      </div>
      <div className="mt-12 h-[60vh] w-full bg-secondary overflow-hidden relative group">
        {content.image ? (
          <img
            src={content.image}
            alt={content.title}
            className="w-full h-full object-cover grayscale hover:grayscale-0 transition-all duration-700"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-secondary to-muted flex items-center justify-center">
            <span className="text-[10px] font-bold uppercase tracking-[0.4em] text-muted-foreground">
              Tahanan
            </span>
          </div>
        )}
        <div className="absolute inset-0 bg-black/10 group-hover:bg-transparent transition-colors" />
        <div className="absolute bottom-8 left-8">
          <button
            onClick={() => navigate(content.linkUrl)}
            className="bg-background text-foreground px-8 py-4 text-sm font-bold uppercase tracking-widest hover:invert transition-all duration-300"
          >
            {content.linkLabel}
          </button>
        </div>
      </div>
    </section>
  )
}
