import type { ChatResponse } from '../api'

export type View = 'Chat' | 'Knowledge Graph' | 'Documents'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  response?: ChatResponse
  streaming?: boolean
}
