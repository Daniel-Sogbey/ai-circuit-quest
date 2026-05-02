package internal

import "time"

type AIRespondRequest struct {
	Mode         string      `json:"mode"`
	CircuitData  interface{} `json:"circuit_data"`
	StudentInput string      `json:"student_input"`
	Problem      string      `json:"problem"`
}

type AIRespondResponse struct {
	Response string `json:"response"`
}

type InteractionLog struct {
	StudentID         string      `json:"student_id"`
	Mode              string      `json:"mode"`
	Prediction        string      `json:"prediction"`
	ActualResult      string      `json:"actual_result"`
	AIMessages        interface{} `json:"ai_messages"`
	Timestamp         string      `json:"timestamp"`
	CircuitState      interface{} `json:"circuit_state"`
	MisconceptionTags []string    `json:"misconception_tags"`
	LevelID           string      `json:"level_id,omitempty"`
	AttemptCount      int         `json:"attempt_count,omitempty"`
	PredictedValue    float64     `json:"predicted_value,omitempty"`
	ActualValue       float64     `json:"actual_value,omitempty"`
	PredictionError   float64     `json:"prediction_error,omitempty"`
	ReasoningText     string      `json:"reasoning_text,omitempty"`
	EventType         string      `json:"event_type,omitempty"`
	Success           bool        `json:"success,omitempty"`
	SessionID         string      `json:"session_id,omitempty"`
}

type TeacherEvent struct {
	Type      string `json:"type"`
	SessionID string `json:"session_id"`
	At        string `json:"at"`
}

type TeacherSessionSummary struct {
	ID             string `json:"id"`
	StudentID      string `json:"student_id"`
	CurrentProblem string `json:"current_problem"`
	Status         string `json:"status"`
	UpdatedAt      string `json:"updated_at"`
}

type AIControls struct {
	StrictGuidance  bool   `json:"strict_guidance"`
	HintLevel       string `json:"hint_level"`
	StepEnforcement bool   `json:"step_enforcement"`
}

type TeacherSessionDetail struct {
	ID                string           `json:"id"`
	StudentID         string           `json:"student_id"`
	CurrentProblem    string           `json:"current_problem"`
	Status            string           `json:"status"`
	InteractionLogs   []InteractionLog `json:"interaction_logs"`
	AIControls        AIControls       `json:"ai_controls"`
	MisconceptionTags []string         `json:"misconception_tags"`
}

type SessionRecord struct {
	Summary TeacherSessionSummary
	Detail  TeacherSessionDetail
	Updated time.Time
}
