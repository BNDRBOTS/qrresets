import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Design-language contract: the de-noised direction is calm separation —
// surface contrast, not slab shadows or decorative sheens on every card.
// These assertions lock that in so the glow/blur creeping back fails CI.

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");

function shadowToken(name) {
  const matches = [...css.matchAll(new RegExp(`--${name}:\\s*([^;]+);`, "g"))].map((m) => m[1]);
  assert.ok(matches.length >= 2, `expected --${name} defined for both themes, found ${matches.length}`);
  return matches;
}

function pxLengths(value) {
  return [...value.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
}

test("card/panel rest shadow stays a whisper in every theme", () => {
  for (const value of shadowToken("shadow-surface")) {
    const lengths = pxLengths(value);
    assert.ok(lengths.length > 0, `unparseable shadow token: ${value}`);
    assert.ok(
      Math.max(...lengths) <= 12,
      `--shadow-surface exceeds 12px blur/offset and re-introduces slab shadows: ${value}`,
    );
  }
});

test("card/panel hover shadow stays subtle (no glow explosion)", () => {
  for (const value of shadowToken("shadow-surface-hover")) {
    const lengths = pxLengths(value);
    assert.ok(Math.max(...lengths) <= 12, `--shadow-surface-hover too heavy: ${value}`);
  }
});

test("the decorative diagonal sheen is not painted onto every card", () => {
  assert.equal(css.includes("145deg"), false, "decorative 145deg gradient sheen is back in globals.css");
});
