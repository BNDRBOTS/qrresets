import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  canonicalizeResourceCandidate,
  tolerantResourceMapping,
  validateContactCandidates,
  normalizeTags,
} from "../src/lib/resource-ingestion-core.mjs";
import { classifyCategory } from "../src/lib/ingestion-classifier.mjs";

// Real-world text arrives through admins pasting from Word, PDFs, email and
// web pages. Every case below is built from characters those tools actually
// emit (U+2011 non-breaking hyphen, U+2019 apostrophe, U+201C/D quotes,
// U+200B zero-width space, U+2026 ellipsis, U+00A0 space). Gold rows are the
// packaged dataset's own 114 verified listings (prisma/verified-resources.json).

const NBH = "\u2011"; // non-breaking hyphen (Word/PDF)
const ZWSP = "\u200b"; // zero-width space
const LQ = "\u201C"; // left double quote
const RQ = "\u201D"; // right double quote
const ELL = "\u2026"; // ellipsis
const NBSP = "\u00a0";

function read(content) {
  const result = spawnSync("python3", ["verifier/ingest.py"], { input: content, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function validate(raw) {
  const { canonical } = canonicalizeResourceCandidate(raw);
  return validateContactCandidates(canonical);
}

// ---------------------------------------------------------------- unified text

test("phone pasted with U+2011 non-breaking hyphens validates end to end (Python reader + JS gates)", () => {
  const document = read(`Name: Test Child Advocacy\nPhone: 480${NBH}264${NBH}5111\n`);
  assert.equal(document.records.length, 1);
  const mapped = tolerantResourceMapping(
    Object.fromEntries(Object.entries(document.records[0]).filter(([key, value]) => value !== "" && key !== "raw" && key !== "issues")),
  );
  const result = validate(mapped);
  assert.equal(result.phoneNormalized, "4802645111");
  assert.deepEqual(result.issues, []);
});

test("email with an embedded zero-width space is repaired, not rejected", () => {
  const result = validate({ name: "X", email: `help@exam${ZWSP}ple.org` });
  assert.deepEqual(result.issues, []);
  assert.equal(result.canonical.email, "help@example.org");
});

test("website wrapped in curly quotes is repaired, not rejected", () => {
  const result = validate({ name: "X", website: `${LQ}https://www.example.org${RQ}` });
  assert.deepEqual(result.issues, []);
  assert.equal(result.canonical.website, "https://www.example.org");
});

test("website pasted with a trailing sentence period loses the artifact", () => {
  const result = validate({ name: "X", website: "https://www.example.org." });
  assert.deepEqual(result.issues, []);
  assert.equal(result.canonical.website, "https://www.example.org");
});

test("website pasted with a trailing ellipsis loses the artifact", () => {
  const result = validate({ name: "X", website: `https://www.example.org/about${ELL}` });
  assert.deepEqual(result.issues, []);
  assert.equal(result.canonical.website, "https://www.example.org/about");
});

test("phone pasted with non-breaking spaces validates end to end", () => {
  const document = read(`Name: Test Org\nPhone: (480)${NBSP}264${NBSP}5111\n`);
  const mapped = tolerantResourceMapping(
    Object.fromEntries(Object.entries(document.records[0]).filter(([key, value]) => value !== "" && key !== "raw" && key !== "issues")),
  );
  const result = validate(mapped);
  assert.equal(result.phoneNormalized, "4802645111");
  assert.deepEqual(result.issues, []);
});

// ------------------------------------------------------------------ classifier
// Gold rows transcribed verbatim from prisma/verified-resources.json; expected
// slugs are that dataset's own categories. Synthetic misfire/abstain cases are
// labelled as such.

const GOLD = [
  // name + description (+ tags when the row needs them) -> expected slug
  ["Cantor Law Group. Law firm previously supplied as a possible resource. Cantor Law Group, attorney, firm", "attorneys-firms"],
  ["Cohen Family Law. Family-law firm previously supplied as a possible resource. Cohen Family Law, attorney, firm", "attorneys-firms"],
  ["Bring Sean Home Foundation. Foundation advocating for left-behind parents in international family-abduction cases.", "child-abduction"],
  ["National Center for Missing & Exploited Children. National clearinghouse and 24/7 reporting line for missing and exploited children. Family Abduction legal technical assistance for wrongful taking, retention, or concealment of children.", "child-abduction"],
  ["A New Leaf Domestic Violence Services.", "domestic-violence-family-violence"],
  ["Battered Women\u2019s Justice Project.", "domestic-violence-family-violence"],
  ["Arizona Domestic Violence Legal Assistance Project (DV-LAP).", "domestic-violence-family-violence"],
  ["California Protective Parents Association.", "protective-parent-family-court"],
  ["Connecticut Protective Moms.", "protective-parent-family-court"],
  ["Arizona SHIP / Arizona State Health Insurance Assistance Program. Arizona State Health Insurance Assistance Program providing free Medicare counseling. health insurance, Medicare counseling", "disability-medical-advocacy"],
  ["2Gether-International – Disabled Founder Accelerator. Startup accelerator run by and for entrepreneurs with disabilities, offering founder cohorts, mentorship, peer community, business education, and cohort-specific funding opportunities.", "disability-medical-advocacy"],
  ["Alcoholics Anonymous - Phoenix Intergroup. Phoenix-area Alcoholics Anonymous intergroup and 24-hour help line.", "disability-medical-advocacy"],
  ["Modest Needs Foundation – Independent Living Grant. Fixed maximum grant of $750 for qualifying households. utility shutoff, transportation, Independent Living Grant", "housing-financial-aid"],
  ["Lyme Treatment Foundation. Grant recipients may receive up to $4,000 USD to cover treatment costs with a Lyme literate physician.", "lyme-co-infections"],
  ["Arizona Crime Victims Compensation Board — crime victim compensation fund and victim assistance.", "victim-rights-compensation"],
  ["Institute for Psychological Safety — gaslighting, darvo, institutional betrayal response.", "gaslighting-darvo-institutional-betrayal"],
  ["Fathers\u2019 Rights Movement — fathers\u2019 rights, equal parenting, parental alienation advocacy.", "parental-alienation-fathers-rights"],
  ["A New Leaf (DV Hotline).", "domestic-violence-family-violence"],
];

for (const [text, expected] of GOLD) {
  test(`classifier: ${JSON.stringify(text.slice(0, 48))} -> ${expected}`, () => {
    const result = classifyCategory(text);
    assert.equal(result.slug, expected, `reasons: ${JSON.stringify(result.reasons)}`);
    assert.ok(result.reasons.length > 0, "confident decision must carry its reasons");
    assert.ok(result.confidence > 0 && result.confidence <= 1);
  });
}

test("classifier: homeless shelter with rental assistance is housing, not domestic violence", () => {
  // Today's first-match rule maps any text containing "shelter" to domestic-violence-family-violence.
  const result = classifyCategory(
    "Emergency homeless shelter offering rental assistance and utility shutoff prevention.",
  );
  assert.equal(result.slug, "housing-financial-aid");
});

test("classifier: pro bono family law firm is an attorney group, not bare pro bono", () => {
  const result = classifyCategory("Pro bono family law firm serving low-income clients.");
  assert.equal(result.slug, "attorneys-firms");
});

test("classifier: Legal Services Corporation with court access is legal aid", () => {
  const result = classifyCategory("Legal Services Corporation — pro bono court access, legal aid society.");
  assert.equal(result.slug, "legal-aid-court-access");
});

test("classifier: unclassifiable text abstains instead of guessing", () => {
  assert.equal(classifyCategory("Community Resource Guide 2026 — reference card.").slug, "");
  assert.equal(classifyCategory("The Springfield Knitting Circle.").slug, "");
  const result = classifyCategory("Community Resource Guide 2026 — reference card.");
  assert.deepEqual(result.reasons, []);
  assert.equal(result.confidence, 0);
});

test("canonicalization routes an unlabeled record with clear housing wording to housing (not DV)", () => {
  // Today's fallback maps the word "shelter" to domestic-violence-family-violence.
  const { canonical } = canonicalizeResourceCandidate({
    name: "Community Housing Hub",
    description: "Emergency homeless shelter offering rental assistance.",
  });
  assert.equal(canonical.category, "housing-financial-aid");
});

// --------------------------------------------------------------------- tags

test("legacy import cruft tags are dropped and tags are deduped", () => {
  assert.equal(
    normalizeTags("master_extract, behavioral_medical, Domestic Violence, must_get, domestic violence"),
    "Domestic Violence",
  );
  assert.equal(normalizeTags(["master_extract", "Housing", "CSV_RESOURCE"]), "Housing");
});
