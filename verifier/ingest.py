#!/usr/bin/env python3
"""Lossless ingestion of human-written resource documents.

Accepts TXT, Markdown, CSV/TSV/pipe tables, JSON, JSONL, malformed JSON, XML and
any mixture of these inside one file. Guarantees:

* Words are never rewritten. Only markup (heading hashes, list markers, emphasis,
  link syntax) is removed from field values, and every record keeps its exact
  source text in ``raw``.
* Coverage: every non-blank input line belongs to a record, is a structural line
  (section heading, table header, fence), or is listed in ``unassigned``.
* Anything guessed or repaired carries an issue code, so it cannot pass
  verification without a person looking at it.

Reads bytes from a file argument or stdin and writes one JSON object to stdout.
"""
from __future__ import annotations

import codecs
import csv
import io
import json
import re
import sys
import xml.etree.ElementTree as ET
from typing import Any, Optional

MAX_RECORDS = 5000

ALIASES: dict[str, tuple[str, ...]] = {
    "name": ("name", "organization", "organisation", "organizationname", "organisationname",
             "resourcename", "resource", "orgname", "org", "agency", "agencyname", "program",
             "programname", "providername", "provider", "title", "firm", "firmname"),
    "description": ("description", "summary", "about", "details", "mission", "services",
                    "servicedescription", "overview", "whattheydo", "helpwith"),
    "category": ("category", "categoryslug", "type", "resourcecategory", "resourcetype", "section"),
    "phone": ("phone", "phoneraw", "telephone", "tel", "hotline", "phonenumber", "contactnumber",
              "helpline", "crisisline", "call", "tollfree", "text", "tty", "fax",
              "phonenumbers", "mainphone", "officephone"),
    "email": ("email", "emailaddress", "contactemail", "mail"),
    "website": ("website", "url", "site", "web", "link", "homepage", "webaddress", "weburl",
                "websiteurl", "sourceurl", "links", "websites"),
    "address": ("address", "streetaddress", "location", "mailingaddress", "officeaddress"),
    "tags": ("tags", "tag", "keywords", "labels"),
    "acronym": ("acronym", "abbr", "abbreviation"),
    "subcategory": ("subcategory", "subtype"),
    "priority": ("priority", "prioritylevel"),
    "source": ("sourcenote", "source", "provenance", "citation", "notes", "note"),
}
ALIAS_TO_FIELD = {alias: field for field, aliases in ALIASES.items() for alias in aliases}
MULTI = {"phone", "email", "website", "tags", "description", "address", "source"}

EMAIL_RE = re.compile(r"(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,24}(?![\w-])")
URL_RE = re.compile(r"(?i)(?<![@\w/.-])(?:https?://[^\s<>\"'`|\]\[{}]+|www\.[^\s<>\"'`|\]\[{}]+|"
                    r"(?:[a-z0-9-]+\.)+(?:org|com|net|gov|edu|us|info|law|help|io)(?![\w-])(?:/[^\s<>\"'`|\]\[{}]*)?)")
PHONE_RE = re.compile(
    r"(?<![\w/=-])(?:\+?1[^\S\n.\-–]*[.\-–]?[^\S\n.\-–]*)?(?:\(\d{3}\)|\d{3})[^\S\n.\-–]*[.\-–]?[^\S\n.\-–]*(?:\d{3}[^\S\n.\-–]*[.\-–]?[^\S\n.\-–]*\d{4}|[A-Z0-9]{3}(?:-|[^\S\n])?[A-Z0-9]{4}(?<=[A-Z]{4}))"
    r"(?:[^\S\n]*(?:x|ext\.?|extension)[^\S\n]*\d{1,6})?(?![\w-])"
    r"|(?<![\w/=-])1(?:[-.]|[^\S\n])8(?:00|33|44|55|66|77|88)(?:[-.]|[^\S\n])[A-Z0-9][A-Z0-9-]{6,13}(?![\w-])"
)
# Three-digit and text-line short codes only count when the wording shows they are dialled.
SHORT_CODE_RE = re.compile(r"(?im)(?:^[^\S\n]*|\b(?:call|dial|text|phone|hotline|helpline|lifeline|line|tel|sms)\b[^\w\n]{0,4}(?:to[^\S\n]+)?)(988|211|741741)(?![\w-])")
# Paste-normalization for the reader: book typography -> plain ASCII equivalents.
_SPACES = "\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u202f\u205f\u3000"
_ELLIPSIS = "\u2026"
PASTE_MAP = (
    {chr(0x2010 + i): "-" for i in range(6)}
    | {"\u2212": "-"}
    | {chr(0x2018 + i): "'" for i in range(4)}
    | {chr(0x201C + i): '"' for i in range(4)}
    | {c: " " for c in _SPACES}
    | {"\u2026": "..."}
)
PASTE_REPLACE = re.compile("|".join(re.escape(c) for c in PASTE_MAP))

LINK_MD_RE = re.compile(r"\[([^\[\]\n]{0,300})\]\(\s*<?((?:[^()\s<>]|\([^()\s]*\))+)>?(?:\s+\"[^\"]*\")?\s*\)")
HEADING_RE = re.compile(r"^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$")
BULLET_RE = re.compile(r"^(\s*)(?:[-*+•▪◦‣]|\d{1,4}[.)]|[a-zA-Z][.)](?=\s))\s+(.*)$")
RULE_RE = re.compile(r"^\s*(?:[-=_*~•]\s*){3,}$")
FENCE_RE = re.compile(r"^\s*(```+|~~~+)\s*([\w+-]*)\s*$")
TABLE_SEP_RE = re.compile(r"^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$")
LABEL_RE = re.compile(r"^\s*(?:[-*+•]\s+)?(?:\*\*|__)?\s*([A-Za-z][A-Za-z /_-]{0,30}?)\s*(?:\*\*|__)?\s*[:：]\s*(?:\*\*|__)?\s*(.*)$")


