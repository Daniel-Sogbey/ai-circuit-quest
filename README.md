# AI Circuit Lab

AI Circuit Lab is an interactive learning and research platform for circuit reasoning.
Students build circuits, predict outcomes, run simulations, and explain their thinking.
The system captures process data (not just right/wrong answers) and uses AI guidance to coach reasoning in real time.

This document explains how to run it, how to use it end-to-end, what data is logged, and why it is useful for research.

## What This System Does

1. Supports a level-based learning flow:
	- Build a circuit
	- Predict total current before simulation
	- Explain reasoning in text
	- Run simulation
	- Compare prediction vs actual
2. Detects lightweight misconceptions from prediction/actual mismatch and reasoning text.
3. Generates event-driven AI coaching prompts based on learner state.
4. Logs rich interaction data for analysis.
5. Exports simulation-run data to CSV for downstream research.

## Quick Start

### Fastest path (Docker, recommended)

```bash
make up-dev
```

Default frontend host port is `5174` in this project.

Useful commands:

```bash
make logs-dev
make down-dev
make up-prod
make logs-prod
make down-prod
```

If you need a different frontend host port:

```bash
HOST_FRONTEND_PORT=5180 make up-dev
```

### Local run without Docker

Backend:

```bash
cd backend
go mod tidy
go run .
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

## Core User Workflow (Student)

1. Open the app and choose a level.
2. Build a valid circuit (battery + components + closed loop).
3. When complete, submit a prediction:
	- Predicted current value
	- Reasoning text (why you think that value is correct)
4. Run simulation.
5. Review feedback:
	- Predicted vs actual current
	- Error magnitude
	- Status label (Correct / Close / Far)
	- AI coaching message
6. Iterate and improve reasoning.

## Teacher/Researcher Workflow

1. Observe live sessions in teacher mode.
2. Track learner state progression and misconceptions.
3. Review per-session interaction logs.
4. Export simulation-run records as CSV.
5. Analyze prediction calibration, conceptual growth, and intervention effects.

## How the Event-Driven Engine Works

The platform runs on explicit interaction events.

Frontend emits events such as:
- `component_added`
- `connection_made`
- `circuit_completed`
- `prediction_submitted`
- `simulation_run`
- `reflection_submitted`

Backend processing flow:
1. `POST /api/event` receives event payload.
2. Backend normalizes key numeric fields:
	- `predicted_value`
	- `actual_value`
	- `reasoning_text`
3. Backend computes:
	- `prediction_error = abs(predicted_value - actual_value)` on simulation runs
4. Backend applies misconception detection rules.
5. Backend generates coaching guidance (LLM when configured, deterministic fallback otherwise).
6. Backend returns updated learner state and guidance.
7. Backend persists data in memory and (optionally) PostgreSQL.

## Misconception Tags (Lightweight)

Current tags include:

- `overestimation_current`
  - Trigger: predicted current is more than 1.5x actual current
- `underestimation_current`
  - Trigger: predicted current is less than 0.5x actual current
- `parallel_current_confusion`
  - Trigger: parallel circuit plus reasoning suggesting same current across branches
- `series_voltage_confusion`
  - Trigger: series circuit plus reasoning implying incorrect voltage behavior

These are intended as analyzable indicators, not final diagnostic labels.

## What Data Gets Logged

### Event-level fields (research-relevant)

- Student/session info: `student_id`, `session_id`
- Learning context: `level_id`, `attempt_count`, `state`, `event_type`
- Prediction data: `predicted_value`, `reasoning_text`
- Simulation data: `actual_value`, `prediction_error`
- AI data: `ai_message`
- Misconception signals: `misconception_tags`
- Outcome signal: `success_flag`
- Timing: `created_at` / event timestamp
- Raw context payload: `payload` (JSON)

### In-memory + DB behavior

- If PostgreSQL is configured, events are written to the `events` table.
- In all cases, interaction logs are stored in memory per session.
- CSV export works even without PostgreSQL by using in-memory records.

## CSV Export for Research

Endpoint:

- `GET /api/export/csv`

CSV includes one row per `simulation_run` event with columns:

- `student_id`
- `session_id`
- `level_id`
- `attempt_count`
- `predicted_value`
- `actual_value`
- `prediction_error`
- `reasoning_text`
- `misconception_tags`
- `success_flag`
- `timestamp`

Example:

```bash
curl -L http://localhost:8080/api/export/csv -o events.csv
```

## Why This Is Useful for Research

This system captures process-based learning signals that are hard to get from final-answer-only systems.

1. Prediction calibration over time
	- Is learner estimation error shrinking across attempts/levels?
2. Conceptual change tracking
	- Are misconception tags decreasing as exposure increases?
3. Reasoning quality evidence
	- How does reasoning text change before and after targeted prompts?
4. AI intervention impact
	- Compare error reduction after different guidance styles/settings.
5. Level difficulty diagnostics
	- Identify where learners stall by level and attempt distribution.
6. Sequence analysis
	- Use event order to study successful vs unsuccessful learning paths.

## Suggested Research Analyses

1. Per-student learning curve
	- Plot `prediction_error` against `attempt_count` and time.
2. Concept mastery proxy
	- Track frequency of each misconception tag across levels.
3. Prompt efficacy
	- Group by guidance style and compare next-attempt improvement.
4. Early warning features
	- Build simple models using first N events to predict later success.
5. Mixed-methods linkage
	- Pair quantitative error trajectories with qualitative reasoning text.

## API Overview

- `GET /api/health`
- `GET /api/levels`
- `POST /api/ai/respond`
- `POST /api/event`
- `POST /api/logs/interaction`
- `GET /api/export/csv`
- `GET /api/teacher/sessions`
- `GET /api/teacher/events` (SSE)
- `GET /api/teacher/sessions/{sessionID}`
- `POST /api/teacher/ai-controls`

## Configuration

Environment variables:

- `PORT` (backend, default `8080`)
- `DATABASE_URL` (enables PostgreSQL persistence)
- `OPENAI_API_KEY` (enables LLM guidance)

Without `OPENAI_API_KEY`, the app still works using deterministic local coaching prompts.

## Project Structure

- `frontend/` React + TypeScript app
- `backend/` Go backend and event engine
- `backend/db/schema.sql` database schema
- `backend/internal/events.go` event handling + misconception detection
- `backend/internal/export.go` simulation CSV export
- `docker-compose.dev.yml` development stack
- `docker-compose.prod.yml` production-like stack
- `Makefile` run/build/log helpers

## Current Limitations

1. Physics model is simplified for learning purposes.
2. Misconception detection is intentionally lightweight heuristic tagging.
3. Reasoning text quality depends on learner input detail.
4. CSV currently focuses on simulation-run granularity.

## Practical Next Steps for Your Study

1. Define your primary outcomes:
	- Error reduction
	- Misconception frequency reduction
	- Time-to-success by level
2. Decide intervention groups:
	- Different AI control settings or prompt styles
3. Run pilot sessions and inspect exported CSV quality.
4. Freeze logging schema before full data collection.
5. Build a small analysis notebook for repeatable reporting.

If you want, the next step can be adding a dedicated Research Protocol section in this README with your exact hypotheses, metrics, and analysis plan template.
