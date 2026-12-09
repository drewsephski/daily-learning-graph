#!/usr/bin/env python3
"""Regenerate graph/graph.json (and graph/graph-data.js) from the Markdown notes.

Standard library only. Reads YAML-style frontmatter and Obsidian [[wikilinks]] in:
  lessons/*.md   (a lesson node, linked to its topic and concepts)
  concepts/*.md  (concept hub notes)
  topics/*.md    (topic hub notes)
and rewrites the backlink block between the markers in every hub note.

Usage:
  python3 scripts/build_graph.py          # rebuild outputs
  python3 scripts/build_graph.py --check  # rebuild in memory, validate, report drift
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Iterable, NamedTuple, Optional, TypedDict, Union

ROOT = Path(__file__).resolve().parent.parent

BACKLINK_START = "<!-- backlinks:start -->"
BACKLINK_END = "<!-- backlinks:end -->"
WIKILINK = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]")
DATE_PREFIX = re.compile(r"^(\d{4}-\d{2}-\d{2})-")
NODE_TYPES = ("lesson", "concept", "topic")

Frontmatter = dict[str, Union[str, list[str]]]


class Node(TypedDict):
    id: str
    type: str
    label: str
    date: Optional[str]
    path: str
    content: str


class Edge(TypedDict):
    source: str
    target: str
    relation: str


class Graph(TypedDict):
    nodes: list[Node]
    edges: list[Edge]
    stats: dict[str, int]


class Note(NamedTuple):
    """One Markdown file. `body` has no frontmatter and no generated backlink block."""
    kind: str  # a member of NODE_TYPES
    path: Path
    text: str
    frontmatter: Frontmatter
    body: str

    @property
    def id(self) -> str:
        return f"{self.kind}:{self.path.stem}"

    @property
    def target(self) -> str:
        """The full wikilink target, e.g. "topics/selling"."""
        return f"{self.path.parent.name}/{self.path.stem}"

    @property
    def rel_path(self) -> str:
        return f"{self.path.parent.name}/{self.path.name}"


class Problem(NamedTuple):
    message: str
    is_error: bool = True  # errors block writing; warnings are only printed


class BuildResult(NamedTuple):
    graph: Graph
    hub_updates: dict[Path, str]  # hub notes whose backlink block changed -> new text
    problems: list[Problem]


# ---------- Parsing ----------

def parse_frontmatter(text: str) -> tuple[Frontmatter, str]:
    """Parse a small YAML subset: `key: value` and `key:` followed by `- item` lines."""
    if not text.startswith("---"):
        return {}, text
    end = text.find("\n---", 3)
    if end == -1:
        return {}, text
    block = text[3:end].strip("\n")
    body = text[end + 4:].lstrip("\n")
    data: Frontmatter = {}
    current_list: list[str] | None = None
    for raw in block.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("- ") and current_list is not None:
            current_list.append(_scalar(line[2:]))
            continue
        if ":" not in line:
            continue
        key, _, value = line.partition(":")
        key, value = key.strip(), _strip_comment(value)
        current_list = None
        if not value:
            data[key] = current_list = []
        elif value.startswith("[") and value.endswith("]"):
            data[key] = [_scalar(v) for v in value[1:-1].split(",") if v.strip()]
        else:
            data[key] = _scalar(value)
    return data, body


def _strip_comment(value: str) -> str:
    """Drop a trailing ` # comment`, as YAML does, unless the value is quoted."""
    value = value.strip()
    if value[:1] in ("'", '"'):
        return value
    return re.sub(r"(^|\s+)#.*$", "", value)


def _scalar(value: str) -> str:
    value = _strip_comment(value)
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        value = value[1:-1]
    return value


def as_list(value: str | list[str] | None) -> list[str]:
    """Accept `concepts: one` as well as a list, so a string is never read letter by letter."""
    if not value:
        return []
    return [value] if isinstance(value, str) else value


def slugify(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def strip_backlinks(body: str) -> str:
    if BACKLINK_START in body and BACKLINK_END in body:
        body = body.split(BACKLINK_START)[0] + body.split(BACKLINK_END, 1)[1]
    return body.strip()


def wikilink_targets(body: str) -> list[str]:
    return [re.sub(r"\.md$", "", m.group(1).strip()) for m in WIKILINK.finditer(body)]


def read_notes(root: Path, kind: str) -> list[Note]:
    notes = []
    for path in sorted((root / f"{kind}s").glob("*.md")):
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError as exc:
            raise ValueError(f"{path.relative_to(root)}: not valid UTF-8 ({exc.reason} at byte {exc.start})") from exc
        frontmatter, body = parse_frontmatter(text)
        notes.append(Note(kind, path, text, frontmatter, strip_backlinks(body)))
    return notes


# ---------- Graph ----------

def make_node(note: Note, problems: list[Problem]) -> Node:
    date = None
    if note.kind == "lesson":
        match = DATE_PREFIX.match(note.path.stem)
        filename_date = match.group(1) if match else ""
        frontmatter_date = str(note.frontmatter.get("date") or "")
        date = frontmatter_date or filename_date or None
        if filename_date and frontmatter_date and frontmatter_date != filename_date:
            problems.append(Problem(
                f"{note.rel_path}: frontmatter date {frontmatter_date} != filename date {filename_date}",
                is_error=False))
    return {"id": note.id, "type": note.kind, "label": str(note.frontmatter.get("title") or note.path.stem),
            "date": date, "path": note.rel_path, "content": note.body}


def index_targets(topics: list[Note], concepts: list[Note], lessons: list[Note],
                  problems: list[Problem]) -> dict[str, str]:
    """Map wikilink targets ("topics/selling" and bare "selling") to node ids.

    For a bare name used twice, topics win over concepts, and concepts over lessons.
    """
    by_target: dict[str, str] = {}
    for note in topics + concepts + lessons:
        by_target[note.target] = note.id
        if note.kind == "concept" and note.path.stem in by_target:
            problems.append(Problem(f"ambiguous bare wikilink name: {note.path.stem}", is_error=False))
        by_target.setdefault(note.path.stem, note.id)
    return by_target


def frontmatter_edges(lesson: Note, by_target: dict[str, str],
                      problems: list[Problem]) -> Iterable[tuple[str, str, str]]:
    def find(folder: str, name: str, what: str) -> str | None:
        target = f"{folder}/{slugify(name)}"
        if target not in by_target:
            problems.append(Problem(f"{lesson.rel_path}: unknown {what} '{name}' (no file {target}.md)"))
        return by_target.get(target)

    topics = as_list(lesson.frontmatter.get("topic"))
    if not topics:
        problems.append(Problem(f"{lesson.rel_path}: missing 'topic' in frontmatter"))
    for name in topics:
        if topic_id := find("topics", name, "topic"):
            yield lesson.id, topic_id, "has_topic"
    for name in as_list(lesson.frontmatter.get("concepts")):
        if concept_id := find("concepts", name, "concept"):
            yield lesson.id, concept_id, "covers"
    for name in as_list(lesson.frontmatter.get("related")):
        related_id = find("lessons", name, "related lesson")
        if related_id and related_id != lesson.id:
            first, second = sorted((lesson.id, related_id))
            yield first, second, "related"


def collect_edges(lessons: list[Note], hubs: list[Note], by_target: dict[str, str],
                  problems: list[Problem]) -> list[Edge]:
    edges: set[tuple[str, str, str]] = set()
    for lesson in lessons:
        edges.update(frontmatter_edges(lesson, by_target, problems))

    # A wikilink adds an edge only when the two notes aren't connected yet.
    connected = {frozenset((source, target)) for source, target, _ in edges}
    for note in lessons + hubs:
        for target in wikilink_targets(note.body):
            linked_id = by_target.get(target) or by_target.get(target.split("/")[-1])
            if not linked_id:
                problems.append(Problem(f"{note.rel_path}: broken wikilink [[{target}]]"))
                continue
            pair = frozenset((note.id, linked_id))
            if linked_id != note.id and pair not in connected:
                connected.add(pair)
                edges.add((note.id, linked_id, "links_to"))
    return [{"source": s, "target": t, "relation": r} for s, t, r in sorted(edges)]


def render_backlinks(hub_id: str, nodes: dict[str, Node], edges: list[Edge]) -> str:
    linked = {e["target"] if e["source"] == hub_id else e["source"]
              for e in edges if hub_id in (e["source"], e["target"])}
    lines = []
    for other in sorted(linked, key=lambda i: (nodes[i]["type"], nodes[i]["date"] or "", i)):
        n = nodes[other]
        prefix = f"{n['date']} - " if n["date"] else ""
        lines.append(f"- {prefix}[[{n['path'][:-3]}|{n['label']}]] ({n['type']})")
    return "## Linked notes\n\n" + ("\n".join(lines) if lines else "_No linked notes yet._")


def replace_backlinks(text: str, block: str) -> str | None:
    """Return `text` with a new backlink block, or None if the markers are missing."""
    if BACKLINK_START not in text or BACKLINK_END not in text:
        return None
    before = text.split(BACKLINK_START)[0].rstrip("\n")
    after = text.split(BACKLINK_END, 1)[1].lstrip("\n")
    new_text = f"{before}\n\n{BACKLINK_START}\n{block}\n{BACKLINK_END}\n"
    return new_text + "\n" + after if after.strip() else new_text


def build(root: Path = ROOT) -> BuildResult:
    """Build the graph from the notes under `root`, without writing anything."""
    problems: list[Problem] = []
    lessons, concepts, topics = (read_notes(root, kind) for kind in NODE_TYPES)
    hubs = concepts + topics

    nodes = {note.id: make_node(note, problems) for note in lessons + hubs}
    by_target = index_targets(topics, concepts, lessons, problems)
    edges = collect_edges(lessons, hubs, by_target, problems)

    hub_updates: dict[Path, str] = {}
    for note in hubs:
        block = render_backlinks(note.id, nodes, edges)
        nodes[note.id]["content"] = f"{note.body}\n\n{block}".strip()
        new_text = replace_backlinks(note.text, block)
        if new_text is None:
            problems.append(Problem(
                f"{note.rel_path}: missing backlink markers (add {BACKLINK_START} and {BACKLINK_END})"))
        elif new_text != note.text:
            hub_updates[note.path] = new_text

    graph: Graph = {
        "nodes": sorted(nodes.values(), key=lambda n: (n["type"], n["date"] or "", n["id"])),
        "edges": edges,
        "stats": {"lessons": len(lessons), "concepts": len(concepts), "topics": len(topics), "edges": len(edges)},
    }
    return BuildResult(graph, hub_updates, problems)


# ---------- Output ----------

def outputs(graph: Graph) -> tuple[str, str]:
    """Return the text of graph/graph.json and graph/graph-data.js."""
    data = json.dumps(graph, indent=2, ensure_ascii=False)
    js_text = ("// Generated by scripts/build_graph.py. Lets index.html load the graph via file://.\n"
               f"window.LEARNING_GRAPH = {data};\n")
    return data + "\n", js_text


def validate(graph: Graph) -> list[str]:
    """Check the structure of a built graph and return the errors found."""
    errors = []
    ids = [n["id"] for n in graph["nodes"]]
    if len(ids) != len(set(ids)):
        errors.append("duplicate node ids")
    for n in graph["nodes"]:
        for key in ("id", "type", "label", "date"):
            if key not in n:
                errors.append(f"node {n.get('id')} missing {key}")
        if n["type"] not in NODE_TYPES:
            errors.append(f"node {n['id']} has bad type {n['type']}")
    idset = set(ids)
    for e in graph["edges"]:
        if e["source"] not in idset or e["target"] not in idset:
            errors.append(f"edge references missing node: {e}")
    # Every lesson must connect to exactly one topic.
    for n in graph["nodes"]:
        if n["type"] == "lesson":
            topics = [e for e in graph["edges"] if e["source"] == n["id"] and e["relation"] == "has_topic"]
            if len(topics) != 1:
                errors.append(f"{n['id']} has {len(topics)} topic edges")
    return errors


def main(argv: list[str] | None = None, root: Path = ROOT) -> int:
    """Return 0 when all is well, 1 on errors, 2 when --check finds outdated files."""
    check = "--check" in (sys.argv[1:] if argv is None else argv)
    try:
        graph, hub_updates, problems = build(root)
    except ValueError as exc:
        print(f"error: {exc}")
        return 1
    warnings = [p.message for p in problems if not p.is_error]
    errors = validate(graph) + [p.message for p in problems if p.is_error]

    json_text, js_text = outputs(graph)
    graph_files = {root / "graph" / "graph.json": json_text, root / "graph" / "graph-data.js": js_text}
    outdated = {path: text for path, text in graph_files.items()
                if not path.exists() or path.read_text(encoding="utf-8") != text}
    outdated.update(hub_updates)

    if not check and not errors:
        for path, text in outdated.items():
            path.parent.mkdir(exist_ok=True)
            path.write_text(text, encoding="utf-8")

    s = graph["stats"]
    print(f"nodes: {len(graph['nodes'])} (lessons {s['lessons']}, concepts {s['concepts']}, topics {s['topics']}), edges: {s['edges']}")
    for message in warnings:
        print(f"warning: {message}")
    if check and outdated:
        print("out of date: " + ", ".join(str(path.relative_to(root)) for path in outdated))
    if errors:
        for message in errors:
            print(f"error: {message}")
        if not check:
            print("not written: fix the errors above and rerun")
        return 1
    if check and outdated:
        return 2
    print("ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
