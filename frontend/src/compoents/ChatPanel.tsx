import { useEffect, useRef } from 'react'
import { Activity } from 'lucide-react'
import { ChatMessage } from './ChatMessage'
import type { ChatMessage as ChatMessageData } from './types'

const suggestions = [
  'Summarize the key policy requirements',
  'What are the attendance rules?',
  'Analyze the impact of changing an eligibility criterion',
]

interface ChatPanelProps {
  messages: ChatMessageData[]
  loading: boolean
  error: string
  onSuggestion: (suggestion: string) => void
}

export function ChatPanel({
  messages,
  loading,
  error,
  onSuggestion,
}: ChatPanelProps) {
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  return (
    <section className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
      <div className="mx-auto max-w-3xl">
        {messages.length === 0 ? (
          <div className="mx-auto mt-10 max-w-xl text-center md:mt-20">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#edf1ff] text-[#4f66db]">
              <Activity size={24} />
            </div>
            <h2 className="mt-5 text-2xl font-semibold tracking-tight text-[#202a40]">
              Policy Intelligence
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#7b8496]">
              Ask about policy documents or explore the impact of proposed changes.
            </p>
            <div className="mt-8 grid gap-2 text-left md:grid-cols-3">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => onSuggestion(suggestion)}
                  className="rounded-xl border border-[#e2e6ef] bg-white p-3 text-xs leading-5 text-[#59647a] transition hover:border-[#bdc7ea] hover:text-[#4057c7]"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {messages.map((message, index) => (
              <ChatMessage key={`${message.role}-${index}`} message={message} />
            ))}
            {loading && (
              <div className="flex gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#edf1ff] text-[#4f66db]">
                  <Activity size={16} />
                </div>
                <div className="flex items-center gap-1 rounded-2xl rounded-tl-md border border-[#e6e9f1] bg-white px-4 py-3">
                  {[0, 1, 2].map((dot) => (
                    <span
                      key={dot}
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#9aa4b8]"
                      style={{ animationDelay: `${dot * 150}ms` }}
                    />
                  ))}
                </div>
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-[#f1caca] bg-[#fff7f7] px-4 py-3 text-sm text-[#a33a3a]">
                {error}
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}
      </div>
    </section>
  )
}
