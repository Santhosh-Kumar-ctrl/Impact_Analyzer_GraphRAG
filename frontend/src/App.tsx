import { useEffect, useState } from 'react'
import { api } from './api'
import type { ChatHistoryMessage, HealthResponse } from './api'
import { AppHeader } from './compoents/AppHeader'
import { ChatComposer } from './compoents/ChatComposer'
import { ChatPanel } from './compoents/ChatPanel'
import { PlaceholderView } from './compoents/PlaceholderView'
import { Sidebar } from './compoents/Sidebar'
import type { ChatMessage, View } from './compoents/types'

function App() {
  const [view, setView] = useState<View>('Chat')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    api.health().then(setHealth).catch(() => {
      setHealth({ status: 'degraded', dependencies: {}, collection_count: null })
    })
  }, [])

  const sendMessage = async (messageText: string) => {
    const text = messageText.trim()
    if (!text || loading) return

    const history: ChatHistoryMessage[] = messages.map(({ role, content }) => ({
      role,
      content,
    }))
    setMessages((current) => [...current, { role: 'user', content: text }])
    setInput('')
    setError('')
    setLoading(true)

    try {
      const response = await api.chat({ message: text, history })
      setMessages((current) => [
        ...current,
        { role: 'assistant', content: response.answer, response },
      ])
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The chat request failed.')
    } finally {
      setLoading(false)
    }
  }

  const startNewChat = () => {
    setMessages([])
    setError('')
    setView('Chat')
  }

  const handleNavigate = (nextView: View) => {
    setView(nextView)
    setMenuOpen(false)
  }

  return (
    <div className="min-h-screen bg-[#f5f7fb] md:flex">
      <Sidebar
        view={view}
        health={health}
        menuOpen={menuOpen}
        onNavigate={handleNavigate}
        onNewChat={startNewChat}
        onClose={() => setMenuOpen(false)}
      />

      <main className="flex min-h-screen min-w-0 flex-1 flex-col">
        <AppHeader
          view={view}
          health={health}
          onOpenMenu={() => setMenuOpen(true)}
        />

        {view === 'Chat' ? (
          <>
            <ChatPanel
              messages={messages}
              loading={loading}
              error={error}
              onSuggestion={(suggestion) => void sendMessage(suggestion)}
            />
            <ChatComposer
              input={input}
              loading={loading}
              onInputChange={setInput}
              onSend={() => void sendMessage(input)}
            />
          </>
        ) : (
          <PlaceholderView view={view} />
        )}
      </main>
    </div>
  )
}

export default App
