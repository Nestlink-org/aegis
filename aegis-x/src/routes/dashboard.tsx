import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, checkHealth, type BackendStatus, type PostDetail, type LogEntry } from '../lib/api'

export const Route = createFileRoute('/dashboard')({ component: DashboardPage })

// ─── Types ────────────────────────────────────────────────────────────────────

interface VerificationDetails {
  postId?: string
  author: string
  mediaType: 'synthetic' | 'original' | 'suspicious'
  confidence: number
  timestamp: string
  hash: string
  blockNumber: number
  manipulationScore: number
  audioAuthenticity: number
  visualAuthenticity: number
  prediction?: 'authentic' | 'suspicious' | 'fake'
}

interface Post {
  id: number
  author: string
  handle: string
  avatar: string
  content: string
  image?: string
  video?: string
  verified: boolean
  confidence: number
  timestamp: string
  likes: number
  isLiked?: boolean
  retweets?: number
  replies?: number
  comments?: number
  shares?: number
  details: VerificationDetails
  isUserPost?: boolean   // flag to distinguish user-uploaded from hardcoded
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatNumber(num: number): string {
  if (num >= 1_000_000) return (num / 1_000_000).toFixed(1) + 'M'
  if (num >= 1_000) return (num / 1_000).toFixed(1) + 'K'
  return num.toString()
}

function predictionToDetails(detail: PostDetail): Partial<VerificationDetails> {
  const ma = detail.media_analysis
  const bc = detail.blockchain_record
  if (!ma) return {}
  const audioConf = ma.audio_confidence ?? ma.confidence_score
  return {
    postId: detail.id,
    mediaType: ma.is_synthetic ? 'synthetic' : ma.prediction === 'suspicious' ? 'suspicious' : 'original',
    confidence: Math.round(ma.confidence_score * 100),
    visualAuthenticity: Math.round((ma.vision_confidence ?? ma.confidence_score) * 100),
    audioAuthenticity: Math.round(audioConf * 100),
    manipulationScore: Math.round((1 - ma.confidence_score) * 100),
    hash: bc ? bc.transaction_hash.slice(0, 10) + '...' + bc.transaction_hash.slice(-4) : '—',
    blockNumber: bc?.block_number ?? 0,
    timestamp: ma.analyzed_at,
    prediction: ma.prediction,
  }
}

// Convert File to base64 data URL so it survives localStorage
async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

// localStorage helpers — only persist user-uploaded posts
const STORAGE_KEY_X = 'aegis_x_user_posts'
const STORAGE_KEY_TT = 'aegis_tt_user_posts'

function loadUserPosts(key: string): Post[] {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as Post[]) : []
  } catch { return [] }
}

function saveUserPosts(key: string, posts: Post[]) {
  try {
    // Only save user-uploaded posts (not hardcoded defaults)
    const toSave = posts.filter(p => p.isUserPost)
    localStorage.setItem(key, JSON.stringify(toSave))
  } catch { /* storage full — silently skip */ }
}

// ─── Default posts ─────────────────────────────────────────────────────────────

const DEFAULT_X_POSTS: Post[] = [
  {
    id: 1, author: 'Tech Insider', handle: '@techinsider', avatar: '👤',
    content: 'Breaking: New AI breakthrough announced today!',
    image: '/post1-image.jpeg', verified: true, confidence: 98.7,
    timestamp: '2h ago', likes: 1200, isLiked: false, retweets: 342, replies: 89,
    details: { author: 'Tech Insider (@techinsider)', mediaType: 'original', confidence: 98.7,
      timestamp: '2024-03-05 12:34:21', hash: '0x7a9f...3c2d', blockNumber: 18234567,
      manipulationScore: 1.3, audioAuthenticity: 99.2, visualAuthenticity: 98.7 }
  },
  {
    id: 2, author: 'Digital News', handle: '@digitalnews', avatar: '📰',
    content: 'This video shows the future of technology...',
    image: '/post2-image.jpeg', verified: true, confidence: 96.3,
    timestamp: '4h ago', likes: 856, isLiked: false, retweets: 234, replies: 45,
    details: { author: 'Digital News (@digitalnews)', mediaType: 'original', confidence: 96.3,
      timestamp: '2024-03-05 10:15:33', hash: '0x8b2c...4d3e', blockNumber: 18234512,
      manipulationScore: 3.7, audioAuthenticity: 97.1, visualAuthenticity: 96.3 }
  },
  {
    id: 3, author: 'Media Watch', handle: '@mediawatch', avatar: '🔍',
    content: 'Important update on digital security',
    image: '/post3-image.jpeg', verified: false, confidence: 45.2,
    timestamp: '6h ago', likes: 234, isLiked: false, retweets: 67, replies: 123,
    details: { author: 'Media Watch (@mediawatch)', mediaType: 'synthetic', confidence: 45.2,
      timestamp: '2024-03-05 08:22:15', hash: '0x9c3d...5e4f', blockNumber: 18234489,
      manipulationScore: 54.8, audioAuthenticity: 42.3, visualAuthenticity: 45.2 }
  },
]

const DEFAULT_TIKTOK_POSTS: Post[] = [
  {
    id: 1, author: 'creator_one', handle: '@creator_one', avatar: '🎬',
    content: 'Check out this amazing content! #viral #fyp',
    video: '/AHS VID.mp4', verified: true, confidence: 97.5,
    timestamp: '3h ago', likes: 125000, isLiked: false, comments: 8200, shares: 3400,
    details: { author: '@creator_one', mediaType: 'original', confidence: 97.5,
      timestamp: '2024-03-05 14:22:11', hash: '0x6d8e...7f9a', blockNumber: 18234601,
      manipulationScore: 2.5, audioAuthenticity: 98.3, visualAuthenticity: 97.5 }
  },
  {
    id: 2, author: 'tech_creator', handle: '@tech_creator', avatar: '💻',
    content: 'AI is changing everything! 🚀 #technology #ai #future',
    video: '/ahs vid 2.mp4', verified: true, confidence: 95.8,
    timestamp: '5h ago', likes: 89000, isLiked: false, comments: 5600, shares: 2100,
    details: { author: '@tech_creator', mediaType: 'original', confidence: 95.8,
      timestamp: '2024-03-05 12:45:33', hash: '0x5c7f...8a2b', blockNumber: 18234578,
      manipulationScore: 4.2, audioAuthenticity: 96.1, visualAuthenticity: 95.8 }
  },
]

// ─── Main Page ─────────────────────────────────────────────────────────────────

