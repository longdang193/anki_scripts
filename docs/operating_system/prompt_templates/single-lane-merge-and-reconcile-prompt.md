# Single Lane Merge And Reconcile

## Purpose

Use this prompt when one lane is ready for closure and needs evidence-first reconciliation before any merge, push, or PR action.

## Required Inputs

- lane branch name
- target branch name
- authoritative spec path
- authoritative plan path
- execution-context or handoff artifact path
- fresh verification command list

## Reconciliation Checklist

- [ ] Spec status is current and not stale
- [ ] Plan status is current and not stale
- [ ] Execution-context or handoff artifact exists
- [ ] Completed implementation steps are marked `- [x]`
- [ ] Verification lines are marked `- [x]`
- [ ] Zero unresolved `- [ ]` items remain
- [ ] No required section is empty
- [ ] Repo branch state matches lane workflow

## Verification Checklist

- [ ] Run all required automated checks fresh
- [ ] Record command, exit code, and outcome
- [ ] Run required manual checks or explicitly de-scope them with approval

## Merge Gate

Do not perform PR, merge, or push until every checklist item above is `- [x]`.

## Closure Report

Return:
- readiness summary
- remaining blockers
- exact files touched during reconciliation
- merge/push proof when gate passes
