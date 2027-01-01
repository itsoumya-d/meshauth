# Notes: validate_rubric

Validates rubric pass thresholds (`0..=100`) and positive weighted check lists summing to exactly 100 using safe Rust and zero runtime dependencies.

## Design decisions

1. Used `i64` with `checked_add` for weight summation so extreme inputs return `RubricError::WeightOverflow` instead of wrapping or panicking.
2. Returned a typed `RubricError` enum implementing `Display` and `std::error::Error` with one variant per refusal condition matching `src/verify-repair.ts`.
3. Kept `#![forbid(unsafe_code)]` and standard-library-only dependencies in the crate, isolating JSON decoding strictly inside `tests/parity.rs`.

## Interviewer questions

1. Q: Why use `i64::checked_add` instead of plain `+`?
   A: In debug builds plain addition panics on overflow and in release builds it silently wraps; `checked_add` always returns an explicit `WeightOverflow` error.
2. Q: How do you guarantee parity with the TypeScript original?
   A: `scripts/native_fixtures.mjs` runs `validateRubric` directly to generate `fixtures/validate_rubric.json`, and `tests/parity.rs` compares every case against the Rust crate.
3. Q: Why does the crate avoid `unwrap`, `expect`, and `panic`?
   A: Library validation code should report malformed inputs through `Result<RubricConfig, RubricError>` so callers decide how to handle failures.
