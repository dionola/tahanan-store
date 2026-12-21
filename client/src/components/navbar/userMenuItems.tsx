import { ExternalLink, Heart, ShoppingBag } from 'lucide-react'
import { Link } from 'react-router-dom'

import { CMS_URL } from '../../lib/cms'

export function UserMenuItems({ onNavigate }: { onNavigate: () => void }) {
  return (
    <>
      <Link
        to="/orders"
        onClick={onNavigate}
        className="flex items-center gap-2 w-full text-left px-4 py-2 text-sm hover:bg-secondary transition-colors"
      >
        <ShoppingBag className="w-4 h-4" />
        Orders
      </Link>
      <Link
        to="/wishlist"
        onClick={onNavigate}
        className="flex items-center gap-2 w-full text-left px-4 py-2 text-sm hover:bg-secondary transition-colors"
      >
        <Heart className="w-4 h-4" />
        Wishlist
      </Link>
      <a
        href={`${CMS_URL}/admin`}
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-2 w-full text-left px-4 py-2 text-sm hover:bg-secondary transition-colors"
      >
        <ExternalLink className="w-4 h-4" />
        Admin
      </a>
    </>
  )
}
