// Pasted text arrives from Word, PDFs, email and web pages. This module maps
// the characters those tools emit (U+2010..U+2212 dashes, U+2018/2019/201C/201D
// quotes, U+00A0/U+202F family spaces, U+200B..U+200D zero-widths, U+00AD soft
// hyphen, U+2026 ellipsis) onto their plain equivalents, then collapses all
// remaining format oddities with NFKC. It is deliberately exhaustive but
// conservative: nothing is deleted that can carry meaning in a contact record.

const DASHES = /[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g; // ‐ ‑ ‒ – — ― −
const APOSTROPHES = /[\u2018\u2019\u201A\u201B]/g; // ‘ ’ ‚ ‛
const DOUBLE_QUOTES = /[\u201C\u201D\u201E\u201F]/g; // “ ” „ ‟
const SPACES = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g; // NBSP, thin/hair/en/em spaces, figure space
const ZERO_WIDTH = /[\u200B\u200C\u200D\u2060\uFEFF\u00AD]/g; // ZWSP, ZWNJ, ZWJ, word joiner, BOM/ZWNBSP, soft hyphen
const ELLIPSIS = /\u2026/g; // …

/** Normalize pasted text: unify dashes, quotes, spaces; strip zero-widths. */
export function normalizePastedText(value) {
  const input = value == null ? "" : String(value);
  const mapped = input
    .replace(DASHES, "-")
    .replace(APOSTROPHES, "'")
    .replace(DOUBLE_QUOTES, '"')
    .replace(SPACES, " ")
    .replace(ZERO_WIDTH, "")
    .replace(ELLIPSIS, "...");
  // NFKC resolves ligatures (ﬁ->fi), fullwidth digits, etc. safely for parsing.
  return mapped.normalize("NFKC");
}

/** Strip wrap-around quote characters and trailing sentence punctuation a paste can carry. */
export function trimPastedUrl(value) {
  return String(value)
    .replace(/^[\s"'`“”‘’<(]+/, "")
    .replace(/[\s"'`“”‘’>).,;:!?…]+$/, "");
}
