import { Link } from 'react-router-dom'

export function Footer() {
  return (
    <footer className="bg-foreground text-background py-20 px-6">
      <div className="max-w-[1400px] mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-12 mb-20">
          <div className="md:col-span-6">
            <h2 className="text-6xl md:text-8xl font-bold tracking-tighter uppercase leading-[0.85]">
              Tahanan
            </h2>
            <div className="mt-8 max-w-md">
              <p className="text-background/60 uppercase text-xs tracking-widest mb-6 leading-relaxed">
                Home essentials selected for longevity, utility, and aesthetic permanence.
                Prices include VAT; delivery is quoted at checkout.
              </p>
              <p className="text-xs uppercase tracking-widest text-background/70">
                Demo store · Test payments only
              </p>
            </div>
          </div>

          <div className="md:col-span-6 grid grid-cols-2 gap-8 md:justify-end">
            <div className="space-y-4">
              <h3 className="text-[10px] font-bold tracking-widest uppercase text-background/70">Shop</h3>
              <ul className="space-y-2 text-sm uppercase tracking-widest font-medium">
                <li><Link to="/" className="hover:text-background/60 transition-colors">Catalog</Link></li>
                <li><Link to="/about" className="hover:text-background/60 transition-colors">About</Link></li>
                <li><Link to="/contact" className="hover:text-background/60 transition-colors">Contact</Link></li>
              </ul>
            </div>
            <div className="space-y-4">
              <h3 className="text-[10px] font-bold tracking-widest uppercase text-background/70">Help</h3>
              <ul className="space-y-2 text-sm uppercase tracking-widest font-medium">
                <li><Link to="/shipping" className="hover:text-background/60 transition-colors">Shipping</Link></li>
                <li><Link to="/returns" className="hover:text-background/60 transition-colors">Returns</Link></li>
                <li><Link to="/faq" className="hover:text-background/60 transition-colors">FAQ</Link></li>
                <li><Link to="/privacy" className="hover:text-background/60 transition-colors">Privacy</Link></li>
                <li><Link to="/wishlist" className="hover:text-background/60 transition-colors">Wishlist</Link></li>
              </ul>
            </div>
          </div>
        </div>

        <div className="flex flex-col md:flex-row justify-between items-center gap-8 pt-12 border-t border-background/10">
          <p className="text-[10px] tracking-widest uppercase font-bold text-background/70">
            © 2026 Tahanan. Metro Manila, Philippines.
          </p>
          <div aria-hidden="true" data-a11y-decorative className="text-5xl font-bold tracking-tighter uppercase opacity-10">Tahanan</div>
          <div className="flex items-center gap-4 text-[10px] tracking-widest uppercase font-bold text-background/70">
            <Link to="/contact" className="hover:text-background/60 transition-colors">Contact</Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