# Deliberately crude: it only has to notice that a line may carry a contact.
LOOSE_CONTACT_RE = re.compile(
    r"https?://[^\s\"'<>()\[\]{}|,\\`*]+|[\w.+-]{1,64}@[\w-]+(?:\.[\w-]+)+|(?<!\d)\d{3}[-.]\d{3}[-.]\d{4}(?!\d)",
    re.I,
)


def key_of(label: str) -> str:
    return re.sub(r"[^a-z]", "", label.lower())


def strip_markup(text: str) -> str:
    """Remove formatting syntax only; the words are untouched."""
    s = LINK_MD_RE.sub(lambda m: m.group(1) or m.group(2), text)
    s = re.sub(r"【[^】]*】|\[L\d+(?:-L?\d+)?\]", "", s)
    s = re.sub(r"<br\s*/?>", " ", s, flags=re.I)
    s = re.sub(r"</?(?:a|b|i|em|strong|u|p|span|div|li|ul|ol|sup|sub|font|h[1-6])\b[^<>]*>", "", s, flags=re.I)
    s = re.sub(r"(\*\*|__)(?=\S)(.+?)(?<=\S)\1", r"\2", s)
    s = re.sub(r"(?<![\w*])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![\w*])", r"\1", s)
    s = re.sub(r"`([^`]*)`", r"\1", s)
    s = re.sub(r"^\s{0,3}(?:#{1,6}\s+|>\s?)", "", s)
    s = re.sub(r"^\s*(?:\*\*|__)|(?:\*\*|__)\s*$", "", s)
    return re.sub(r"[ \t\u00a0]+", " ", s).strip()


def trim_url(u: str) -> str:
    u = u.rstrip(".,;:!?*_>\"'")
    while u.endswith(")") and u.count("(") < u.count(")"):
        u = u[:-1].rstrip(".,;:!?")
    return u


def normalize_for_scan(text: str) -> str:
    """Book typography -> plain equivalents, for contact extraction only.

    The stored fields stay byte-identical to the source (lossless reader); this
    copy exists so the contact regexes see the bytes a human would read.
    """
    sc = PASTE_REPLACE.sub(lambda m: PASTE_MAP[m.group(0)], text)
    for zero_width in ("\u200c", "\u200d", "\u00ad", "\u2060", "\u200b"):
        sc = sc.replace(zero_width, "")
    return sc


def find_contacts(text: str) -> dict[str, list[str]]:
    scan = normalize_for_scan(text)
    emails = EMAIL_RE.findall(scan)
    links = [m.group(2) for m in LINK_MD_RE.finditer(scan)]
    scrub = LINK_MD_RE.sub(lambda m: " " + m.group(1) + " ", scan)
    scrub = EMAIL_RE.sub(" ", scrub)
    urls = [trim_url(u) for u in links if not u.lower().startswith(("mailto:", "tel:", "#"))]
    urls += [trim_url(m.group(0)) for m in URL_RE.finditer(scrub)]
    scrub = URL_RE.sub(" ", scrub)
    phones = [m.group(0).strip() for m in PHONE_RE.finditer(scrub)]
    phones += [m.group(1) for m in SHORT_CODE_RE.finditer(scrub)]
    phones += [u[4:] for u in links if u.lower().startswith("tel:")]
    emails += [u[7:].split("?")[0] for u in links if u.lower().startswith("mailto:")]
    return {"email": uniq(emails), "website": uniq(urls, key=url_key), "phone": uniq(phones, key=phone_key)}


def url_key(u: str) -> str:
    return re.sub(r"^(?:https?://)?(?:www\.)?", "", u.strip().lower()).rstrip("/")


def phone_key(p: str) -> str:
    return re.sub(r"[^0-9a-z]", "", p.lower()).removeprefix("1")


def uniq(values, key=lambda v: v.strip().lower()):
    seen, out = set(), []
    for v in values:
        k = key(v)
        if v and k not in seen:
            seen.add(k)
            out.append(v)
    return out


class Draft:
    def __init__(self, fmt: str, category: str = ""):
        self.fields: dict[str, list[str]] = {}
        self.lines: set[int] = set()
        self.raw: dict[int, str] = {}
        self.issues: list[str] = []
        self.format = fmt
        self.section = category

    def add(self, field: str, value: str):
        value = value.strip()
        if not value or value.lower() in {"n/a", "na", "none", "null", "unknown", "tbd", "-", "—"}:
            return
        bucket = self.fields.setdefault(field, [])
        if value not in bucket:
            if bucket and field not in MULTI:
                self.issue("CONFLICTING_" + field.upper())
            bucket.append(value)

    def issue(self, code: str):
        if code not in self.issues:
            self.issues.append(code)

    def add_text(self, value: str):
        if value.strip() and not is_contact_only(value):
            self.add("description", strip_markup(value))

    def own(self, number: int, text: str):
        self.lines.add(number)
        self.raw[number] = text

    def absorb_contacts(self, text: str):
        for field, values in find_contacts(text).items():
            have = {(url_key if field == "website" else phone_key if field == "phone" else str.lower)(v)
                    for existing in self.fields.get(field, []) for v in (find_contacts(existing)[field] or [existing])}
            key = url_key if field == "website" else phone_key if field == "phone" else str.lower
            for value in values:
                if key(value) not in have:
                    self.add(field, value)

    def has_contact(self) -> bool:
        return any(self.fields.get(f) for f in ("phone", "email", "website", "address"))


