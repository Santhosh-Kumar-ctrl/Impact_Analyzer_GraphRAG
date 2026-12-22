import {
  Activity,
  FileText,
  MessageSquareText,
  Network,
  Plus,
  X,
} from 'lucide-react'
import type { HealthResponse } from '../api'
import type { View } from './types'

interface SidebarProps {
  view: View
  health: HealthResponse | null
  menuOpen: boolean
  onNavigate: (view: View) => void
  onNewChat: () => void
  onClose: () => void
}

const navItems = [
  { label: 'Chat' as View, icon: MessageSquareText },
  { label: 'Knowledge Graph' as View, icon: Network },
  { label: 'Documents' as View, icon: FileText },
]

export function Sidebar({
  view,
  health,
  menuOpen,
  onNavigate,
  onNewChat,
  onClose,
}: SidebarProps) {
  return (
    <>
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-[260px] flex-col border-r border-[#e7eaf2] bg-white transition-transform md:static md:translate-x-0 ${
          menuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between px-5">
          <button
            type="button"
            onClick={onNewChat}
            className="flex items-center gap-2 text-[15px] font-semibold text-[#1d2942]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#4f66db] text-white">
              <Activity size={18} strokeWidth={2.2} />
            </span>
            Impact Analyzer
          </button>
          <button
            type="button"
            aria-label="Close navigation"
            className="md:hidden"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 pt-3">
          {navItems.map(({ label, icon: Icon }) => (
            <button
              key={label}
              type="button"
              onClick={() => onNavigate(label)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition ${
                view === label
                  ? 'bg-[#eef1ff] text-[#4057c7]'
                  : 'text-[#657087] hover:bg-[#f5f7fb] hover:text-[#26324a]'
              }`}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={onNewChat}
          className="m-3 flex items-center justify-center gap-2 rounded-lg border border-[#dde3ef] px-3 py-2.5 text-sm font-semibold text-[#46536d] hover:bg-[#f8f9fc]"
        >
          <Plus size={17} />
          New conversation
        </button>

        <div className="border-t border-[#edf0f5] px-5 py-4">
          <div className="flex items-center gap-2 text-xs text-[#7c8799]">
            <span
              className={`h-2 w-2 rounded-full ${
                health?.status === 'healthy' ? 'bg-[#49b88a]' : 'bg-[#e5a14c]'
              }`}
            />
            {health?.status === 'healthy'
              ? 'Services operational'
              : 'Service status unavailable'}
          </div>
        </div>
      </aside>

      {menuOpen && (
        <button
          type="button"
          aria-label="Close navigation overlay"
          className="fixed inset-0 z-20 bg-[#111827]/20 md:hidden"
          onClick={onClose}
        />
      )}
    </>
  )
}
