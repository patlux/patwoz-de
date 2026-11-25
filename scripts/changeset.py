#!/usr/bin/env python3
"""Changesets with calendar versions for patwoz.dev.

Every commit carries a changeset: a small Markdown file in `.changeset/` that
says what changed (`add`). The pre-commit hook rejects commits without one
(`check-staged`). On the release branch, `version` turns all pending
changesets into a CHANGELOG.md section, writes VERSION and deletes them.
`release-check` is the deploy gate: it passes only for a clean, released
tree and prints the version that is about to be deployed.

Versions are `YYYY.MM.DD-N`: the local date of the release and a build number
that starts at 1 and increments for every further release on the same day.
The workflow follows changesets (https://github.com/changesets/changesets);
the npm tool itself only knows semver, and `2026.10.01-1` is not semver.
Adapted from the calendar tool of mobile-apps/food.
"""

from __future__ import annotations

import argparse
import datetime as dt
import os
import re
import secrets
import subprocess
import sys
import unicodedata
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHANGESET_DIR = ".changeset"
VERSION_FILE = "VERSION"
CHANGELOG_FILE = "CHANGELOG.md"
# Versions are cut only here so that parallel branches never take the same build number.
RELEASE_BRANCH = "main"

# Changelog sections in output order (Keep a Changelog wording).
TYPES = {"added": "Added", "changed": "Changed", "fixed": "Fixed", "removed": "Removed"}

VERSION_RE = re.compile(r"^(\d{4})\.(\d{2})\.(\d{2})-([1-9]\d*)$")
CHANGESET_NAME_RE = re.compile(r"^[^/]+\.md$")
CHANGELOG_HEADER = """# Changelog

Versions are `YYYY.MM.DD-N`: release date and build number of that day.
Entries come from the changesets in `.changeset/` (`bun run changeset`, `bun run release`).
"""


class ChangesetError(Exception):
    """A user-facing failure; printed without a traceback."""


@dataclass(frozen=True)
class Changeset:
    name: str
    type: str | None  # None: empty changeset (no changelog entry)
    summary: str


def parse_changeset(name: str, text: str) -> Changeset:
    """Parse `---\\ntype: fixed\\n---\\n\\nSummary`; an empty frontmatter means no notes."""
    lines = text.replace("\r\n", "\n").split("\n")
    if not lines or lines[0].strip() != "---":
        raise ChangesetError(f"{name}: must start with a '---' frontmatter line")
    try:
        end = next(i for i in range(1, len(lines)) if lines[i].strip() == "---")
    except StopIteration:
        raise ChangesetError(f"{name}: frontmatter is not closed with '---'") from None
    fields: dict[str, str] = {}
    for line in lines[1:end]:
        if not line.strip():
            continue
        key, sep, value = line.partition(":")
        if not sep:
            raise ChangesetError(f"{name}: frontmatter line {line!r} is not 'key: value'")
        fields[key.strip()] = value.strip().strip("\"'")
    unknown = set(fields) - {"type"}
    if unknown:
        raise ChangesetError(f"{name}: unknown frontmatter keys {sorted(unknown)}; only 'type' is allowed")
    summary = "\n".join(lines[end + 1 :]).strip()
    kind = fields.get("type")
    if kind is None:
        if summary:
            raise ChangesetError(f"{name}: has a summary but no 'type' ({', '.join(TYPES)})")
        return Changeset(name, None, "")
    if kind not in TYPES:
        raise ChangesetError(f"{name}: type {kind!r} is not one of {', '.join(TYPES)}")
    if not summary:
        raise ChangesetError(f"{name}: type {kind!r} needs a summary below the frontmatter")
    return Changeset(name, kind, summary)


def render_changeset(kind: str | None, summary: str) -> str:
    if kind is None:
        return "---\n---\n"
    return f"---\ntype: {kind}\n---\n\n{summary.strip()}\n"


