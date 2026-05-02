package internal

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"time"
)

// EventType enumerates the meaningful student-driven actions the
// frontend dispatches into the AI guidance loop.
type EventType string

const (
	EventComponentAdded   EventType = "component_added"
	EventComponentRemoved EventType = "component_removed"
	EventConnectionMade   EventType = "connection_made"
	EventCircuitCompleted EventType = "circuit_completed"
	EventPredictionSubmit EventType = "prediction_submitted"
	EventSimulationRun    EventType = "simulation_run"
	EventReflectionSubmit EventType = "reflection_submitted"
)

// InteractionState mirrors the frontend state machine.
type InteractionState string

const (
	StateBuilding   InteractionState = "building"
	StateIncomplete InteractionState = "incomplete"
	StateComplete   InteractionState = "complete"
	StatePredicted  InteractionState = "predicted"
	StateSimulated  InteractionState = "simulated"
	StateReflecting InteractionState = "reflecting"
)

// Event is the payload sent to POST /api/event.
type Event struct {
	EventType      EventType        `json:"event_type"`
	SessionID      string           `json:"session_id"`
	StudentID      string           `json:"student_id"`
	Payload        map[string]any   `json:"payload"`
	CircuitData    map[string]any   `json:"circuit_data"`
	State          InteractionState `json:"state"`
	Prediction     map[string]any   `json:"prediction,omitempty"`
	ActualResult   map[string]any   `json:"actual_result,omitempty"`
	Problem        string           `json:"problem,omitempty"`
	Timestamp      string           `json:"timestamp,omitempty"`
	LevelID        string           `json:"level_id,omitempty"`
	AttemptCount   int              `json:"attempt_count,omitempty"`
	PredictedValue float64          `json:"predicted_value,omitempty"`
	ActualValue    float64          `json:"actual_value,omitempty"`
	ReasoningText  string           `json:"reasoning_text,omitempty"`
}

// EventResponse is returned to the frontend after handling an event.
type EventResponse struct {
	AIMessage          string           `json:"ai_message"`
	UpdatedState       InteractionState `json:"updated_state"`
	MisconceptionTags  []string         `json:"misconception_tags,omitempty"`
	NextRequiredAction string           `json:"next_required_action,omitempty"`
	LevelComplete      bool             `json:"level_complete"`
	LevelID            string           `json:"level_id,omitempty"`
	AttemptCount       int              `json:"attempt_count,omitempty"`
	PredictedValue     float64          `json:"predicted_value,omitempty"`
	ActualValue        float64          `json:"actual_value,omitempty"`
	PredictionError    float64          `json:"prediction_error,omitempty"`
}

// AIContext is the structured snapshot fed to the guidance engine.
type AIContext struct {
	Components  []string         `json:"components"`
	Connections string           `json:"connections"`
	State       InteractionState `json:"state"`
	Prediction  map[string]any   `json:"prediction,omitempty"`
	Actual      map[string]any   `json:"actual_result,omitempty"`
	Problem     string           `json:"problem,omitempty"`
	EventType   EventType        `json:"event_type"`
	LastPayload map[string]any   `json:"last_payload,omitempty"`
	Setup       string           `json:"setup_summary"`
}

// HandleEvent is the central event processor. It builds an AIContext,
// asks the guidance engine for a short response, computes the next
// required action and persists the interaction for research.
func (s *Store) HandleEvent(ctx context.Context, event Event) EventResponse {
	if event.Timestamp == "" {
		event.Timestamp = time.Now().UTC().Format(time.RFC3339)
	}

	// Derive numeric prediction/actual fields when only the legacy
	// nested maps are provided so existing callers keep working.
	if event.PredictedValue == 0 && event.Prediction != nil {
		event.PredictedValue = numberValue(event.Prediction["current"])
	}
	if event.ActualValue == 0 && event.ActualResult != nil {
		event.ActualValue = numberValue(event.ActualResult["current"])
	}
	if event.ReasoningText == "" && event.Prediction != nil {
		if r, ok := event.Prediction["reasoning_text"].(string); ok {
			event.ReasoningText = r
		} else if r, ok := event.Prediction["reflection"].(string); ok {
			event.ReasoningText = r
		}
	}
	predictionError := 0.0
	if event.EventType == EventSimulationRun {
		predictionError = math.Abs(event.PredictedValue - event.ActualValue)
	}

	aiCtx := buildAIContext(event)
	tags := DetectMisconception(event)
	message := GenerateGuidance(ctx, aiCtx, predictionError, tags)
	nextState := computeNextState(event)
	next := nextRequiredAction(nextState)

	levelComplete := false
	if event.EventType == EventSimulationRun && event.LevelID != "" {
		if level, ok := LevelByID(event.LevelID); ok {
			levelComplete = EvaluateLevelCompletion(level, event.CircuitData, event.Prediction, event.ActualResult)
		}
	}

	s.recordEvent(ctx, event, message, nextState, tags, levelComplete, predictionError)

	return EventResponse{
		AIMessage:          message,
		UpdatedState:       nextState,
		MisconceptionTags:  tags,
		NextRequiredAction: next,
		LevelComplete:      levelComplete,
		LevelID:            event.LevelID,
		AttemptCount:       event.AttemptCount,
		PredictedValue:     event.PredictedValue,
		ActualValue:        event.ActualValue,
		PredictionError:    predictionError,
	}
}