function DashboardPage() {
  const [selectedPlatform, setSelectedPlatform] = useState<'tiktok' | 'x'>('x')
  const [verificationProgress, setVerificationProgress] = useState(0)
  const [isProcessing, setIsProcessing] = useState(false)
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [selectedBadge, setSelectedBadge] = useState<VerificationDetails | null>(null)
  const [activeAgent, setActiveAgent] = useState<number>(0)
  // Merge hardcoded defaults with any persisted user posts (user posts go first)
  const [xPosts, setXPosts] = useState<Post[]>(() => [...loadUserPosts(STORAGE_KEY_X), ...DEFAULT_X_POSTS])
  const [tiktokPosts, setTiktokPosts] = useState<Post[]>(() => [...loadUserPosts(STORAGE_KEY_TT), ...DEFAULT_TIKTOK_POSTS])
  const [totalVerified, setTotalVerified] = useState(10_000_000)
  const [totalFlagged, setTotalFlagged] = useState(2_000_000)
  const [currentPostId, setCurrentPostId] = useState<string | null>(null)
  const [agentLogs, setAgentLogs] = useState<LogEntry[]>([])
  const [blockchainInfo, setBlockchainInfo] = useState({ blockNumber: 18234567, hash: '0x7a9f...3c2d' })
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('checking')
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [showCompletionPopup, setShowCompletionPopup] = useState(false)
  const xFeedRef = useRef<HTMLDivElement>(null)
  const tiktokFeedRef = useRef<HTMLDivElement>(null)

  // Persist user posts whenever they change
  useEffect(() => { saveUserPosts(STORAGE_KEY_X, xPosts) }, [xPosts])
  useEffect(() => { saveUserPosts(STORAGE_KEY_TT, tiktokPosts) }, [tiktokPosts])

  // Health check — poll every 10s
  useEffect(() => {
    const run = () => checkHealth().then(setBackendStatus)
    run()
    const id = setInterval(run, 10_000)
    return () => clearInterval(id)
  }, [])

  // Progress animation
  useEffect(() => {
    if (isProcessing && verificationProgress < 100) {
      const t = setTimeout(() => setVerificationProgress(p => Math.min(p + 2, 100)), 50)
      return () => clearTimeout(t)
    }
  }, [isProcessing, verificationProgress])

  // Progress animation
  useEffect(() => {
    if (isProcessing && verificationProgress < 100) {
      const t = setTimeout(() => setVerificationProgress(p => Math.min(p + 2, 100)), 50)
      return () => clearTimeout(t)
    }
    if (isProcessing && verificationProgress === 100) {
      setShowCompletionPopup(true)
      setIsProcessing(false)
      const t = setTimeout(() => setShowCompletionPopup(false), 4000)
      return () => clearTimeout(t)
    }
  }, [isProcessing, verificationProgress])

  // Sync active agent with progress
  useEffect(() => {
    if (!isProcessing) return
    if (verificationProgress < 25) setActiveAgent(0)
    else if (verificationProgress < 50) setActiveAgent(1)
    else if (verificationProgress < 75) setActiveAgent(2)
    else setActiveAgent(3)
  }, [verificationProgress, isProcessing])

  // Poll for post completion when we have a real post id
  useEffect(() => {
    if (!currentPostId) return
    let cancelled = false
    const poll = async () => {
      try {
        const detail = await api.pollUntilComplete(currentPostId)
        if (cancelled) return
        if (detail.status === 'failed') {
          setUploadError('AEGIS pipeline failed to process this content. The post was created but analysis is unavailable.')
          return
        }
        const updates = predictionToDetails(detail)
        const patchPost = (p: Post): Post =>
          p.details.postId === currentPostId ? { ...p, details: { ...p.details, ...updates }, confidence: updates.confidence ?? p.confidence, verified: updates.mediaType !== 'synthetic' } : p
        setXPosts(prev => prev.map(patchPost))
        setTiktokPosts(prev => prev.map(patchPost))
        if (detail.media_analysis?.is_synthetic) setTotalFlagged(f => f + 1)
        if (detail.blockchain_record) {
          setBlockchainInfo({
            blockNumber: detail.blockchain_record.block_number,
            hash: detail.blockchain_record.transaction_hash.slice(0, 10) + '...' + detail.blockchain_record.transaction_hash.slice(-4),
          })
        }
        // Use logs from response if available, otherwise fetch separately
        if (detail.agent_logs?.length) {
          if (!cancelled) setAgentLogs(detail.agent_logs)
        } else {
          const logs = await api.getLogs(currentPostId)
          if (!cancelled) setAgentLogs(logs)
        }
      } catch (err) {
        if (!cancelled) setUploadError(err instanceof Error ? err.message : 'Failed to retrieve analysis results')
      }
    }
    poll()
    return () => { cancelled = true }
  }, [currentPostId])

  const handlePostSubmit = useCallback(async (postData: { content: string; file: File | null; platform: 'x' | 'tiktok' }) => {
    const tempId = Date.now()

    // Convert file to data URL so it persists across reloads
    let mediaDataUrl: string | undefined
    if (postData.file) {
      try { mediaDataUrl = await fileToDataUrl(postData.file) } catch { /* fallback to blob url */ }
    }

    const newPost: Post = {
      id: tempId,
      author: 'Aegis Nova', handle: '@aegisnova', avatar: '/profile.png',
      content: postData.content, verified: true, confidence: 0,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      likes: 0, isLiked: false,
      isUserPost: true,
      details: {
        author: 'Aegis Nova (@aegisnova)', mediaType: 'original', confidence: 0,
        timestamp: new Date().toISOString(), hash: '—', blockNumber: 0,
        manipulationScore: 0, audioAuthenticity: 0, visualAuthenticity: 0,
      }
    }

    if (postData.platform === 'x') {
      if (mediaDataUrl) newPost.image = mediaDataUrl
      newPost.retweets = 0; newPost.replies = 0
      setXPosts(prev => [newPost, ...prev])
      setTimeout(() => xFeedRef.current?.scrollTo({ top: 0, behavior: 'smooth' }), 50)
    } else {
      if (mediaDataUrl) newPost.video = mediaDataUrl
      newPost.comments = 0; newPost.shares = 0
      setTiktokPosts(prev => [newPost, ...prev])
      setTimeout(() => tiktokFeedRef.current?.scrollTo({ top: 0, behavior: 'smooth' }), 50)
    }

    setTotalVerified(v => v + 1)
    setIsProcessing(true)
    setVerificationProgress(0)
    setShowUploadModal(false)
    setUploadError(null)

    // Hit real API if file provided
    if (postData.file) {
      try {
        const resp = await api.uploadPost(postData.file, postData.platform, postData.content)
        const patchWithId = (p: Post): Post =>
          p.id === tempId ? { ...p, details: { ...p.details, postId: resp.post_id } } : p
        setXPosts(prev => prev.map(patchWithId))
        setTiktokPosts(prev => prev.map(patchWithId))
        setCurrentPostId(resp.post_id)
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Upload failed — backend may be offline')
      }
    }
  }, [])

  const handleLike = useCallback((postId: number, platform: 'x' | 'tiktok') => {
    const patch = (p: Post) => p.id === postId
      ? { ...p, likes: p.isLiked ? p.likes - 1 : p.likes + 1, isLiked: !p.isLiked }
      : p
    if (platform === 'x') setXPosts(prev => prev.map(patch))
    else setTiktokPosts(prev => prev.map(patch))
  }, [])

  return (
    <div className="fixed inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-cover bg-center bg-no-repeat" style={{ backgroundImage: 'url(/cover-page.png)' }} />
      <div className="absolute inset-0 bg-black/50" />

      <div className="relative z-10 h-full flex flex-col opacity-0 animate-[fadeIn_0.3s_ease-in_0.05s_forwards]">
        {/* Navbar */}
        <nav className="mx-auto mt-4 w-[80%] rounded-2xl bg-[#02013d]/30 px-6 py-3 backdrop-blur-md shadow-2xl border border-white/10">
          <div className="relative flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img src="/amazon-nova-logo.png" alt="AEGIS-X" className="h-8" />
              <span className="text-lg font-bold text-white">AEGIS-X</span>
              {/* Backend status pill */}
              <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border ${
                backendStatus === 'online'   ? 'bg-green-500/10 border-green-500/30 text-green-400' :
                backendStatus === 'offline'  ? 'bg-red-500/10 border-red-500/30 text-red-400' :
                                              'bg-yellow-500/10 border-yellow-500/30 text-yellow-400'
              }`}>
                <div className={`w-1.5 h-1.5 rounded-full ${
                  backendStatus === 'online'  ? 'bg-green-400 animate-pulse' :
                  backendStatus === 'offline' ? 'bg-red-400' : 'bg-yellow-400 animate-pulse'
                }`} />
                {backendStatus === 'online' ? 'API Online' : backendStatus === 'offline' ? 'API Offline' : 'Connecting…'}
              </div>
            </div>
            <div className="absolute left-1/2 -translate-x-1/2 flex gap-8">
              <MetricCard value={formatNumber(totalVerified)} label="Content Verified" />
              <MetricCard value={formatNumber(totalFlagged)} label="Deepfakes Flagged" />
              <MetricCard value="98.7%" label="Detection Accuracy" />
              <MetricCard value="188ms" label="Avg Response Time" />
            </div>
            <div className="w-40" />
          </div>
        </nav>

        {/* Cards */}
        <div className="flex gap-4 mx-auto w-[80%] py-4 flex-1 min-h-0">
          {/* Left card */}
          <div className="w-[55%] rounded-2xl bg-[#02013d]/20 p-4 overflow-y-auto shadow-2xl border border-white/10">
            {/* Profile row */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <img src="/profile.png" alt="Aegis Nova" className="w-12 h-12 rounded-full border-2 border-cyan-400 shadow-lg" />
                <div>
                  <h2 className="text-lg font-bold text-white">Welcome back, Aegis Nova</h2>
                  <p className="text-gray-400 text-xs">Real-time protection active</p>
                </div>
              </div>
              <div className="flex gap-2">
                {(['x', 'tiktok'] as const).map(p => (
                  <button key={p} onClick={() => setSelectedPlatform(p)}
                    className={`p-1.5 rounded-lg transition ${selectedPlatform === p ? 'bg-white/20 ring-1 ring-cyan-400' : 'bg-white/5'}`}>
                    <img src={`/${p}-icon.png`} alt={p} className="h-5 w-5" />
                  </button>
                ))}
              </div>
            </div>

            {/* Create post card */}
            <CreatePostCard platform={selectedPlatform} onOpen={() => setShowUploadModal(true)} />

            {/* Workflow */}
            <div className="mx-auto w-[90%] space-y-3 mt-4">
              <h3 className="text-xs font-bold text-white/60 tracking-widest uppercase">Aegis Agentic Workflow</h3>

              <div className="bg-black/95 rounded-xl p-3 shadow-2xl border border-cyan-500/30">
                <div className="flex items-center justify-between gap-3">
                  {['/vision-agent-card.png', '/media-agent-card.png', '/reasoning-agent-card.png', '/blockchain-agent-card.png'].map((img, i) => (
                    <AgentCard key={i} image={img} isActive={activeAgent === i && isProcessing} />
                  ))}
                </div>
              </div>

              {/* Progress */}
              <div className="bg-white/10 rounded-lg p-3 shadow-lg backdrop-blur-sm">
                <div className="flex justify-between mb-1.5">
                  <span className="text-white text-sm font-semibold">Verification Progress</span>
                  <span className="text-cyan-400 text-sm font-bold">{verificationProgress}%</span>
                </div>
                <div className="w-full bg-gray-700/50 rounded-full h-2">
                  <div className="bg-gradient-to-r from-purple-500 to-cyan-400 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${verificationProgress}%` }} />
                </div>
              </div>

              {/* Blockchain */}
              <div className="bg-white/10 rounded-lg p-3 shadow-lg backdrop-blur-sm">
                <h4 className="text-white text-sm font-semibold mb-2">Blockchain Anchoring</h4>
                <div className="space-y-1 text-xs">
                  {[
                    ['Network', 'Ethereum Mainnet'],
                    ['Block Number', `#${blockchainInfo.blockNumber}`],
                    ['Hash', blockchainInfo.hash],
                    ['Status', '✓ Confirmed'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span className="text-gray-400">{k}:</span>
                      <span className={k === 'Status' ? 'text-green-400' : k === 'Block Number' ? 'text-cyan-400' : 'text-white font-mono text-[10px]'}>{v}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Logs */}
              <div className="bg-white/10 rounded-lg p-3 shadow-lg backdrop-blur-sm">
                <h4 className="text-white text-sm font-semibold mb-2">Agent Execution Logs</h4>
                <div className="space-y-0.5 text-[10px] font-mono text-gray-300 max-h-24 overflow-y-auto">
                  {agentLogs.length > 0 ? agentLogs.map(l => (
                    <div key={l.id} className={l.event_type === 'error' ? 'text-red-400' : l.event_type === 'complete' ? 'text-green-400' : ''}>
                      [{new Date(l.timestamp).toLocaleTimeString()}] {l.agent_name}: {l.message}
                    </div>
                  )) : (
                    <>
                      <div>[—] Vision Agent: Analyzing frame artifacts...</div>
                      <div>[—] Media Agent: Audio signature extracted</div>
                      <div>[—] Reasoning Agent: Cross-referencing patterns</div>
                      <div>[—] Blockchain Agent: Generating proof hash</div>
                      <div className="text-green-400">[—] ✓ Awaiting next submission</div>
                    </>
                  )}
                </div>
              </div>

              {/* Pipeline status indicator */}
              <div className="w-full mt-2 flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10">
                <div className={`w-2 h-2 rounded-full ${isProcessing ? 'bg-yellow-400 animate-pulse' : 'bg-green-400'}`} />
                <span className="text-xs text-gray-400">{isProcessing ? 'Processing pipeline…' : 'AEGIS pipeline ready'}</span>
              </div>
            </div>
          </div>

          {/* Right card */}
          <div className="w-[45%] rounded-2xl bg-[#02013d]/20 backdrop-blur-md overflow-hidden shadow-2xl border border-white/10">
            {selectedPlatform === 'x'
              ? <XFeed posts={xPosts} onBadgeClick={setSelectedBadge} onLike={id => handleLike(id, 'x')} scrollRef={xFeedRef} />
              : <TikTokFeed posts={tiktokPosts} onBadgeClick={setSelectedBadge} onLike={id => handleLike(id, 'tiktok')} scrollRef={tiktokFeedRef} />}
          </div>
        </div>
      </div>

      {/* Agent completion popup */}
      {showCompletionPopup && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 animate-[slideDown_0.4s_cubic-bezier(0.34,1.56,0.64,1)_forwards]">
          <div className="flex items-center gap-4 px-6 py-4 rounded-2xl bg-gradient-to-r from-green-600/95 to-emerald-500/95 backdrop-blur-md border border-green-400/40 shadow-2xl shadow-green-500/30 min-w-[340px]">
            {/* Animated checkmark */}
            <div className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0">
              <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" className="animate-[drawCheck_0.4s_ease-out_0.2s_forwards]" style={{ strokeDasharray: 30, strokeDashoffset: 30 }} />
              </svg>
            </div>
            <div className="flex-1">
              <div className="text-white font-bold text-base">Pipeline Complete</div>
              <div className="text-green-100/80 text-xs mt-0.5">All agents verified successfully</div>
              <div className="flex gap-1.5 mt-2 flex-wrap">
                {['Vision', 'Media', 'Reasoning', 'Blockchain'].map(a => (
                  <span key={a} className="px-2 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-semibold">✓ {a}</span>
                ))}
              </div>
            </div>
            <button onClick={() => setShowCompletionPopup(false)} className="text-white/60 hover:text-white transition flex-shrink-0">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
        </div>
      )}
      {showUploadModal && (
        <UploadModal platform={selectedPlatform} onClose={() => setShowUploadModal(false)} onSubmit={handlePostSubmit} backendStatus={backendStatus} />
      )}
      {selectedBadge && (
        <BadgeModal details={selectedBadge} onClose={() => setSelectedBadge(null)} />
      )}
      {/* Upload error toast */}
      {uploadError && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-5 py-3 rounded-2xl bg-red-500/90 backdrop-blur-md border border-red-400/50 shadow-2xl">
          <svg className="w-5 h-5 text-white flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          <span className="text-white text-sm font-medium">{uploadError}</span>
          <button onClick={() => setUploadError(null)} className="text-white/70 hover:text-white ml-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
      )}
    </div>
  )
}

