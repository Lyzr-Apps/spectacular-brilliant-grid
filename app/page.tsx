'use client'

import { useState, useRef, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { AlertCircle, FileUp, X, Copy, ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'

interface Document {
  id: string
  name: string
  status: 'processing' | 'ready' | 'error'
}

interface Message {
  id: string
  type: 'user' | 'agent'
  content: string
  sources?: Source[]
}

interface Source {
  id: string
  document: string
  page?: number
  excerpt: string
}

const AGENT_ID = '6937d7cce6ce9b78c389bf9b'

export default function HomePage() {
  const [documents, setDocuments] = useState<Document[]>([])
  const [messages, setMessages] = useState<Message[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [uploadLoading, setUploadLoading] = useState(false)
  const [error, setError] = useState('')
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({})
  const fileInputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [sessionId, setSessionId] = useState('')

  useEffect(() => {
    setSessionId(`session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`)
  }, [])

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    if (!files) return

    setUploadLoading(true)
    setError('')

    const fileArray = Array.from(files)
    const newDocs: Document[] = fileArray.map((file) => ({
      id: `doc_${Date.now()}_${Math.random()}`,
      name: file.name,
      status: 'processing' as const,
    }))

    setDocuments((prev) => [...prev, ...newDocs])

    try {
      const formData = new FormData()
      fileArray.forEach((file) => {
        formData.append('files', file)
      })

      const response = await fetch('/api/tools/ingest-files', {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        throw new Error('Failed to upload documents')
      }

      setDocuments((prev) =>
        prev.map((doc) => (newDocs.find((d) => d.id === doc.id) ? { ...doc, status: 'ready' } : doc))
      )
    } catch (err) {
      setError('Failed to upload documents. Please try again.')
      setDocuments((prev) =>
        prev.map((doc) => (newDocs.find((d) => d.id === doc.id) ? { ...doc, status: 'error' } : doc))
      )
    } finally {
      setUploadLoading(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer.files) {
      const event = {
        target: { files: e.dataTransfer.files },
      } as unknown as React.ChangeEvent<HTMLInputElement>
      handleFileSelect(event)
    }
  }

  const removeDocument = (id: string) => {
    setDocuments((prev) => prev.filter((doc) => doc.id !== id))
  }

  const parseSourcesFromResponse = (response: string): Source[] => {
    const sources: Source[] = []
    const sourcePattern = /\[(\d+)\]\s*([^,]+),\s*(?:Page\s*)?(\d+)(?:\s*|,\s*)(?:Excerpt:|:)?\s*"?([^"\n]+)"?/g

    let match
    while ((match = sourcePattern.exec(response)) !== null) {
      sources.push({
        id: `source_${match[1]}`,
        document: match[2].trim(),
        page: match[3] ? parseInt(match[3], 10) : undefined,
        excerpt: match[4].trim(),
      })
    }

    return sources
  }

  const extractMainContent = (response: string): string => {
    const sourcePattern = /\[\d+\]\s*[^,]+,\s*(?:Page\s*)?\d+(?:\s*|,\s*)(?:Excerpt:|:)?\s*"?[^"\n]+"?/g
    return response.replace(sourcePattern, '').trim()
  }

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!query.trim()) return

    if (documents.length === 0 || documents.every((d) => d.status !== 'ready')) {
      setError('Please upload and process documents before searching.')
      return
    }

    setLoading(true)
    setError('')

    const userMessage: Message = {
      id: `msg_${Date.now()}`,
      type: 'user',
      content: query,
    }

    setMessages((prev) => [...prev, userMessage])
    setQuery('')

    try {
      const response = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          agent_id: AGENT_ID,
          session_id: sessionId,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to process query')
      }

      const responseText = data.response ?? data.raw_response ?? 'No response received'
      const mainContent = extractMainContent(responseText)
      const sources = parseSourcesFromResponse(responseText)

      const agentMessage: Message = {
        id: `msg_${Date.now()}_agent`,
        type: 'agent',
        content: mainContent || responseText,
        sources: sources.length > 0 ? sources : undefined,
      }

      setMessages((prev) => [...prev, agentMessage])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process query. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const copyMessage = (content: string) => {
    navigator.clipboard.writeText(content)
  }

  const hasReadyDocuments = documents.some((d) => d.status === 'ready')
  const uploadInProgress = uploadLoading || documents.some((d) => d.status === 'processing')

  return (
    <div className="min-h-screen bg-white">
      <div className="flex h-screen overflow-hidden">
        {/* Left Sidebar - Document Manager */}
        <div className="w-80 bg-gradient-to-b from-slate-50 to-slate-100 border-r border-slate-200 flex flex-col overflow-hidden">
          <div className="p-6 border-b border-slate-200 flex-shrink-0">
            <h2 className="text-lg font-semibold text-slate-900 mb-4">Documents</h2>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf"
              onChange={handleFileSelect}
              className="hidden"
            />
            <Button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadLoading}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white"
            >
              {uploadLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Adding...
                </>
              ) : (
                <>
                  <FileUp className="w-4 h-4 mr-2" />
                  Add Documents
                </>
              )}
            </Button>
          </div>

          <ScrollArea className="flex-1">
            <div className="p-4 space-y-3">
              {documents.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">
                  No documents yet. Upload PDFs to get started.
                </p>
              ) : (
                documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="bg-white rounded-lg p-3 border border-slate-200 hover:border-slate-300 transition-colors flex items-start justify-between group"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{doc.name}</p>
                      <div className="flex items-center gap-2 mt-1">
                        {doc.status === 'processing' && (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin text-blue-600" />
                            <span className="text-xs text-blue-600">Processing...</span>
                          </>
                        )}
                        {doc.status === 'ready' && (
                          <span className="text-xs text-green-600 font-medium">Ready</span>
                        )}
                        {doc.status === 'error' && (
                          <span className="text-xs text-red-600">Failed</span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => removeDocument(doc.id)}
                      className="ml-2 p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <X className="w-4 h-4 text-slate-400 hover:text-red-600" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>

          {documents.length > 0 && (
            <div className="p-4 border-t border-slate-200 bg-white flex-shrink-0">
              <p className="text-xs text-slate-600">
                {documents.filter((d) => d.status === 'ready').length} of {documents.length} ready
              </p>
            </div>
          )}
        </div>

        {/* Center - Chat Interface */}
        <div className="flex-1 flex flex-col bg-white overflow-hidden">
          {/* Header */}
          <div className="border-b border-slate-200 p-6 flex-shrink-0">
            <h1 className="text-2xl font-bold text-slate-900">Knowledge Search</h1>
            <p className="text-sm text-slate-600 mt-1">
              Ask questions about your uploaded documents
            </p>
          </div>

          {/* Chat Area */}
          <ScrollArea className="flex-1 overflow-hidden">
            <div className="p-6 max-w-4xl mx-auto w-full">
              {messages.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center py-12">
                  <div className="text-center max-w-md">
                    <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
                      <FileUp className="w-8 h-8 text-slate-400" />
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900 mb-2">
                      Ready to search?
                    </h3>
                    <p className="text-sm text-slate-600 mb-6">
                      {hasReadyDocuments
                        ? 'Ask me anything about your documents. I\'ll search and provide answers with citations.'
                        : 'Upload documents to the left to get started.'}
                    </p>
                    {hasReadyDocuments && (
                      <div className="space-y-2 text-left bg-slate-50 rounded-lg p-4">
                        <p className="text-xs font-semibold text-slate-700 mb-2">Example questions:</p>
                        <ul className="text-xs text-slate-600 space-y-1">
                          <li>What are the key findings?</li>
                          <li>Summarize the main points</li>
                          <li>What does the document say about...?</li>
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {messages.length > 0 && (
                <div className="space-y-6 pb-8">
                  {messages.map((msg) => (
                    <div key={msg.id} className={`flex ${msg.type === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-2xl ${
                          msg.type === 'user'
                            ? 'bg-blue-600 text-white rounded-2xl rounded-tr-sm'
                            : 'bg-slate-100 text-slate-900 rounded-2xl rounded-tl-sm'
                        } px-4 py-3`}
                      >
                        <div className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                          {msg.content}
                        </div>

                        {msg.type === 'agent' && msg.sources && msg.sources.length > 0 && (
                          <div className="mt-4 pt-4 border-t border-slate-300 space-y-2">
                            <div className="flex flex-wrap gap-2">
                              {msg.sources.map((source) => (
                                <button
                                  key={source.id}
                                  onClick={() =>
                                    setExpandedSources((prev) => ({
                                      ...prev,
                                      [source.id]: !prev[source.id],
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-medium px-2.5 py-1 rounded-full transition-colors"
                                >
                                  [{source.id.replace('source_', '')}]
                                  {expandedSources[source.id] ? (
                                    <ChevronUp className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                              ))}
                            </div>

                            {msg.sources.map(
                              (source) =>
                                expandedSources[source.id] && (
                                  <div
                                    key={`expanded_${source.id}`}
                                    className="mt-2 bg-slate-50 rounded-lg p-3 text-xs text-slate-700 border border-slate-200"
                                  >
                                    <div className="font-semibold text-slate-900 mb-1">
                                      {source.document}
                                      {source.page && <span className="font-normal text-slate-600 ml-2">Page {source.page}</span>}
                                    </div>
                                    <p className="italic text-slate-600">
                                      "{source.excerpt}"
                                    </p>
                                  </div>
                                )
                            )}
                          </div>
                        )}

                        {msg.type === 'agent' && (
                          <button
                            onClick={() => copyMessage(msg.content)}
                            className="mt-3 p-1.5 hover:bg-slate-200 rounded transition-colors"
                            title="Copy response"
                          >
                            <Copy className="w-4 h-4 text-slate-600" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  {loading && (
                    <div className="flex justify-start">
                      <div className="bg-slate-100 text-slate-900 rounded-2xl rounded-tl-sm px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span className="text-sm">Searching documents...</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div ref={scrollRef} />
                </div>
              )}
            </div>
          </ScrollArea>

          {/* Error Alert */}
          {error && (
            <div className="px-6 pb-4 flex-shrink-0">
              <Alert className="border-red-200 bg-red-50">
                <AlertCircle className="h-4 w-4 text-red-600" />
                <AlertDescription className="text-red-800">{error}</AlertDescription>
              </Alert>
            </div>
          )}

          {/* Search Input */}
          <div className="border-t border-slate-200 p-6 flex-shrink-0 bg-white">
            <form onSubmit={handleSearch} className="max-w-4xl mx-auto">
              <div className="flex gap-2">
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ask anything about your documents..."
                  disabled={loading || !hasReadyDocuments}
                  className="flex-1 text-base border-slate-300 focus:border-blue-500 focus:ring-blue-500"
                />
                <Button
                  type="submit"
                  disabled={loading || !query.trim() || !hasReadyDocuments}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-6"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Search'}
                </Button>
              </div>
              <p className="text-xs text-slate-500 mt-2">
                Press Enter or click Search. Ctrl+Enter for new line.
              </p>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