class Parser:
    def __init__(self, text: str):
        self.lines = text.split("\n")
        self.records: list[Draft] = []
        self.unassigned: list[dict[str, Any]] = []
        self.structural: set[int] = set()
        self.warnings: list[str] = []
        self.unclosed = False
        self.not_json_until = -1

    # ---------------------------------------------------------------- objects
    def from_mapping(self, obj: dict, fmt: str, section: str) -> Draft:
        d = Draft(fmt, section)
        extras: list[str] = []

        def walk(node: dict, depth: int):
            for k, v in node.items():
                field = ALIAS_TO_FIELD.get(key_of(str(k)))
                if isinstance(v, dict) and depth < 4:
                    walk(v, depth + 1)
                    continue
                if isinstance(v, list):
                    if any(isinstance(x, (dict, list)) for x in v) and depth < 4:
                        for x in v:
                            if isinstance(x, dict):
                                walk(x, depth + 1)
                        continue
                    values = [str(x) for x in v if x is not None]
                    if field and field not in MULTI and len(values) > 1:
                        values = [", ".join(values)]
                else:
                    values = [] if v is None or isinstance(v, bool) else [str(v)]
                for value in values:
                    if field == "website":
                        found = find_contacts(value)["website"]
                        for u in found or [value]:
                            d.add("website", u)
                    elif field:
                        d.add(field, strip_markup(value) if field != "email" else value.replace("mailto:", ""))
                    else:
                        extras.append(value)

        walk(obj, 0)
        # Contacts written inside prose or unknown keys are still contacts.
        for value in d.fields.get("description", []) + extras:
            d.absorb_contacts(value)
        return d

    def emit_object(self, obj: Any, fmt: str, section: str, start: int, end: int, issues=()) -> int:
        made = 0

        def visit(node: Any, section: str, depth: int):
            nonlocal made
            if depth > 8 or len(self.records) >= MAX_RECORDS:
                return
            if isinstance(node, list):
                for item in node:
                    if isinstance(item, str) and item.strip():
                        self.parse_range_text(item, fmt, section, start, end)
                        made += 1
                    else:
                        visit(item, section, depth + 1)
                return
            if not isinstance(node, dict):
                return
            fields = {ALIAS_TO_FIELD.get(key_of(str(k))) for k, v in node.items() if not isinstance(v, (dict, list))}
            if "name" in fields or fields & {"phone", "email", "website"}:
                d = self.from_mapping(node, fmt, section)
                for i in range(start, end + 1):
                    d.own(i + 1, self.lines[i])
                for code in issues:
                    d.issue(code)
                self.records.append(d)
                made += 1
                return
            for k, v in node.items():
                if isinstance(v, (dict, list)):
                    # {"Housing": [..]} style grouping keys become the section.
                    label = str(k) if key_of(str(k)) not in {"resources", "data", "records", "items", "results",
                                                              "entries", "organizations", "rows"} else section
                    visit(v, label, depth + 1)

        visit(obj, section, 0)
        if made:
            self.structural.update(range(start + 1, end + 2))
        return made

    def parse_range_text(self, value: str, fmt: str, section: str, start: int, end: int):
        sub = Parser(value)
        sub.scan(0, len(sub.lines), section)
        for d in sub.finish_records():
            d.format = fmt
            d.raw = {start + 1: "\n".join(d.raw[i] for i in sorted(d.raw))}
            d.lines = set(range(start + 1, end + 2))
            self.records.append(d)
        for row in sub.unassigned:
            self.unassigned.append({"line": start + 1, "text": row["text"]})

    def json_block(self, start: int, stop: int) -> tuple[int, str]:
        """Return (last line index, source) of a bracket-balanced block."""
        depth, quote, escaped = 0, "", False
        # After a block failed to close, later look-aheads are bounded so that a
        # file full of stray braces cannot cost quadratic time.
        limit = min(stop, start + 200) if self.unclosed else stop
        for i in range(start, limit):
            line = self.lines[i]
            # A new top-level object while the previous one is open means it is broken.
            if i > start and depth > 0 and line.startswith("{") and self.lines[start].startswith("{") \
                    and self.lines[i - 1].rstrip().rstrip(",")[-1:] not in {"[", ":", "{"}:
                previous = self.lines[i - 1].rstrip()
                if not previous.endswith(",") or previous.endswith("},"):
                    return i - 1, "\n".join(self.lines[start:i])
            for ch in line:
                if quote:
                    if escaped:
                        escaped = False
                    elif ch == "\\":
                        escaped = True
                    elif ch == quote:
                        quote = ""
                elif ch == '"':
                    quote = ch
                elif ch in "{[":
                    depth += 1
                elif ch in "}]":
                    depth -= 1
            quote = ""  # JSON strings cannot span lines
            if depth <= 0:
                return i, "\n".join(self.lines[start:i + 1])
            if i > start and not line.strip():
                nxt = next((self.lines[j] for j in range(i + 1, stop) if self.lines[j].strip()), "")
                if not nxt.lstrip().startswith(('"', "}", "]", "{", "'", ",")):
                    return i - 1, "\n".join(self.lines[start:i])
        self.unclosed = True
        return limit - 1, "\n".join(self.lines[start:limit])

    def take_json(self, start: int, stop: int, section: str) -> Optional[int]:
        first = self.lines[start].strip()
        if first[:1] == "[" and not re.match(r"^\[\s*(?:$|\{|\[|\"|\d|\])", first):
            return None  # a markdown link or "[note]" line
        end, source = self.json_block(start, stop)
        body = source.strip().rstrip(",")
        try:
            obj, issues = json.loads(body), ()
        except (ValueError, RecursionError):
            if '"' not in body and "'" not in body and ":" not in body:
                self.not_json_until = end  # no need to re-try the lines inside it
                return None
            obj, issues = repair_json(body), ("REPAIRED_FROM_MALFORMED_JSON",)
        if issues and isinstance(obj, list) and not all(isinstance(x, dict) for x in obj):
            obj = None
        mark = (len(self.records), len(self.unassigned), set(self.structural))
        if obj is not None and self.emit_object(obj, "json", section, start, end, issues):
            if lossless(source, self.records[mark[0]:]):
                return end
            # A repair (or unusual shape) that drops a contact or a name is rejected whole.
            del self.records[mark[0]:], self.unassigned[mark[1]:]
            self.structural = mark[2]
        d = Draft("unreadable", section)
        for i in range(start, end + 1):
            d.own(i + 1, self.lines[i])
        d.issue("UNREADABLE_JSON_BLOCK")
        name = re.search(r"(?<![\w])[\"']?(?:name|organization|title)[\"']?\s*:\s*[\"']([^\"'\n]+)", source, re.I)
        if name:
            d.add("name", name.group(1))
        d.absorb_contacts(source)
        self.records.append(d)
        for i in range(start, end + 1):
            if self.lines[i].strip():
                self.unassigned.append({"line": i + 1, "text": self.lines[i]})
        return end

    # ----------------------------------------------------------------- tables
    def header_fields(self, cells: list[str]) -> list[Optional[str]]:
        return [ALIAS_TO_FIELD.get(key_of(strip_markup(c))) for c in cells]

    def is_header(self, cells: list[str]) -> bool:
        fields = self.header_fields(cells)
        if len(cells) < 2 or "name" not in fields or len({f for f in fields if f}) < 2:
            return False
        # A header holds column titles only; a line with a real value in it is data.
        return not any(find_contacts(c)[k] for c in cells for k in ("phone", "email", "website"))

    def row_record(self, header: list[str], cells: list[str], start: int, end: int, section: str, fmt: str):
        d = Draft(fmt, section)
        for i in range(start, end + 1):
            d.own(i + 1, self.lines[i])
        if len(cells) != len(header):
            if any(c.strip() for c in cells[len(header):]) or len(cells) < len(header):
                d.issue("COLUMN_COUNT_MISMATCH")
        fields = self.header_fields(header)
        for field, cell in zip(fields, cells):
            if field == "website":
                for u in find_contacts(cell)["website"] or [strip_markup(cell)]:
                    d.add("website", u)
            elif field:
                d.add(field, strip_markup(cell) if field != "email" else cell.strip().replace("mailto:", ""))
        d.absorb_contacts(" | ".join(cells))
        if d.fields:
            self.records.append(d)

    def take_markdown_table(self, start: int, stop: int, section: str) -> Optional[int]:
        def split(line: str) -> list[str]:
            s = line.strip()
            s = s[1:] if s.startswith("|") else s
            s = s[:-1] if s.endswith("|") and not s.endswith("\\|") else s
            return [c.replace("\\|", "|").strip() for c in re.split(r"(?<!\\)\|", s)]

        if start + 1 >= stop or "|" not in self.lines[start] or not TABLE_SEP_RE.match(self.lines[start + 1]) \
                or "|" not in self.lines[start + 1]:
            return None
        header = split(self.lines[start])
        if not self.is_header(header):
            return None
        before = len(self.records)
        i = start + 2
        while i < stop and "|" in self.lines[i] and self.lines[i].strip():
            if not TABLE_SEP_RE.match(self.lines[i]):
                self.row_record(header, split(self.lines[i]), i, i, section, "markdown_table")
            else:
                self.structural.add(i + 1)
            i += 1
        if len(self.records) > before:
            self.structural.update({start + 1, start + 2})
        return i - 1

    def take_delimited(self, start: int, stop: int, section: str) -> Optional[int]:
        line = self.lines[start]
        for delimiter in ("\t", "|", ",", ";"):
            if delimiter not in line:
                continue
            try:
                header = next(csv.reader([line], delimiter=delimiter, skipinitialspace=True))
            except (csv.Error, StopIteration):
                continue
            header = [c.strip() for c in header]
            if not self.is_header(header):
                continue
            first = len(self.records)
            i = start + 1
            while i < stop:
                current = self.lines[i]
                if not current.strip() or HEADING_RE.match(current) or FENCE_RE.match(current) \
                        or current.lstrip().startswith("{") or RULE_RE.match(current) \
                        or (delimiter != "|" and delimiter not in current and LABEL_RE.match(current)):
                    break
                end = i
                # Quoted fields may continue over several physical lines.
                while quote_open(self.lines[i:end + 1], delimiter) and end + 1 < stop and end - i < 60:
                    end += 1
                unterminated = quote_open(self.lines[i:end + 1], delimiter)
                if unterminated:
                    end = i
                chunk = "\n".join(self.lines[i:end + 1])
                try:
                    cells = next(csv.reader(io.StringIO(chunk, newline=""), delimiter=delimiter,
                                            skipinitialspace=True, quoting=csv.QUOTE_NONE if unterminated else csv.QUOTE_MINIMAL))
                except (csv.Error, StopIteration):
                    cells, unterminated = chunk.split(delimiter), True
                if cells and cells[-1] == "" and len(cells) == len(header) + 1:
                    cells = cells[:-1]
                if delimiter == "|" and cells and cells[0] == "" and len(cells) > len(header):
                    cells = cells[1:]
                if len([c for c in cells if c.strip()]) == 0:
                    self.structural.add(i + 1)
                elif [key_of(c) for c in cells] == [key_of(c) for c in header]:
                    self.structural.add(i + 1)
                else:
                    before = len(self.records)
                    self.row_record(header, cells, i, end, section, "delimited")
                    if unterminated and len(self.records) > before:
                        self.records[-1].issue("UNTERMINATED_QUOTE")
                i = end + 1
            if len(self.records) > first:
                self.structural.add(start + 1)
            return i - 1
        return None

    # ------------------------------------------------------------- free text
    def scan(self, start: int, stop: int, section: str):
        current: Optional[Draft] = None
        blank_since = False
        heading: Optional[tuple[int, int, str]] = None  # line, level, text
        sections: list[tuple[int, str]] = [(0, section)] if section else []

        def section_now() -> str:
            return sections[-1][1] if sections else section

        def close():
            nonlocal current
            if current is not None:
                self.records.append(current)
                current = None

        def open_draft() -> Draft:
            d = Draft("text", section_now())
            return d

        def heading_as_section():
            nonlocal heading
            if heading:
                number, level, title = heading
                while sections and sections[-1][0] >= level:
                    sections.pop()
                sections.append((level, title))
                self.structural.add(number)
                heading = None

        def heading_as_name():
            """The pending heading names the record whose details follow."""
            nonlocal heading, current
            number, level, title = heading
            close()
            current = open_draft()
            current.own(number, self.lines[number - 1])
            current.add("name", title)
            current.absorb_contacts(self.lines[number - 1])
            heading = None

        i = start
        while i < stop:
            line = self.lines[i]
            number = i + 1
            text = line.strip()
            if not text:
                blank_since = True
                i += 1
                continue

            fence = FENCE_RE.match(line)
            if fence:
                close()
                heading_as_section()
                self.structural.add(number)
                j = i + 1
                while j < stop and not self.lines[j].strip().startswith(fence.group(1)):
                    j += 1
                self.scan(i + 1, j, section_now())
                if j < stop:
                    self.structural.add(j + 1)
                i = j + 1
                continue

            match = HEADING_RE.match(line)
            if match and any(find_contacts(match.group(2)).values()):
                # "## Name - phone - site" is an entry, not a section title: a
                # title with nothing under it would otherwise take its contacts with it.
                close()
                heading_as_section()
                line = "- " + match.group(2)
                text, match = line, None
            setext = None
            if not match and i + 1 < stop and re.match(r"^\s{0,3}(?:={3,}|-{3,})\s*$", self.lines[i + 1]) \
                    and not BULLET_RE.match(line) and not LABEL_RE.match(line) and "|" not in line \
                    and len(text) <= 90 and not any(find_contacts(line).values()) and not text.startswith(("{", "}")) \
                    and (i == start or not self.lines[i - 1].strip()):
                setext = (1 if "=" in self.lines[i + 1] else 2, strip_markup(text))
                self.structural.add(i + 2)
            if match or setext:
                close()
                heading_as_section()
                level, title = (len(match.group(1)), strip_markup(match.group(2))) if match else setext
                title = re.sub(r"^\d{1,4}[.)]\s+", "", title)
                heading = (number, level, title)
                blank_since = False
                i += 2 if setext else 1
                continue

            if RULE_RE.match(line):
                close()
                self.structural.add(number)
                i += 1
                continue

            if text.startswith(("{", "[")) and i > self.not_json_until and not LINK_MD_RE.match(text):
                if heading:
                    heading_as_section()
                close()
                end = self.take_json(i, stop, section_now())
                if end is not None:
                    i = end + 1
                    continue

            if text in {"}", "]", "},", "],", "[", "{"}:
                self.structural.add(number)
                i += 1
                continue

            end = None
            if "|" in line or "\t" in line or "," in line or ";" in line:
                if heading:
                    saved = heading
                else:
                    saved = None
                probe_section = saved[2] if saved else section_now()
                before_structural = len(self.structural)
                end = self.take_markdown_table(i, stop, probe_section)
                if end is None and not LABEL_RE.match(line):
                    end = self.take_delimited(i, stop, probe_section)
                if end is not None:
                    close()
                    heading_as_section()
                    i = end + 1
                    continue
                del before_structural

            bullet = BULLET_RE.match(line)
            body = bullet.group(2) if bullet else text
            label = LABEL_RE.match(line)
            field = ALIAS_TO_FIELD.get(key_of(label.group(1))) if label else None
            if label and not field and re.search(r"(?i)\b(phone|hotline|email|website|url|address)\b", label.group(1)):
                word = re.search(r"(?i)\b(phone|hotline|email|website|url|address)\b", label.group(1)).group(1)
                field = ALIAS_TO_FIELD[key_of(word)]
            value = label.group(2) if label else body
            contacts = find_contacts(line)
            has_contacts = any(contacts.values())
            indented = bool(line[:1] in {" ", "\t"})

            if field:
                if field == "name":
                    if heading:
                        # "## Housing" followed by "Name: X" is a section heading.
                        heading_as_section()
                    if current is None or current.fields.get("name"):
                        close()
                        current = open_draft()
                    current.add("name", strip_markup(value))
                    current.absorb_contacts(value)
                else:
                    if heading:
                        heading_as_name()
                    if current is None or (field == "category" and blank_since and current.has_contact()):
                        close()
                        current = open_draft()
                    elif blank_since and field not in MULTI and current.fields.get(field):
                        close()
                        current = open_draft()
                    if field == "website":
                        for u in find_contacts(value)["website"] or ([strip_markup(value)] if value.strip() else []):
                            current.add("website", u)
                    else:
                        current.add(field, strip_markup(value))
                    current.absorb_contacts(value)
                current.own(number, line)
                # A label with its value on the following line(s).
                if not value.strip():
                    j = i + 1
                    while j < stop and self.lines[j].strip() and not LABEL_RE.match(self.lines[j]) \
                            and not HEADING_RE.match(self.lines[j]) and (field == "description" or j == i + 1):
                        current.own(j + 1, self.lines[j])
                        current.add(field, strip_markup(BULLET_RE.sub(r"\2", self.lines[j])))
                        current.absorb_contacts(self.lines[j])
                        j += 1
                    i = j
                    blank_since = False
                    continue
                blank_since = False
                i += 1
                continue

            title, rest = split_inline(body)
            if bullet and not indented and title and (has_contacts or starts_entry(body) or current is None):
                if heading:
                    heading_as_section()
                # A bullet that is only a contact belongs to the record above it.
                if current is not None and not title_like(title):
                    current.own(number, line)
                    current.absorb_contacts(line)
                else:
                    close()
                    current = open_draft()
                    current.own(number, line)
                    current.add("name", title)
                    current.add_text(rest)
                    current.absorb_contacts(line)
            elif has_contacts and title and title_like(title) and rest and (indented is False) and starts_entry(body):
                if heading:
                    heading_as_section()
                close()
                current = open_draft()
                current.own(number, line)
                current.add("name", title)
                current.add_text(rest)
                current.absorb_contacts(line)
            elif heading and title_like(body) and not has_contacts and looks_like_new_entry(self.lines, i, stop):
                heading_as_section()
                close()
                current = open_draft()
                current.own(number, line)
                current.add("name", strip_markup(body))
            elif heading:
                heading_as_name()
                current.own(number, line)
                if not is_contact_only(body):
                    current.add("description", strip_markup(body))
                current.absorb_contacts(line)
            elif title_like(body) and not indented and not has_contacts and looks_like_new_entry(self.lines, i, stop) \
                    and (current is None or blank_since or current.has_contact()):
                close()
                current = open_draft()
                current.own(number, line)
                current.add("name", strip_markup(body))
            elif current is not None and (not blank_since or is_contact_only(body) or indented
                                          or not current.has_contact() or not has_contacts):
                current.own(number, line)
                if not is_contact_only(body):
                    current.add("description", strip_markup(body))
                current.absorb_contacts(line)
            elif has_contacts:
                close()
                current = open_draft()
                current.own(number, line)
                if title and title_like(title):
                    current.add("name", title)
                    current.add_text(rest)
                current.absorb_contacts(line)
            else:
                close()
                self.unassigned.append({"line": number, "text": line})
            blank_since = False
            i += 1

        if heading:
            heading_as_section()
        close()

    def finish_records(self) -> list[Draft]:
        kept = []
        for d in self.records:
            if d.has_contact() or (d.fields.get("name") and (d.fields.get("description") or d.fields.get("category")
                                                             or d.format != "text")):
                kept.append(d)
            elif d.format == "unreadable":
                if d.fields.get("name"):
                    kept.append(d)  # otherwise its lines are already listed as not used
            else:
                for number in sorted(d.lines):
                    self.unassigned.append({"line": number, "text": d.raw[number]})
        return kept


