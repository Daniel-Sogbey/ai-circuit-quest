package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"ai-circuit-lab/backend/internal"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"
)

type aiControlsPayload struct {
	SessionID       string `json:"session_id"`
	StrictGuidance  bool   `json:"strict_guidance"`
	HintLevel       string `json:"hint_level"`
	StepEnforcement bool   `json:"step_enforcement"`
}

func main() {
	ctx := context.Background()
	var db *pgxpool.Pool

	dsn := os.Getenv("DATABASE_URL")
	if dsn != "" {
		pool, err := pgxpool.New(ctx, dsn)
		if err != nil {
			log.Printf("database disabled: %v", err)
		} else {
			db = pool
			defer db.Close()
			log.Printf("postgres connected")
		}
	}

	store := internal.NewStore(db)

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))
	r.Use(cors)

	r.Get("/api/health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	r.Get("/api/levels", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, internal.Levels)
	})

	r.Post("/api/ai/respond", func(w http.ResponseWriter, r *http.Request) {
		var req internal.AIRespondRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
			return
		}

		response, err := internal.QueryOpenAI(r.Context(), req)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "ai service failed"})
			return
		}

		writeJSON(w, http.StatusOK, internal.AIRespondResponse{Response: response})
	})

	r.Post("/api/event", func(w http.ResponseWriter, r *http.Request) {
		var event internal.Event
		if err := json.NewDecoder(r.Body).Decode(&event); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
			return
		}
		if event.EventType == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "event_type required"})
			return
		}
		response := store.HandleEvent(r.Context(), event)
		writeJSON(w, http.StatusOK, response)
	})

	r.Post("/api/logs/interaction", func(w http.ResponseWriter, r *http.Request) {
		var req internal.InteractionLog
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
			return
		}
		store.LogInteraction(r.Context(), req)
		writeJSON(w, http.StatusCreated, map[string]bool{"ok": true})
	})

	r.Get("/api/export/csv", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="events.csv"`)
		if err := store.WriteSimulationCSV(r.Context(), w); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
	})

	r.Get("/api/teacher/sessions", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, store.ListSummaries())
	})

	r.Get("/api/teacher/events", func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "stream unsupported"})
			return
		}

		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")
		w.Header().Set("X-Accel-Buffering", "no")

		eventCh, unsubscribe := store.Subscribe()
		defer unsubscribe()

		fmt.Fprintf(w, "event: ready\ndata: {\"status\":\"connected\"}\n\n")
		flusher.Flush()

		heartbeat := time.NewTicker(20 * time.Second)
		defer heartbeat.Stop()

		for {
			select {
			case <-r.Context().Done():
				return
			case <-heartbeat.C:
				fmt.Fprintf(w, ": heartbeat\n\n")
				flusher.Flush()
			case event, ok := <-eventCh:
				if !ok {
					return
				}
				payload, err := json.Marshal(event)
				if err != nil {
					continue
				}
				fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event.Type, string(payload))
				flusher.Flush()
			}
		}
	})

	r.Get("/api/teacher/sessions/{sessionID}", func(w http.ResponseWriter, r *http.Request) {
		sessionID := chi.URLParam(r, "sessionID")
		detail, ok := store.GetSession(sessionID)
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "session not found"})
			return
		}
		writeJSON(w, http.StatusOK, detail)
	})

	r.Post("/api/teacher/ai-controls", func(w http.ResponseWriter, r *http.Request) {
		var req aiControlsPayload
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
			return
		}
		if req.HintLevel == "" {
			req.HintLevel = "medium"
		}

		ok := store.UpdateAIControls(req.SessionID, internal.AIControls{
			StrictGuidance:  req.StrictGuidance,
			HintLevel:       req.HintLevel,
			StepEnforcement: req.StepEnforcement,
		})
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "session not found"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("server listening on :%s", port)
	if err := http.ListenAndServe(":"+port, r); err != nil {
		log.Fatal(err)
	}
}

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("write json failed: %v", err)
	}
}

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
