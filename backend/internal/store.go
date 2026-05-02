package internal

import (
	"context"
	"encoding/json"
	"sort"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Store struct {
	mu        sync.RWMutex
	sessions  map[string]*SessionRecord
	db        *pgxpool.Pool
	subs      map[int]chan TeacherEvent
	nextSubID int
}

func NewStore(db *pgxpool.Pool) *Store {
	return &Store{
		sessions: map[string]*SessionRecord{},
		db:       db,
		subs:     map[int]chan TeacherEvent{},
	}
}

func (s *Store) LogInteraction(ctx context.Context, log InteractionLog) {
	s.mu.Lock()

	sid := log.StudentID
	if sid == "" {
		sid = "student-unknown"
	}

	now := time.Now().UTC()
	rec, ok := s.sessions[sid]
	if !ok {
		rec = &SessionRecord{
			Summary: TeacherSessionSummary{
				ID:             sid,
				StudentID:      sid,
				CurrentProblem: "Circuit challenge",
				Status:         "active",
				UpdatedAt:      now.Format(time.RFC3339),
			},
			Detail: TeacherSessionDetail{
				ID:             sid,
				StudentID:      sid,
				CurrentProblem: "Circuit challenge",
				Status:         "active",
				AIControls: AIControls{
					StrictGuidance:  false,
					HintLevel:       "medium",
					StepEnforcement: false,
				},
			},
		}
		s.sessions[sid] = rec
	}

	rec.Detail.InteractionLogs = append(rec.Detail.InteractionLogs, log)
	for _, tag := range log.MisconceptionTags {
		if !contains(rec.Detail.MisconceptionTags, tag) {
			rec.Detail.MisconceptionTags = append(rec.Detail.MisconceptionTags, tag)
		}
	}

	rec.Summary.Status = log.Mode
	rec.Summary.UpdatedAt = now.Format(time.RFC3339)
	rec.Detail.Status = log.Mode
	rec.Updated = now

	if s.db != nil {
		payload, _ := json.Marshal(log)
		_, _ = s.db.Exec(ctx,
			"INSERT INTO interaction_logs (student_id, mode, prediction, actual_result, payload, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
			sid, log.Mode, log.Prediction, log.ActualResult, payload, now,
		)
	}

	event := TeacherEvent{
		Type:      "session_updated",
		SessionID: sid,
		At:        now.Format(time.RFC3339),
	}
	s.broadcastLocked(event)
	s.mu.Unlock()
}

func (s *Store) ListSummaries() []TeacherSessionSummary {
	s.mu.RLock()
	defer s.mu.RUnlock()

	res := make([]TeacherSessionSummary, 0, len(s.sessions))
	for _, rec := range s.sessions {
		res = append(res, rec.Summary)
	}

	sort.Slice(res, func(i, j int) bool {
		return res[i].UpdatedAt > res[j].UpdatedAt
	})

	return res
}

func (s *Store) GetSession(id string) (TeacherSessionDetail, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	rec, ok := s.sessions[id]
	if !ok {
		return TeacherSessionDetail{}, false
	}

	return rec.Detail, true
}

func (s *Store) UpdateAIControls(sessionID string, controls AIControls) bool {
	s.mu.Lock()

	rec, ok := s.sessions[sessionID]
	if !ok {
		s.mu.Unlock()
		return false
	}

	rec.Detail.AIControls = controls
	now := time.Now().UTC()
	rec.Summary.UpdatedAt = now.Format(time.RFC3339)
	s.broadcastLocked(TeacherEvent{
		Type:      "controls_updated",
		SessionID: sessionID,
		At:        now.Format(time.RFC3339),
	})
	s.mu.Unlock()
	return true
}

func (s *Store) Subscribe() (chan TeacherEvent, func()) {
	s.mu.Lock()
	defer s.mu.Unlock()

	id := s.nextSubID
	s.nextSubID += 1

	ch := make(chan TeacherEvent, 16)
	s.subs[id] = ch

	unsubscribe := func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		safeClose(ch)
		delete(s.subs, id)
	}

	return ch, unsubscribe
}

func (s *Store) broadcastLocked(event TeacherEvent) {
	for _, ch := range s.subs {
		select {
		case ch <- event:
		default:
		}
	}
}

func safeClose(ch chan TeacherEvent) {
	defer func() {
		_ = recover()
	}()
	close(ch)
}

func contains(slice []string, needle string) bool {
	for _, item := range slice {
		if item == needle {
			return true
		}
	}
	return false
}