def quote_open(lines: list[str], delimiter: str) -> bool:
    """True while a field that *starts* with a quote has not been closed."""
    text = "\n".join(lines)
    i, n, field_start, inside = 0, len(text), True, False
    while i < n:
        ch = text[i]
        if inside:
            if ch == '"':
                if i + 1 < n and text[i + 1] == '"':
                    i += 1
                else:
                    inside = False
        elif ch == '"' and field_start:
            inside = True
            field_start = False
        elif ch == delimiter or ch == "\n":
            field_start = True
        elif ch != " ":
            field_start = False
        i += 1
    return inside


def split_inline(body: str) -> tuple[str, str]:
    """'Name — details' / 'Name: details' / 'Name | phone' -> (name, rest)."""
    link = LINK_MD_RE.match(body.strip())
    if link:
        return strip_markup(link.group(1)), body.strip()[link.end():].lstrip(" -–—:|,")
    bold = re.match(r"^\s*(\*\*|__)(.+?)\1\s*[:\-–—|]?\s*(.*)$", body)
    if bold:
        return strip_markup(bold.group(2)).rstrip(":"), bold.group(3)
    parts = re.split(r"\s+[-–—]\s+|\s*[|–—]\s*|:\s+|;\s+|,\s+(?=(?:\(?\d{3}|https?:|www\.|[\w.+-]+@))|\s+(?=https?://|www\.|\(\d{3}\))", body, maxsplit=1)
    title = strip_markup(parts[0])
    if EMAIL_RE.search(title) or URL_RE.fullmatch(title) or PHONE_RE.fullmatch(title):
        return "", body
    return title, parts[1] if len(parts) > 1 else ""


