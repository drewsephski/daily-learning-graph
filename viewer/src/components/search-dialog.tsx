import { useMemo, useState, type ReactNode } from "react"
import { NoteShape } from "@/components/note-shape"
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { formatDate, TYPE_NAME, TYPE_NAMES, TYPES, type Graph, type Note } from "@/lib/graph"
import { createSearch } from "@/lib/search"

export function SearchDialog({
  graph, open, onOpenChange, onSelect,
}: {
  graph: Graph
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (id: string) => void
}) {
  const [query, setQuery] = useState("")
  const search = useMemo(() => createSearch(graph), [graph])
  const matches = search(query)

  const close = (next: boolean) => {
    onOpenChange(next)
    if (!next) setQuery("")
  }
  const item = (note: Note, sub?: string | null) => (
    <CommandItem key={note.id} value={note.id} onSelect={() => { close(false); onSelect(note.id) }} className="gap-3 py-2">
      {/* wrapped, because CommandItem recolors icons that are its direct children */}
      <span><NoteShape type={note.type} hollow={graph.isEmptyHub(note)} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold"><Highlight text={note.label} query={query} /></span>
        {sub && <span className="block truncate text-[0.8125rem] text-muted-foreground"><Highlight text={sub} query={query} /></span>}
      </span>
    </CommandItem>
  )

  return (
    <CommandDialog open={open} onOpenChange={close} title="Search notes" description="Find a lesson, concept or topic" className="top-[12dvh] sm:max-w-lg">
      <Command shouldFilter={false} loop>
        <CommandInput autoFocus value={query} onValueChange={setQuery} placeholder="Search lessons, concepts and topics" className="text-base" />
        <CommandList className="max-h-[min(60dvh,26rem)]">
          <CommandEmpty>No notes match “{query.trim()}”.</CommandEmpty>
          {query.trim()
            ? matches.length > 0 && (
                <CommandGroup>
                  {matches.map(({ note, snippet }) => item(note, snippet ?? (note.date ? formatDate(note.date) : TYPE_NAME[note.type])))}
                </CommandGroup>
              )
            : TYPES.map((type) => {
                const notes = graph.ofType(type).slice(0, 5)
                return notes.length > 0 && (
                  <CommandGroup key={type} heading={TYPE_NAMES[type]}>
                    {notes.map((n) => item(n, n.date && formatDate(n.date)))}
                  </CommandGroup>
                )
              })}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}

function Highlight({ text, query }: { text: string; query: string }): ReactNode {
  const q = query.trim()
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1
  if (at < 0) return text
  return <>{text.slice(0, at)}<mark className="rounded-xs bg-topic/30 text-inherit">{text.slice(at, at + q.length)}</mark>{text.slice(at + q.length)}</>
}
