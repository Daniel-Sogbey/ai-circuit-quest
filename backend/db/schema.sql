CREATE TABLE
    IF NOT EXISTS interaction_logs (
        id BIGSERIAL PRIMARY KEY,
        student_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        prediction TEXT,
        actual_result TEXT,
        payload JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW ()
    );

CREATE INDEX IF NOT EXISTS idx_interaction_logs_student_id ON interaction_logs (student_id, created_at DESC);

CREATE TABLE
    IF NOT EXISTS events (
        id BIGSERIAL PRIMARY KEY,
        session_id TEXT NOT NULL,
        student_id TEXT,
        event_type TEXT NOT NULL,
        state TEXT,
        ai_message TEXT,
        level_id TEXT,
        attempt_count INT,
        success_flag BOOLEAN,
        predicted_value DOUBLE PRECISION,
        actual_value DOUBLE PRECISION,
        prediction_error DOUBLE PRECISION,
        reasoning_text TEXT,
        misconception_tags TEXT[],
        payload JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW ()
    );

ALTER TABLE events ADD COLUMN IF NOT EXISTS predicted_value DOUBLE PRECISION;
ALTER TABLE events ADD COLUMN IF NOT EXISTS actual_value DOUBLE PRECISION;
ALTER TABLE events ADD COLUMN IF NOT EXISTS prediction_error DOUBLE PRECISION;
ALTER TABLE events ADD COLUMN IF NOT EXISTS reasoning_text TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS misconception_tags TEXT[];

CREATE INDEX IF NOT EXISTS idx_events_session ON events (session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_events_event_type ON events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_events_level ON events (level_id, created_at DESC);