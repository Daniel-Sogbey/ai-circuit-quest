package internal

import (
	"math"
	"strings"
)

// Level describes a single game level.
type Level struct {
	ID               string         `json:"level_id"`
	Title            string         `json:"title"`
	Objective        string         `json:"objective"`
	Constraints      map[string]any `json:"constraints"`
	ExpectedConcepts []string       `json:"expected_concepts"`
	SuccessCondition map[string]any `json:"success_condition"`
}

// Levels is the canonical level set. Mirrors frontend src/lib/levels.ts.
var Levels = []Level{
	{
		ID:        "L1",
		Title:     "Basic Flow",
		Objective: "Build a working circuit where current flows.",
		Constraints: map[string]any{
			"required_components": []string{"battery"},
		},
		ExpectedConcepts: []string{"closed_loop", "battery_role"},
		SuccessCondition: map[string]any{"current_gt": 0.0},
	},
	{
		ID:        "L2",
		Title:     "Ohm's Law",
		Objective: "Build a circuit with a 10V battery so current = 2A.",
		Constraints: map[string]any{
			"battery_voltage": 10.0,
		},
		ExpectedConcepts: []string{"V=IR"},
		SuccessCondition: map[string]any{"current": 2.0, "tolerance": 0.2},
	},
	{
		ID:               "L3",
		Title:            "Series Circuit",
		Objective:        "Build a series circuit with total resistance = 6 ohm.",
		ExpectedConcepts: []string{"series_R_sum"},
		SuccessCondition: map[string]any{
			"structure":        "series",
			"total_resistance": 6.0,
			"tolerance":        0.4,
		},
	},
	{
		ID:               "L4",
		Title:            "Parallel Circuit",
		Objective:        "Create a circuit where current splits across two parallel branches.",
		ExpectedConcepts: []string{"parallel_branches"},
		SuccessCondition: map[string]any{
			"structure":     "parallel",
			"min_resistors": 2.0,
		},
	},
	{
		ID:               "L5",
		Title:            "Mixed Circuit",
		Objective:        "Build a circuit with total resistance = 3 ohm using both series and parallel.",
		ExpectedConcepts: []string{"series_parallel_combo"},
		SuccessCondition: map[string]any{
			"structure":        "mixed",
			"total_resistance": 3.0,
			"tolerance":        0.4,
		},
	},
}

// LevelByID returns the level definition or false.
func LevelByID(id string) (Level, bool) {
	for _, l := range Levels {
		if l.ID == id {
			return l, true
		}
	}
	return Level{}, false
}

// EvaluateLevelCompletion checks whether the current circuit + actual
// values satisfy the level success condition. Prediction is accepted
// for symmetry with the spec but not required for structural checks.
func EvaluateLevelCompletion(level Level, circuit map[string]any, prediction map[string]any, actual map[string]any) bool {
	if actual == nil {
		return false
	}

	cond := level.SuccessCondition
	current := numberValue(actual["current"])
	totalR := numberValue(actual["total_resistance"])
	structure, _ := actual["structure"].(string)

	if v, ok := cond["current_gt"]; ok {
		if current <= numberValueAny(v) {
			return false
		}
	}
	if v, ok := cond["current"]; ok {
		tol := numberValueAny(cond["tolerance"])
		if tol == 0 {
			tol = 0.2
		}
		if math.Abs(current-numberValueAny(v)) > tol {
			return false
		}
	}
	if v, ok := cond["total_resistance"]; ok {
		tol := numberValueAny(cond["tolerance"])
		if tol == 0 {
			tol = 0.4
		}
		if math.Abs(totalR-numberValueAny(v)) > tol {
			return false
		}
	}
	if v, ok := cond["structure"].(string); ok && v != "" {
		if !strings.EqualFold(structure, v) {
			return false
		}
	}
	if v, ok := cond["min_resistors"]; ok {
		count := countComponents(circuit, "resistor") + countComponents(circuit, "bulb")
		if float64(count) < numberValueAny(v) {
			return false
		}
	}

	// Constraint: enforce specific battery voltage when set.
	if cV, ok := level.Constraints["battery_voltage"]; ok {
		want := numberValueAny(cV)
		if !circuitHasBatteryVoltage(circuit, want) {
			return false
		}
	}

	return true
}

func numberValueAny(v any) float64 {
	switch t := v.(type) {
	case float64:
		return t
	case float32:
		return float64(t)
	case int:
		return float64(t)
	case int64:
		return float64(t)
	}
	return 0
}

func countComponents(circuit map[string]any, kind string) int {
	if circuit == nil {
		return 0
	}
	raw, ok := circuit["components"].([]any)
	if !ok {
		return 0
	}
	n := 0
	for _, item := range raw {
		c, ok := item.(map[string]any)
		if !ok {
			continue
		}
		if t, _ := c["type"].(string); t == kind {
			n++
		}
	}
	return n
}

func circuitHasBatteryVoltage(circuit map[string]any, want float64) bool {
	if circuit == nil {
		return false
	}
	raw, ok := circuit["components"].([]any)
	if !ok {
		return false
	}
	for _, item := range raw {
		c, ok := item.(map[string]any)
		if !ok {
			continue
		}
		if t, _ := c["type"].(string); t == "battery" {
			if math.Abs(numberValue(c["voltage"])-want) < 0.01 {
				return true
			}
		}
	}
	return false
}
