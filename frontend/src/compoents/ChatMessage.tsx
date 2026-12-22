import { Activity } from 'lucide-react'
import type { ChatMessage as ChatMessageData } from './types'

function categoryLabel(category: string) {
  return category
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

interface ChatMessageProps {
  message: ChatMessageData
}

export function ChatMessage({ message }: ChatMessageProps) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[82%] rounded-2xl rounded-tr-md bg-[#4f66db] px-4 py-3 text-sm leading-6 text-white">
          {message.content}
        </div>
      </div>
    )
  }

  const response = message.response
  return (
    <div className="flex gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#edf1ff] text-[#4f66db]">
        <Activity size={16} />
      </div>
      <div className="min-w-0 flex-1">
        {response && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#edf1ff] px-2.5 py-1 text-[11px] font-semibold text-[#5368c5]">
              {categoryLabel(response.classification.category)}
            </span>
            <span className="text-[11px] text-[#9aa3b2]">
              {Math.round(response.classification.confidence * 100)}% confidence
            </span>
          </div>
        )}
        <div className="rounded-2xl rounded-tl-md border border-[#e6e9f1] bg-white px-4 py-3 text-sm leading-7 text-[#38445a] shadow-[0_2px_8px_rgba(36,44,67,0.03)]">
          {message.content}
        </div>

        {response?.impact && (
          <div className="mt-3 rounded-xl border border-[#e3e7f0] bg-[#fbfcff] p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-[#29344d]">Impact analysis</h3>
              {!response.impact.entities_found && (
                <span className="text-xs text-[#a16c32]">Entity not found</span>
              )}
            </div>
            {[response.impact.direct_impacts, response.impact.indirect_impacts].map(
              (items, groupIndex) => (
                <div key={groupIndex} className="mb-3 last:mb-0">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#949dac]">
                    {groupIndex === 0 ? 'Direct impacts' : 'Indirect impacts'}
                  </p>
                  {items.length === 0 ? (
                    <p className="text-xs text-[#919aaa]">No impacts identified</p>
                  ) : (
                    <div className="space-y-2">
                      {items.map((item, index) => (
                        <div
                          key={`${item.affected_entity}-${index}`}
                          className="rounded-lg border border-[#edf0f5] bg-white p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-medium text-[#34405a]">
                              {item.affected_entity}
                            </p>
                            <span className="shrink-0 rounded bg-[#f1f3f8] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#737f94]">
                              {item.severity}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-5 text-[#7d8798]">
                            {item.relationship_path}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ),
            )}
          </div>
        )}

        {response?.sources && response.sources.length > 0 && (
          <details className="mt-3 rounded-xl border border-[#e6e9f1] bg-white px-4 py-3">
            <summary className="cursor-pointer text-xs font-semibold text-[#667188]">
              {response.sources.length} source{response.sources.length === 1 ? '' : 's'}
            </summary>
            <div className="mt-3 space-y-3">
              {response.sources.map((source, index) => (
                <div
                  key={`${source.source_file}-${index}`}
                  className="border-l-2 border-[#dfe4f1] pl-3"
                >
                  <p className="text-xs font-semibold text-[#4d5a70]">
                    {source.source_file}
                    {source.source_pages.length > 0 &&
                      ` · Page ${source.source_pages.join(', ')}`}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-[#7b8495]">
                    {source.excerpt}
                  </p>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  )
}
