"""Tests for scripts/build_graph.py. Run with: python3 -m unittest discover tests"""
from __future__ import annotations

import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_graph as bg  # noqa: E402

EMPTY_BLOCK = f"{bg.BACKLINK_START}\n{bg.BACKLINK_END}\n"


def hub(title: str, body: str = "About it.") -> str:
    return f"---\ntitle: {title}\n---\n\n# {title}\n\n{body}\n\n{EMPTY_BLOCK}"


def lesson(title: str, *frontmatter: str, body: str = "Text.") -> str:
    return "\n".join(["---", f"title: {title}", *frontmatter, "---", "", f"# {title}", "", body, ""])


class ParsingTests(unittest.TestCase):
    def test_frontmatter_scalars_and_lists(self):
        data, body = bg.parse_frontmatter(
            '---\ntitle: "Quoted: title"\nconcepts:\n  - one\n  - two\nrelated: [a, \'b\']\nempty: []\n---\n\n# Body\n')
        self.assertEqual(data, {"title": "Quoted: title", "concepts": ["one", "two"], "related": ["a", "b"], "empty": []})
        self.assertEqual(body, "# Body\n")

    def test_frontmatter_comments_from_the_authoring_template(self):
        data, _ = bg.parse_frontmatter(
            "---\n# note\ntopic: selling   # one of four\nconcepts:   # slugs\n  - warm-leads   # a file\n"
            "related: []   # optional\ntitle: C# basics\nquoted: 'a # b'\n---\n")
        self.assertEqual(data, {"topic": "selling", "concepts": ["warm-leads"], "related": [],
                                "title": "C# basics", "quoted": "a # b"})

    def test_text_without_complete_frontmatter_is_all_body(self):
        for text in ("# Just a note\n", "---\ntitle: never closed\n"):
            self.assertEqual(bg.parse_frontmatter(text), ({}, text))

    def test_slugify(self):
        self.assertEqual(bg.slugify("  AI Tools & Building! "), "ai-tools-building")

    def test_wikilink_targets_drop_labels_headings_and_extension(self):
        self.assertEqual(bg.wikilink_targets("[[a]] [[topics/b|B]] [[c#Part|C]] [[d.md]]"), ["a", "topics/b", "c", "d"])

    def test_strip_backlinks_keeps_surrounding_text(self):
        text = f"before\n{bg.BACKLINK_START}\nold\n{bg.BACKLINK_END}\nafter"
        self.assertEqual(bg.strip_backlinks(text), "before\n\nafter")


