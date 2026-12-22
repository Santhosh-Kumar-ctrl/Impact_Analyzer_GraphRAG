import { Menu } from 'lucide-react'
import type { HealthResponse } from '../api'
import type { View } from './types'

interface AppHeaderProps {
  view: View
  health: HealthResponse | null
  onOpenMenu: () => void
}

export function AppHeader({ view, health, onOpenMenu }: AppHeaderProps) {
  return (
    <header className="flex h-16 items-center justify-between border-b border-[#e7eaf2] bg-white px-4 md:px-7">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Open navigation"
          className="rounded-md p-1.5 text-[#667188] md:hidden"
          onClick={onOpenMenu}
        >
          <Menu size={21} />
        </button>
        <h1 className="text-sm font-semibold text-[#29344d]">{view}</h1>
      </div>
      {health && (
        <span className="rounded-full border border-[#e5e9f2] bg-[#fafbfd] px-3 py-1 text-xs font-medium text-[#748096]">
          {health.status === 'healthy' ? 'Healthy' : 'Degraded'}
        </span>
      )}
    </header>
  )
}