def is_changeset_path(path: str) -> bool:
    directory, _, name = path.partition("/")
    return directory == CHANGESET_DIR and CHANGESET_NAME_RE.match(name) is not None and name != "README.md"


def pending(root: Path) -> list[Changeset]:
    directory = root / CHANGESET_DIR
    if not directory.is_dir():
        return []
    files = sorted(p for p in directory.glob("*.md") if p.name != "README.md")
    return [parse_changeset(p.name, p.read_text(encoding="utf-8")) for p in files]


def next_version(previous: str | None, today: dt.date) -> str:
    prefix = today.strftime("%Y.%m.%d")
    if previous is None:
        return f"{prefix}-1"
    match = VERSION_RE.match(previous)
    if not match:
        raise ChangesetError(f"{VERSION_FILE} contains {previous!r}, expected YYYY.MM.DD-N")
    released = dt.date(int(match[1]), int(match[2]), int(match[3]))
    if released > today:
        raise ChangesetError(f"last version {previous} is dated after today ({prefix}); check the clock")
    build = int(match[4]) + 1 if released == today else 1
    return f"{prefix}-{build}"


def read_version(root: Path) -> str | None:
    path = root / VERSION_FILE
    return path.read_text(encoding="utf-8").strip() if path.exists() else None


def slugify(text: str) -> str:
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")
    return slug[:48].rstrip("-") or "change"


def add(root: Path, kind: str | None, summary: str, now: dt.datetime) -> Path:
    text = render_changeset(kind, summary)
    parse_changeset("new changeset", text)  # same validation as the hook
    directory = root / CHANGESET_DIR
    directory.mkdir(exist_ok=True)
    stem = f"{now:%Y%m%d-%H%M%S}-{slugify(summary) if kind else 'empty'}"
    path = directory / f"{stem}.md"
    if path.exists():
        path = directory / f"{stem}-{secrets.token_hex(2)}.md"
    path.write_text(text, encoding="utf-8")
    return path


def changelog_section(version: str, changesets: list[Changeset]) -> str:
    parts = [f"## {version}\n"]
    for kind, title in TYPES.items():
        entries = [c for c in changesets if c.type == kind]
        if not entries:
            continue
        parts.append(f"\n### {title}\n\n")
        for entry in entries:
            first, *rest = entry.summary.split("\n")
            parts.append(f"- {first}\n")
            parts.extend(f"  {line}\n" if line.strip() else "\n" for line in rest)
    return "".join(parts)


def insert_section(changelog: str | None, section: str) -> str:
    text = changelog if changelog is not None else CHANGELOG_HEADER
    match = re.search(r"^## ", text, flags=re.MULTILINE)
    if match is None:
        return text.rstrip("\n") + "\n\n" + section
    return text[: match.start()] + section + "\n" + text[match.start() :]


def git(root: Path, *args: str) -> str:
    result = subprocess.run(["git", *args], cwd=root, check=True, capture_output=True, text=True)
    return result.stdout


def current_branch(root: Path) -> str:
    return git(root, "rev-parse", "--abbrev-ref", "HEAD").strip()


def release(root: Path, today: dt.date) -> str:
    branch = current_branch(root)
    if branch != RELEASE_BRANCH:
        raise ChangesetError(f"versions are cut on {RELEASE_BRANCH} only (current branch: {branch})")
    changesets = pending(root)
    if not any(c.type for c in changesets):
        raise ChangesetError("no changesets with notes are pending; nothing to release")
    version = next_version(read_version(root), today)
    changelog_path = root / CHANGELOG_FILE
    current = changelog_path.read_text(encoding="utf-8") if changelog_path.exists() else None
    if current is not None and re.search(rf"^## {re.escape(version)}$", current, flags=re.MULTILINE):
        raise ChangesetError(f"{CHANGELOG_FILE} already has a section {version}")
    changelog_path.write_text(insert_section(current, changelog_section(version, changesets)), encoding="utf-8")
    (root / VERSION_FILE).write_text(version + "\n", encoding="utf-8")
    for changeset in changesets:
        (root / CHANGESET_DIR / changeset.name).unlink()
    return version


