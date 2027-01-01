//! Validates rubric pass thresholds and positive check weights summing to 100. The Rust version of `validateRubric` in `src/verify-repair.ts`.
#![forbid(unsafe_code)]

use std::fmt;

/// A single weighted check entry inside a rubric configuration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RubricCheck {
    /// Identifier of the rubric check.
    pub id: String,
    /// Positive integer weight of the check.
    pub weight: i64,
}

/// Validated rubric configuration whose check weights sum to 100.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RubricConfig {
    /// Pass score threshold between 0 and 100 inclusive.
    pub pass_threshold: i64,
    /// Non-empty list of validated weighted checks.
    pub checks: Vec<RubricCheck>,
}

/// Error returned when a rubric fails structural or arithmetic validation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RubricError {
    /// The checks list was empty.
    EmptyChecks,
    /// The pass threshold was outside `0..=100`.
    InvalidThreshold(i64),
    /// A check had a zero or negative weight.
    NonPositiveWeight(i64),
    /// Summing check weights overflowed `i64`.
    WeightOverflow,
    /// The check weights did not sum to exactly 100.
    InvalidWeightSum(i64),
}

impl fmt::Display for RubricError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::EmptyChecks => write!(f, "Rubric must define non-empty checks array"),
            Self::InvalidThreshold(v) => {
                write!(f, "passThreshold must be between 0 and 100 (got {v})")
            }
            Self::NonPositiveWeight(w) => {
                write!(f, "Each rubric check requires positive weight (got {w})")
            }
            Self::WeightOverflow => write!(f, "Rubric check weight sum overflowed i64"),
            Self::InvalidWeightSum(sum) => {
                write!(f, "Rubric check weights must sum to 100 (got {sum})")
            }
        }
    }
}

impl std::error::Error for RubricError {}

/// Validate a rubric pass threshold and weighted checks using checked `i64` arithmetic.
pub fn validate_rubric(
    pass_threshold: i64,
    checks: Vec<RubricCheck>,
) -> Result<RubricConfig, RubricError> {
    if checks.is_empty() {
        return Err(RubricError::EmptyChecks);
    }
    if !(0..=100).contains(&pass_threshold) {
        return Err(RubricError::InvalidThreshold(pass_threshold));
    }
    let mut sum: i64 = 0;
    for check in &checks {
        if check.weight <= 0 {
            return Err(RubricError::NonPositiveWeight(check.weight));
        }
        sum = sum
            .checked_add(check.weight)
            .ok_or(RubricError::WeightOverflow)?;
    }
    if sum != 100 {
        return Err(RubricError::InvalidWeightSum(sum));
    }
    Ok(RubricConfig {
        pass_threshold,
        checks,
    })
}