def title_like(value: str) -> bool:
    s = strip_markup(value)
    if not s or len(s) > 110 or len(s.split()) > 14 or not re.search(r"[^\W\d_]{2}", s):
        return False
    if re.search(r"[.!?]$", s) and not re.search(r"(?:Inc|Co|Ltd|P\.C|L\.L\.C|Assn|Dept|U\.S\.A)\.$", s):
        return False
    if is_contact_only(s) or s.endswith((":", ",")):
        return False
    return s[0].isupper() or s[0].isdigit() or s[0] in "\"'("


def starts_entry(body: str) -> bool:
    title, _ = split_inline(body)
    if not title_like(title):
        return False
    return not re.match(r"(?i)^(call|text|visit|email|contact|see|for|we|they|our|the hotline|open|hours|free|available)\b", title)


def is_contact_only(value: str) -> bool:
    s = LINK_MD_RE.sub(" ", value)
    s = EMAIL_RE.sub(" ", s)
    s = URL_RE.sub(" ", s)
    s = PHONE_RE.sub(" ", s)
    s = re.sub(r"(?i)\b(call|text|visit|email|phone|fax|tty|web|website|hotline|toll[- ]free|or|and|at|us|to|the)\b", " ", s)
    return not re.search(r"[^\W\d_]{2}", s)


