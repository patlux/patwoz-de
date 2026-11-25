"""Tests for scripts/changeset.py (run: bun run changeset:test)."""

from __future__ import annotations

import datetime as dt
import importlib.util
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("changeset.py")
_SPEC = importlib.util.spec_from_file_location("changeset", SCRIPT)
assert _SPEC and _SPEC.loader
changeset = importlib.util.module_from_spec(_SPEC)
sys.modules["changeset"] = changeset
_SPEC.loader.exec_module(changeset)

TODAY = dt.date(2026, 10, 1)
NOW = dt.datetime(2026, 10, 1, 9, 30, 0, tzinfo=dt.UTC)


class VersionTests(unittest.TestCase):
    def test_first_version_of_the_day_is_build_one(self) -> None:
        self.assertEqual(changeset.next_version(None, TODAY), "2026.10.01-1")
        self.assertEqual(changeset.next_version("2026.09.30-4", TODAY), "2026.10.01-1")

    def test_same_day_increments_the_build_number(self) -> None:
        self.assertEqual(changeset.next_version("2026.10.01-1", TODAY), "2026.10.01-2")
        self.assertEqual(changeset.next_version("2026.10.01-9", TODAY), "2026.10.01-10")

    def test_rejects_malformed_and_future_versions(self) -> None:
        for bad in ("0.1.0", "2026.10.1-1", "2026.10.01", "2026.10.01-0"):
            with self.assertRaises(changeset.ChangesetError, msg=bad):
                changeset.next_version(bad, TODAY)
        with self.assertRaises(changeset.ChangesetError):
            changeset.next_version("2026.10.02-1", TODAY)


class ParseTests(unittest.TestCase):
    def test_typed_and_empty_changesets(self) -> None:
        parsed = changeset.parse_changeset("a.md", "---\ntype: fixed\n---\n\nKeep drafts.\n")
        self.assertEqual((parsed.type, parsed.summary), ("fixed", "Keep drafts."))
        self.assertIsNone(changeset.parse_changeset("b.md", "---\n---\n").type)

    def test_rejects_invalid_changesets(self) -> None:
        for text in (
            "no frontmatter",
            "---\ntype: fixed\n",
            "---\ntype: feature\n---\n\nx\n",
            "---\ntype: added\n---\n\n",
            "---\n---\n\nnotes without a type\n",
            "---\ntype: added\nscope: app\n---\n\nx\n",
        ):
            with self.assertRaises(changeset.ChangesetError, msg=text):
                changeset.parse_changeset("x.md", text)


class GitRepoCase(unittest.TestCase):
    """A throwaway Git repository on main with one commit."""

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "test@example.invalid")
        self.git("config", "user.name", "Test")
        (self.root / "README.md").write_text("x\n")
        self.git("add", "README.md")
        self.git("commit", "-q", "-m", "init")

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def git(self, *args: str) -> str:
        return subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True, text=True).stdout

    def released(self) -> str:
        """A committed first release; returns its version."""
        changeset.add(self.root, "added", "Feature.", NOW)
        version = changeset.release(self.root, TODAY)
        self.git("add", "-A")
        self.git("commit", "-q", "-m", f"release {version}")
        return version