func buildAIContext(event Event) AIContext {
	parts := []string{}
	if rawComponents, ok := event.CircuitData["components"].([]any); ok {
		for _, raw := range rawComponents {
			component, ok := raw.(map[string]any)
			if !ok {
				continue
			}
			t, _ := component["type"].(string)
			parts = append(parts, t)
		}
	}

	connections := "open"
	if computed, ok := event.CircuitData["computed_values"].(map[string]any); ok {
		if structure, ok := computed["structure"].(string); ok && structure != "" {
			connections = structure
		}
	}
	if event.State == StateComplete || event.State == StatePredicted || event.State == StateSimulated {
		connections = "closed_loop"
	}

	return AIContext{
		Components:  parts,
		Connections: connections,
		State:       event.State,
		Prediction:  event.Prediction,
		Actual:      event.ActualResult,
		Problem:     event.Problem,
		EventType:   event.EventType,
		LastPayload: event.Payload,
		Setup:       summarizeCircuitData(event.CircuitData),
	}
}

func computeNextState(event Event) InteractionState {
	switch event.EventType {
	case EventCircuitCompleted:
		return StateComplete
	case EventPredictionSubmit:
		return StatePredicted
	case EventSimulationRun:
		return StateSimulated
	case EventReflectionSubmit:
		return StateReflecting
	case EventComponentRemoved, EventComponentAdded, EventConnectionMade:
		if event.State == StateComplete {
			return StateBuilding
		}
		if event.State != "" {
			return event.State
		}
		return StateBuilding
	}
	if event.State != "" {
		return event.State
	}
	return StateBuilding
}

func nextRequiredAction(state InteractionState) string {
	switch state {
	case StateBuilding, StateIncomplete:
		return "complete_circuit"
	case StateComplete:
		return "submit_prediction"
	case StatePredicted:
		return "run_simulation"
	case StateSimulated:
		return "reflect"
	}
	return ""
}

// DetectMisconception applies a small rule set over a simulation_run
// event and returns analyzable tags. Pure function; safe to call any
// time after both prediction and actual values are present.
func DetectMisconception(event Event) []string {
	tags := []string{}
	if event.EventType != EventSimulationRun {
		return tags
	}

	predicted := event.PredictedValue
	if predicted == 0 && event.Prediction != nil {
		predicted = numberValue(event.Prediction["current"])
	}
	actual := event.ActualValue
	if actual == 0 && event.ActualResult != nil {
		actual = numberValue(event.ActualResult["current"])
	}
	if predicted <= 0 || actual <= 0 {
		return tags
	}

	if predicted > actual*1.5 {
		tags = append(tags, "overestimation_current")
	}
	if predicted < actual*0.5 {
		tags = append(tags, "underestimation_current")
	}

	reasoning := strings.ToLower(event.ReasoningText)
	if reasoning == "" && event.Prediction != nil {
		if r, ok := event.Prediction["reasoning_text"].(string); ok {
			reasoning = strings.ToLower(r)
		} else if r, ok := event.Prediction["reflection"].(string); ok {
			reasoning = strings.ToLower(r)
		}
	}

	structure, _ := getString(event.ActualResult, "structure")
	if strings.EqualFold(structure, "parallel") {
		if strings.Contains(reasoning, "same current") ||
			strings.Contains(reasoning, "current is equal") ||
			strings.Contains(reasoning, "equal current") {
			tags = append(tags, "parallel_current_confusion")
		}
	}
	if strings.EqualFold(structure, "series") {
		if strings.Contains(reasoning, "voltage is the same") ||
			strings.Contains(reasoning, "same voltage") ||
			strings.Contains(reasoning, "voltage stays") {
			tags = append(tags, "series_voltage_confusion")
		}
	}

	return tags
}