def looks_like_new_entry(lines: list[str], i: int, stop: int) -> bool:
    """A bare title line starts a record when details follow it."""
    j, seen, blanks = i + 1, 0, 0
    while j < stop and seen < 3 and blanks < 2:
        line = lines[j]
        if not line.strip():
            blanks += 1
        elif HEADING_RE.match(line) or RULE_RE.match(line):
            return False
        else:
            label = LABEL_RE.match(line)
            if label and ALIAS_TO_FIELD.get(key_of(label.group(1))) not in (None, "name"):
                return True
            if any(find_contacts(line).values()):
                return True
            seen += 1
        j += 1
    return False


def lossless(source: str, drafts: list) -> bool:
    kept = json.dumps([[d.fields, d.section] for d in drafts], ensure_ascii=False).lower().replace("\\/", "/")
    plain = source.replace("\\/", "/")
    wanted = [v for values in find_contacts(plain).values() for v in values]
    wanted += re.findall(r"(?i)[\"']?(?:name|organization|title)[\"']?\s*:\s*[\"']([^\"'\n\\]+)[\"']", plain)
    return all(strip_markup(v).lower().removeprefix("mailto:") in kept for v in wanted)


def repair_json(body: str) -> Any:
    # Repair cost grows badly with size and nesting; refuse the pathological.
    if len(body) > 100_000 or body.count("{") + body.count("[") > 2_000:
        return None
    try:
        from json_repair import repair_json as repair  # type: ignore
    except Exception:
        repair = None
    if repair:
        try:
            value = json.loads(repair(body))
            return value if isinstance(value, (dict, list)) and value else None
        except Exception:
            return None
    fixed = body.replace("“", '"').replace("”", '"')
    fixed = re.sub(r",\s*([}\]])", r"\1", fixed)
    try:
        return json.loads(fixed)
    except (ValueError, RecursionError):
        return None


