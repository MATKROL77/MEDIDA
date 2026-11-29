import assert from "node:assert/strict";
import { test } from "node:test";

import { setQuiet, stillnessOf } from "../src/stillness.ts";

test("la señal de quieto es una por lienzo y avisa solo cuando cambia", () => {
  const a = {};
  const b = {};
  const heard: boolean[] = [];
  stillnessOf(a).listeners.add((q) => heard.push(q));
  assert.equal(stillnessOf(a).quiet, false);
  setQuiet(a, true);
  setQuiet(a, true);
  assert.equal(stillnessOf(a).quiet, true);
  assert.equal(stillnessOf(b).quiet, false);
  setQuiet(a, false);
  assert.deepEqual(heard, [true, false]);
});
