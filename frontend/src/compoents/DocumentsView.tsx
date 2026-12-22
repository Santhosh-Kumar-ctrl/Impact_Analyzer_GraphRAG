import { useCallback, useEffect, useState } from 'react'
import type { ChangeEvent } from 'react'
import { AlertCircle, FileText, RefreshCw, Upload } from 'lucide-react'
import { api } from '../api'
import type { DocumentItem, DocumentListResponse } from '../api'

const MAX_FILE_BYTES = 25 * 1024 * 1024

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function statusStyle(status: DocumentItem['ingestion_status']) {
  switch (status) {
    case 'completed':
      return 'bg-[#eaf7f0] text-[#32815d]'
    case 'processing':
    case 'queued':
      return 'bg-[#fff5e8] text-[#a16c32]'
    case 'failed':
      return 'bg-[#fff0f0] text-[#a33a3a]'
    default:
      return 'bg-[#f0f2f7] text-[#737f94]'
  }
}

export function DocumentsView() {
  const [documents, setDocuments] = useState<DocumentItem[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  const loadDocuments = useCallback(async () => {
    try {
      const result: DocumentListResponse = await api.documents()
      setDocuments(result.documents)
      setError('')
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'The document list could not be loaded.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api
      .documents()
      .then((result) => {
        if (active) setDocuments(result.documents)
      })
      .catch((caught: unknown) => {
        if (active) {
          setError(
            caught instanceof Error
              ? caught.message
              : 'The document list could not be loaded.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const hasActiveJobs = documents.some(
      (document) =>
        document.ingestion_status === 'queued' ||
        document.ingestion_status === 'processing',
    )
    if (!hasActiveJobs) return
    const timer = window.setInterval(() => void loadDocuments(), 2000)
    return () => window.clearInterval(timer)
  }, [documents, loadDocuments])

  const uploadFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Only PDF documents can be uploaded.')
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('The PDF exceeds the 25 MB upload limit.')
      return
    }

    setUploading(true)
    setError('')
    try {
      await api.uploadDocument(file)
      await loadDocuments()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The upload failed.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <section className="flex-1 overflow-y-auto p-4 md:p-7">
      <div className="mx-auto max-w-5xl">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#29344d]">Documents</h2>
            <p className="mt-1 text-sm text-[#818b9d]">
              Upload PDFs to add them to retrieval and knowledge graph ingestion.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#4f66db] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4359c7] has-[:disabled]:cursor-wait has-[:disabled]:opacity-70">
            <Upload size={16} />
            {uploading ? 'Uploading...' : 'Upload PDF'}
            <input
              type="file"
              accept="application/pdf,.pdf"
              disabled={uploading}
              onChange={(event) => void uploadFile(event)}
              className="sr-only"
            />
          </label>
        </div>

        <div className="mb-4 flex items-center justify-between rounded-xl border border-[#e5e9f2] bg-white px-4 py-3">
          <p className="text-xs text-[#818b9d]">PDF only · Maximum file size 25 MB</p>
          <button
            type="button"
            onClick={() => void loadDocuments()}
            aria-label="Refresh documents"
            className="rounded-md p-1.5 text-[#748096] hover:bg-[#f5f7fb]"
          >
            <RefreshCw size={16} />
          </button>
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-[#f1caca] bg-[#fff7f7] px-4 py-3 text-sm text-[#a33a3a]">
            <AlertCircle size={17} />
            {error}
          </div>
        )}

        <div className="overflow-hidden rounded-xl border border-[#e5e9f2] bg-white">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 border-b border-[#edf0f5] px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-[#8b95a6] md:grid-cols-[minmax(0,1fr)_100px_130px_150px]">
            <span>Document</span>
            <span className="text-right md:text-left">Size</span>
            <span className="hidden md:block">Ingestion</span>
            <span className="hidden md:block">Updated</span>
          </div>

          {loading ? (
            <p className="px-4 py-10 text-center text-sm text-[#818b9d]">
              Loading documents...
            </p>
          ) : documents.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <FileText size={26} className="mx-auto text-[#9aa4b8]" />
              <p className="mt-3 text-sm font-medium text-[#4f5b73]">
                No PDF documents found
              </p>
              <p className="mt-1 text-xs text-[#8993a5]">
                Upload a PDF to start indexing.
              </p>
            </div>
          ) : (
            documents.map((document) => (
              <div
                key={document.document_id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-[#f0f2f7] px-4 py-3.5 last:border-0 md:grid-cols-[minmax(0,1fr)_100px_130px_150px]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#f2f4ff] text-[#5368c5]">
                    <FileText size={17} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#35415a]">
                      {document.filename}
                    </p>
                    <span
                      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize md:hidden ${statusStyle(document.ingestion_status)}`}
                    >
                      {document.ingestion_status.replace('_', ' ')}
                    </span>
                    {document.error && (
                      <p className="mt-1 text-xs text-[#a33a3a]">{document.error}</p>
                    )}
                  </div>
                </div>
                <span className="text-right text-xs text-[#7e899c] md:text-left">
                  {formatBytes(document.size_bytes)}
                </span>
                <span
                  className={`hidden w-fit rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize md:inline-block ${statusStyle(document.ingestion_status)}`}
                >
                  {document.ingestion_status.replace('_', ' ')}
                </span>
                <span className="hidden text-xs text-[#7e899c] md:block">
                  {new Date(document.modified_at).toLocaleDateString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  )
}
