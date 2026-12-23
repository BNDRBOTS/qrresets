"""Adversarial tests for verifier/ingest.py. Run: python3 -m unittest tests/test_ingest.py"""
import json
import random
import sys
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "verifier"))
import ingest  # noqa: E402


def run(text):
    return ingest.parse(text.encode() if isinstance(text, str) else text)


def by_name(result):
    return {r["name"]: r for r in result["records"]}


class Plausible(unittest.TestCase):
    """The shapes people actually paste and upload."""

    def check(self, result, name, **expected):
        records = by_name(result)
        self.assertIn(name, records, sorted(records))
        for field, value in expected.items():
            self.assertEqual(records[name][field], value, f"{name}.{field}")

    def test_labelled_blocks(self):
        r = run("Name: Alpha Aid\nPhone: (602) 555-0101\nWebsite: alpha.org\n\nName: Beta Aid\nEmail: hi@beta.org\n")
        self.assertEqual(len(r["records"]), 2)
        self.check(r, "Alpha Aid", phone="(602) 555-0101", website="alpha.org")
        self.check(r, "Beta Aid", email="hi@beta.org")

    def test_title_then_fields_without_name_label(self):
        r = run("Alpha Aid\nPhone: 602-555-0101\n\nBeta Aid\n602-555-0102\nbeta.org\n")
        self.assertEqual(set(by_name(r)), {"Alpha Aid", "Beta Aid"})
        self.check(r, "Beta Aid", phone="602-555-0102", website="beta.org")

    def test_blank_line_between_name_and_details(self):
        r = run("Name: Alpha Aid\n\nPhone: 602-555-0101\n\nWebsite: alpha.org\n")
        self.assertEqual(len(r["records"]), 1)
        self.check(r, "Alpha Aid", phone="602-555-0101", website="alpha.org")

    def test_markdown_headings_and_section_category(self):
        r = run("# Housing\n\n## Hope House\nWe help families stay housed.\n- Phone: 602-555-0111\n- Website: [Hope](https://hope.org/a_(b))\n\n## Safe Roof\n**Email:** info@saferoof.org\n")
        self.assertEqual(set(by_name(r)), {"Hope House", "Safe Roof"})
        self.check(r, "Hope House", category="Housing", website="https://hope.org/a_(b)", description="We help families stay housed.")
        self.check(r, "Safe Roof", category="Housing", email="info@saferoof.org")

    def test_bullets_inline(self):
        r = run("- Legal Line — 602-555-0113 — https://legal.example.org\n- Second Line: 602-555-0114\n- Third Org (https://third.org)\n")
        self.assertEqual(len(r["records"]), 3, r["records"])
        self.check(r, "Second Line", phone="602-555-0114")

    def test_nested_bullets_belong_to_parent(self):
        r = run("- Alpha Aid\n  - Phone: 602-555-0101\n  - alpha.org\n- Beta Aid\n  - 602-555-0102\n")
        self.assertEqual(set(by_name(r)), {"Alpha Aid", "Beta Aid"})
        self.check(r, "Alpha Aid", phone="602-555-0101", website="alpha.org")

    def test_numbered_bold_list(self):
        r = run("1. **Ability Org** - helps people. Call (602) 555-0131 or visit [site](https://ab.org).\n2. **Care Org** - care@care.org\n")
        self.assertEqual(set(by_name(r)), {"Ability Org", "Care Org"})
        self.check(r, "Care Org", email="care@care.org", description="")

    def test_csv_multiline_and_quoted_commas(self):
        r = run('Name,Phone,Website,Description\n"One, Inc.",602-555-0121,one.org,"Multi\nline, kept"\nTwo,602-555-0122,two.org,x\n')
        self.check(r, "One, Inc.", description="Multi\nline, kept")
        self.check(r, "Two", phone="602-555-0122")

    def test_tsv_and_pipe(self):
        for sep in ("\t", "|", ";"):
            r = run(sep.join(["Organization", "Phone", "URL"]) + "\n" + sep.join(["Org A", "602-555-0101", "a.org"]) + "\n")
            self.check(r, "Org A", phone="602-555-0101", website="a.org")

    def test_bad_quote_does_not_swallow_rows(self):
        r = run('name,phone,description\nA Org,602-555-0101,"never closed\nB Org,602-555-0102,fine\nC Org,602-555-0103,fine\n')
        self.assertTrue({"B Org", "C Org"} <= set(by_name(r)), r["records"])
        self.assertIn("UNTERMINATED_QUOTE", by_name(r)["A Org"]["issues"])

    def test_json_shapes(self):
        rows = [{"Organization Name": "A", "contact": {"phone": "602-555-0101", "url": "a.org"}}, {"name": "B", "emails": None, "email": "b@b.org"}]
        for doc in (rows, {"resources": rows}, {"Housing": rows}):
            r = run(json.dumps(doc))
            self.check(r, "A", phone="602-555-0101", website="a.org")
            self.check(r, "B", email="b@b.org")
        self.assertEqual(run(json.dumps({"Housing": rows}))["records"][0]["category"], "Housing")

    def test_jsonl_with_bad_line_keeps_every_record(self):
        r = run('{"name":"Alpha","phone":"602-555-0101"}\n{"name":"Beta","url":"https://beta.org"}\n{name:"Gamma",phone:"(602) 555-0103",}\n{"name":"Delta","email":"d@delta.org"}\n')
        self.assertEqual(set(by_name(r)), {"Alpha", "Beta", "Gamma", "Delta"})
        # With the pinned json-repair package the line is repaired; without it the
        # line is kept as unreadable. Either way it can never pass as clean.
        try:
            import json_repair  # noqa: F401
            code = "REPAIRED_FROM_MALFORMED_JSON"
        except ImportError:
            code = "UNREADABLE_JSON_BLOCK"
        self.assertIn(code, by_name(r)["Gamma"]["issues"])
        self.assertEqual(by_name(r)["Alpha"]["issues"], [])

    def test_truncated_json_is_never_silent_or_clean(self):
        r = run('[{"name":"Alpha","phone":"602-555-0101"},\n{"name":"Beta","phone":"602-555-01')
        everything = json.dumps(r)
        self.assertIn("Alpha", everything)
        self.assertIn("Beta", everything)
        for record in r["records"]:
            self.assertTrue(record["issues"])

    def test_broken_object_does_not_eat_the_next(self):
        r = run('{"name":"Broken","phone":"602-555-0101"\n{"name":"Fine","phone":"602-555-0102"}\n')
        self.assertEqual(set(by_name(r)), {"Broken", "Fine"})

    def test_everything_mixed_in_one_file(self):
        r = run("""# Housing

Hope House
Phone: 602-555-0111
Website: hopehouse.org
We help families.

{"name": "Json In Middle", "phone": "602-555-0112",}

- Legal Line — 602-555-0113 — https://legal.example.org
- Second Line — 602-555-0114

| Name | Phone | Website |
|---|---|---|
| Table Org | 602-555-0115 | table.org |

Name,Phone,Email
Comma Org,602-555-0116,c@comma.org

```json
[{"name":"Fenced Org","website":"fenced.org"}]
```

<br>

## Legal Aid
### Heading Org
602-555-0117
""")
        self.assertEqual(sorted(by_name(r)), sorted(["Hope House", "Json In Middle", "Legal Line", "Second Line",
                                                      "Table Org", "Comma Org", "Fenced Org", "Heading Org"]), r)
        self.check(r, "Hope House", description="We help families.", category="Housing")
        self.check(r, "Heading Org", category="Legal Aid", phone="602-555-0117")

    def test_xml(self):
        r = run("<resources><resource><name>A &amp; B</name><phone>602-555-0101</phone></resource></resources>")
        self.check(r, "A & B", phone="602-555-0101")