def release_check(root: Path) -> str:
    """Deploy gate: a clean, released tree on the release branch; returns its version.

    Pending empty changesets are allowed (tests, docs, tooling); the deploy then
    carries the last released version plus the commit hash.
    """
    branch = current_branch(root)
    if branch != RELEASE_BRANCH:
        raise ChangesetError(f"deploy from {RELEASE_BRANCH} only (current branch: {branch})")
    dirty = git(root, "status", "--porcelain", "--untracked-files=all").strip()
    if dirty:
        raise ChangesetError(f"the working tree is not clean; commit or remove these first:\n{dirty}")
    notes = [c for c in pending(root) if c.type]
    if notes:
        names = ", ".join(c.name for c in notes)
        raise ChangesetError(f"release notes are pending ({names}); cut a release first: bun run release")
    version = read_version(root)
    if version is None:
        raise ChangesetError(f"no {VERSION_FILE} yet; cut the first release: bun run release")
    if not VERSION_RE.match(version):
        raise ChangesetError(f"{VERSION_FILE} contains {version!r}, expected YYYY.MM.DD-N")
    changelog_path = root / CHANGELOG_FILE
    changelog = changelog_path.read_text(encoding="utf-8") if changelog_path.exists() else ""
    if not re.search(rf"^## {re.escape(version)}$", changelog, flags=re.MULTILINE):
        raise ChangesetError(f"{CHANGELOG_FILE} has no section for {version}")
    return version


def amending(pid: int | None = None) -> bool:
    """Whether an ancestor process is `git commit --amend`; git does not tell hooks."""
    pid = os.getppid() if pid is None else pid
    for _ in range(32):
        if pid <= 1:
            return False
        result = subprocess.run(
            ["ps", "-o", "ppid=,command=", "-p", str(pid)], check=False, capture_output=True, text=True
        )
        fields = result.stdout.split()
        if len(fields) < 2:
            return False
        if Path(fields[1]).name == "git" and any(len(arg) >= 4 and "--amend".startswith(arg) for arg in fields[2:]):
            return True
        pid = int(fields[0])
    return False


def amend_base(root: Path) -> str:
    """Parent of the commit being amended, or the empty tree for a root commit."""
    parent = subprocess.run(
        ["git", "rev-parse", "--verify", "--quiet", "HEAD^"], cwd=root, check=False, capture_output=True, text=True
    )
    if parent.returncode == 0:
        return parent.stdout.strip()
    return subprocess.run(
        ["git", "hash-object", "-t", "tree", "--stdin"], cwd=root, input="", check=True, capture_output=True, text=True
    ).stdout.strip()


def check_staged(root: Path, base: str = "HEAD") -> str:
    """Pre-commit: the commit adds a changeset, is a release, or concludes a merge.

    `base` is what the new commit is compared with: HEAD, or for `--amend` the
    parent of the amended commit, so its own changeset still counts.
    """
    merge_head = Path(git(root, "rev-parse", "--git-path", "MERGE_HEAD").strip())
    if (merge_head if merge_head.is_absolute() else root / merge_head).exists():
        return "merge commit; changesets come from the merged branches"
    staged: dict[str, str] = {}
    for line in git(root, "diff", "--cached", "--name-status", "--no-renames", base).splitlines():
        status, _, path = line.partition("\t")
        staged[path] = status
    added = [path for path, status in staged.items() if status == "A" and is_changeset_path(path)]
    for path in added:
        parse_changeset(path, git(root, "show", f":{path}"))
    if added:
        return f"changeset: {', '.join(added)}"
    if VERSION_FILE in staged and CHANGELOG_FILE in staged and staged[VERSION_FILE] != "D":
        version = git(root, "show", f":{VERSION_FILE}").strip()
        if not VERSION_RE.match(version):
            raise ChangesetError(f"staged {VERSION_FILE} contains {version!r}, expected YYYY.MM.DD-N")
        return f"release {version}"
    raise ChangesetError(
        "this commit has no changeset (CONTRIBUTING.md). Describe the change and stage the file:\n"
        "  bun run changeset\n"
        "  python3 scripts/changeset.py add --type fixed 'What changed, for the changelog'\n"
        "  python3 scripts/changeset.py add --empty   # deliberately without changelog notes\n"
        f"then: git add {CHANGESET_DIR}/<new file>"
    )


