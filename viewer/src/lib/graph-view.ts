import { DataSet, DataView, Network, type Edge, type Node as VisNode } from "vis-network/standalone"
import { formatDate, type Graph, type Link, type Note } from "./graph"
import { releaseLostPointers } from "./lost-pointers"

const SHAPES = { lesson: "dot", concept: "diamond", topic: "hexagon" } as const
const RELATION_NAMES: Record<string, string> = { has_topic: "topic", covers: "covers", related: "related", links_to: "links to" }
const FONT = "Hanken Grotesk Variable"
const GRID = 32
/** Space kept clear around framed notes: the toolbar floats at the top, the zoom buttons on the right. */
const INSET = { top: 76, right: 64, bottom: 32, left: 32 }

/** A note's position, with the edges of its shape and label relative to that position. */
type Box = { id: string; x: number; y: number; left: number; right: number; top: number; bottom: number }

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches
const escapeLabel = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;")

function rgba(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}
/** `alpha` of `hex` over `base`, as a solid color, so links don't show through faded notes. */
function blend(hex: string, base: string, alpha: number) {
  const a = parseInt(hex.slice(1), 16), b = parseInt(base.slice(1), 16)
  const channel = (shift: number) => Math.round(((a >> shift) & 255) * alpha + ((b >> shift) & 255) * (1 - alpha))
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`
}
function readTokens() {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  return {
    background: v("--background"), text: v("--foreground"), muted: v("--muted-foreground"), grid: v("--grid"),
    edge: v("--edge"), edgeStrong: v("--edge-strong"), lesson: v("--lesson"), concept: v("--concept"), topic: v("--topic"),
  }
}

/** Draws the graph and owns the camera. React tells it what is selected and visible; it reports clicks back. */
export class GraphView {
  /** Canvas text doesn't wait for web fonts and labels are measured once, so load the font first. */
  static async create(el: HTMLElement, graph: Graph, onSelect: (id: string | null) => void, cancelled: () => boolean) {
    await Promise.all([document.fonts.load(`650 14px "${FONT}"`), document.fonts.load(`500 12px "${FONT}"`)]).catch(() => {})
    return cancelled() ? null : new GraphView(el, graph, onSelect)
  }

  private network: Network
  private nodes: DataSet<VisNode>
  private edges: DataSet<Edge>
  private nodeView: DataView<VisNode>
  private edgeView: DataView<Edge>
  private tokens = readTokens()
  private visible: Set<string>
  private selected: string | null = null
  private framed: string[] | null = null // what the camera is showing, until the visitor moves it
  private abort = new AbortController()
  private resize: ResizeObserver
  private resizeTimer = 0

  private constructor(private el: HTMLElement, private graph: Graph, onSelect: (id: string | null) => void) {
    this.visible = new Set(graph.notes.map((n) => n.id))
    this.nodes = new DataSet(graph.notes.map((n) => this.nodeStyle(n)))
    this.edges = new DataSet(graph.links.map((e, i) => this.edgeStyle(e, i)))
    this.nodeView = new DataView(this.nodes, { filter: (n) => this.visible.has(String(n.id)) })
    this.edgeView = new DataView(this.edges, { filter: (e) => this.visible.has(String(e.from)) && this.visible.has(String(e.to)) })

    this.network = new Network(el, { nodes: this.nodeView as never, edges: this.edgeView as never }, {
      autoResize: true,
      layout: { randomSeed: 12 }, // same data, same map on every visit
      physics: {
        solver: "forceAtlas2Based",
        forceAtlas2Based: { gravitationalConstant: -130, centralGravity: 0.02, springLength: 150, springConstant: 0.05, avoidOverlap: 1 },
        stabilization: { iterations: 400, fit: false },
      },
      interaction: { hover: true, tooltipDelay: 250, keyboard: { enabled: true, bindToWindow: false } },
    })
    const { network } = this

    releaseLostPointers(el, network, this.abort.signal)
    network.on("beforeDrawing", (ctx: CanvasRenderingContext2D) => this.drawBoard(ctx))
    network.once("stabilizationIterationsDone", () => {
      // Settle once, then hold still: notes stay where they are, or where the visitor drags them.
      network.setOptions({ physics: { enabled: false } })
      this.tidy()
      this.frame(this.focusIds(), false)
      el.dataset.ready = "true"
    })
    network.on("click", (p: { nodes: string[] }) => onSelect(p.nodes[0] ?? null))
    network.on("hoverNode", () => { el.style.cursor = "pointer" })
    network.on("blurNode", () => { el.style.cursor = "" })
    network.on("dragStart", (p: { nodes: string[] }) => { this.framed = null; el.style.cursor = p.nodes.length ? "grabbing" : "move" })
    network.on("dragEnd", () => { el.style.cursor = "" })
    network.on("zoom", () => { this.framed = null })

    // Keep the same notes in view when the stage changes size, unless the visitor has moved the camera.
    this.resize = new ResizeObserver(() => {
      clearTimeout(this.resizeTimer)
      this.resizeTimer = window.setTimeout(() => { if (this.framed) this.frame(this.framed) }, 120)
    })
    this.resize.observe(el)
  }

  destroy() {
    this.abort.abort()
    this.resize.disconnect()
    clearTimeout(this.resizeTimer)
    this.network.destroy()
    delete this.el.dataset.ready
  }

  select(id: string | null) {
    if (id === this.selected) return
    this.selected = id
    this.restyle()
    if (id && this.visible.has(id)) {
      this.network.selectNodes([id])
      this.frame(this.focusIds())
    } else this.network.unselectAll()
  }

  show(visible: Set<string>) {
    if (visible.size === this.visible.size && [...visible].every((id) => this.visible.has(id))) return
    // Filtered notes come back exactly where they were. (network.storePositions() throws if any note is already hidden.)
    this.nodes.update(Object.entries(this.network.getPositions([...this.visible])).map(([id, { x, y }]) => ({ id, x, y })))
    this.visible = visible
    this.nodeView.refresh()
    this.edgeView.refresh()
    if (this.selected && visible.has(this.selected)) this.network.selectNodes([this.selected])
    this.frame(this.focusIds())
  }

  restyle() {
    this.tokens = readTokens()
    this.nodes.update(this.graph.notes.map((n) => this.nodeStyle(n)))
    this.edges.update(this.graph.links.map((e, i) => this.edgeStyle(e, i)))
  }

  zoom(factor: number) {
    this.framed = null
    const scale = Math.min(Math.max(this.network.getScale() * factor, 0.2), 4)
    this.network.moveTo({ scale, animation: this.animation(220) })
  }

  fit() {
    this.frame([...this.visible])
  }

  private animation(duration: number) {
    return reducedMotion() ? false : { duration, easingFunction: "easeInOutCubic" as const }
  }

  /** The selected note with its neighbors, or everything that is visible. */
  private focusIds() {
    if (!this.selected || !this.visible.has(this.selected)) return [...this.visible]
    return [this.selected, ...this.graph.neighbors(this.selected).map((l) => l.note.id)].filter((id) => this.visible.has(id))
  }

  /** One smooth move that fits the notes and their labels inside the clear part of the stage. */
  private frame(ids: string[], animate = true) {
    const { clientWidth, clientHeight } = this.el
    if (!ids.length || !clientWidth || !clientHeight) return
    this.framed = ids
    this.network.redraw() // label boxes are only known once drawn
    const boxes = ids.map((id) => this.network.getBoundingBox(id)).filter(Boolean)
    if (!boxes.length) return
    const left = Math.min(...boxes.map((b) => b.left)), right = Math.max(...boxes.map((b) => b.right))
    const top = Math.min(...boxes.map((b) => b.top)), bottom = Math.max(...boxes.map((b) => b.bottom))
    const width = clientWidth - INSET.left - INSET.right, height = clientHeight - INSET.top - INSET.bottom
    const scale = Math.max(0.2, Math.min(width / (right - left), height / (bottom - top), 1.25))
    this.network.moveTo({
      position: { x: (left + right) / 2, y: (top + bottom) / 2 },
      offset: { x: (INSET.left - INSET.right) / 2, y: (INSET.top - INSET.bottom) / 2 },
      scale,
      animation: animate && this.animation(450),
    })
  }

  /** The physics ignores labels, so nudge linked notes apart until labels are clear, then line up unlinked ones below. */
  private tidy() {
    this.network.redraw()
    const linked: Box[] = [], unlinked: Box[] = []
    for (const { id } of this.graph.notes) {
      const { x, y } = this.network.getPosition(id)
      const b = this.network.getBoundingBox(id)
      const box = { id, x, y, left: b.left - x, right: b.right - x, top: b.top - y, bottom: b.bottom - y }
      ;(this.graph.neighbors(id).length ? linked : unlinked).push(box)
    }
    const GAP = 28
    for (let pass = 0, moved = true; moved && pass < 80; pass++) {
      moved = false
      for (let i = 0; i < linked.length; i++)
        for (let j = i + 1; j < linked.length; j++) {
          const a = linked[i], b = linked[j]
          const dx = Math.min(a.x + a.right, b.x + b.right) - Math.max(a.x + a.left, b.x + b.left) + GAP
          const dy = Math.min(a.y + a.bottom, b.y + b.bottom) - Math.max(a.y + a.top, b.y + b.top) + GAP
          if (dx <= 0.5 || dy <= 0.5) continue
          moved = true
          const axis = dx < dy ? "x" : "y"
          const push = (Math.min(dx, dy) / 2) * (a[axis] < b[axis] ? 1 : -1)
          a[axis] -= push
          b[axis] += push
        }
    }

    const left = Math.min(...linked.map((b) => b.x + b.left)), right = Math.max(...linked.map((b) => b.x + b.right))
    const center = linked.length ? (left + right) / 2 : 0
    const cell = Math.max(0, ...unlinked.map((b) => b.right - b.left)) + GAP * 1.5
    const perRow = Math.max(3, Math.floor((linked.length ? right - left : 0) / cell))
    let top = linked.length ? Math.max(...linked.map((b) => b.y + b.bottom)) + GAP * 2.5 : 0
    for (let i = 0; i < unlinked.length; i += perRow) {
      const row = unlinked.slice(i, i + perRow)
      row.forEach((b, col) => {
        b.x = center + (col - (row.length - 1) / 2) * cell
        b.y = top - b.top
      })
      top += Math.max(...row.map((b) => b.bottom - b.top)) + GAP
    }
    for (const b of [...linked, ...unlinked]) this.network.moveNode(b.id, b.x, b.y)
  }

  /** The dot grid moves with the camera, so panning and zooming are always legible. */
  private drawBoard(ctx: CanvasRenderingContext2D) {
    const scale = this.network.getScale()
    let step = GRID
    while (step * scale < 20) step *= 2
    while (step * scale > 56) step /= 2
    const from = this.network.DOMtoCanvas({ x: 0, y: 0 })
    const to = this.network.DOMtoCanvas({ x: this.el.clientWidth, y: this.el.clientHeight })
    const size = 2 / scale
    ctx.fillStyle = this.tokens.grid
    for (let x = Math.floor(from.x / step) * step; x <= to.x; x += step)
      for (let y = Math.floor(from.y / step) * step; y <= to.y; y += step) ctx.fillRect(x - size / 2, y - size / 2, size, size)

    const note = this.visible.has(this.selected ?? "") && this.graph.get(this.selected)
    if (note) {
      const { x, y } = this.network.getPosition(note.id)
      ctx.beginPath()
      ctx.arc(x, y, this.sizeOf(note) + 14, 0, Math.PI * 2)
      ctx.fillStyle = rgba(this.tokens[note.type], 0.22)
      ctx.fill()
    }
  }

  private sizeOf(n: Note) {
    return n.type === "topic" ? 24 : n.type === "concept" ? 18 : 16 + Math.min(this.graph.neighbors(n.id).length, 8)
  }

  private nodeStyle(n: Note): VisNode {
    const t = this.tokens
    const color = t[n.type]
    const empty = this.graph.isEmptyHub(n)
    const dim = !!this.selected && this.selected !== n.id && !this.graph.neighbors(this.selected).some((l) => l.note.id === n.id)
    const second = (n.date && formatDate(n.date)) || (empty && "no lessons yet")
    const fill = empty ? t.background : dim ? blend(color, t.background, 0.3) : color
    const solid = { background: empty ? t.background : color, border: t.text }
    return {
      id: n.id,
      physics: this.graph.neighbors(n.id).length > 0, // unlinked notes are placed by tidy()
      label: `<b>${escapeLabel(n.label)}</b>${second ? `\n<i>${second}</i>` : ""}`,
      shape: SHAPES[n.type],
      size: this.sizeOf(n),
      borderWidth: 2.5,
      borderWidthSelected: 3,
      shapeProperties: { borderDashes: empty ? [5, 4] : false },
      color: { background: fill, border: dim ? blend(color, t.background, 0.5) : color, highlight: solid, hover: solid },
      widthConstraint: { maximum: 170 },
      font: {
        face: FONT, size: 15, multi: "html", strokeWidth: 5, strokeColor: t.background, vadjust: 2,
        color: dim ? rgba(t.text, 0.6) : t.text,
        // vis-network puts "mod" in front of the size in the canvas font, so it can be a numeric weight.
        bold: { face: FONT, size: 15, mod: "650", vadjust: 2, color: dim ? rgba(t.text, 0.6) : t.text },
        ital: { face: FONT, size: 12.5, mod: "500", vadjust: 3, color: dim ? rgba(t.muted, 0.65) : t.muted },
      } as VisNode["font"],
    }
  }

  private edgeStyle(e: Link, i: number): Edge {
    const t = this.tokens
    const touches = !!this.selected && (e.source === this.selected || e.target === this.selected)
    const dim = !!this.selected && !touches
    return {
      id: i, from: e.source, to: e.target,
      title: RELATION_NAMES[e.relation] ?? e.relation,
      dashes: e.relation === "related" ? [6, 5] : false,
      width: touches ? 3 : 2,
      color: { color: dim ? rgba(t.edge, 0.35) : touches ? t.edgeStrong : t.edge, highlight: t.edgeStrong, hover: t.edgeStrong },
      smooth: { enabled: true, type: "continuous", roundness: 0.3 },
    }
  }
}