class RepoTestCase(unittest.TestCase):
    """Gives each test a small, valid set of notes in a temporary folder."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.write("topics/selling.md", hub("Selling"))
        self.write("topics/gaps.md", hub("Gaps"))
        self.write("concepts/warm-leads.md", hub("Warm leads"))
        self.write("lessons/2026-01-01-first.md",
                   lesson("First", "date: 2026-01-01", "topic: selling", "concepts:", "  - warm-leads"))

    def write(self, rel_path: str, text: str) -> None:
        path = self.root / rel_path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    def read(self, rel_path: str) -> str:
        return (self.root / rel_path).read_text(encoding="utf-8")

    def edges(self) -> set[tuple[str, str, str]]:
        return {(e["source"], e["target"], e["relation"]) for e in bg.build(self.root).graph["edges"]}

    def run_main(self, *argv: str) -> tuple[int, str]:
        out = io.StringIO()
        with redirect_stdout(out):
            code = bg.main(list(argv), root=self.root)
        return code, out.getvalue()


class BuildTests(RepoTestCase):
    def test_nodes_edges_and_stats(self):
        result = bg.build(self.root)
        self.assertEqual(result.problems, [])
        self.assertEqual([n["id"] for n in result.graph["nodes"]],
                         ["concept:warm-leads", "lesson:2026-01-01-first", "topic:gaps", "topic:selling"])
        self.assertEqual(self.edges(), {
            ("lesson:2026-01-01-first", "topic:selling", "has_topic"),
            ("lesson:2026-01-01-first", "concept:warm-leads", "covers"),
        })
        self.assertEqual(result.graph["stats"], {"lessons": 1, "concepts": 1, "topics": 2, "edges": 2})

    def test_related_is_stored_once_and_may_point_to_a_later_lesson(self):
        self.write("lessons/2026-01-01-first.md", lesson("First", "topic: selling", "related: [2026-01-02-second]"))
        self.write("lessons/2026-01-02-second.md", lesson("Second", "topic: gaps", "related: [2026-01-01-first]"))
        self.assertEqual(bg.build(self.root).problems, [])
        related = [e for e in self.edges() if e[2] == "related"]
        self.assertEqual(related, [("lesson:2026-01-01-first", "lesson:2026-01-02-second", "related")])

    def test_wikilinks_only_connect_notes_that_are_not_connected_yet(self):
        self.write("lessons/2026-01-01-first.md",
                   lesson("First", "topic: selling", body="[[selling]] [[topics/gaps|Gaps]] [[2026-01-01-first]]"))
        self.write("topics/gaps.md", hub("Gaps", "See [[2026-01-01-first]]."))
        self.assertEqual(self.edges(), {
            ("lesson:2026-01-01-first", "topic:selling", "has_topic"),
            ("lesson:2026-01-01-first", "topic:gaps", "links_to"),
        })

    def test_a_single_concept_does_not_need_a_list(self):
        self.write("lessons/2026-01-01-first.md", lesson("First", "topic: selling", "concepts: warm-leads"))
        self.assertIn(("lesson:2026-01-01-first", "concept:warm-leads", "covers"), self.edges())

    def test_date_falls_back_to_filename(self):
        self.write("lessons/2026-01-01-first.md", lesson("First", "topic: selling"))
        node = next(n for n in bg.build(self.root).graph["nodes"] if n["type"] == "lesson")
        self.assertEqual(node["date"], "2026-01-01")

    def test_problems_name_the_file_and_the_bad_value(self):
        self.write("lessons/2026-01-01-first.md",
                   lesson("First", "topic: nope", "concepts: [missing-one]", "related: [gone]", body="[[broken]]"))
        self.write("lessons/2026-01-02-second.md", lesson("Second"))
        self.write("topics/gaps.md", "# Gaps\n")
        problems = bg.build(self.root).problems
        self.assertTrue(all(p.is_error for p in problems))
        messages = "\n".join(p.message for p in problems)
        for expected in ("lessons/2026-01-01-first.md: unknown topic 'nope' (no file topics/nope.md)",
                         "unknown concept 'missing-one'", "unknown related lesson 'gone'", "broken wikilink [[broken]]",
                         "lessons/2026-01-02-second.md: missing 'topic'", "topics/gaps.md: missing backlink markers"):
            self.assertIn(expected, messages)

    def test_validate_reports_structural_errors(self):
        graph = bg.build(self.root).graph
        self.assertEqual(bg.validate(graph), [])
        graph["nodes"].append(graph["nodes"][0])
        graph["edges"] = [{"source": "lesson:ghost", "target": "topic:gaps", "relation": "has_topic"}]
        errors = "\n".join(bg.validate(graph))
        for expected in ("duplicate node ids", "missing node", "has 0 topic edges"):
            self.assertIn(expected, errors)


class MainTests(RepoTestCase):
    def test_build_writes_matching_files_and_is_stable(self):
        self.assertEqual(self.run_main()[0], 0)
        graph = json.loads(self.read("graph/graph.json"))
        script = self.read("graph/graph-data.js").split("window.LEARNING_GRAPH = ", 1)[1]
        self.assertEqual(json.loads(script.rstrip().rstrip(";")), graph)
        self.assertEqual(self.run_main("--check"), (0, "nodes: 4 (lessons 1, concepts 1, topics 2), edges: 2\nok\n"))

    def test_hub_notes_get_backlinks_and_keep_text_after_the_block(self):
        self.write("topics/selling.md", hub("Selling") + "\nFooter\n")
        self.run_main()
        self.assertEqual(self.read("topics/selling.md"), (
            "---\ntitle: Selling\n---\n\n# Selling\n\nAbout it.\n\n"
            f"{bg.BACKLINK_START}\n## Linked notes\n\n"
            "- 2026-01-01 - [[lessons/2026-01-01-first|First]] (lesson)\n"
            f"{bg.BACKLINK_END}\n\nFooter\n"))
        self.assertIn("_No linked notes yet._", self.read("topics/gaps.md"))

    def test_check_reports_outdated_files_without_writing(self):
        code, out = self.run_main("--check")
        self.assertEqual(code, 2)
        self.assertIn("out of date: graph/graph.json, graph/graph-data.js, ", out)
        self.assertFalse((self.root / "graph").exists())
        self.assertEqual(self.read("topics/selling.md"), hub("Selling"))

    def test_errors_block_writing(self):
        self.write("lessons/2026-01-01-first.md", lesson("First", "topic: nope"))
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("not written", out)
        self.assertFalse((self.root / "graph").exists())

    def test_date_mismatch_is_a_warning_whatever_the_file_is_called(self):
        self.write("lessons/2026-01-03-missing-leads.md", lesson("Missing leads", "date: 2026-01-04", "topic: selling"))
        code, out = self.run_main()
        self.assertEqual(code, 0)
        self.assertIn("warning: lessons/2026-01-03-missing-leads.md: frontmatter date 2026-01-04", out)

    def test_invalid_utf8_is_reported(self):
        (self.root / "topics/gaps.md").write_bytes(b"\xff\xfe")
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("topics/gaps.md: not valid UTF-8", out)


class RepositoryTests(unittest.TestCase):
    def test_committed_graph_is_up_to_date(self):
        out = io.StringIO()
        with redirect_stdout(out):
            code = bg.main(["--check"])
        self.assertEqual(code, 0, out.getvalue())


if __name__ == "__main__":
    unittest.main()