def prompt(root: Path, now: dt.datetime) -> Path:
    if not sys.stdin.isatty():
        raise ChangesetError("no terminal: pass --type and a summary, or --empty")
    kinds = list(TYPES)
    print("Type of change:")
    for index, kind in enumerate(kinds, 1):
        print(f"  {index}) {kind}")
    print("  0) none (empty changeset, no changelog entry)")
    choice = input("> ").strip()
    if choice == "0":
        return add(root, None, "", now)
    kind = kinds[int(choice) - 1] if choice.isdigit() and 0 < int(choice) <= len(kinds) else choice
    if kind not in TYPES:
        raise ChangesetError(f"unknown type {choice!r}")
    summary = input("Summary for the changelog: ").strip()
    return add(root, kind, summary, now)


def local_now() -> dt.datetime:
    """Versions follow the local calendar day of the machine that cuts them."""
    return dt.datetime.now().astimezone()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    commands = parser.add_subparsers(dest="command", required=True)
    add_parser = commands.add_parser("add", help="write a new changeset (interactive without arguments)")
    add_parser.add_argument("--type", "-t", choices=list(TYPES))
    add_parser.add_argument("--empty", action="store_true", help="no changelog entry (tooling, docs, tests)")
    add_parser.add_argument("summary", nargs="?", default="")
    commands.add_parser("status", help="list pending changesets and the next version")
    commands.add_parser("version", help=f"release pending changesets (on {RELEASE_BRANCH} only)")
    commands.add_parser("release-check", help="deploy gate: clean released tree; prints its version")
    commands.add_parser("check-staged", help="pre-commit hook: require a changeset in the staged commit")
    args = parser.parse_args(argv)

    try:
        if args.command == "add":
            now = local_now()
            if args.empty:
                if args.type or args.summary:
                    raise ChangesetError("--empty takes no --type or summary")
                path = add(ROOT, None, "", now)
            elif args.type or args.summary:
                if not (args.type and args.summary):
                    raise ChangesetError("pass both --type and a summary")
                path = add(ROOT, args.type, args.summary, now)
            else:
                path = prompt(ROOT, now)
            print(f"Created {path}\nStage it with the commit: git add {path.relative_to(ROOT)}")
        elif args.command == "status":
            changesets = pending(ROOT)
            for changeset in changesets:
                headline = changeset.summary.split("\n")[0] if changeset.type else "(empty)"
                print(f"{changeset.type or '-':8} {headline}  [{changeset.name}]")
            current = read_version(ROOT)
            print(
                f"{len(changesets)} pending; current {current or 'none'}, next {next_version(current, local_now().date())}"
            )
        elif args.command == "version":
            version = release(ROOT, local_now().date())
            print(
                f"Released {version} into {CHANGELOG_FILE} and {VERSION_FILE}. Review, run bun run validate, then commit it:\n"
                f"  git add -A {CHANGESET_DIR} {CHANGELOG_FILE} {VERSION_FILE}\n"
                f"  git commit -m 'release {version}'"
            )
        elif args.command == "release-check":
            print(release_check(ROOT))
        elif args.command == "check-staged":
            # The repository git is committing to (the hook's working directory).
            root = Path(git(Path.cwd(), "rev-parse", "--show-toplevel").strip())
            base = amend_base(root) if amending() else "HEAD"
            print(f"changeset check: {check_staged(root, base)}")
    except ChangesetError as error:
        print(f"changeset: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
