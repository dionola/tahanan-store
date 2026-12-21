import { Link } from 'react-router-dom'
import { Heart, ShoppingBag, User } from 'lucide-react'

interface MobileMenuProps {
  isAuthenticated: boolean
  isOpen: boolean
  onClose: () => void
  onSignIn: () => void
}

export function MobileMenu({ isAuthenticated, isOpen, onClose, onSignIn }: MobileMenuProps) {
  if (!isOpen) return null

  return (
    <div className="md:hidden border-t border-border bg-background">
      <div className="px-6 py-4 space-y-4">
        <Link to="/#collection" onClick={onClose} className="block text-sm font-medium uppercase tracking-widest text-muted-foreground hover:text-foreground">
          Catalog
        </Link>
        <Link to="/about" onClick={onClose} className="block text-sm font-medium uppercase tracking-widest text-muted-foreground hover:text-foreground">
          About
        </Link>
        <Link to="/contact" onClick={onClose} className="block text-sm font-medium uppercase tracking-widest text-muted-foreground hover:text-foreground">
          Contact
        </Link>
        <div className="border-t border-border pt-4 mt-4">
          {isAuthenticated ? (
            <>
              <Link to="/orders" onClick={onClose} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground py-1">
                <ShoppingBag className="w-4 h-4" />
                Orders
              </Link>
              <Link to="/wishlist" onClick={onClose} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground py-1">
                <Heart className="w-4 h-4" />
                Wishlist
              </Link>
            </>
          ) : (
            <button onClick={onSignIn} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground py-1">
              <User className="w-4 h-4" />
              Sign in
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
