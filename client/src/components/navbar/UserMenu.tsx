import { User } from 'lucide-react'

import { UserMenuItems } from './userMenuItems'

interface UserMenuProps {
  isAuthenticated: boolean
  email?: string
  isOpen: boolean
  onToggle: () => void
  onClose: () => void
  onSignIn: () => void
  onSignOut: () => Promise<void>
  userDropdownRef: React.RefObject<HTMLDivElement | null>
}

export function UserMenu({
  isAuthenticated,
  email,
  isOpen,
  onToggle,
  onClose,
  onSignIn,
  onSignOut,
  userDropdownRef,
}: UserMenuProps) {
  if (!isAuthenticated) {
    return (
      <button
        onClick={onSignIn}
        className="p-2 hover:bg-secondary transition-colors rounded-full relative"
        title="Sign in"
        aria-label="Sign in"
      >
        <User className="w-5 h-5" />
      </button>
    )
  }

  return (
    <div className="relative" ref={userDropdownRef}>
      <button
        onClick={onToggle}
        className="p-2 hover:bg-secondary transition-colors rounded-full relative"
        title={email || 'Account'}
        aria-label={email || 'Account'}
      >
        <User className="w-5 h-5" />
        <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-green-500 rounded-full border-2 border-background" />
      </button>
      {isOpen && (
        <div className="absolute top-full right-0 mt-2 bg-background border border-border shadow-lg min-w-[240px] z-50">
          <div className="py-2">
            {email && (
              <div className="px-4 py-2 border-b border-border text-sm font-medium truncate">
                {email.startsWith('demo-') ? 'Your demo account' : email}
              </div>
            )}
            <UserMenuItems onNavigate={onClose} />
            <div className="border-t border-border my-1" />
            <button
              onClick={onSignOut}
              className="w-full text-left px-4 py-2 text-sm hover:bg-secondary transition-colors"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
