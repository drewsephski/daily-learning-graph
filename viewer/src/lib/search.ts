import { TYPES, type Graph, type Note } from "./graph"

export type Match = { note: Note; snippet: string | null }

const plain = (md: string) => md.replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, t, l) => l || t).replace(/[#*_`>]/g, "")

export function createSearch(graph: Graph) {
  const index = graph.notes.map((note) => ({ note, label: note.label.toLowerCase(), body: plain(note.content ?? "").replace(/\s+/g, " ") }))
  return (query: string, limit = 8): Match[] => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const words = q.split(/\s+/)
    return index
      .flatMap((e) => {
        let score = 0
        if (e.label === q) score += 100
        if (e.label.startsWith(q)) score += 50
        if (e.label.includes(q)) score += 30
        const body = e.body.toLowerCase()
        for (const w of words) {
          if (e.label.includes(w)) score += 10
          else if (body.includes(w)) score += 3
          else return []
        }
        return [{ note: e.note, score, snippet: e.label.includes(q) ? null : snippet(e.body, words) }]
      })
      .sort((a, b) => b.score - a.score || TYPES.indexOf(a.note.type) - TYPES.indexOf(b.note.type) || a.note.label.localeCompare(b.note.label))
      .slice(0, limit)
  }
}

function snippet(body: string, words: string[]) {
  const lower = body.toLowerCase()
  const word = words.find((w) => lower.includes(w))
  if (!word) return null
  const at = lower.indexOf(word)
  const start = at <= 24 ? 0 : lower.lastIndexOf(" ", at - 24) + 1
  return `${start ? "…" : ""}${body.slice(start, at + 64).trim()}…`
}
