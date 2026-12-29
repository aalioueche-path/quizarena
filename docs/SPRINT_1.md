# Sprint 1 Report — Week 1 to Week 2

## Objectives

Finalize the architecture, database model, authentication, core role routes, and UML conception.

## Completed work

- React/FastAPI project structure and Docker environment.
- JWT authentication, RBAC, password reset, and account settings.
- Database models and initial migrations.
- Quiz/question/category entities and first UML diagrams.
- Seed data and public/role-specific navigation.

## Obstacles

- Keeping server-side timer and random question selection consistent required explicit UTC handling and atomic submission updates.
- Free-hosting constraints required environment-only configuration and no local file storage.

## Changement de Cap et Leçons Apprises

The team shifted timing-critical validation entirely to the backend instead of relying on browser countdown state. This became the authoritative design for submissions and expiry handling.
