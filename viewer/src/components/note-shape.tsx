import type { NodeType } from "@/lib/graph"
import { cn } from "@/lib/utils"

const PATHS: Record<NodeType, string> = {
  lesson: "M8 2a6 6 0 1 1 0 12A6 6 0 0 1 8 2Z",
  concept: "M8 1.5 14.5 8 8 14.5 1.5 8Z",
  topic: "M4.5 2h7L15 8l-3.5 6h-7L1 8Z",
}
const COLORS: Record<NodeType, string> = { lesson: "text-lesson", concept: "text-concept", topic: "text-topic" }

/** The same shape and color a note has on the graph. Hollow means it has no lessons yet. */
export function NoteShape({ type, hollow, className }: { type: NodeType; hollow?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cn("size-4 shrink-0", COLORS[type], className)}>
      <path
        d={PATHS[type]}
        fill={hollow ? "none" : "currentColor"}
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeDasharray={hollow ? "2.5 2" : undefined}
      />
    </svg>
  )
}
