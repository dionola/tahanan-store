import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Menu, ShoppingCart, X } from 'lucide-react'

import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import { AuthModal } from './AuthModal'
import { CartSheet } from './CartSheet'
import { MobileMenu } from './navbar/MobileMenu'
import { UserMenu } from './navbar/UserMenu'

export function Navbar() {
  const [isCartOpen, setIsCartOpen] = useState(false)
  const [isAuthOpen, setIsAuthOpen] = useState(false)
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const { count } = useCart()
  const { customer, isAuthenticated, signOut } = useAuth()
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <nav className="fixed top-0 w-full z-50 bg-background/80 backdrop-blur-md border-b border-border">
      <div className="max-w-[1400px] mx-auto px-6 h-20 flex items-center justify-between">
        <div className="flex items-center gap-12">
          <Link to="/" className="text-2xl font-bold tracking-tighter uppercase">
            Tahanan
          </Link>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium uppercase tracking-widest text-muted-foreground">
            <Link to="/#collection" className="hover:text-foreground transition-colors underline-offset-4 hover:underline">
              Catalog
            </Link>
            <Link to="/about" className="hover:text-foreground transition-colors underline-offset-4 hover:underline">
              About
            </Link>
            <Link to="/contact" className="hover:text-foreground transition-colors underline-offset-4 hover:underline">
              Contact
            </Link>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <UserMenu
            isAuthenticated={isAuthenticated}
            email={customer?.email}
            isOpen={isUserMenuOpen}
            onToggle={() => setIsUserMenuOpen((open) => !open)}
            onClose={() => setIsUserMenuOpen(false)}
            onSignIn={() => setIsAuthOpen(true)}
            onSignOut={async () => {
              await signOut()
              setIsUserMenuOpen(false)
            }}
            userDropdownRef={menuRef}
          />
          <button
            onClick={() => setIsCartOpen(true)}
            className="p-2 hover:bg-secondary transition-colors rounded-full relative"
            aria-label={count > 0 ? `Open bag, ${count} ${count === 1 ? 'item' : 'items'}` : 'Open bag'}
          >
            <ShoppingCart className="w-5 h-5" />
            {count > 0 && (
              <span aria-hidden="true" className="absolute top-0 right-0 w-4 h-4 bg-primary text-[10px] text-primary-foreground flex items-center justify-center rounded-full font-bold">
                {count}
              </span>
            )}
          </button>
          <button
            onClick={() => setIsMobileMenuOpen((open) => !open)}
            className="md:hidden p-2 hover:bg-secondary transition-colors rounded-full"
            aria-label="Open menu"
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>
      <MobileMenu
        isAuthenticated={isAuthenticated}
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        onSignIn={() => {
          setIsMobileMenuOpen(false)
          setIsAuthOpen(true)
        }}
      />
      <CartSheet isOpen={isCartOpen} onClose={() => setIsCartOpen(false)} />
      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
    </nav>
  )
}
