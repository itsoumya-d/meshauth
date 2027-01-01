// Runs the original `validateRubric` of this repo and writes fixtures/validate_rubric.json.
// The Rust core in rust/validate_rubric must give the same answer for every case.
import { mkdirSync, writeFileSync } from "node:fs";
import * as original from "../src/verify-repair.ts";

const validateRubric = original.validateRubric ?? original.default?.validateRubric;

// Each case: ["short_name", [first argument, second argument, ...]].
const CASES = [
  ["single_check_pass", [{ passThreshold: 80, checks: [{ id: "a", weight: 100 }] }]],
  ["two_equal_checks", [{ passThreshold: 75, checks: [{ id: "a", weight: 50 }, { id: "b", weight: 50 }] }]],
  ["three_weighted_checks", [{ passThreshold: 85, checks: [{ id: "a", weight: 20 }, { id: "b", weight: 30 }, { id: "c", weight: 50 }] }]],
  ["four_checks_custom_fields", [{ version: "1.0", passThreshold: 90, checks: [{ id: "rp", weight: 25 }, { id: "ts", weight: 25 }, { id: "meta", weight: 25 }, { id: "cred", weight: 25 }] }]],
  ["five_checks_uneven", [{ passThreshold: 60, checks: [{ id: "c1", weight: 10 }, { id: "c2", weight: 15 }, { id: "c3", weight: 20 }, { id: "c4", weight: 25 }, { id: "c5", weight: 30 }] }]],
  ["unicode_check_id", [{ passThreshold: 50, checks: [{ id: "prüfung_é", weight: 40 }, { id: "検証_1", weight: 60 }] }]],
  ["empty_checks", [{ passThreshold: 80, checks: [] }]],
  ["zero_threshold", [{ passThreshold: 0, checks: [{ id: "a", weight: 100 }] }]],
  ["limit_threshold_100", [{ passThreshold: 100, checks: [{ id: "a", weight: 100 }] }]],
  ["negative_threshold", [{ passThreshold: -1, checks: [{ id: "a", weight: 100 }] }]],
  ["invalid_weight_sum", [{ passThreshold: 80, checks: [{ id: "a", weight: 40 }, { id: "b", weight: 40 }] }]],
  ["invalid_non_object", ["not-an-object"]],
];

// Calls the original function with the arguments of one case.
function call(args) {
  return validateRubric(...args);
}

const cases = CASES.map(([name, args]) => {
  const given = JSON.parse(JSON.stringify(args));
  try {
    return { name, args: given, expected: call(args) ?? null };
  } catch (error) {
    return { name, args: given, error: error.name };
  }
});
const data = { unit: "validate_rubric", source: "src/verify-repair.ts:validateRubric", cases };
mkdirSync(new URL("../fixtures/", import.meta.url), { recursive: true });
writeFileSync(new URL("../fixtures/validate_rubric.json", import.meta.url), JSON.stringify(data, null, 2) + "\n");
process.stdout.write(`${cases.length} cases written to fixtures/validate_rubric.json\n`);