class Fidelity(unittest.TestCase):
    def test_words_are_not_changed(self):
        sentence = "We don't turn anyone away — ever. 100% free; se habla español (L–V, 9–5)."
        r = run(f"Name: O'Brien & Sons Advocacy\nDescription: {sentence}\nPhone: 602-555-0101\n")
        self.assertEqual(r["records"][0]["name"], "O'Brien & Sons Advocacy")
        self.assertEqual(r["records"][0]["description"], sentence)

    def test_underscores_and_asterisks_inside_urls_and_emails(self):
        r = run("Name: A\nWebsite: https://a.org/x__y__z?q=1&b=2\nEmail: first__last@a.org\n")
        self.assertEqual(r["records"][0]["website"], "https://a.org/x__y__z?q=1&b=2")
        self.assertEqual(r["records"][0]["email"], "first__last@a.org")

    def test_vanity_short_and_extension_numbers(self):
        r = run("Name: A\nPhone: 1-800-THE-LOST\n\nName: B\nHotline: 988\n\nName: C\nPhone: (602) 555-0101 ext. 204\n")
        self.assertEqual([x["phone"] for x in r["records"]], ["1-800-THE-LOST", "988", "(602) 555-0101 ext. 204"])

    def test_numbers_inside_urls_are_not_phones(self):
        r = run("Name: A\nWebsite: https://facebook.com/groups/6025550101\n")
        self.assertEqual(r["records"][0]["phone"], "")

    def test_encodings(self):
        for data in ("Name: José\nPhone: 602-555-0101".encode("cp1252"), "Name: José\r\nPhone: 602-555-0101".encode("utf-16"),
                     "\ufeffName: José\rPhone: 602-555-0101".encode()):
            self.assertEqual(ingest.parse(data)["records"][0]["name"], "José")

    def test_binary_files_are_refused_with_a_reason(self):
        for data in (b"PK\x03\x04junk", b"%PDF-1.7 junk", b"{\\rtf1 x}", b"ab\x00\x00cd", b"   \n"):
            with self.assertRaises(ValueError):
                ingest.parse(data)

    def test_xml_entity_bomb_is_refused(self):
        with self.assertRaises(ValueError):
            run('<!DOCTYPE a [<!ENTITY x "xx">]><a>&x;</a>')


