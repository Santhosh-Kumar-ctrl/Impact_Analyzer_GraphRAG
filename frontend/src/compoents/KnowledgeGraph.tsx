import { useEffect, useMemo, useState } from 'react'
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react'
import { AlertCircle, Network, X } from 'lucide-react'
import { api } from '../api'
import type { GraphNodeDetails, GraphResponse } from '../api'
import '@xyflow/react/dist/style.css'

interface LoadedGraph {
  query: string
  graph: GraphResponse
}

interface SelectedGraphNode {
  query: string
  details: GraphNodeDetails
}

interface GraphError {
  query: string
  message: string
}

function propertyText(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === null || typeof value !== 'object') return String(value)
  return JSON.stringify(value)
}

export function KnowledgeGraph({ query }: { query: string }) {
  const searchQuery = query.trim()
  const [loadedGraph, setLoadedGraph] = useState<LoadedGraph | null>(null)
  const [selected, setSelected] = useState<SelectedGraphNode | null>(null)
  const [nodeLoading, setNodeLoading] = useState(false)
  const [graphError, setGraphError] = useState<GraphError | null>(null)

  useEffect(() => {
    let active = true
    if (!searchQuery) {
      return () => {
        active = false
      }
    }

    api
      .graph(searchQuery, 18)
      .then((result) => {
        if (active) {
          setLoadedGraph({ query: searchQuery, graph: result })
          setSelected(null)
          setGraphError(null)
        }
      })
      .catch((caught: unknown) => {
        if (active) {
          setGraphError({
            query: searchQuery,
            message:
              caught instanceof Error
                ? caught.message
                : 'The graph could not be loaded.',
          })
        }
      })
    return () => {
      active = false
    }
  }, [searchQuery])

  const graph =
    loadedGraph?.query === searchQuery ? loadedGraph.graph : null
  const selectedNode =
    selected?.query === searchQuery ? selected.details : null
  const error =
    graphError?.query === searchQuery ? graphError.message : ''
  const loading = Boolean(searchQuery) && graph === null && !error

  const nodes = useMemo<Node[]>(
    () =>
      (graph?.nodes ?? []).map((node, index) => {
        const row = Math.floor(index / 5)
        const column = index % 5
        const name = node.properties.name
        return {
          id: node.node_id,
          position: { x: 60 + column * 160, y: 45 + row * 105 },
          data: {
            label: typeof name === 'string' ? name : node.label,
          },
          style: {
            border: '1px solid #dfe4f1',
            borderRadius: 10,
            background: '#ffffff',
            color: '#35415a',
            fontSize: 12,
            fontWeight: 600,
            padding: '8px 10px',
            width: 140,
            whiteSpace: 'normal',
            lineHeight: '16px',
            boxShadow: '0 2px 8px rgba(36, 44, 67, 0.06)',
          },
        }
      }),
    [graph],
  )

  const edges = useMemo<Edge[]>(
    () =>
      (graph?.edges ?? []).map((edge) => ({
        id: edge.edge_id,
        source: edge.source,
        target: edge.target,
        label: edge.label,
        type: 'smoothstep',
        labelStyle: { fill: '#69758c', fontSize: 10 },
        labelBgStyle: { fill: '#f5f7fb' },
        style: { stroke: '#aab4ca', strokeWidth: 1.4 },
      })),
    [graph],
  )

  const selectNode = async (nodeId: string) => {
    setNodeLoading(true)
    setGraphError(null)
    try {
      const details = await api.graphNode(nodeId)
      setSelected({ query: searchQuery, details })
    } catch (caught) {
      setGraphError({
        query: searchQuery,
        message:
          caught instanceof Error
            ? caught.message
            : 'The graph node could not be loaded.',
      })
    } finally {
      setNodeLoading(false)
    }
  }

  return (
    <section className="flex-1 overflow-y-auto p-4 md:p-7">
      <div className="mx-auto max-w-7xl">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-[#29344d]">Knowledge Graph</h2>
          <p className="mt-1 text-sm text-[#818b9d]">
            Showing entities and relationships related to your recent chat. Select a node to inspect its details.
          </p>
          {searchQuery && (
            <p className="mt-2 line-clamp-2 rounded-lg bg-white px-3 py-2 text-xs text-[#667188]">
              Chat context: {searchQuery}
            </p>
          )}
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-[#f1caca] bg-[#fff7f7] px-4 py-3 text-sm text-[#a33a3a]">
            <AlertCircle size={17} />
            {error}
          </div>
        )}

        {!searchQuery ? (
          <div className="flex h-[45vh] flex-col items-center justify-center rounded-xl border border-dashed border-[#dce2ed] bg-white text-center">
            <Network size={28} className="text-[#8794d5]" />
            <p className="mt-3 text-sm font-medium text-[#4f5b73]">
              Ask a question to explore its graph
            </p>
            <p className="mt-1 text-xs text-[#8993a5]">
              The visualizer uses recent user messages from this conversation.
            </p>
          </div>
        ) : loading ? (
          <div className="flex h-[60vh] items-center justify-center rounded-xl border border-[#e5e9f2] bg-white text-sm text-[#818b9d]">
            Loading knowledge graph...
          </div>
        ) : graph && graph.nodes.length > 0 ? (
          <div className="relative h-[60vh] min-h-[420px] overflow-hidden rounded-xl border border-[#e5e9f2] bg-white">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              className="light"
              style={{ backgroundColor: '#ffffff' }}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              onNodeClick={(_, node) => void selectNode(node.id)}
              onPaneClick={() => setSelected(null)}
              minZoom={0.25}
              maxZoom={1.8}
            >
              <Background color="#e9edf5" gap={20} />
              <Controls />
              <MiniMap
                pannable
                zoomable
                nodeColor="#8697e8"
                maskColor="rgba(245, 247, 251, 0.65)"
                style={{ backgroundColor: '#f7f8fc' }}
              />
            </ReactFlow>

            {selectedNode && (
              <aside className="absolute right-3 top-3 z-10 max-h-[calc(100%-24px)] w-[min(340px,calc(100%-24px))] overflow-y-auto rounded-xl border border-[#e3e7f0] bg-white p-4 shadow-lg">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8490a4]">
                      {selectedNode.node.label}
                    </p>
                    <h3 className="mt-1 break-words text-sm font-semibold text-[#29344d]">
                      {propertyText(
                        selectedNode.node.properties.name ?? selectedNode.node.node_id,
                      )}
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Close node details"
                    onClick={() => setSelected(null)}
                    className="rounded-md p-1 text-[#7d8798] hover:bg-[#f3f5f9]"
                  >
                    <X size={17} />
                  </button>
                </div>

                {nodeLoading ? (
                  <p className="mt-4 text-xs text-[#818b9d]">Loading connections...</p>
                ) : (
                  <>
                    <div className="mt-4 space-y-2 border-t border-[#edf0f5] pt-3">
                      {Object.entries(selectedNode.node.properties).map(([key, value]) => (
                        <div key={key} className="grid grid-cols-[90px_1fr] gap-2 text-xs">
                          <span className="break-words font-medium text-[#8993a5]">{key}</span>
                          <span className="break-words text-[#4c5870]">
                            {propertyText(value)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-4 border-t border-[#edf0f5] pt-3">
                      <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#4c5870]">
                        <Network size={14} />
                        Connected entities ({selectedNode.connections.length})
                      </h4>
                      {selectedNode.connections.length === 0 ? (
                        <p className="text-xs text-[#8993a5]">No connected entities.</p>
                      ) : (
                        <ul className="space-y-2">
                          {selectedNode.connections.map((connection) => (
                            <li
                              key={connection.edge_id}
                              className="rounded-lg bg-[#f7f8fc] px-3 py-2"
                            >
                              <p className="text-xs font-medium text-[#34405a]">
                                {propertyText(
                                  connection.node.properties.name ??
                                    connection.node.node_id,
                                )}
                              </p>
                              <p className="mt-1 text-[10px] text-[#7e899c]">
                                {connection.direction} · {connection.label}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </>
                )}
              </aside>
            )}
          </div>
        ) : error ? (
          <div className="flex h-[45vh] flex-col items-center justify-center rounded-xl border border-dashed border-[#dce2ed] bg-white text-center">
            <Network size={28} className="text-[#8794d5]" />
            <p className="mt-3 text-sm font-medium text-[#4f5b73]">
              The related graph could not be loaded
            </p>
          </div>
        ) : (
          <div className="flex h-[45vh] flex-col items-center justify-center rounded-xl border border-dashed border-[#dce2ed] bg-white text-center">
            <Network size={28} className="text-[#8794d5]" />
            <p className="mt-3 text-sm font-medium text-[#4f5b73]">
              No related graph entities found
            </p>
            <p className="mt-1 text-xs text-[#8993a5]">
              Try asking about a policy term, rule, or requirement in Chat.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