// ─── MetricCard ────────────────────────────────────────────────────────────────

function MetricCard({ value, label }: { value: string; label: string }) {
  return (
    <div className="text-center">
      <div className="text-lg font-bold bg-gradient-to-r from-purple-400 via-cyan-400 to-blue-400 bg-clip-text text-transparent">{value}</div>
      <div className="text-[10px] text-gray-400">{label}</div>
    </div>
  )
}

// ─── AgentCard ─────────────────────────────────────────────────────────────────

function AgentCard({ image, isActive }: { image: string; isActive: boolean }) {
  return (
    <div className={`relative w-full transition-all duration-300 ${isActive ? 'ring-2 ring-cyan-400 shadow-lg shadow-cyan-400/50 scale-105' : 'opacity-60 hover:opacity-80'}`}>
      <img src={image} alt="Agent" className="w-full h-auto rounded shadow-md" />
      {isActive && <div className="absolute inset-0 bg-cyan-400/20 rounded animate-pulse" />}
    </div>
  )
}

// ─── CreatePostCard ────────────────────────────────────────────────────────────

function CreatePostCard({ platform, onOpen }: { platform: 'x' | 'tiktok'; onOpen: () => void }) {
  return (
    <div className="mx-auto w-[90%] mb-4">
      <div className="relative rounded-2xl overflow-hidden border border-white/10 shadow-2xl"
        style={{ background: 'linear-gradient(135deg, rgba(2,1,61,0.85) 0%, rgba(6,2,80,0.9) 50%, rgba(0,20,60,0.85) 100%)' }}>
        {/* Top accent line */}
        <div className="h-0.5 w-full bg-gradient-to-r from-purple-500 via-cyan-400 to-blue-500" />

        <div className="p-4">
          {/* Header row */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <div className="relative">
                <img src="/profile.png" alt="Aegis Nova" className="w-10 h-10 rounded-full border-2 border-cyan-400 shadow-lg" />
                <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-green-400 rounded-full border-2 border-gray-900" />
              </div>
              <div>
                <div className="text-white font-bold text-sm">Aegis Nova</div>
                <div className="text-cyan-400 text-xs">@aegisnova</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/10">
              <img src={`/${platform}-icon.png`} alt={platform} className="w-3.5 h-3.5" />
              <span className="text-white text-xs font-medium">{platform === 'x' ? 'X / Twitter' : 'TikTok'}</span>
            </div>
          </div>

          {/* Click-to-compose area */}
          <button onClick={onOpen}
            className="w-full text-left px-4 py-3 rounded-xl bg-white/5 border border-white/10 hover:border-cyan-500/40 hover:bg-white/8 transition-all group mb-3">
            <span className="text-gray-500 text-sm group-hover:text-gray-400 transition-colors">
              {platform === 'x' ? "What's happening? Deploy for protection..." : 'Create a TikTok — add caption & video...'}
            </span>
          </button>

          {/* Action row */}
          <div className="flex items-center justify-between">
            <div className="flex gap-3">
              <button onClick={onOpen} className="flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 transition text-xs">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                Media
              </button>
              <button onClick={onOpen} className="flex items-center gap-1.5 text-purple-400 hover:text-purple-300 transition text-xs">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.069A1 1 0 0121 8.82v6.36a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
                Video
              </button>
            </div>
            <button onClick={onOpen}
              className="px-4 py-1.5 rounded-full text-xs font-bold text-white bg-gradient-to-r from-purple-600 to-cyan-500 hover:opacity-90 transition shadow-lg shadow-purple-500/20">
              Deploy & Protect
            </button>
          </div>

          {/* AEGIS badge note */}
          <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-cyan-500/5 border border-cyan-500/20">
            <img src="/aegis-x-badge.png" alt="badge" className="w-4 h-4" />
            <span className="text-cyan-400 text-[10px]">Nova AI Agents will automatically validate and badge your content before publishing</span>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── XFeed ─────────────────────────────────────────────────────────────────────

function XFeed({ posts, onBadgeClick, onLike, scrollRef }: {
  posts: Post[]
  onBadgeClick: (d: VerificationDetails) => void
  onLike: (id: number) => void
  scrollRef?: React.RefObject<HTMLDivElement | null>
}) {
  return (
    <div ref={scrollRef} className="h-full overflow-y-auto bg-black">
      <div className="sticky top-0 bg-black/95 backdrop-blur-sm border-b border-gray-800 p-3 z-10 flex items-center justify-between">
        <h3 className="text-white font-bold text-base">For you</h3>
        <img src="/x-icon.png" alt="X" className="w-5 h-5 opacity-60" />
      </div>
      {posts.map(post => (
        <div key={post.id} className="border-b border-gray-800 p-3 hover:bg-gray-900/50 transition">
          <div className="flex gap-2">
            <div className="w-10 h-10 rounded-full bg-gray-700 flex items-center justify-center text-xl flex-shrink-0 overflow-hidden">
              {post.avatar.startsWith('/') ? <img src={post.avatar} alt={post.author} className="w-full h-full object-cover" /> : post.avatar}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1 mb-1 flex-wrap">
                <span className="text-white font-bold text-sm">{post.author}</span>
                <span className="text-gray-500 text-xs">{post.handle}</span>
                <span className="text-gray-500 text-xs">·</span>
                <span className="text-gray-500 text-xs">{post.timestamp}</span>
                <button onClick={() => onBadgeClick(post.details)} title="AEGIS-X Verification"
                  className="ml-auto hover:scale-110 transition-transform flex-shrink-0">
                  <img src="/aegis-x-badge.png" alt="AEGIS-X" className="w-6 h-6" />
                </button>
              </div>
              <p className="text-white text-sm mb-2">{post.content}</p>
              {post.image && (
                <div className="relative mb-2 rounded-2xl overflow-hidden border border-gray-800">
                  <img src={post.image} alt="Post" className="w-full" />
                  <button onClick={() => onBadgeClick(post.details)}
                    className={`absolute bottom-2 left-2 flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold text-white backdrop-blur-md hover:scale-105 transition-transform ${post.verified ? 'bg-green-500/85' : 'bg-red-500/85'}`}>
                    <img src="/aegis-x-badge.png" alt="" className="w-4 h-4" />
                    {post.verified ? 'AUTHENTIC' : 'SUSPICIOUS'} · {post.confidence}%
                  </button>
                </div>
              )}
              <div className="flex justify-between text-gray-500 text-xs mt-2">
                <button className="flex items-center gap-1 hover:text-blue-400 transition">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                  {formatNumber(post.replies || 0)}
                </button>
                <button className="flex items-center gap-1 hover:text-green-400 transition">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                  {formatNumber(post.retweets || 0)}
                </button>
                <button onClick={() => onLike(post.id)}
                  className={`flex items-center gap-1 transition ${post.isLiked ? 'text-red-500' : 'hover:text-red-400'}`}>
                  <svg className="w-4 h-4" fill={post.isLiked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={post.isLiked ? 0 : 2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                  </svg>
                  {formatNumber(post.likes)}
                </button>
                <button className="hover:text-blue-400 transition">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" /></svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── TikTokFeed ────────────────────────────────────────────────────────────────

function TikTokFeed({ posts, onBadgeClick, onLike, scrollRef }: {
  posts: Post[]
  onBadgeClick: (d: VerificationDetails) => void
  onLike: (id: number) => void
  scrollRef?: React.RefObject<HTMLDivElement | null>
}) {
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([])
  const [playingIndex, setPlayingIndex] = useState<number | null>(null)

  useEffect(() => {
    const observers = videoRefs.current.map((video, index) => {
      if (!video) return null
      const obs = new IntersectionObserver(entries => {
        entries.forEach(e => {
          if (e.isIntersecting) { video.play().catch(() => {}); setPlayingIndex(index) }
          else { video.pause(); setPlayingIndex(p => p === index ? null : p) }
        })
      }, { threshold: 0.5 })
      obs.observe(video)
      return obs
    })
    return () => observers.forEach(o => o?.disconnect())
  }, [posts])

  const toggle = (i: number) => {
    const v = videoRefs.current[i]
    if (!v) return
    if (v.paused) { v.play(); setPlayingIndex(i) } else { v.pause(); setPlayingIndex(null) }
  }

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto snap-y snap-mandatory bg-black">
      {posts.map((post, index) => (
        <div key={post.id} className="h-full snap-start relative flex items-center justify-center bg-black">
          {post.video ? (
            <>
              <video ref={el => { videoRefs.current[index] = el }} src={post.video}
                className="w-full h-full object-cover" loop muted playsInline onClick={() => toggle(index)} />
              {playingIndex !== index && (
                <button onClick={() => toggle(index)}
                  className="absolute inset-0 flex items-center justify-center bg-black/30 z-10">
                  <div className="w-16 h-16 rounded-full bg-white/90 flex items-center justify-center shadow-2xl">
                    <svg className="w-8 h-8 text-black ml-1" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                  </div>
                </button>
              )}
            </>
          ) : post.image ? (
            <img src={post.image} alt="post" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-purple-900 to-blue-900 flex items-center justify-center">
              <span className="text-white text-4xl">🎬</span>
            </div>
          )}

          {/* AEGIS badge */}
          <button onClick={() => onBadgeClick(post.details)}
            className="absolute top-4 right-3 hover:scale-110 transition-transform z-20 drop-shadow-2xl">
            <img src="/aegis-x-badge.png" alt="AEGIS-X" className="w-16 h-16" />
          </button>

          {/* Bottom overlay */}
          <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/90 via-black/40 to-transparent z-10">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-full overflow-hidden border-2 border-white bg-gray-700 flex-shrink-0">
                {post.avatar.startsWith('/') ? <img src={post.avatar} alt="" className="w-full h-full object-cover" /> : <span className="text-lg flex items-center justify-center h-full">{post.avatar}</span>}
              </div>
              <span className="text-white font-bold text-sm">{post.handle}</span>
              <button className="px-2.5 py-0.5 bg-red-500 rounded text-white text-xs font-bold">Follow</button>
            </div>
            <p className="text-white text-sm mb-1 line-clamp-2">{post.content}</p>
            <div className="flex items-center gap-1.5 text-white/70 text-xs">
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24"><path d="M12 3v10.55A4 4 0 1014 17V7h4V3h-6z" /></svg>
              Original audio
            </div>
          </div>

          {/* Right actions */}
          <div className="absolute right-3 bottom-28 flex flex-col gap-5 z-20 items-center">
            <div className="flex flex-col items-center text-white">
              <button onClick={() => onLike(post.id)} className={`transition ${post.isLiked ? 'text-red-500' : ''}`}>
                <svg className="w-7 h-7" fill={post.isLiked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={post.isLiked ? 0 : 2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                </svg>
              </button>
              <span className="text-xs font-semibold mt-1">{formatNumber(post.likes)}</span>
            </div>
            <div className="flex flex-col items-center text-white">
              <svg className="w-7 h-7" fill="currentColor" viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z" /></svg>
              <span className="text-xs font-semibold mt-1">{formatNumber(post.comments || 0)}</span>
            </div>
            <div className="flex flex-col items-center text-white">
              <svg className="w-7 h-7" fill="currentColor" viewBox="0 0 24 24"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z" /></svg>
              <span className="text-xs font-semibold mt-1">{formatNumber(post.shares || 0)}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── UploadModal ───────────────────────────────────────────────────────────────

function UploadModal({ platform, onClose, onSubmit, backendStatus }: {
  platform: 'x' | 'tiktok'
  onClose: () => void
  onSubmit: (d: { content: string; file: File | null; platform: 'x' | 'tiktok' }) => void
  backendStatus: BackendStatus
}) {
  const [content, setContent] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const maxLen = platform === 'x' ? 280 : 2200

  const ALLOWED_TYPES = platform === 'tiktok'
    ? ['video/mp4', 'video/mpeg', 'video/quicktime']
    : ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/mpeg', 'video/quicktime']
  const MAX_BYTES = 100 * 1024 * 1024 // 100 MB

  const pickFile = (f: File | null) => {
    setFileError(null)
    if (!f) return
    if (!ALLOWED_TYPES.includes(f.type)) {
      setFileError(`Unsupported file type: ${f.type || 'unknown'}. Allowed: ${platform === 'tiktok' ? 'MP4, MOV' : 'JPG, PNG, WEBP, MP4, MOV'}`)
      return
    }
    if (f.size > MAX_BYTES) {
      setFileError(`File too large (${(f.size / 1024 / 1024).toFixed(1)} MB). Max 100 MB.`)
      return
    }
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    pickFile(e.dataTransfer.files[0] ?? null)
  }

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl overflow-hidden shadow-2xl border border-white/10"
        style={{ background: 'linear-gradient(160deg, #0a0a2e 0%, #060240 50%, #000d1a 100%)' }}>

        {/* Header */}
        <div className="h-0.5 w-full bg-gradient-to-r from-purple-500 via-cyan-400 to-blue-500" />
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <img src="/aegis-x-badge.png" alt="" className="w-7 h-7" />
            <div>
              <div className="text-white font-bold text-sm">Deploy Content for Protection</div>
              <div className="text-gray-400 text-xs flex items-center gap-1.5">
                <img src={`/${platform}-icon.png`} alt="" className="w-3 h-3" />
                Posting to {platform === 'x' ? 'X / Twitter' : 'TikTok'} via Aegis Nova
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {/* Backend status in modal */}
            <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] font-semibold border ${
              backendStatus === 'online'  ? 'bg-green-500/10 border-green-500/30 text-green-400' :
              backendStatus === 'offline' ? 'bg-red-500/10 border-red-500/30 text-red-400' :
                                           'bg-yellow-500/10 border-yellow-500/30 text-yellow-400'
            }`}>
              <div className={`w-1.5 h-1.5 rounded-full ${
                backendStatus === 'online'  ? 'bg-green-400 animate-pulse' :
                backendStatus === 'offline' ? 'bg-red-400' : 'bg-yellow-400 animate-pulse'
              }`} />
              {backendStatus === 'online' ? 'API Ready' : backendStatus === 'offline' ? 'API Offline' : '…'}
            </div>
            <button onClick={onClose} className="text-gray-500 hover:text-white transition p-1">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Author row */}
          <div className="flex items-center gap-3">
            <img src="/profile.png" alt="" className="w-9 h-9 rounded-full border-2 border-cyan-400" />
            <div>
              <div className="text-white text-sm font-semibold">Aegis Nova</div>
              <div className="text-cyan-400 text-xs">@aegisnova</div>
            </div>
          </div>

          {/* Offline warning */}
          {backendStatus === 'offline' && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30">
              <svg className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              <p className="text-red-400 text-xs">Backend is offline (port 8000). Post will be simulated locally — analysis results won't be available.</p>
            </div>
          )}

          {/* Caption */}
          <div className="relative">
            <textarea value={content} onChange={e => setContent(e.target.value)}
              placeholder={platform === 'x' ? "What's happening?" : 'Add a caption... #hashtags'}
              className="w-full bg-white/5 border border-white/10 rounded-xl p-3 text-white text-sm placeholder-gray-600 resize-none focus:outline-none focus:border-cyan-500/50 transition"
              rows={3} maxLength={maxLen} />
            <div className="absolute bottom-2 right-3 text-gray-600 text-xs">{content.length}/{maxLen}</div>
          </div>

          {/* Drop zone */}
          <div onDrop={handleDrop} onDragOver={e => e.preventDefault()}
            onClick={() => fileRef.current?.click()}
            className="relative rounded-xl border-2 border-dashed border-white/15 hover:border-cyan-500/40 transition-all cursor-pointer overflow-hidden group min-h-[100px] flex items-center justify-center bg-white/3">
            <input ref={fileRef} type="file"
              accept={platform === 'tiktok' ? 'video/mp4,video/mpeg,video/quicktime' : 'image/jpeg,image/png,image/webp,video/mp4,video/mpeg,video/quicktime'}
              onChange={e => pickFile(e.target.files?.[0] ?? null)} className="hidden" />
            {preview ? (
              <div className="relative w-full">
                {file?.type.startsWith('video') ? (
                  <video src={preview} className="w-full max-h-40 object-cover rounded-lg" muted />
                ) : (
                  <img src={preview} alt="preview" className="w-full max-h-40 object-cover rounded-lg" />
                )}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center rounded-lg">
                  <span className="text-white text-xs font-medium">Click to change</span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 py-4 px-6 text-center">
                <div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center">
                  <svg className="w-5 h-5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                </div>
                <div className="text-white text-sm font-medium">Drop file or click to upload</div>
                <div className="text-gray-500 text-xs">{platform === 'tiktok' ? 'MP4, MOV' : 'JPG, PNG, MP4, MOV'} · Max 100MB</div>
              </div>
            )}
          </div>

          {/* File error */}
          {fileError && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/30">
              <svg className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              <p className="text-red-400 text-xs">{fileError}</p>
            </div>
          )}

          {/* AEGIS notice */}
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-cyan-500/5 border border-cyan-500/20">
            <div className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-1.5 flex-shrink-0 animate-pulse" />
            <p className="text-cyan-400 text-xs leading-relaxed">
              Content will be processed by the AEGIS multi-agent pipeline — Vision, Media, Reasoning & Blockchain agents — before publishing.
            </p>
          </div>

          {/* Submit */}
          <button onClick={() => { if (content || file) onSubmit({ content, file, platform }) }}
            disabled={!content && !file}
            className="w-full py-3 rounded-xl font-bold text-white text-sm bg-gradient-to-r from-purple-600 to-cyan-500 hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition shadow-lg shadow-purple-500/20">
            Deploy & Verify with AEGIS-X
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── BadgeModal ────────────────────────────────────────────────────────────────

interface ChatMessage { role: 'user' | 'agent'; text: string; images?: string[]; isTyping?: boolean }

// Typewriter effect for agent responses
function TypewriterText({ text, onDone }: { text: string; onDone?: () => void }) {
  const [displayed, setDisplayed] = useState('')
  const [done, setDone] = useState(false)

  useEffect(() => {
    setDisplayed('')
    setDone(false)
    let i = 0
    // Vary speed slightly for natural feel
    const tick = () => {
      if (i >= text.length) { setDone(true); onDone?.(); return }
      setDisplayed(text.slice(0, i + 1))
      i++
      setTimeout(tick, i < 20 ? 18 : 10) // slightly slower at start
    }
    const t = setTimeout(tick, 120) // small initial delay
    return () => clearTimeout(t)
  }, [text])

  return (
    <span>
      {displayed}
      {!done && <span className="inline-block w-0.5 h-3.5 bg-cyan-400 ml-0.5 animate-pulse align-middle" />}
    </span>
  )
}

function BadgeModal({ details, onClose }: { details: VerificationDetails; onClose: () => void }) {
  const [tab, setTab] = useState<'details' | 'chat'>('details')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [typingIndex, setTypingIndex] = useState<number | null>(null)
  const chatEndRef = useRef<HTMLDivElement>(null)

  // Fetch visualizations when we have a real postId
  const { data: vizData } = useQuery({
    queryKey: ['viz', details.postId],
    queryFn: () => api.getVisualization(details.postId!),
    enabled: !!details.postId,
    retry: false,
  })

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  const sendMessage = async () => {
    if (!input.trim() || isSending) return
    const q = input.trim()
    setInput('')
    setMessages(m => [...m, { role: 'user', text: q }])
    setIsSending(true)
    try {
      let agentText = ''
      let imgs: string[] = []
      if (details.postId) {
        const res = await api.queryPost(details.postId, q)
        const imgRegex = /!\[.*?\]\((https?:\/\/[^\)]+)\)/g
        let match
        while ((match = imgRegex.exec(res.answer)) !== null) imgs.push(match[1])
        agentText = res.answer.replace(/!\[.*?\]\(https?:\/\/[^\)]+\)/g, '').trim()
      } else {
        await new Promise(r => setTimeout(r, 600))
        agentText = `Based on the AEGIS analysis, this content shows ${details.confidence}% confidence of being ${details.mediaType}. Visual authenticity scored ${details.visualAuthenticity}% and audio authenticity scored ${details.audioAuthenticity}%. The manipulation score is ${details.manipulationScore}%.`
      }
      setMessages(m => {
        const next = [...m, { role: 'agent' as const, text: agentText, images: imgs.length ? imgs : undefined }]
        setTypingIndex(next.length - 1)
        return next
      })
    } catch {
      setMessages(m => {
        const next = [...m, { role: 'agent' as const, text: 'Unable to reach the AEGIS engine. Please ensure the backend is running at http://127.0.0.1:8000.' }]
        setTypingIndex(next.length - 1)
        return next
      })
    } finally { setIsSending(false) }
  }

  const predColor = details.mediaType === 'original' ? 'green' : details.mediaType === 'suspicious' ? 'yellow' : 'red'
  const predLabel = details.mediaType === 'original' ? '✓ AUTHENTIC' : details.mediaType === 'suspicious' ? '⚠ SUSPICIOUS' : '✗ SYNTHETIC'

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      {/* Larger container — not mobile-constrained */}
      <div className="w-full max-w-[520px] max-h-[90vh] rounded-3xl overflow-hidden shadow-2xl border border-white/10 flex flex-col"
        style={{ background: 'linear-gradient(160deg, #0a0a2e 0%, #060240 60%, #000d1a 100%)' }}>

        {/* Top accent */}
        <div className="h-0.5 w-full bg-gradient-to-r from-purple-500 via-cyan-400 to-blue-500 flex-shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 flex-shrink-0">
          <div className="flex items-center gap-3">
            <img src="/aegis-x-badge.png" alt="AEGIS-X" className="w-10 h-10" />
            <div>
              <div className="text-white font-bold text-base">AEGIS-X Verification</div>
              <div className="text-gray-400 text-xs">Multi-Agent Analysis Report</div>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-white transition p-1.5 rounded-lg hover:bg-white/10">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        {/* Verdict banner */}
        <div className={`mx-5 mt-4 px-5 py-3 rounded-2xl flex items-center justify-between flex-shrink-0 ${
          predColor === 'green' ? 'bg-green-500/15 border border-green-500/40' :
          predColor === 'yellow' ? 'bg-yellow-500/15 border border-yellow-500/40' :
          'bg-red-500/15 border border-red-500/40'}`}>
          <div>
            <span className={`font-bold text-base ${predColor === 'green' ? 'text-green-400' : predColor === 'yellow' ? 'text-yellow-400' : 'text-red-400'}`}>{predLabel}</span>
            <div className="text-gray-400 text-xs mt-0.5">{details.author}</div>
          </div>
          <div className="text-right">
            {details.confidence > 0 ? (
              <>
                <span className="text-white font-bold text-3xl">{details.confidence}%</span>
                <div className="text-gray-400 text-xs">confidence</div>
              </>
            ) : (
              <>
                <span className="text-yellow-400 font-bold text-lg">Analyzing…</span>
                <div className="text-gray-400 text-xs">pipeline running</div>
              </>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex mx-5 mt-4 bg-white/5 rounded-xl p-1 flex-shrink-0">
          {(['details', 'chat'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`flex-1 py-2 rounded-lg text-sm font-semibold transition ${tab === t ? 'bg-white/15 text-white' : 'text-gray-500 hover:text-gray-300'}`}>
              {t === 'details' ? '📊 Analysis' : '💬 Ask Agent'}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto min-h-0">
          {tab === 'details' ? (
            <div className="p-5 space-y-3">
              {/* Score bars */}
              {[
                { label: 'Visual Authenticity', value: details.visualAuthenticity, color: 'from-purple-500 to-cyan-400' },
                { label: 'Audio Authenticity', value: details.audioAuthenticity, color: 'from-blue-500 to-cyan-400' },
                { label: 'Manipulation Score', value: details.manipulationScore, color: 'from-red-600 to-orange-400' },
              ].map(({ label, value, color }) => (
                <div key={label} className="bg-white/5 rounded-xl p-4 border border-white/8">
                  <div className="flex justify-between items-center mb-2.5">
                    <span className="text-gray-300 text-sm">{label}</span>
                    <span className="text-white text-base font-bold">{details.confidence > 0 ? `${value}%` : '—'}</span>
                  </div>
                  <div className="w-full bg-gray-800 rounded-full h-2">
                    {details.confidence > 0
                      ? <div className={`bg-gradient-to-r ${color} h-2 rounded-full transition-all`} style={{ width: `${value}%` }} />
                      : <div className="bg-gray-700 h-2 rounded-full animate-pulse w-full" />
                    }
                  </div>
                </div>
              ))}

              {/* Blockchain */}
              <div className="bg-white/5 rounded-xl p-4 border border-white/8 space-y-3">
                <div className="text-gray-400 text-xs uppercase tracking-wider font-semibold">Blockchain Anchor</div>
                {[
                  ['Network', 'Ethereum'],
                  ['Block', details.blockNumber ? `#${details.blockNumber}` : '—'],
                  ['TX Hash', details.hash],
                  ['Timestamp', details.timestamp ? new Date(details.timestamp).toLocaleString() : '—'],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between text-sm">
                    <span className="text-gray-500">{k}</span>
                    <span className={`font-mono ${k === 'Block' ? 'text-cyan-400' : 'text-white'} max-w-[280px] truncate text-right`}>{v}</span>
                  </div>
                ))}
              </div>

              {/* Visualizations from API */}
              {vizData?.charts && (
                <div className="space-y-2">
                  <div className="text-gray-400 text-xs uppercase tracking-wider font-semibold">Detection Charts</div>
                  {Object.entries(vizData.charts).map(([name, url]) => (
                    <div key={name} className="rounded-xl overflow-hidden border border-white/10">
                      <img src={url as string} alt={name} className="w-full" />
                    </div>
                  ))}
                </div>
              )}

              {/* Footer */}
              <div className="flex items-center justify-center gap-2 py-2">
                <img src="/amazon-nova-logo.png" alt="" className="h-5" />
                <span className="text-gray-500 text-xs">Verified by AEGIS-X Multi-Agent System</span>
              </div>
            </div>
          ) : (
            /* Chat panel */
            <div className="flex flex-col h-full">
              <div className="flex-1 overflow-y-auto p-5 space-y-4 min-h-[200px]">
                {messages.length === 0 && (
                  <div className="text-center py-8">
                    <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-4">
                      <img src="/aegis-x-badge.png" alt="" className="w-10 h-10" />
                    </div>
                    <p className="text-gray-300 text-base font-medium">Ask the AEGIS Agent</p>
                    <p className="text-gray-500 text-sm mt-1">Ask anything about this content's analysis</p>
                    <div className="mt-5 space-y-2">
                      {['Why is this flagged?', 'Show me the confidence charts', 'Is the audio authentic?'].map(q => (
                        <button key={q} onClick={() => setInput(q)}
                          className="block w-full text-left px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-gray-400 text-sm hover:border-cyan-500/30 hover:text-gray-300 transition">
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {messages.map((msg, i) => (
                  <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    {msg.role === 'agent' && (
                      <img src="/aegis-x-badge.png" alt="" className="w-7 h-7 mr-2 mt-1 flex-shrink-0" />
                    )}
                    <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-br-sm'
                        : 'bg-white/8 border border-white/10 text-gray-200 rounded-bl-sm'}`}>
                      {msg.role === 'agent' && i === typingIndex ? (
                        <TypewriterText text={msg.text} onDone={() => setTypingIndex(null)} />
                      ) : (
                        <p>{msg.text}</p>
                      )}
                      {/* Only show images after typing is done */}
                      {msg.images && (i !== typingIndex) && msg.images.map((url, j) => (
                        <img key={j} src={url} alt="chart" className="mt-2 w-full rounded-lg border border-white/10" />
                      ))}
                    </div>
                  </div>
                ))}
                {isSending && (
                  <div className="flex justify-start">
                    <img src="/aegis-x-badge.png" alt="" className="w-6 h-6 mr-2 mt-1" />
                    <div className="bg-white/8 border border-white/10 rounded-2xl rounded-bl-sm px-3 py-2">
                      <div className="flex gap-1">
                        {[0, 1, 2].map(d => <div key={d} className="w-1.5 h-1.5 bg-cyan-400 rounded-full animate-bounce" style={{ animationDelay: `${d * 0.15}s` }} />)}
                      </div>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Input */}
              <div className="p-4 border-t border-white/10 flex-shrink-0">
                <div className="flex gap-2 items-center">
                  <input value={input} onChange={e => setInput(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
                    placeholder="Ask about this content..."
                    className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-cyan-500/50 transition" />
                  <button onClick={sendMessage} disabled={!input.trim() || isSending}
                    className="w-10 h-10 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 flex items-center justify-center disabled:opacity-40 transition hover:opacity-90 flex-shrink-0">
                    <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
