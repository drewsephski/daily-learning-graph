export const TYPES = ["lesson", "concept", "topic"] as const
export type NodeType = (typeof TYPES)[number]
export const TYPE_NAMES: Record<NodeType, string> = { lesson: "Lessons", concept: "Concepts", topic: "Topics" }
export const TYPE_NAME: Record<NodeType, string> = { lesson: "Lesson", concept: "Concept", topic: "Topic" }

export type Note = { id: string; type: NodeType; label: string; date: string | null; path: string; content: string }
export type Link = { source: string; target: string; relation: string }
type RawGraph = { nodes: Note[]; edges: Link[]; stats?: Partial<Record<"lessons" | "concepts" | "topics" | "edges", number>> }
type Neighbor = { note: Note; relation: string; out: boolean }

declare global {
  interface Window {
    LEARNING_GRAPH?: RawGraph
  }
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

/** "2026-12-08" -> "Dec 8, 2026", without shifting the day across time zones. */
export function formatDate(date: string) {
  const [y, m, d] = date.split("-").map(Number)
  if (!y || !m || !d) return date
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
}

/** The timestamp skips the browser cache, which would otherwise hide a newly added lesson. */
function loadGraphScript() {
  return new Promise<void>((resolve) => {
    const script = document.createElement("script")
    script.src = `graph/graph-data.js?t=${Date.now()}`
    script.onload = script.onerror = () => resolve()
    document.head.append(script)
  })
}

/** graph-data.js works from file://; graph.json is the fallback. */
export async function loadGraph() {
  await loadGraphScript()
  let raw = window.LEARNING_GRAPH
  if (!raw) {
    const res = await fetch("graph/graph.json", { cache: "no-cache" })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    raw = (await res.json()) as RawGraph
  }
  return new Graph(raw)
}

export class Graph {
  readonly notes: Note[]
  readonly links: Link[]
  readonly summary: string
  private byId: Map<string, Note>
  private byTarget = new Map<string, string>()
  private neighborMap: Map<string, Neighbor[]>

  constructor(raw: RawGraph) {
    this.notes = raw.nodes ?? []
    this.byId = new Map(this.notes.map((n) => [n.id, n]))
    this.links = (raw.edges ?? []).filter((e) => this.byId.has(e.source) && this.byId.has(e.target))
    this.neighborMap = new Map(this.notes.map((n) => [n.id, []]))
    for (const e of this.links) {
      this.neighborMap.get(e.source)!.push({ note: this.byId.get(e.target)!, relation: e.relation, out: true })
      this.neighborMap.get(e.target)!.push({ note: this.byId.get(e.source)!, relation: e.relation, out: false })
    }
    // Wikilink resolution mirrors scripts/build_graph.py: "folder/stem" or a bare "stem".
    for (const n of this.notes) {
      const key = n.path.replace(/\.md$/, "").toLowerCase()
      this.byTarget.set(key, n.id)
      const stem = key.split("/").pop()!
      if (!this.byTarget.has(stem)) this.byTarget.set(stem, n.id)
    }
    const count = (t: NodeType) => this.ofType(t).length
    this.summary = [
      plural(raw.stats?.lessons ?? count("lesson"), "lesson"),
      plural(raw.stats?.concepts ?? count("concept"), "concept"),
      plural(raw.stats?.topics ?? count("topic"), "topic"),
      plural(raw.stats?.edges ?? this.links.length, "link"),
    ].join(" · ")
  }

  get(id: string | null | undefined) {
    return (id && this.byId.get(id)) || null
  }
  resolve(target: string) {
    const key = target.replace(/\.md$/, "").toLowerCase()
    return this.get(this.byTarget.get(key) ?? this.byTarget.get(key.split("/").pop()!))
  }
  neighbors(id: string) {
    return this.neighborMap.get(id) ?? []
  }
  /** Lessons newest first, hub notes by name. */
  ofType(type: NodeType) {
    return this.notes.filter((n) => n.type === type).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.label.localeCompare(b.label))
  }
  lessonCount(id: string) {
    return new Set(this.neighbors(id).filter((l) => l.note.type === "lesson").map((l) => l.note.id)).size
  }
  isEmptyHub(n: Note) {
    return n.type !== "lesson" && this.lessonCount(n.id) === 0
  }
  topicOf(lessonId: string) {
    return this.neighbors(lessonId).find((l) => l.relation === "has_topic" && l.out)?.note ?? null
  }
}

export type Filters = { types: NodeType[]; topic: string | null; showEmpty: boolean }
export const NO_FILTERS: Filters = { types: [...TYPES], topic: null, showEmpty: true }
export const isFiltered = (f: Filters) => f.types.length !== TYPES.length || f.topic !== null || !f.showEmpty

export function visibleIds(graph: Graph, f: Filters) {
  let notes = graph.notes
  if (f.topic) {
    // A topic filter keeps the topic, its lessons, and the concepts those lessons cover.
    const keep = new Set([f.topic])
    for (const n of graph.ofType("lesson")) {
      if (graph.topicOf(n.id)?.id !== f.topic) continue
      keep.add(n.id)
      for (const l of graph.neighbors(n.id)) if (l.note.type === "concept") keep.add(l.note.id)
    }
    notes = notes.filter((n) => keep.has(n.id))
  }
  return new Set(notes.filter((n) => f.types.includes(n.type) && (f.showEmpty || !graph.isEmptyHub(n))).map((n) => n.id))
}