class Guarantees(unittest.TestCase):
    def test_hostile_input_finishes_quickly(self):
        cases = {"brackets": "[" * 100000 + "]" * 100000, "braces": "{" * 200000, "quotes": "name,phone\n" + '"a\n' * 20000,
                 "dots": "a." * 100000, "stars": "**" * 100000, "ats": "a@" * 100000, "open": "{\n" * 5000}
        for label, text in cases.items():
            started = time.monotonic()
            try:
                run(text)
            except ValueError:
                pass
            self.assertLess(time.monotonic() - started, 10, label)

    def test_short_codes_need_dialling_context(self):
        r = run("Name: A\nDescription: serves 211 families\n\nName: B\nDescription: Dial 211 for help\n\nName: C\n988\n")
        self.assertEqual({x["name"]: x["phone"] for x in r["records"]}, {"A": "", "B": "211", "C": "988"})
        self.assertIn("NO_CONTACT_DETAILS", by_name(r)["A"]["issues"])

    def test_duplicates_are_merged_and_reported(self):
        r = run("Name: A\nPhone: 602-555-0101\n\nName: A\nPhone: 602-555-0101\nEmail: a@a.org\n")
        self.assertEqual(len(r["records"]), 1)
        self.assertEqual(r["records"][0]["email"], "a@a.org")
        self.assertEqual(len(r["duplicates"]), 1)

    def test_same_name_different_contacts_stay_separate(self):
        r = run("Name: Legal Aid\nPhone: 602-555-0101\n\nName: Legal Aid\nPhone: 602-555-0199\n")
        self.assertEqual(len(r["records"]), 2)

    def test_scale_500_mixed_records(self):
        parts, names = [], []
        for n in range(500):
            name, phone, host = f"Org Number {n}", f"602-{200 + n // 100}-{1000 + n}", f"org{n}.org"
            names.append(name)
            parts.append([f"Name: {name}\nPhone: {phone}\nWebsite: {host}",
                          json.dumps({"name": name, "phone": phone, "website": host}),
                          f"## {name}\n{phone}\n{host}",
                          f"- {name} — {phone} — https://{host}"][n % 4])
        r = run("\n\n".join(parts))
        self.assertEqual([x["name"] for x in r["records"]], names)
        for n, record in enumerate(r["records"]):
            self.assertIn(f"-{1000 + n}", record["phone"])
            self.assertIn(f"org{n}.org", record["website"])

    def test_fuzz_no_contact_ever_disappears_and_no_crash(self):
        pieces = ["Name: X{n} Org", "Phone: 602-555-{n:04d}", "u{n}.org", "e{n}@e.org", "", "---", "# Heading {n}",
                  "- bullet {n}", "| a | b |", "|---|---|", "name,phone", "Q{n},602-556-{n:04d}", '{{"name":"J{n}",', "}}",
                  "```", "some prose about things.", '"', "[", "\t", "> quoted {n}"]
        rng = random.Random(1234)
        for _ in range(3000):
            text = "\n".join(rng.choice(pieces).format(n=rng.randrange(10000)) for _ in range(rng.randrange(1, 25)))
            if not text.strip():
                continue
            r = run(text)
            kept = json.dumps(r)
            for field, values in ingest.find_contacts(text).items():
                for value in values:
                    self.assertIn(value.lower().replace("https://", ""), kept.lower(), f"lost {field} {value!r} from:\n{text}")
            sources = "\n".join([x["raw"] for x in r["records"] + r["duplicates"]] + [u["text"] for u in r["unassigned"]])
            for line in text.split("\n"):
                words = [w for w in line.replace('"', " ").split() if w.startswith(("X", "Q")) and w[1:].isdigit()]
                for word in words:
                    self.assertIn(word, sources, text)


class HeaderLookalikes(unittest.TestCase):
    def test_data_line_that_looks_like_a_header_is_not_swallowed(self):
        r = run("Gamma Clinic, 602-96name,phone9-7760, info@org.org, https://site.org\n\nPhone:")
        blob = json.dumps(r)
        self.assertIn("info@org.org", blob)
        self.assertIn("https://site.org", blob)

    def test_header_without_rows_is_reported(self):
        r = run("name,phone\n")
        self.assertIn("name,phone", json.dumps(r["records"]) + json.dumps(r["unassigned"]))


class HeadingWithContacts(unittest.TestCase):
    def test_heading_that_carries_the_details_is_an_entry(self):
        r = run("# Legal- Gamma House — 602-871-7341 — info@org.org — https://site.org\n")
        blob = json.dumps(r["records"])
        for value in ("602-871-7341", "info@org.org", "https://site.org"):
            self.assertIn(value, blob)


if __name__ == "__main__":
    unittest.main()
