# Daily Learning Graph

A public knowledge graph of the short lessons I get from **Teacher**, a daily-lesson assistant that posts one lesson every day at 12:00 PM Central. Each lesson becomes a node linked to its topic and to the concepts it covers, so over time the notes build into a map of lessons about selling, building with AI, spotting gaps, and staying focused.

## How it's organized

```
daily-learning-graph/
├── lessons/              One Markdown note per daily lesson (YYYY-MM-DD-slug.md)
├── concepts/             Concept hub notes (e.g. warm-leads, cold-outreach)
├── topics/               The four rotating topics: selling, ai-building, gaps, mindset
├── graph/
│   ├── graph.json        Generated graph: nodes + edges
│   └── graph-data.js     Same data as a JS variable, so the viewer works from file://
├── scripts/
│   └── build_graph.py    Regenerates the graph and hub backlinks (Python stdlib only)
├── tests/                Tests for the build script (Python stdlib only)
├── docs/
│   └── authoring.md      How a new lesson is added
├── viewer/               Viewer source: React, Tailwind and shadcn/ui
├── index.html            Interactive graph viewer (built from viewer/)
├── assets/               The viewer's built script and styles
└── README.md
```

**Node types**

| Type | What it is | Where |
|---|---|---|
| `lesson` | One daily lesson: idea, practical example, 10-minute exercise, question | `lessons/` |
| `concept` | An idea that recurs across lessons | `concepts/` |
| `topic` | One of the four rotating lesson topics | `topics/` |

**Edge relations:** `has_topic` (lesson → its topic), `covers` (lesson → concept), `related` (lesson ↔ lesson), `links_to` (any other `[[wikilink]]`).

The Markdown notes are the source of truth. `graph/graph.json` is generated from their YAML frontmatter and wikilinks, so a daily update only needs a new lesson note and one rebuild.

## View the graph

**In the browser:** open `index.html`. Double-clicking it works, because it loads `graph/graph-data.js` with a script tag. If you prefer a local server:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

The viewer draws a force-directed graph with [vis-network](https://visjs.github.io/vis-network/docs/network/). The library and font are bundled, so it works offline. Nodes are colored and shaped by type (blue circles = lessons, green diamonds = concepts, amber hexagons = topics), and dashed outlines mark notes with no lessons yet. Click a node to read its note and see its connections, click a link in the side panel to jump to that note, or press `/` to search. The bar above the graph is both legend and filters: click a type to hide or show it, or pick one topic.

**In Obsidian:** open this repository's folder as a vault (*Open folder as vault*). Every note uses standard Obsidian `[[wikilinks]]`, and the hub notes in `concepts/` and `topics/` list their linked lessons under "Linked notes". Obsidian's built-in Graph view shows the same network.

## Add a lesson

```bash
# 1. add lessons/YYYY-MM-DD-slug.md (template in docs/authoring.md)
# 2. rebuild
python3 scripts/build_graph.py
# 3. confirm everything is consistent
python3 scripts/build_graph.py --check
```

The build script uses only the Python standard library. It validates that every lesson has a known topic, that referenced concepts exist, and that every wikilink resolves. Full details are in [docs/authoring.md](docs/authoring.md).

After changing the script itself, run its tests:

```bash
python3 -m unittest discover tests
```

## Change the viewer

Adding lessons never needs this. To change how the viewer looks or works, edit `viewer/src/` (needs Node and pnpm):

```bash
cd viewer
pnpm install
pnpm dev     # live preview
pnpm build   # writes index.html and assets/ in the repository root
```

Commit the rebuilt `index.html` and `assets/` with the source, and don't edit them by hand.

## Publishing

Lessons use general examples suitable for a public audience. Personal plans, private project names, financial details, and individual performance records are left out. Hypothetical scenarios are labeled clearly. Secrets, credentials, email addresses and phone numbers are never included.