def decode(data: bytes) -> tuple[str, list[str]]:
    if data.startswith(b"PK\x03\x04"):
        raise ValueError("This is a Word/Excel/zip file. Save it as .txt, .md, .csv or .json and upload that.")
    if data.startswith(b"%PDF"):
        raise ValueError("This is a PDF. Copy its text into a .txt file and upload that.")
    if data.startswith(b"{\\rtf"):
        raise ValueError("This is an RTF file. Save it as plain text (.txt) and upload that.")
    warnings: list[str] = []
    for bom, encoding in ((codecs.BOM_UTF32_LE, "utf-32"), (codecs.BOM_UTF32_BE, "utf-32"),
                          (codecs.BOM_UTF8, "utf-8-sig"), (codecs.BOM_UTF16_LE, "utf-16"),
                          (codecs.BOM_UTF16_BE, "utf-16")):
        if data.startswith(bom):
            text = data.decode(encoding, errors="replace")
            break
    else:
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            text = data.decode("cp1252", errors="replace")
            warnings.append("The file is not UTF-8; it was read as Windows-1252. Check accented characters.")
    if "\ufffd" in text:
        warnings.append("Some characters could not be decoded and show as \ufffd.")
    if text.count("\x00") > 0:
        raise ValueError("The file contains binary data and is not a text document.")
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\u2028", "\n").replace("\u2029", "\n")
    return text.replace("\ufeff", "").replace("\u200b", ""), warnings


def parse_xml(parser: Parser, text: str) -> bool:
    if "<!DOCTYPE" in text.upper() or "<!ENTITY" in text.upper():
        raise ValueError("XML with DOCTYPE or ENTITY declarations is not accepted.")
    try:
        root = ET.fromstring(text.strip())
    except ET.ParseError:
        return False

    def convert(node: ET.Element) -> Any:
        children = list(node)
        if not children and not node.attrib:
            return (node.text or "").strip()
        out: dict[str, Any] = dict(node.attrib)
        for child in children:
            tag = child.tag.split("}")[-1]
            value = convert(child)
            if tag in out:
                out[tag] = out[tag] if isinstance(out[tag], list) else [out[tag]]
                out[tag].append(value)
            else:
                out[tag] = value
        return out

    return parser.emit_object(convert(root), "xml", "", 0, len(parser.lines) - 1) > 0


