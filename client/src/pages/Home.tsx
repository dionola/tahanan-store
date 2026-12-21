import { Hero } from "../components/Hero"
import { ProductGrid } from "../components/ProductGrid"
import { useSeo } from "../lib/seo"

export default function Home() {
  useSeo({
    title: 'Tahanan — Home essentials',
    description:
      'Home essentials selected for longevity, utility, and aesthetic permanence. VAT-inclusive prices and secure checkout.',
  })
  return (
    <>
      <Hero />
      <ProductGrid defaultFiltersOpen={true} />
    </>
  )
}
