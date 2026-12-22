import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import type { ChatHistoryMessage, HealthResponse } from './api'
import { AppHeader } from './compoents/AppHeader'
import { ChatComposer } from './compoents/ChatComposer'
import { ChatPanel } from './compoents/ChatPanel'
import { DocumentsView } from './compoents/DocumentsView'
import { KnowledgeGraph } from './compoents/KnowledgeGraph'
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
  const streamController = useRef<AbortController | null>(null)

  useEffect(() => {
    api.health().then(setHealth).catch(() => {
      setHealth({ status: 'degraded', dependencies: {}, collection_count: null })
    })
    return () => streamController.current?.abort()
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
    const controller = new AbortController()
    streamController.current = controller

    try {
      const response = await api.chatStream(
        { message: text, history },
        controller.signal,
        (delta) => {
          setMessages((current) => {
            const lastIndex = current.length - 1
            const last = current[lastIndex]
            if (last?.role === 'assistant' && last.streaming) {
              const next = [...current]
              next[lastIndex] = { ...last, content: last.content + delta }
              return next
            }
            return [...current, { role: 'assistant', content: delta, streaming: true }]
          })
        },
      )
      setMessages((current) => {
        const lastIndex = current.length - 1
        const last = current[lastIndex]
        if (last?.role === 'assistant' && last.streaming) {
          const next = [...current]
          next[lastIndex] = {
            role: 'assistant',
            content: response.answer,
            response,
          }
          return next
        }
        return [
          ...current,
          { role: 'assistant', content: response.answer, response },
        ]
      })
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError(caught instanceof Error ? caught.message : 'The chat request failed.')
        setMessages((current) => {
          const lastIndex = current.length - 1
          const last = current[lastIndex]
          if (last?.role === 'assistant' && last.streaming) {
            const next = [...current]
            next[lastIndex] = { ...last, streaming: false }
            return next
          }
          return current
        })
      }
    } finally {
      if (streamController.current === controller) {
        streamController.current = null
        setLoading(false)
      }
    }
  }

  const startNewChat = () => {
    streamController.current?.abort()
    streamController.current = null
    setMessages([])
    setInput('')
    setError('')
    setLoading(false)
    setView('Chat')
  }

  const cancelResponse = () => {
    streamController.current?.abort()
    streamController.current = null
    setLoading(false)
    setMessages((current) => {
      const lastIndex = current.length - 1
      const last = current[lastIndex]
      if (last?.role === 'assistant' && last.streaming) {
        const next = [...current]
        next[lastIndex] = { ...last, streaming: false }
        return next
      }
      return current
    })
  }

  const handleNavigate = (nextView: View) => {
    setView(nextView)
    setMenuOpen(false)
  }

  const graphQuery = messages
    .filter((message) => message.role === 'user')
    .slice(-5)
    .reverse()
    .map((message) => message.content)
    .join(' ')
    .slice(0, 1000)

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
              onCancel={cancelResponse}
            />
          </>
        ) : view === 'Knowledge Graph' ? (
          <KnowledgeGraph query={graphQuery} />
        ) : (
          <DocumentsView />
        )}
      </main>
    </div>
  )
}

export default App
