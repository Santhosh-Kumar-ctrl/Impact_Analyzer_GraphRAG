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

export interface GraphNode {
  node_id: string
  label: string
  properties: Record<string, unknown>
}

export interface GraphEdge {
  edge_id: string
  source: string
  target: string
  label: string
  properties: Record<string, unknown>
}

export interface GraphResponse {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface GraphConnection {
  edge_id: string
  direction: 'incoming' | 'outgoing'
  label: string
  properties: Record<string, unknown>
  node: GraphNode
}

export interface GraphNodeDetails {
  node: GraphNode
  connections: GraphConnection[]
}

export type DocumentIngestionStatus =
  | 'not_started'
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed'

export interface DocumentItem {
  document_id: string
  filename: string
  size_bytes: number
  modified_at: string
  ingestion_status: DocumentIngestionStatus
  job_id: string | null
  error: string | null
}

export interface DocumentListResponse {
  documents: DocumentItem[]
}

export interface DocumentJob {
  job_id: string
  document_id: string
  filename: string
  status: Exclude<DocumentIngestionStatus, 'not_started'>
  error: string | null
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init)
  if (!response.ok) {
    throw new Error(await errorMessage(response))
  }
  return response.json() as Promise<T>
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json()
    if (typeof body.detail === 'string') return body.detail
  } catch {
    // Keep the status-based fallback for non-JSON gateway responses.
  }
  return `Request failed (${response.status})`
}

async function chatStream(
  body: ChatRequest,
  signal: AbortSignal,
  onDelta: (text: string) => void,
): Promise<ChatResponse> {
  const response = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.ok) throw new Error(await errorMessage(response))
  if (!response.body) throw new Error('The streaming response is unavailable.')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let complete: ChatResponse | undefined

  const handleFrame = (frame: string) => {
    let eventName = 'message'
    const data: string[] = []
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim()
      if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
    }
    if (data.length === 0) return
    const payload = data.join('\n')
    if (eventName === 'delta') {
      onDelta((JSON.parse(payload) as { text: string }).text)
    } else if (eventName === 'complete') {
      complete = JSON.parse(payload) as ChatResponse
    } else if (eventName === 'error') {
      throw new Error(
        (JSON.parse(payload) as { detail: string }).detail ||
          'The chat request failed.',
      )
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const frames = buffer.split(/\r?\n\r?\n/)
      buffer = frames.pop() ?? ''
      for (const frame of frames) handleFrame(frame)
      if (done) break
    }
  } finally {
    reader.releaseLock()
  }

  if (!complete) throw new Error('The chat stream ended before completion.')
  return complete
}

export const api = {
  health: () => request<HealthResponse>('/api/health'),
  chat: (body: ChatRequest) =>
    request<ChatResponse>('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  chatStream,
  graph: (query: string, limit = 18) => {
    const params = new URLSearchParams({
      query,
      limit: String(limit),
      edge_limit: '250',
    })
    return request<GraphResponse>(`/api/graph?${params}`)
  },
  graphNode: (nodeId: string) =>
    request<GraphNodeDetails>(`/api/graph/nodes/${encodeURIComponent(nodeId)}`),
  documents: () => request<DocumentListResponse>('/api/documents'),
  uploadDocument: (file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    return request<DocumentJob>('/api/documents/upload', {
      method: 'POST',
      body: formData,
    })
  },
  documentJob: (jobId: string) =>
    request<DocumentJob>(`/api/documents/jobs/${encodeURIComponent(jobId)}`),
}
