import { MaximizeIcon, MinusIcon, PlusIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { Graph } from "@/lib/graph"
import { GraphView } from "@/lib/graph-view"

export function GraphStage({
  graph, selected, visible, dark, onSelect,
}: {
  graph: Graph
  selected: string | null
  visible: Set<string>
  dark: boolean
  onSelect: (id: string | null) => void
}) {
  const el = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<GraphView | null>(null)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  useEffect(() => {
    let cancelled = false
    let created: GraphView | null = null
    GraphView.create(el.current!, graph, (id) => onSelectRef.current(id), () => cancelled).then((v) => {
      created = v
      if (v) setView(v)
    })
    return () => {
      cancelled = true
      created?.destroy()
      setView(null)
    }
  }, [graph])

  useEffect(() => view?.restyle(), [view, dark])
  useEffect(() => view?.show(visible), [view, visible])
  useEffect(() => view?.select(selected), [view, selected])

  const controls = [
    { label: "Zoom in", icon: <PlusIcon />, run: () => view?.zoom(1.3) },
    { label: "Zoom out", icon: <MinusIcon />, run: () => view?.zoom(1 / 1.3) },
    { label: "Fit all notes", icon: <MaximizeIcon />, run: () => view?.fit() },
  ]

  return (
    <>
      <div
        ref={el}
        tabIndex={0}
        role="application"
        aria-label="Interactive knowledge graph. Use search or the note list to navigate with the keyboard."
        className="absolute inset-0 opacity-0 transition-opacity duration-500 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-ready:opacity-100"
      />
      <ButtonGroup orientation="vertical" aria-label="Zoom" className="absolute right-3 bottom-3 z-10 rounded-lg bg-card shadow-sm sm:right-4 sm:bottom-4">
        {controls.map(({ label, icon, run }) => (
          <Tooltip key={label}>
            <TooltipTrigger render={<Button variant="outline" size="icon-lg" aria-label={label} onClick={run} />}>{icon}</TooltipTrigger>
            <TooltipContent side="left">{label}</TooltipContent>
          </Tooltip>
        ))}
      </ButtonGroup>
    </>
  )
}
