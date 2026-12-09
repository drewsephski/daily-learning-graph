# Authoring guide

How a new daily lesson gets added to this graph. The daily Teacher routine follows these steps.

## Daily steps

1. **Create the lesson note** at `lessons/YYYY-MM-DD-slug.md`. The filename starts with the lesson date and a short kebab-case slug of the title, for example `lessons/2026-12-08-sell-to-people-already-asking.md`.
2. **Reuse existing concepts where they fit.** Check `concepts/` first. Add a new `concepts/<slug>.md` only for a genuinely new idea, with the same template as the existing ones (frontmatter `title`, a short definition, and the backlink markers).
3. **Rebuild the graph:**
   ```bash
   python3 scripts/build_graph.py
   ```
   This regenerates `graph/graph.json` and `graph/graph-data.js`, and refreshes the "Linked notes" block in every concept and topic note. It exits non-zero if a lesson points to a missing topic or concept, a wikilink is broken, or the graph is invalid.
4. **Verify:** `python3 scripts/build_graph.py --check` should print `ok`.
5. **Commit** the new lesson plus any regenerated files, with a message like `Add lesson 2026-12-09: <title>`.

Don't hand-edit `graph/graph.json`, `graph/graph-data.js`, or the text between the backlink markers in hub notes. The build script owns them.

## Lesson note template

```markdown
---
date: YYYY-MM-DD
topic: selling            # one of: selling, ai-building, gaps, mindset
title: Lesson title
concepts:
  - concept-slug          # filenames in concepts/ without .md
related: []               # filenames of related lessons without .md, optional
---

# Lesson title

**Topic:** [[topics/selling|Selling]]
**Concepts:** [[concepts/concept-slug|Concept name]]

## Idea

2-3 sentences.

## Example

One concrete, general example. Clearly label hypothetical scenarios and avoid personal records or identifying details.

## 10-minute exercise

One exercise.

## Question

One question.
```

Frontmatter fields:

| Field | Required | Meaning |
|---|---|---|
| `date` | yes | Lesson date, `YYYY-MM-DD`. Must match the filename prefix. |
| `topic` | yes | One of the four topic slugs. Becomes a `has_topic` edge. |
| `title` | yes | Display title, used as the node label. |
| `concepts` | yes (can be empty) | Concept slugs. Each becomes a `covers` edge. |
| `related` | no | Earlier lessons this one builds on. Becomes a `related` edge. |

`[[wikilinks]]` anywhere in a note body also become edges, unless the two notes are already connected through frontmatter.

## Topics

The four rotating topics each have a hub note in `topics/`:

| Slug | Topic |
|---|---|
| `selling` | Selling |
| `ai-building` | AI tools and building |
| `gaps` | Gaps |
| `mindset` | Mindset and focus |

## Publishing

Write lessons for a general audience. Replace personal plans, private project names, financial details, performance records, and named trackers with general examples. Label hypothetical scenarios clearly; do not present invented results as facts. Never include secrets, credentials, email addresses, phone numbers, or anything from evaluation systems.
