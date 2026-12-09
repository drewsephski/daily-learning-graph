import { RotateCcwIcon, SlidersHorizontalIcon } from "lucide-react"
import type { ReactNode } from "react"
import { NoteShape } from "@/components/note-shape"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { isFiltered, NO_FILTERS, TYPE_NAMES, TYPES, type Filters, type Graph, type NodeType } from "@/lib/graph"

/** Legend and filters in one strip: each key also switches that type on or off. */
export function GraphToolbar({ graph, filters, onChange }: { graph: Graph; filters: Filters; onChange: (f: Filters) => void }) {
  const topics = [{ value: "all", label: "All topics" }, ...graph.ofType("topic").map((t) => ({ value: t.id, label: t.label }))]

  return (
    <div
      role="group"
      aria-label="Legend and filters"
      className="absolute top-3 left-3 z-10 flex max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-xl border bg-card p-1 shadow-sm sm:top-4 sm:left-4 sm:max-w-[calc(100%-2rem)]"
    >
      <ToggleGroup
        multiple
        spacing={1}
        aria-label="Note types"
        value={filters.types}
        onValueChange={(types) => types.length && onChange({ ...filters, types: types as NodeType[] })} // one type always stays on
      >
        {TYPES.map((type) => {
          const on = filters.types.includes(type)
          return (
            <ToggleGroupItem
              key={type}
              value={type}
              aria-label={`Show ${TYPE_NAMES[type].toLowerCase()}`}
              className="font-semibold aria-pressed:bg-transparent aria-pressed:hover:bg-muted not-aria-pressed:text-muted-foreground"
            >
              <NoteShape type={type} hollow={!on} />
              <span className={on ? "hidden @2xl:inline" : "hidden line-through @2xl:inline"}>{TYPE_NAMES[type]}</span>
              <span className="font-medium text-muted-foreground tabular-nums">{graph.ofType(type).length}</span>
            </ToggleGroupItem>
          )
        })}
      </ToggleGroup>

      <Separator orientation="vertical" className="my-1" />

      <Select items={topics} value={filters.topic ?? "all"} onValueChange={(v) => onChange({ ...filters, topic: v === "all" ? null : v })}>
        <SelectTrigger aria-label="Topic" className="min-w-0 border-transparent bg-transparent font-semibold hover:bg-muted dark:bg-transparent dark:hover:bg-muted">
          <SelectValue className="truncate" />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align="start" sideOffset={8} className="w-auto">
          {topics.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
        </SelectContent>
      </Select>

      <Popover>
        <PopoverTrigger render={<Button variant="ghost" size="icon" aria-label="More filters and line key" />}>
          <SlidersHorizontalIcon />
        </PopoverTrigger>
        <PopoverContent align="end" sideOffset={8} className="w-64 gap-3">
          <Label className="font-medium">
            <Checkbox checked={filters.showEmpty} onCheckedChange={(showEmpty) => onChange({ ...filters, showEmpty })} />
            Show notes with no lessons
          </Label>
          <Separator />
          <ul className="grid gap-2 text-sm text-muted-foreground">
            <KeyRow label="Lesson to topic or concept"><path d="M0 8h28" /></KeyRow>
            <KeyRow label="Related lessons"><path d="M0 8h28" strokeDasharray="5 4" /></KeyRow>
            <KeyRow label="No lessons yet"><path d="M14 2 20 8l-6 6-6-6Z" strokeDasharray="3 2" /></KeyRow>
          </ul>
        </PopoverContent>
      </Popover>

      {isFiltered(filters) && (
        <Button variant="secondary" size="default" aria-label="Reset filters" onClick={() => onChange(NO_FILTERS)}>
          <RotateCcwIcon data-icon="inline-start" />
          <span className="hidden @lg:inline">Reset</span>
        </Button>
      )}
    </div>
  )
}

function KeyRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <svg viewBox="0 0 28 16" className="h-4 w-7 shrink-0 stroke-edge-strong" strokeWidth="2" fill="none" aria-hidden>{children}</svg>
      {label}
    </li>
  )
}
