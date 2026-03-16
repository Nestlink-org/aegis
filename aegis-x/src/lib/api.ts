export const BASE_URL = 'http://127.0.0.1:8000'

export type BackendStatus = 'checking' | 'online' | 'offline'

export async function checkHealth(): Promise<BackendStatus> {
  try {
    const res = await fetch(`${BASE_URL}/health`, { signal: AbortSignal.timeout(3000) })
    return res.ok ? 'online' : 'offline'
  } catch {
    return 'offline'
  }
}

export interface PostResponse {
  post_id: string
  status: 'pending' | 'processing' | 'completed' | 'failed'
  message: string
}

export interface MediaAnalysis {
  id: string
  post_id: string
  confidence_score: number
  prediction: 'authentic' | 'suspicious' | 'fake'
  is_synthetic: boolean
  vision_confidence: number
  audio_confidence: number | null   // null for image-only posts
  features: Record<string, unknown>
  analyzed_at: string
}

export interface BlockchainRecord {
  id: string
  post_id: string
  content_hash: string
  transaction_hash: string
  block_number: number
  gas_used: number
  verifier_address: string
  anchored_at: string
}

export interface PostDetail {
  id: string
  platform: string
  caption: string
  media_path: string
  media_type: string
  status: 'pending' | 'processing' | 'completed' | 'failed'
  created_at: string
  updated_at: string
  media_analysis: MediaAnalysis | null
  blockchain_record: BlockchainRecord | null
  agent_logs?: LogEntry[] | null
}

export interface LogEntry {
  id: string
  post_id: string
  agent_name: string
  event_type: 'start' | 'complete' | 'error'
  message: string
  data: Record<string, unknown>
  timestamp: string
}

export interface VisualizationResponse {
  post_id: string
  prediction: string
  confidence_score: number
  charts: {
    confidence_bar?: string
    prediction_pie?: string
    feature_radar?: string
  }
  markdown_images: string
  chart_count: number
}

export interface QueryResponse {
  query: string
  answer: string
}

export const api = {
  async uploadPost(file: File, platform: string, caption: string): Promise<PostResponse> {
    const form = new FormData()
    form.append('file', file)
    form.append('platform', platform)
    form.append('caption', caption)
    const res = await fetch(`${BASE_URL}/posts`, { method: 'POST', body: form })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.error ?? `Upload failed: ${res.status}`)
    }
    return res.json()
  },

  async getPost(postId: string): Promise<PostDetail> {
    const res = await fetch(`${BASE_URL}/posts/${postId}`)
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.error ?? `Post not found: ${res.status}`)
    }
    return res.json()
  },

  async getLogs(postId: string): Promise<LogEntry[]> {
    const res = await fetch(`${BASE_URL}/posts/${postId}/logs`)
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.error ?? `Logs not found: ${res.status}`)
    }
    return res.json()
  },

  async queryPost(postId: string, query: string): Promise<QueryResponse> {
    const res = await fetch(`${BASE_URL}/posts/${postId}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.error ?? `Query failed: ${res.status}`)
    }
    return res.json()
  },

  async getVisualization(postId: string): Promise<VisualizationResponse> {
    const res = await fetch(`${BASE_URL}/posts/${postId}/visualization`)
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.error ?? `Visualization not found: ${res.status}`)
    }
    return res.json()
  },

  async getBlockchainRecord(postId: string): Promise<BlockchainRecord> {
    const res = await fetch(`${BASE_URL}/blockchain/records/${postId}`)
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.error ?? `Blockchain record not found: ${res.status}`)
    }
    return res.json()
  },

  async pollUntilComplete(postId: string, intervalMs = 2000, maxAttempts = 60): Promise<PostDetail> {
    for (let i = 0; i < maxAttempts; i++) {
      const data = await api.getPost(postId)
      if (data.status === 'completed' || data.status === 'failed') return data
      await new Promise(r => setTimeout(r, intervalMs))
    }
    throw new Error('Polling timed out after 2 minutes')
  },
}
