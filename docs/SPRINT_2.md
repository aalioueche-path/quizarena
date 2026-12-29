# Sprint 2 Report — Week 3 to Week 4

## Objectives

Complete quiz execution, CSV/JSON and Open Trivia DB imports, reports, deployment, tests, CI, and documentation.

## Completed work

- Manual and random quiz modes, autosave, scoring, leaderboard, results and analytics.
- Dirty-file import preview and rejected-row reports.
- Open Trivia DB preview/save integration with timeout and cache.
- Six UML diagrams, ADR, deployment guide, Docker support, and CI workflow.
- Unit and integration tests plus frontend build validation.

## Obstacles

- External APIs can be slow or unavailable, so backend timeout and normalized error handling were required.
- Mobile responsiveness and cold starts needed explicit loading and waiting states.

## Changement de Cap et Leçons Apprises

The team added preview-before-save for external imports to avoid silently persisting malformed or duplicate questions. The final sprint prioritized operational robustness and evidence in documentation over optional presentation features.