func getString(m map[string]any, key string) (string, bool) {
	if m == nil {
		return "", false
	}
	v, ok := m[key].(string)
	return v, ok
}

// recordEvent persists the event into the in-memory store, the events
// table when a database is configured, and broadcasts an SSE update.
func (s *Store) recordEvent(ctx context.Context, event Event, message string, state InteractionState, tags []string, success bool, predictionError float64) {
	sid := event.SessionID
	if sid == "" {
		sid = event.StudentID
	}
	if sid == "" {
		sid = "student-unknown"
	}

	now := time.Now().UTC()

	s.mu.Lock()
	rec, ok := s.sessions[sid]
	if !ok {
		rec = &SessionRecord{
			Summary: TeacherSessionSummary{
				ID:             sid,
				StudentID:      sid,
				CurrentProblem: event.Problem,
				Status:         string(state),
				UpdatedAt:      now.Format(time.RFC3339),
			},
			Detail: TeacherSessionDetail{
				ID:             sid,
				StudentID:      sid,
				CurrentProblem: event.Problem,
				Status:         string(state),
				AIControls: AIControls{
					HintLevel: "medium",
				},
			},
		}
		s.sessions[sid] = rec
	}

	predictionStr := ""
	if event.Prediction != nil {
		if b, err := json.Marshal(event.Prediction); err == nil {
			predictionStr = string(b)
		}
	}
	actualStr := ""
	if event.ActualResult != nil {
		if b, err := json.Marshal(event.ActualResult); err == nil {
			actualStr = string(b)
		}
	}

	logEntry := InteractionLog{
		StudentID:         sid,
		SessionID:         sid,
		Mode:              string(state),
		Prediction:        predictionStr,
		ActualResult:      actualStr,
		AIMessages:        []map[string]any{{"role": "assistant", "content": message, "event": event.EventType}},
		Timestamp:         event.Timestamp,
		CircuitState:      event.CircuitData,
		MisconceptionTags: tags,
		LevelID:           event.LevelID,
		AttemptCount:      event.AttemptCount,
		PredictedValue:    event.PredictedValue,
		ActualValue:       event.ActualValue,
		PredictionError:   predictionError,
		ReasoningText:     event.ReasoningText,
		EventType:         string(event.EventType),
		Success:           success,
	}
	rec.Detail.InteractionLogs = append(rec.Detail.InteractionLogs, logEntry)
	for _, tag := range tags {
		if !contains(rec.Detail.MisconceptionTags, tag) {
			rec.Detail.MisconceptionTags = append(rec.Detail.MisconceptionTags, tag)
		}
	}
	rec.Summary.Status = string(state)
	rec.Summary.UpdatedAt = now.Format(time.RFC3339)
	rec.Detail.Status = string(state)
	rec.Updated = now

	if s.db != nil {
		payload, _ := json.Marshal(event)
		var levelID any
		if event.LevelID != "" {
			levelID = event.LevelID
		}
		var attempt any
		if event.AttemptCount > 0 {
			attempt = event.AttemptCount
		}
		var predictedVal, actualVal, errVal any
		var reasoning any
		var tagsArr any
		if event.EventType == EventSimulationRun {
			predictedVal = event.PredictedValue
			actualVal = event.ActualValue
			errVal = predictionError
			if event.ReasoningText != "" {
				reasoning = event.ReasoningText
			}
			if len(tags) > 0 {
				tagsArr = tags
			}
		} else if event.EventType == EventPredictionSubmit {
			predictedVal = event.PredictedValue
			if event.ReasoningText != "" {
				reasoning = event.ReasoningText
			}
		}
		_, _ = s.db.Exec(ctx,
			`INSERT INTO events (session_id, student_id, event_type, state, ai_message, level_id, attempt_count, success_flag, predicted_value, actual_value, prediction_error, reasoning_text, misconception_tags, payload, created_at)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
			sid, event.StudentID, string(event.EventType), string(state), message, levelID, attempt, success, predictedVal, actualVal, errVal, reasoning, tagsArr, payload, now,
		)
	}

	s.broadcastLocked(TeacherEvent{
		Type:      "session_updated",
		SessionID: sid,
		At:        now.Format(time.RFC3339),
	})
	s.mu.Unlock()
}

// GenerateGuidance asks the AI for a short, guiding response anchored
// in the current event, with deterministic fallbacks so the loop keeps
// working without a configured key.
func GenerateGuidance(ctx context.Context, aiCtx AIContext, predictionError float64, tags []string) string {
	if response, err := queryGuidanceLLM(ctx, aiCtx, predictionError, tags); err == nil && response != "" {
		return response
	}
	return localGuidanceForEvent(aiCtx, predictionError, tags)
}

func queryGuidanceLLM(ctx context.Context, aiCtx AIContext, predictionError float64, tags []string) (string, error) {
	prompt := buildEventPrompt(aiCtx, predictionError, tags)
	fallback := func() string { return localGuidanceForEvent(aiCtx, predictionError, tags) }
	return QueryOpenAIPrompt(ctx, prompt, fallback)
}

func buildEventPrompt(aiCtx AIContext, predictionError float64, tags []string) string {
	contextJSON, _ := json.Marshal(aiCtx)
	extra := ""
	if aiCtx.EventType == EventSimulationRun {
		actual := numberValue(getMap(aiCtx.Actual)["current"])
		magnitude := "unknown"
		if actual > 0 {
			if predictionError <= 0.2*actual {
				magnitude = "small"
			} else {
				magnitude = "large"
			}
		}
		extra = fmt.Sprintf("\nPrediction error magnitude: %s (%.2f A). Misconception tags: %s.", magnitude, predictionError, strings.Join(tags, ","))
	}
	return fmt.Sprintf(`You are an event-driven circuit learning coach.
Rules:
- NEVER give the full answer immediately.
- ALWAYS ask exactly ONE short guiding question (1-2 lines, under 35 words).
- Refer explicitly to V, I or R when relevant.
- Anchor in the current setup; do not invent components.
- No greetings, no preambles, no lists unless required.
- If a misconception tag is present, gently reference the underlying idea (e.g. how current behaves in parallel branches) without naming the tag.

Current event: %s
Current state: %s
Setup: %s%s
Structured context: %s

Respond with the single guiding line only.`, aiCtx.EventType, aiCtx.State, aiCtx.Setup, extra, string(contextJSON))
}

func stringFromPayload(payload map[string]any, key string) string {
	if payload == nil {
		return "component"
	}
	if v, ok := payload[key].(string); ok && v != "" {
		return v
	}
	return "component"
}

func localGuidanceForEvent(aiCtx AIContext, predictionError float64, tags []string) string {
	switch aiCtx.EventType {
	case EventComponentAdded:
		c := stringFromPayload(aiCtx.LastPayload, "component")
		switch c {
		case "battery":
			return "You added a **battery**. What is its role for V in this circuit?"
		case "resistor":
			return "How do you think this **resistor** affects the current I?"
		case "bulb":
			return "A bulb behaves like a resistor. How does it change R_total?"
		case "switch":
			return "Switches open or close the loop. What does that do to I?"
		}
		return "What role does this new part play for V, I or R?"
	case EventConnectionMade:
		return "Nice wire. Does this complete a closed loop yet?"
	case EventCircuitCompleted:
		return "Loop is closed. Before simulating, what do you expect the current I to be? Use V = IR."
	case EventPredictionSubmit:
		return "Good. Let's test your reasoning."
	case EventSimulationRun:
		for _, tag := range tags {
			switch tag {
			case "parallel_current_confusion":
				return "Think about how current behaves in parallel branches. Does it have to be the same in each path?"
			case "series_voltage_confusion":
				return "In series, how does the voltage divide across each resistor?"
			case "overestimation_current":
				return "Your prediction was higher than the actual current. What in the circuit raises R and lowers I?"
			case "underestimation_current":
				return "Your prediction was lower than the actual current. Which path lets more current flow?"
			}
		}
		actI := numberValue(getMap(aiCtx.Actual)["current"])
		if actI > 0 {
			if predictionError <= 0.2*actI {
				return "Your prediction was close. What helped you estimate this correctly?"
			}
			return "Your prediction was quite different. Which part of the circuit might explain this?"
		}
		return "Compare your prediction with the result. What surprised you?"
	case EventReflectionSubmit:
		return "Good reflection. What would change if R doubled?"
	case EventComponentRemoved:
		return "Removing that part changes the loop. Is the circuit still closed?"
	}
	return "What part of the current setup do you want to reason about next?"
}

func getMap(m map[string]any) map[string]any {
	if m == nil {
		return map[string]any{}
	}
	return m
}
