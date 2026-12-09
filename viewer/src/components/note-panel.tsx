import { ArrowLeftIcon, FileTextIcon } from "lucide-react"
import { useEffect, useRef, type ReactNode } from "react"
import { NoteShape } from "@/components/note-shape"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Kbd } from "@/components/ui/kbd"
import { formatDate, plural, TYPE_NAME, TYPE_NAMES, TYPES, type Graph, type Note } from "@/lib/graph"
import { Markdown, noteHref, noteSections } from "@/lib/markdown"

export function Overview({ graph }: { graph: Graph }) {
  const latest = graph.ofType("lesson")[0]
  const idea = latest && noteSections(latest.content, "lesson").find((s) => s.body)
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h2 className="text-[1.75rem] leading-[1.1] font-bold tracking-tight text-balance">A map of daily lessons</h2>
        <p className="text-base text-pretty text-muted-foreground">
          One short lesson a day, linked to its topic and the concepts it covers. Select a note on the graph to read it, or
          press <Kbd>/</Kbd> to search.
        </p>
      </header>

      {latest && (
        <Card>
          <CardHeader>
            <CardDescription>Latest lesson{latest.date && `, ${formatDate(latest.date)}`}</CardDescription>
            <CardTitle className="text-lg leading-snug font-bold">{latest.label}</CardTitle>
          </CardHeader>
          {idea && <CardContent className="line-clamp-4 text-muted-foreground"><Markdown graph={graph} text={idea.body} /></CardContent>}
          <CardFooter>
            <Button size="lg" nativeButton={false} render={<a href={noteHref(latest.id)} />}>Read lesson</Button>
          </CardFooter>
        </Card>
      )}

      {TYPES.map((type) => {
        const notes = graph.ofType(type)
        return notes.length > 0 && (
          <NoteList
            key={type}
            graph={graph}
            title={TYPE_NAMES[type]}
            notes={notes}
            detail={(n) => (n.type === "lesson" ? graph.topicOf(n.id)?.label : plural(graph.lessonCount(n.id), "lesson"))}
          />
        )
      })}
    </div>
  )
}

export function NoteDetail({ graph, note, focusTitle }: { graph: Graph; note: Note; focusTitle: boolean }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (focusTitle) title.current?.focus({ preventScroll: true }) }, [note.id, focusTitle])

  const links = graph.neighbors(note.id)
  const topic = graph.topicOf(note.id)
  const pick = (keep: (l: (typeof links)[number]) => boolean) => [...new Map(links.filter(keep).map((l) => [l.note.id, l.note])).values()]
  const groups =
    note.type === "lesson"
      ? [
          { title: "Topic", notes: pick((l) => l.relation === "has_topic") },
          { title: "Concepts covered", notes: pick((l) => l.relation === "covers") },
          { title: "Related lessons", notes: pick((l) => l.note.type === "lesson") },
          { title: "Other links", notes: pick((l) => l.relation === "links_to" && l.note.type !== "lesson") },
        ]
      : [
          { title: "Lessons", notes: pick((l) => l.note.type === "lesson") },
          { title: "Linked notes", notes: pick((l) => l.note.type !== "lesson") },
        ]

  return (
    <article className="space-y-8">
      <header className="space-y-4">
        <div className="-mx-2 flex items-center justify-between">
          <Button variant="ghost" nativeButton={false} render={<a href="#" />}><ArrowLeftIcon data-icon="inline-start" />All notes</Button>
          <Button variant="ghost" nativeButton={false} render={<a href={note.path} />} className="text-muted-foreground"><FileTextIcon data-icon="inline-start" />Markdown</Button>
        </div>
        <div className="space-y-3">
          <h2 ref={title} tabIndex={-1} className="text-[1.75rem] leading-[1.1] font-bold tracking-tight text-balance outline-none">{note.label}</h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
            <Badge variant="outline" className="h-6 gap-1.5 px-2.5 text-[0.8125rem] font-semibold text-foreground">
              <NoteShape type={note.type} hollow={graph.isEmptyHub(note)} />{TYPE_NAME[note.type]}
            </Badge>
            {note.date && <time dateTime={note.date}>{formatDate(note.date)}</time>}
            {topic && <a href={noteHref(topic.id)} className="font-medium underline-offset-4 hover:underline">{topic.label}</a>}
          </div>
        </div>
      </header>

      {noteSections(note.content, note.type).map((section, i) =>
        section.title && /exercise/i.test(section.title) ? (
          // The one thing to go and do, so it stands apart from the reading.
          <Card key={i} className="bg-muted ring-0">
            <CardHeader><CardTitle className="font-bold">{section.title}</CardTitle></CardHeader>
            <CardContent><Markdown graph={graph} text={section.body} /></CardContent>
          </Card>
        ) : (
          <section key={i} className="space-y-2">
            {section.title && <SectionTitle>{section.title}</SectionTitle>}
            <Markdown graph={graph} text={section.body} />
          </section>
        ),
      )}

      {graph.isEmptyHub(note) && (
        <Empty className="border border-dashed border-input">
          <EmptyHeader>
            <EmptyMedia><NoteShape type={note.type} hollow className="size-8" /></EmptyMedia>
            <EmptyTitle className="text-base font-bold">No lessons yet</EmptyTitle>
            <EmptyDescription>This {note.type} connects to the graph once a lesson uses it.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {groups.map((g) => g.notes.length > 0 && (
        <NoteList
          key={g.title}
          graph={graph}
          title={g.title}
          notes={g.notes}
          detail={(n) => (n.type === "lesson" ? (n.date ? formatDate(n.date) : null) : plural(graph.lessonCount(n.id), "lesson"))}
        />
      ))}
    </article>
  )
}

function NoteList({ graph, title, notes, detail }: { graph: Graph; title: string; notes: Note[]; detail: (n: Note) => string | null | undefined }) {
  return (
    <section className="space-y-2">
      <SectionTitle>{title}</SectionTitle>
      <ItemGroup className="-mx-3 w-auto gap-0.5">
        {notes.map((n) => {
          const empty = graph.isEmptyHub(n)
          return (
            <div role="listitem" key={n.id}>
              <Item size="sm" className="flex-nowrap py-2" render={<a href={noteHref(n.id)} />}>
                <ItemMedia><NoteShape type={n.type} hollow={empty} /></ItemMedia>
                <ItemContent className="min-w-0"><ItemTitle className="text-[0.9375rem] font-semibold">{n.label}</ItemTitle></ItemContent>
                <ItemDescription className="shrink-0 tabular-nums">{empty ? "No lessons yet" : detail(n)}</ItemDescription>
              </Item>
            </div>
          )
        })}
      </ItemGroup>
    </section>
  )
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-base font-bold">{children}</h3>
}
