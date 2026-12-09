import { createElement, Fragment, type CSSProperties, type ReactNode } from "react"
import type { Graph } from "./graph"

export const noteHref = (id: string) => `#${encodeURIComponent(id)}`

const SAFE_URL = /^(https?:|mailto:|#|\.{0,2}\/|[\w.-]+(\/|\.md|$))/i
// code · [[target|label]] · [label](url) · **bold** / __bold__ · *em* / _em_
const INLINE =
  /`([^`]+)`|\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|(?<![*\w])\*([^*\n]+)\*(?!\w)|(?<![_\w])_([^_\n]+)_(?!\w)/

function inline(text: string, graph: Graph): ReactNode {
  const out: ReactNode[] = []
  for (let rest = text; rest; ) {
    const m = INLINE.exec(rest)
    if (!m) { out.push(rest); break }
    if (m.index) out.push(rest.slice(0, m.index))
    const [whole, code, target, alias, label, href, b1, b2, i1, i2] = m
    if (code) out.push(<code>{code}</code>)
    else if (target) {
      const note = graph.resolve(target.trim())
      const name = (alias || target.split("/").pop()!).trim()
      out.push(
        note
          ? <a className="wikilink" style={{ "--link": `var(--${note.type})` } as CSSProperties} href={noteHref(note.id)}>{name}</a>
          : <span className="text-muted-foreground line-through" title={`No note named ${target}`}>{name}</span>,
      )
    } else if (label) out.push(SAFE_URL.test(href) ? <a href={href} rel="noopener">{label}</a> : label)
    else if (b1 || b2) out.push(<strong>{inline(b1 || b2, graph)}</strong>)
    else out.push(<em>{inline(i1 || i2, graph)}</em>)
    rest = rest.slice(m.index + whole.length)
  }
  return out.map((node, i) => <Fragment key={i}>{node}</Fragment>)
}

/** A small, safe Markdown subset. Everything becomes React nodes, so note text is never parsed as HTML. */
export function Markdown({ text, graph }: { text: string; graph: Graph }) {
  const out: ReactNode[] = []
  let para: string[] = [], quote: string[] = [], fence = null as string[] | null
  let list = null as { tag: "ul" | "ol"; items: string[] } | null
  const lines = (rows: string[]) => rows.map((row, i) => <Fragment key={i}>{i > 0 && <br />}{inline(row, graph)}</Fragment>)
  const flush = () => {
    if (para.length) out.push(<p>{lines(para)}</p>)
    if (list) out.push(createElement(list.tag, null, list.items.map((item, i) => <li key={i}>{inline(item, graph)}</li>)))
    if (quote.length) out.push(<blockquote>{lines(quote)}</blockquote>)
    para = []; quote = []; list = null
  }

  for (const raw of text.replace(/<!--[\s\S]*?-->/g, "").split("\n")) {
    const line = raw.trimEnd()
    if (fence) {
      if (line.startsWith("```")) { out.push(<pre><code>{fence.join("\n")}</code></pre>); fence = null }
      else fence.push(raw)
      continue
    }
    if (line.startsWith("```")) { flush(); fence = []; continue }
    if (!line.trim()) { flush(); continue }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) { flush(); out.push(createElement(`h${Math.max(3, heading[1].length)}`, null, inline(heading[2], graph))); continue }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); out.push(<hr />); continue }
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line), ol = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (ul || ol) {
      const tag = ul ? "ul" : "ol"
      if (list?.tag !== tag) { flush(); list = { tag, items: [] } }
      list!.items.push((ul || ol)![1])
      continue
    }
    const q = /^>\s?(.*)$/.exec(line)
    if (q) { if (!quote.length) flush(); quote.push(q[1]); continue }
    if (list || quote.length) flush()
    para.push(line.trim())
  }
  if (fence) out.push(<pre><code>{fence.join("\n")}</code></pre>)
  flush()
  return <div className="prose-note">{out.map((node, i) => <Fragment key={i}>{node}</Fragment>)}</div>
}

export type Section = { title: string | null; body: string }

/** Split a note at its level-2 headings, dropping the H1 and lines the panel already shows elsewhere. */
export function noteSections(content: string, type: string): Section[] {
  let md = content.replace(/^\s*#\s+.*(\n|$)/, "")
  if (type === "lesson") md = md.replace(/^\*\*(Topic|Concepts|Related):\*\*.*(\n|$)/gim, "")
  else md = md.replace(/\n*## Linked notes\n[\s\S]*$/, "")
  const sections: Section[] = [{ title: null, body: "" }]
  let fenced = false
  for (const line of md.split("\n")) {
    if (line.startsWith("```")) fenced = !fenced
    const h2 = !fenced && /^##\s+(.*)$/.exec(line)
    if (h2) sections.push({ title: h2[1].trim(), body: "" })
    else sections.at(-1)!.body += `${line}\n`
  }
  return sections.map((s) => ({ ...s, body: s.body.trim() })).filter((s) => s.title || s.body)
}