class RepoTests(GitRepoCase):
    def test_commit_without_changeset_is_rejected(self) -> None:
        (self.root / "code.ts").write_text("export {}\n")
        self.git("add", "code.ts")
        with self.assertRaises(changeset.ChangesetError):
            changeset.check_staged(self.root)

    def test_commit_with_changeset_passes_and_invalid_one_fails(self) -> None:
        path = changeset.add(self.root, "added", "Tab-Bar für Mobilgeräte", NOW)
        self.assertEqual(path.name, "20261001-093000-tab-bar-fur-mobilgerate.md")
        self.git("add", "-A")
        self.assertIn(path.name, changeset.check_staged(self.root))
        path.write_text("---\ntype: nope\n---\n\nx\n")
        self.git("add", "-A")
        with self.assertRaises(changeset.ChangesetError):
            changeset.check_staged(self.root)

    def test_release_writes_changelog_version_and_consumes_changesets(self) -> None:
        changeset.add(self.root, "fixed", "Keep the tab bar floating.", NOW)
        changeset.add(self.root, "added", "Draggable lens\non phones.", NOW + dt.timedelta(seconds=1))
        changeset.add(self.root, None, "", NOW + dt.timedelta(seconds=2))
        self.assertEqual(changeset.release(self.root, TODAY), "2026.10.01-1")
        self.assertEqual((self.root / "VERSION").read_text(), "2026.10.01-1\n")
        self.assertEqual(list((self.root / ".changeset").glob("*.md")), [])
        self.git("add", "-A")
        self.assertEqual(changeset.check_staged(self.root), "release 2026.10.01-1")
        self.git("commit", "-q", "-m", "release")

        changeset.add(self.root, "changed", "Second release today.", NOW)
        self.assertEqual(changeset.release(self.root, TODAY), "2026.10.01-2")
        changelog = (self.root / "CHANGELOG.md").read_text()
        self.assertLess(changelog.index("## 2026.10.01-2"), changelog.index("## 2026.10.01-1"))
        first = changelog[changelog.index("## 2026.10.01-1") :]
        self.assertEqual(
            first,
            "## 2026.10.01-1\n\n### Added\n\n- Draggable lens\n  on phones.\n\n### Fixed\n\n- Keep the tab bar floating.\n",
        )

    def test_hook_accepts_amending_a_commit_that_has_a_changeset(self) -> None:
        self.assertEqual(changeset.amend_base(self.root), self.git("hash-object", "-t", "tree", "/dev/null").strip())
        hook = self.root / ".git/hooks/pre-commit"
        hook.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{SCRIPT}" check-staged\n')
        hook.chmod(0o755)
        changeset.add(self.root, "added", "Feature.", NOW)
        (self.root / "code.ts").write_text("one\n")
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "one")

        (self.root / "code.ts").write_text("two\n")
        self.git("commit", "-q", "-a", "--amend", "--no-edit")
        self.assertEqual(self.git("show", "HEAD:code.ts"), "two\n")

        (self.root / "code.ts").write_text("three\n")
        with self.assertRaises(subprocess.CalledProcessError) as rejected:
            self.git("commit", "-q", "-a", "-m", "three")
        self.assertIn("no changeset", rejected.exception.stderr)

    def test_release_needs_notes_and_the_release_branch(self) -> None:
        changeset.add(self.root, None, "", NOW)
        with self.assertRaises(changeset.ChangesetError):
            changeset.release(self.root, TODAY)
        changeset.add(self.root, "added", "Feature.", NOW)
        self.git("switch", "-q", "-c", "feature")
        with self.assertRaises(changeset.ChangesetError):
            changeset.release(self.root, TODAY)
        self.assertFalse((self.root / "VERSION").exists())


class ReleaseCheckTests(GitRepoCase):
    """The deploy gate (bun run deploy runs it first)."""

    def test_passes_for_a_clean_released_tree(self) -> None:
        version = self.released()
        self.assertEqual(changeset.release_check(self.root), version)

    def test_allows_pending_empty_changesets(self) -> None:
        version = self.released()
        changeset.add(self.root, None, "", NOW)
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "tooling")
        self.assertEqual(changeset.release_check(self.root), version)

    def test_refuses_unreleased_notes(self) -> None:
        self.released()
        changeset.add(self.root, "fixed", "Not released yet.", NOW)
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "fix")
        with self.assertRaisesRegex(changeset.ChangesetError, "release notes are pending"):
            changeset.release_check(self.root)

    def test_refuses_a_dirty_tree_including_untracked_files(self) -> None:
        self.released()
        (self.root / "draft.ts").write_text("export {}\n")
        with self.assertRaisesRegex(changeset.ChangesetError, "not clean"):
            changeset.release_check(self.root)

    def test_refuses_without_version_or_changelog_section(self) -> None:
        with self.assertRaisesRegex(changeset.ChangesetError, "no VERSION"):
            changeset.release_check(self.root)
        self.released()
        (self.root / "CHANGELOG.md").write_text("# Changelog\n")
        self.git("commit", "-q", "-a", "-m", "lose the section")
        with self.assertRaisesRegex(changeset.ChangesetError, "no section"):
            changeset.release_check(self.root)

    def test_refuses_other_branches(self) -> None:
        self.released()
        self.git("switch", "-q", "-c", "feature")
        with self.assertRaisesRegex(changeset.ChangesetError, "deploy from main only"):
            changeset.release_check(self.root)


if __name__ == "__main__":
    unittest.main()
