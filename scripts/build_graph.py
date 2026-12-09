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

ROOT = Path(__file__).resolve().parent.parent
LESSONS = ROOT / "lessons"
CONCEPTS = ROOT / "concepts"
TOPICS = ROOT / "topics"
GRAPH_JSON = ROOT / "graph" / "graph.json"
GRAPH_JS = ROOT / "graph" / "graph-data.js"

BACKLINK_START = "<!-- backlinks:start -->"
BACKLINK_END = "<!-- backlinks:end -->"
WIKILINK = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]")
DATE_PREFIX = re.compile(r"^(\d{4}-\d{2}-\d{2})-")


def parse_frontmatter(text: str) -> tuple[dict, str]:
    """Parse a small YAML subset: `key: value` and `key:` followed by `- item` lines."""
    if not text.startswith("---"):
        return {}, text
    end = text.find("\n---", 3)
    if end == -1:
        return {}, text
    block = text[3:end].strip("\n")
    body = text[end + 4:].lstrip("\n")
    data: dict = {}
    current_list = None
    for raw in block.splitlines():
        line = raw.rstrip()
        if not line.strip() or line.strip().startswith("#"):
            continue
        if line.lstrip().startswith("- ") and current_list is not None:
            data[current_list].append(_scalar(line.lstrip()[2:]))
            continue
        if ":" in line:
            key, _, value = line.partition(":")
            key = key.strip()
            value = value.strip()
            if value == "":
                data[key] = []
                current_list = key
            elif value.startswith("[") and value.endswith("]"):
                inner = value[1:-1].strip()
                data[key] = [_scalar(v) for v in inner.split(",") if v.strip()] if inner else []
                current_list = None
            else:
                data[key] = _scalar(value)
                current_list = None
    return data, body


def _scalar(value: str) -> str:
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        value = value[1:-1]
    return value


