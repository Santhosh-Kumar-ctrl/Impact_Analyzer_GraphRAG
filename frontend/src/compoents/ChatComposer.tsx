import type { FormEvent, KeyboardEvent } from 'react'
import { ArrowUp, Square } from 'lucide-react'

interface ChatComposerProps {
  input: string
  loading: boolean
  onInputChange: (input: string) => void
  onSend: () => void
  onCancel: () => void
}

export function ChatComposer({
  input,
  loading,
  onInputChange,
  onSend,
  onCancel,
}: ChatComposerProps) {
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSend()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      onSend()
    }
  }

  return (
    <footer className="border-t border-[#edf0f5] bg-white px-4 py-3 md:px-8">
      <form
        onSubmit={handleSubmit}
        className="mx-auto flex max-w-3xl items-end gap-2 rounded-xl border border-[#dde3ef] bg-white p-2 shadow-sm focus-within:border-[#b5c0e8]"
      >
        <textarea
          value={input}
          onChange={(event) => onInputChange(event.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          maxLength={10_000}
          placeholder="Ask about a policy..."
          className="max-h-32 min-h-10 flex-1 resize-none border-0 bg-transparent px-2 py-2 text-sm text-[#26324a] outline-none placeholder:text-[#a1a9b8]"
        />
        {loading ? (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Stop response"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#e7eaf2] text-[#536079] hover:bg-[#dce1ec]"
          >
            <Square size={14} fill="currentColor" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send message"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#4f66db] text-white disabled:cursor-not-allowed disabled:bg-[#ccd3e4]"
          >
            <ArrowUp size={18} />
          </button>
        )}
      </form>
    </footer>
  )
}
