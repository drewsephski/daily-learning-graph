import { ChevronUpIcon, MoonIcon, SearchIcon, SunIcon } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { GraphStage } from "@/components/graph-stage"
import { GraphToolbar } from "@/components/graph-toolbar"
import { NoteDetail, Overview } from "@/components/note-panel"
import { SearchDialog } from "@/components/search-dialog"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Kbd } from "@/components/ui/kbd"
import { ScrollArea } from "@/components/ui/scroll-area"
import { TooltipProvider } from "@/components/ui/tooltip"
import { NO_FILTERS, visibleIds, type Graph } from "@/lib/graph"
import { noteHref } from "@/lib/markdown"
import { cn } from "@/lib/utils"

const isMobile = () => matchMedia("(max-width: 767px)").matches

/** Follows the OS until the visitor picks a theme; picking the OS theme again goes back to following it. */
function useDarkMode(): [boolean, () => void] {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"))
  const apply = (next: boolean) => {
    document.documentElement.classList.toggle("dark", next)
    setDark(next)
  }
  useEffect(() => {
    const os = matchMedia("(prefers-color-scheme: dark)")
    const follow = () => {
      let saved: string | null = null
      try { saved = localStorage.getItem("dlg-theme") } catch { /* storage unavailable */ }
      if (!saved) apply(os.matches)
    }
    os.addEventListener("change", follow)
    return () => os.removeEventListener("change", follow)
  }, [])
  const toggle = () => {
    apply(!dark)
    try {
      if (!dark === matchMedia("(prefers-color-scheme: dark)").matches) localStorage.removeItem("dlg-theme")
      else localStorage.setItem("dlg-theme", dark ? "light" : "dark")
    } catch { /* storage unavailable */ }
  }
  return [dark, toggle]
}

/** The URL hash holds the selected note, so links, back and forward all work. */
function useSelectedNote(graph: Graph): [string | null, (id: string | null) => void] {
  const read = useCallback(() => {
    try { return graph.get(decodeURIComponent(location.hash.slice(1)))?.id ?? null } catch { return null }
  }, [graph])
  const [selected, setSelected] = useState(read)
  useEffect(() => {
    const sync = () => setSelected(read())
    window.addEventListener("hashchange", sync)
    window.addEventListener("popstate", sync)
    return () => {
      window.removeEventListener("hashchange", sync)
      window.removeEventListener("popstate", sync)
    }
  }, [read])
  const go = useCallback((id: string | null) => {
    const target = id ? noteHref(id) : ""
    if (decodeURIComponent(location.hash) !== decodeURIComponent(target)) history.pushState(null, "", target || location.pathname + location.search)
    setSelected(id)
  }, [])
  return [selected, go]
}

export function App({ graph }: { graph: Graph }) {
  const [dark, toggleDark] = useDarkMode()
  const [selected, go] = useSelectedNote(graph)
  const [filters, setFilters] = useState(NO_FILTERS)
  const [searching, setSearching] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(() => !!selected)
  const firstRender = useRef(true)
  const note = graph.get(selected)

  const filtered = useMemo(() => visibleIds(graph, filters), [graph, filters])
  // Opening a note that the filters hide shows everything again.
  useEffect(() => { if (selected && !visibleIds(graph, filters).has(selected)) setFilters(NO_FILTERS) }, [selected]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return }
    if (selected) setSheetOpen(true)
  }, [selected])

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable
      const plain = !ev.metaKey && !ev.ctrlKey && !ev.altKey
      if ((ev.key === "/" && plain && !typing) || (ev.key === "k" && (ev.metaKey || ev.ctrlKey))) {
        ev.preventDefault()
        setSearching(true)
      } else if (ev.key === "Escape" && !ev.defaultPrevented && !typing && !document.querySelector("[role=dialog],[role=listbox]")) go(null)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [go])

  return (
    <TooltipProvider>
      <div className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]">
        <header className="flex items-center gap-3 border-b bg-card px-4 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
          <Logo />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base leading-tight font-bold tracking-tight">Daily Learning Graph</h1>
            <p className="truncate text-[0.8125rem] leading-tight text-muted-foreground">{graph.summary}</p>
          </div>
          <Button variant="outline" size="lg" onClick={() => setSearching(true)} aria-label="Search notes" className="text-muted-foreground max-sm:size-9 max-sm:px-0 sm:w-64 sm:justify-start">
            <SearchIcon />
            <span className="max-sm:hidden">Search notes</span>
            <Kbd className="ml-auto max-sm:hidden">/</Kbd>
          </Button>
          <Button variant="outline" size="icon-lg" onClick={toggleDark} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}>
            {dark ? <SunIcon /> : <MoonIcon />}
          </Button>
        </header>

        <main className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_clamp(20rem,32vw,28rem)] md:grid-rows-1">
          <section aria-label="Graph" className="@container relative min-h-0 min-w-0 overflow-hidden">
            <GraphStage graph={graph} selected={selected} visible={filtered} dark={dark} onSelect={go} />
            <GraphToolbar graph={graph} filters={filters} onChange={setFilters} />
          </section>

          <aside aria-label="Notes" className="min-h-0 border-t bg-card max-md:rounded-t-2xl md:border-t-0 md:border-l">
            <Collapsible open={sheetOpen} onOpenChange={setSheetOpen} className="flex h-full min-h-0 flex-col max-md:pb-[env(safe-area-inset-bottom)]">
              <CollapsibleTrigger className="flex h-14 shrink-0 items-center gap-3 px-5 text-left font-semibold md:hidden">
                <span className="min-w-0 flex-1 truncate">{sheetOpen ? "Hide notes" : (note?.label ?? "All notes")}</span>
                <ChevronUpIcon className={cn("size-5 text-muted-foreground transition-transform", sheetOpen && "rotate-180")} />
              </CollapsibleTrigger>
              <div
                inert={isMobile() && !sheetOpen}
                className={cn("min-h-0 flex-1 max-md:flex-none max-md:transition-[height] max-md:duration-250", sheetOpen ? "max-md:h-[52dvh]" : "max-md:h-0 max-md:overflow-hidden")}
              >
                <ScrollArea key={selected ?? "overview"} className="h-full">
                  <div className="animate-in px-5 pt-2 pb-12 duration-300 fade-in-0 slide-in-from-bottom-1 md:px-7 md:pt-7">
                    {note ? <NoteDetail graph={graph} note={note} focusTitle={!firstRender.current && !isMobile()} /> : <Overview graph={graph} />}
                  </div>
                </ScrollArea>
              </div>
            </Collapsible>
          </aside>
        </main>
      </div>

      <SearchDialog graph={graph} open={searching} onOpenChange={setSearching} onSelect={go} />
      <div className="sr-only" aria-live="polite">
        {note ? `${note.label}, ${note.type}` : `${filtered.size} of ${graph.notes.length} notes shown`}
      </div>
    </TooltipProvider>
  )
}

function Logo() {
  return (
    <svg viewBox="0 0 28 28" className="size-8 shrink-0" aria-hidden>
      <path d="M7 20 14 7l8 11Z" className="fill-none stroke-edge-strong" strokeWidth="2" />
      <circle cx="7" cy="20" r="4.5" className="fill-lesson" />
      <path d="M14 1.5 19.5 7 14 12.5 8.5 7Z" className="fill-concept" />
      <path d="M19.5 13.5h5L27 18l-2.5 4.5h-5L17 18Z" className="fill-topic" />
    </svg>
  )
}
