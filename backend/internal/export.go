package internal

import (
	"context"
	"encoding/csv"
	"fmt"
	"io"
	"sort"
	"strings"
	"time"
)

// SimulationRecord is one analyzable row per simulation_run event.
type SimulationRecord struct {
	StudentID         string
	SessionID         string
	LevelID           string
	AttemptCount      int
	PredictedValue    float64
	ActualValue       float64
	PredictionError   float64
	ReasoningText     string
	MisconceptionTags []string
	SuccessFlag       bool
	Timestamp         string
}

// CollectSimulationRecords returns all simulation_run rows, sourcing
// from the database when configured and falling back to the in-memory
// session log so the export keeps working without Postgres.
func (s *Store) CollectSimulationRecords(ctx context.Context) []SimulationRecord {
	if s.db != nil {
		rows, err := s.db.Query(ctx, `
			SELECT session_id, COALESCE(student_id, ''), COALESCE(level_id, ''),
			       COALESCE(attempt_count, 0),
			       COALESCE(predicted_value, 0), COALESCE(actual_value, 0),
			       COALESCE(prediction_error, 0),
			       COALESCE(reasoning_text, ''),
			       COALESCE(misconception_tags, '{}'),
			       COALESCE(success_flag, false),
			       created_at
			FROM events
			WHERE event_type = 'simulation_run'
			ORDER BY created_at ASC`)
		if err == nil {
			defer rows.Close()
			out := []SimulationRecord{}
			for rows.Next() {
				var r SimulationRecord
				var ts time.Time
				if err := rows.Scan(
					&r.SessionID, &r.StudentID, &r.LevelID,
					&r.AttemptCount,
					&r.PredictedValue, &r.ActualValue, &r.PredictionError,
					&r.ReasoningText, &r.MisconceptionTags, &r.SuccessFlag,
					&ts,
				); err == nil {
					r.Timestamp = ts.UTC().Format(time.RFC3339)
					out = append(out, r)
				}
			}
			if len(out) > 0 {
				return out
			}
		}
	}

	s.mu.RLock()
	defer s.mu.RUnlock()

	out := []SimulationRecord{}
	for _, rec := range s.sessions {
		for _, log := range rec.Detail.InteractionLogs {
			if log.EventType != string(EventSimulationRun) {
				continue
			}
			out = append(out, SimulationRecord{
				StudentID:         log.StudentID,
				SessionID:         log.SessionID,
				LevelID:           log.LevelID,
				AttemptCount:      log.AttemptCount,
				PredictedValue:    log.PredictedValue,
				ActualValue:       log.ActualValue,
				PredictionError:   log.PredictionError,
				ReasoningText:     log.ReasoningText,
				MisconceptionTags: log.MisconceptionTags,
				SuccessFlag:       log.Success,
				Timestamp:         log.Timestamp,
			})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Timestamp < out[j].Timestamp })
	return out
}

// WriteSimulationCSV emits one analyzable row per simulation_run event
// using a stable header. Misconception tags are serialised as a
// pipe-delimited list so a single CSV column survives Excel import.
func (s *Store) WriteSimulationCSV(ctx context.Context, w io.Writer) error {
	writer := csv.NewWriter(w)
	defer writer.Flush()

	header := []string{
		"student_id",
		"session_id",
		"level_id",
		"attempt_count",
		"predicted_value",
		"actual_value",
		"prediction_error",
		"reasoning_text",
		"misconception_tags",
		"success_flag",
		"timestamp",
	}
	if err := writer.Write(header); err != nil {
		return err
	}

	for _, r := range s.CollectSimulationRecords(ctx) {
		row := []string{
			r.StudentID,
			r.SessionID,
			r.LevelID,
			fmt.Sprintf("%d", r.AttemptCount),
			fmt.Sprintf("%.4f", r.PredictedValue),
			fmt.Sprintf("%.4f", r.ActualValue),
			fmt.Sprintf("%.4f", r.PredictionError),
			r.ReasoningText,
			strings.Join(r.MisconceptionTags, "|"),
			fmt.Sprintf("%t", r.SuccessFlag),
			r.Timestamp,
		}
		if err := writer.Write(row); err != nil {
			return err
		}
	}
	return nil
}