def slugify(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def strip_backlinks(body: str) -> str:
    if BACKLINK_START in body and BACKLINK_END in body:
        pre = body.split(BACKLINK_START)[0]
        post = body.split(BACKLINK_END, 1)[1]
        body = pre + post
    return body.strip()


def read_notes(folder: Path) -> list[tuple[Path, dict, str]]:
    notes = []
    for path in sorted(folder.glob("*.md")):
        fm, body = parse_frontmatter(path.read_text(encoding="utf-8"))
        notes.append((path, fm, strip_backlinks(body)))
    return notes


def render_backlinks(hid: str, nodes: dict, edge_list: list[dict]) -> str:
    linked = set()
    for e in edge_list:
        if e["source"] == hid:
            linked.add(e["target"])
        elif e["target"] == hid:
            linked.add(e["source"])
    lines = []
    for other in sorted(linked, key=lambda i: (nodes[i]["type"], nodes[i]["date"] or "", i)):
        n = nodes[other]
        prefix = f"{n['date']} - " if n["date"] else ""
        lines.append(f"- {prefix}[[{n['path'][:-3]}|{n['label']}]] ({n['type']})")
    return "## Linked notes\n\n" + ("\n".join(lines) if lines else "_No linked notes yet._")


def wikilink_targets(body: str) -> list[str]:
    out = []
    for m in WIKILINK.finditer(body):
        target = m.group(1).strip()
        target = re.sub(r"\.md$", "", target)
        out.append(target)
    return out


def build() -> tuple[dict, dict[Path, str], list[str]]:
    problems: list[str] = []
    lessons = read_notes(LESSONS)
    concepts = read_notes(CONCEPTS)
    topics = read_notes(TOPICS)

    nodes: dict[str, dict] = {}
    by_target: dict[str, str] = {}  # "topics/selling" or "selling" -> node id

    for path, fm, body in topics:
        nid = f"topic:{path.stem}"
        nodes[nid] = {"id": nid, "type": "topic", "label": fm.get("title", path.stem),
                      "date": None, "path": f"topics/{path.name}", "content": body.strip()}
        by_target[f"topics/{path.stem}"] = nid
        by_target[path.stem] = nid
    for path, fm, body in concepts:
        nid = f"concept:{path.stem}"
        nodes[nid] = {"id": nid, "type": "concept", "label": fm.get("title", path.stem),
                      "date": None, "path": f"concepts/{path.name}", "content": body.strip()}
        by_target[f"concepts/{path.stem}"] = nid
        if path.stem in by_target:
            problems.append(f"ambiguous bare wikilink name: {path.stem}")
        else:
            by_target[path.stem] = nid

    edges: set[tuple[str, str, str]] = set()

    for path, fm, body in lessons:
        nid = f"lesson:{path.stem}"
        m = DATE_PREFIX.match(path.stem)
        date = str(fm.get("date") or (m.group(1) if m else "")) or None
        if m and fm.get("date") and str(fm["date"]) != m.group(1):
            problems.append(f"{path.name}: frontmatter date {fm['date']} != filename date {m.group(1)}")
        nodes[nid] = {"id": nid, "type": "lesson", "label": fm.get("title", path.stem),
                      "date": date, "path": f"lessons/{path.name}", "content": body.strip()}
        by_target[f"lessons/{path.stem}"] = nid
        by_target.setdefault(path.stem, nid)

        topic = fm.get("topic")
        if topic:
            tid = by_target.get(f"topics/{slugify(str(topic))}")
            if tid:
                edges.add((nid, tid, "has_topic"))
            else:
                problems.append(f"{path.name}: unknown topic '{topic}' (add topics/{slugify(str(topic))}.md)")
        else:
            problems.append(f"{path.name}: missing 'topic' in frontmatter")

        for c in fm.get("concepts", []) or []:
            cid = by_target.get(f"concepts/{slugify(str(c))}")
            if cid:
                edges.add((nid, cid, "covers"))
            else:
                problems.append(f"{path.name}: unknown concept '{c}' (add concepts/{slugify(str(c))}.md)")

        for r in fm.get("related", []) or []:
            rid = by_target.get(f"lessons/{slugify(str(r))}")
            if rid and rid != nid:
                a, b = sorted((nid, rid))
                edges.add((a, b, "related"))
            elif not rid:
                problems.append(f"{path.name}: unknown related lesson '{r}'")

    # Wikilinks in every note body become edges (deduplicated against frontmatter edges).
    all_notes = [(p, b) for p, _, b in lessons + concepts + topics]
    for path, body in all_notes:
        src = by_target.get(f"{path.parent.name}/{path.stem}")
        for target in wikilink_targets(body):
            dst = by_target.get(target) or by_target.get(target.split("/")[-1])
            if not dst:
                problems.append(f"{path.name}: broken wikilink [[{target}]]")
                continue
            if dst == src:
                continue
            pair_exists = any({s, d} == {src, dst} for s, d, _ in edges)
            if not pair_exists:
                edges.add((src, dst, "links_to"))

    edge_list = [{"source": s, "target": t, "relation": r} for s, t, r in sorted(edges)]
    node_list = sorted(nodes.values(), key=lambda n: (n["type"], n["date"] or "", n["id"]))
    graph = {
        "nodes": node_list,
        "edges": edge_list,
        "stats": {
            "lessons": sum(n["type"] == "lesson" for n in node_list),
            "concepts": sum(n["type"] == "concept" for n in node_list),
            "topics": sum(n["type"] == "topic" for n in node_list),
            "edges": len(edge_list),
        },
    }

    # Backlinks for hub notes (concepts and topics).
    hub_updates: dict[Path, str] = {}
    edge_list = graph["edges"]
    for path, _, _ in concepts + topics:
        hid = by_target[f"{path.parent.name}/{path.stem}"]
        block = render_backlinks(hid, nodes, edge_list)
        nodes[hid]["content"] = (nodes[hid]["content"] + "\n\n" + block).strip()
        text = path.read_text(encoding="utf-8")
        if BACKLINK_START in text and BACKLINK_END in text:
            pre = text.split(BACKLINK_START)[0].rstrip("\n")
            post = text.split(BACKLINK_END, 1)[1].lstrip("\n")
            new_text = f"{pre}\n\n{BACKLINK_START}\n{block}\n{BACKLINK_END}\n"
            if post.strip():
                new_text += "\n" + post
            if new_text != text:
                hub_updates[path] = new_text
        else:
            problems.append(f"{path.name}: missing backlink markers")

    return graph, hub_updates, problems


def outputs(graph: dict) -> tuple[str, str]:
    json_text = json.dumps(graph, indent=2, ensure_ascii=False) + "\n"
    js_text = ("// Generated by scripts/build_graph.py. Lets index.html load the graph via file://.\n"
               "window.LEARNING_GRAPH = " + json.dumps(graph, indent=2, ensure_ascii=False) + ";\n")
    return json_text, js_text


def validate(graph: dict) -> list[str]:
    errors = []
    ids = [n["id"] for n in graph["nodes"]]
    if len(ids) != len(set(ids)):
        errors.append("duplicate node ids")
    for n in graph["nodes"]:
        for key in ("id", "type", "label", "date"):
            if key not in n:
                errors.append(f"node {n.get('id')} missing {key}")
        if n["type"] not in ("lesson", "concept", "topic"):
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


def main() -> int:
    check = "--check" in sys.argv
    graph, hub_updates, problems = build()
    errors = validate(graph) + [p for p in problems if "broken" in p or "unknown" in p or "missing" in p]
    json_text, js_text = outputs(graph)

    drift = []
    for target, text in ((GRAPH_JSON, json_text), (GRAPH_JS, js_text)):
        if not target.exists() or target.read_text(encoding="utf-8") != text:
            drift.append(str(target.relative_to(ROOT)))
    drift += [str(p.relative_to(ROOT)) for p in hub_updates]

    if not check and not errors:
        GRAPH_JSON.write_text(json_text, encoding="utf-8")
        GRAPH_JS.write_text(js_text, encoding="utf-8")
        for path, text in hub_updates.items():
            path.write_text(text, encoding="utf-8")

    s = graph["stats"]
    print(f"nodes: {len(graph['nodes'])} (lessons {s['lessons']}, concepts {s['concepts']}, topics {s['topics']}), edges: {s['edges']}")
    for p in problems:
        print(f"warning: {p}")
    if check and drift:
        print("out of date: " + ", ".join(drift))
    if errors:
        if not check:
            print("not written: fix the errors above and rerun")
        for e in errors:
            print(f"error: {e}")
        return 1
    if check and drift:
        return 2
    print("ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
