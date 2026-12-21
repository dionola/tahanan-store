import { useEffect } from 'react'

type SeoInput = {
  title: string
  description?: string
  image?: string
  jsonLd?: Record<string, unknown>
}

function upsertMeta(attribute: 'name' | 'property', key: string, content: string): void {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
  if (!tag) {
    tag = document.createElement('meta')
    tag.setAttribute(attribute, key)
    document.head.appendChild(tag)
  }
  tag.content = content
}

export function useSeo({ title, description, image, jsonLd }: SeoInput): void {
  useEffect(() => {
    document.title = title
    if (description) {
      upsertMeta('name', 'description', description)
      upsertMeta('property', 'og:description', description)
    }
    upsertMeta('property', 'og:title', title)
    upsertMeta('property', 'og:type', jsonLd ? 'product' : 'website')
    if (image) {
      upsertMeta('property', 'og:image', image)
      upsertMeta('name', 'twitter:image', image)
    }

    const script = document.createElement('script')
    script.type = 'application/ld+json'
    if (jsonLd) script.textContent = JSON.stringify(jsonLd)
    document.head.appendChild(script)

    return () => {
      script.remove()
    }
  }, [title, description, image, jsonLd])
}