def parse(data: bytes, filename: str = "") -> dict[str, Any]:
    text, warnings = decode(data)
    if not text.strip():
        raise ValueError("The file is empty.")
    parser = Parser(text)
    parser.warnings = warnings
    stripped = text.strip()
    handled = False
    if stripped[0] in "{[":
        try:
            obj = json.loads(stripped)
            handled = parser.emit_object(obj, "json", "", 0, len(parser.lines) - 1) > 0
            if handled and isinstance(obj, (list, dict)):
                # Give each record its own source text rather than the whole file.
                items = obj if isinstance(obj, list) else next((v for v in obj.values() if isinstance(v, list)), None)
                if items is not None and len(items) == len(parser.records):
                    for d, item in zip(parser.records, items):
                        d.raw = {1: json.dumps(item, ensure_ascii=False)}
        except (ValueError, RecursionError):
            handled = False
    elif stripped.startswith("<") and not stripped.lower().startswith(("<http", "<br", "<www")):
        handled = parse_xml(parser, text)
    if not handled:
        parser.scan(0, len(parser.lines), "")

    drafts = parser.finish_records()
    # Coverage guarantee: nothing disappears silently.
    covered = set(parser.structural) | {u["line"] for u in parser.unassigned}
    for d in drafts:
        covered |= d.lines
    for index, line in enumerate(parser.lines, 1):
        if line.strip() and index not in covered:
            parser.unassigned.append({"line": index, "text": line})

    drafts.sort(key=lambda d: min(d.lines) if d.lines else 0)
    records, duplicates, owners = [], [], {}
    for d in drafts:
        f = d.fields
        name = (f.get("name") or [""])[0]
        if not name:
            d.issue("MISSING_NAME")
        elif len(name) > 140:
            d.issue("NAME_TOO_LONG")
        if not d.has_contact():
            d.issue("NO_CONTACT_DETAILS")
        if len(f.get("email", [])) > 1:
            d.issue("MULTIPLE_EMAILS")
        hosts = {url_key(u).split("/")[0] for u in f.get("website", [])}
        if len(hosts) > 1:
            d.issue("MULTIPLE_WEBSITES")
        websites = f.get("website", [])
        emails = f.get("email", [])
        notes = list(f.get("source", []))
        if emails[1:]:
            notes.append("Other emails: " + ", ".join(emails[1:]))
        if websites[1:]:
            notes.append("Other links: " + ", ".join(websites[1:]))
        record = {
            "name": name,
            "description": "\n".join(f.get("description", [])),
            "category": (f.get("category") or [""])[0] or d.section,
            "phone": " / ".join(f.get("phone", [])),
            "email": emails[0] if emails else "",
            "website": websites[0] if websites else "",
            "address": "; ".join(f.get("address", [])),
            "tags": ", ".join(f.get("tags", [])),
            "acronym": (f.get("acronym") or [""])[0],
            "subcategory": (f.get("subcategory") or [""])[0],
            "priority": (f.get("priority") or [""])[0],
            "sourceNote": "; ".join(notes),
            "raw": "\n".join(d.raw[i] for i in sorted(d.raw)),
            "line": min(d.lines) if d.lines else 0,
            "format": d.format,
            "issues": d.issues,
        }
        identity = re.sub(r"\W+", "", name.lower())
        keys = [(identity, "w", url_key(u)) for u in websites] + [(identity, "e", e.lower()) for e in emails] \
            + [(identity, "p", phone_key(p)) for p in f.get("phone", [])]
        if not keys and identity:
            keys = [(identity, "raw", record["raw"])]
        prior = next((owners[k] for k in keys if identity and k in owners), None)
        if prior is not None:
            target = records[prior]
            for field in ("description", "category", "phone", "email", "website", "address", "tags", "acronym"):
                if not target[field] and record[field]:
                    target[field] = record[field]
            duplicates.append({"line": record["line"], "name": name, "mergedIntoLine": target["line"], "raw": record["raw"]})
            continue
        for k in keys:
            owners[k] = len(records)
        records.append(record)

    if len(records) >= MAX_RECORDS:
        parser.warnings.append(f"Only the first {MAX_RECORDS} records were read.")
    # Last safety net: a line holding something that looks like a phone, email or
    # link which appears nowhere in the result is reported, whatever consumed it.
    kept = json.dumps([records, duplicates, parser.unassigned], ensure_ascii=False).lower().replace("\\/", "/")
    listed = {u["line"] for u in parser.unassigned}
    for index, line in enumerate(parser.lines, 1):
        if index not in listed and any(v.rstrip(".,;:").lower() not in kept for v in LOOSE_CONTACT_RE.findall(line)):
            parser.unassigned.append({"line": index, "text": line})

    parser.unassigned.sort(key=lambda u: u["line"])
    return {"records": records, "unassigned": parser.unassigned, "duplicates": duplicates,
            "warnings": parser.warnings, "lines": sum(1 for x in parser.lines if x.strip())}


def main(argv: list[str]) -> int:
    try:
        data = open(argv[0], "rb").read() if argv else sys.stdin.buffer.read()
        result: dict[str, Any] = {"ok": True, **parse(data)}
    except ValueError as error:
        result = {"ok": False, "error": str(error)}
    sys.stdout.write(json.dumps(result, ensure_ascii=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
