import { FileText, Network } from 'lucide-react'
import type { View } from './types'

interface PlaceholderViewProps {
  view: Exclude<View, 'Chat'>
}

export function PlaceholderView({ view }: PlaceholderViewProps) {
  const isGraph = view === 'Knowledge Graph'
  const Icon = isGraph ? Network : FileText

  return (
    <section className="flex flex-1 items-center justify-center px-6">
      <div className="max-w-sm text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#edf1ff] text-[#4f66db]">
          <Icon size={24} />
        </div>
        <h2 className="mt-5 text-xl font-semibold text-[#29344d]">{view}</h2>
        <p className="mt-2 text-sm leading-6 text-[#818b9d]">
          {isGraph
            ? 'Interactive graph exploration will be available in Phase 3.'
            : 'Document browsing and ingestion will be available in Phase 3.'}
        </p>
      </div>
    </section>
  )
}
