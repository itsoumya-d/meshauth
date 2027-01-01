use validate_rubric::*;

#[test]
fn normal_weighted_rubric_passes() {
    let checks = vec![
        RubricCheck {
            id: "a".to_string(),
            weight: 40,
        },
        RubricCheck {
            id: "b".to_string(),
            weight: 60,
        },
    ];
    let cfg = validate_rubric(80, checks.clone()).expect("valid rubric");
    assert_eq!(cfg.pass_threshold, 80);
    assert_eq!(cfg.checks, checks);
}

#[test]
fn empty_checks_is_refused() {
    assert_eq!(validate_rubric(80, vec![]), Err(RubricError::EmptyChecks));
}

#[test]
fn invalid_negative_and_over_limit_threshold() {
    let checks = vec![RubricCheck {
        id: "a".to_string(),
        weight: 100,
    }];
    assert_eq!(
        validate_rubric(-1, checks.clone()),
        Err(RubricError::InvalidThreshold(-1))
    );
    assert_eq!(
        validate_rubric(101, checks),
        Err(RubricError::InvalidThreshold(101))
    );
}

#[test]
fn zero_and_limit_thresholds_pass() {
    let checks = vec![RubricCheck {
        id: "a".to_string(),
        weight: 100,
    }];
    assert_eq!(
        validate_rubric(0, checks.clone()).unwrap().pass_threshold,
        0
    );
    assert_eq!(validate_rubric(100, checks).unwrap().pass_threshold, 100);
}

#[test]
fn invalid_zero_weight_and_wrong_sum_are_refused() {
    let zero_w = vec![RubricCheck {
        id: "z".to_string(),
        weight: 0,
    }];
    assert_eq!(
        validate_rubric(50, zero_w),
        Err(RubricError::NonPositiveWeight(0))
    );

    let bad_sum = vec![
        RubricCheck {
            id: "a".to_string(),
            weight: 30,
        },
        RubricCheck {
            id: "b".to_string(),
            weight: 30,
        },
    ];
    assert_eq!(
        validate_rubric(50, bad_sum),
        Err(RubricError::InvalidWeightSum(60))
    );
}

#[test]
fn overflow_weight_sum_is_refused_without_panic() {
    let checks = vec![
        RubricCheck {
            id: "a".to_string(),
            weight: i64::MAX,
        },
        RubricCheck {
            id: "b".to_string(),
            weight: 1,
        },
    ];
    assert_eq!(
        validate_rubric(50, checks),
        Err(RubricError::WeightOverflow)
    );
}

#[test]
fn unicode_check_ids_are_preserved() {
    let checks = vec![
        RubricCheck {
            id: "prüfung_é".to_string(),
            weight: 40,
        },
        RubricCheck {
            id: "検証_1".to_string(),
            weight: 60,
        },
    ];
    let cfg = validate_rubric(50, checks.clone()).expect("unicode ids valid");
    assert_eq!(cfg.checks, checks);
}
