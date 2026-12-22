export type QueryCategory =
  | 'GENERAL_QUERY'
  | 'LOW_CHUNKS'
  | 'HIGH_CHUNKS'
  | 'GRAPH_RETRIEVAL'

export interface ChatHistoryMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface ChatRequest {
  message: string
  history: ChatHistoryMessage[]
}

export interface ClassificationResponse {
  category: QueryCategory
  reason: string
  confidence: number
}

export interface SourceResponse {
  source_file: string
  source_pages: Array<number | string>
  excerpt: string
}

export interface ImpactItem {
  affected_entity: string
  entity_type: string
  impact_level: string
  relationship_path: string
  severity: string
}

export interface ImpactAnalysisResult {
  analyzed_entity: string
  change_description: string
  entities_found: boolean
  direct_impacts: ImpactItem[]
  indirect_impacts: ImpactItem[]
}

export interface ChatResponse {
  answer: string
  classification: ClassificationResponse
  sources: SourceResponse[]
  impact: ImpactAnalysisResult | null
}

export interface DependencyHealth {
  status: 'healthy' | 'unhealthy' | 'disabled'
  detail: string
}

export interface HealthResponse {
  status: 'healthy' | 'degraded'
  dependencies: Record<string, DependencyHealth>
  collection_count: number | null
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init)
  if (!response.ok) {
    let detail = `Request failed (${response.status})`
    try {
      const body = await response.json()
      if (typeof body.detail === 'string') detail = body.detail
    } catch {
      // Keep the status-based fallback for non-JSON gateway responses.
    }
    throw new Error(detail)
  }
  return response.json() as Promise<T>
}

export const api = {
  health: () => request<HealthResponse>('/api/health'),
  chat: (body: ChatRequest) =>
    request<ChatResponse>('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
}
