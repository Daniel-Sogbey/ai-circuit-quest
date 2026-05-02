package internal

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"
)

type openAIRequest struct {
	Model string `json:"model"`
	Input string `json:"input"`
}

type openAIResponse struct {
	Output []struct {
		Content []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		} `json:"content"`
	} `json:"output"`
}

func BuildGuidedPrompt(req AIRespondRequest) string {
	return fmt.Sprintf("You are a circuit learning coach. The user is asking about the exact circuit they currently built, so anchor your answer in their live setup first. Never give full final solutions immediately. Keep the response under 120 words. Format the response cleanly using plain text with real line breaks in this style:\nShort setup-aware opening sentence.\n1. First guiding question or observation\n2. Second guiding question or observation\nNext step: one tiny action.\nUse at most 2 numbered items. Use **bold** only for a few key terms if helpful. Focus on V, I, R, circuit structure, and what the current setup shows or is missing.\nCurrent setup: %s\nContext: %s\nUser question: %s", summarizeCircuitData(req.CircuitData), req.Problem, req.StudentInput)
}

func LocalGuidance(req AIRespondRequest) string {
	setup := summarizeCircuitData(req.CircuitData)
	if strings.TrimSpace(req.StudentInput) == "" {
		return fmt.Sprintf("I can see your current setup: %s.\n1. What part of this circuit do you want to understand first?\n2. Are you checking **current**, **resistance**, or the overall structure?\nNext step: ask about one specific part on the canvas.", setup)
	}
	return fmt.Sprintf("From your current setup: %s.\n1. Focus on one path at a time instead of the whole circuit at once.\n2. Use **V = IR** on the exact part you are asking about.\nNext step: identify one component or branch that feels unclear.", setup)
}

func summarizeCircuitData(circuitData interface{}) string {
	root, ok := circuitData.(map[string]interface{})
	if !ok {
		return "setup unavailable"
	}

	parts := []string{}
	if rawComponents, ok := root["components"].([]interface{}); ok {
		for _, raw := range rawComponents {
			component, ok := raw.(map[string]interface{})
			if !ok {
				continue
			}

			componentType, _ := component["type"].(string)
			switch componentType {
			case "battery":
				parts = append(parts, fmt.Sprintf("battery %.0fV", numberValue(component["voltage"])))
			case "resistor":
				parts = append(parts, fmt.Sprintf("resistor %.1fohm", numberValue(component["resistance"])))
			case "bulb":
				parts = append(parts, fmt.Sprintf("bulb %.1fohm", numberValue(component["resistance"])))
			case "switch":
				closed, _ := component["closed"].(bool)
				if closed {
					parts = append(parts, "switch closed")
				} else {
					parts = append(parts, "switch open")
				}
			}
		}
	}

	connections := 0
	if rawConnections, ok := root["connections"].([]interface{}); ok {
		connections = len(rawConnections)
	}

	structure := "unknown"
	totalResistance := 0.0
	current := 0.0
	if rawComputed, ok := root["computed_values"].(map[string]interface{}); ok {
		if rawStructure, ok := rawComputed["structure"].(string); ok && rawStructure != "" {
			structure = rawStructure
		}
		totalResistance = numberValue(rawComputed["total_resistance"])
		current = numberValue(rawComputed["current"])
	}

	if len(parts) == 0 {
		return "empty canvas"
	}

	return fmt.Sprintf("%s; %d wires; %s structure; total resistance %.2fohm; current %.2fA", strings.Join(parts, ", "), connections, structure, totalResistance, current)
}

func numberValue(value interface{}) float64 {
	switch v := value.(type) {
	case float64:
		return v
	case float32:
		return float64(v)
	case int:
		return float64(v)
	case int64:
		return float64(v)
	default:
		return 0
	}
}

func QueryOpenAI(ctx context.Context, req AIRespondRequest) (string, error) {
	apiKey := os.Getenv("OPENAI_API_KEY")
	if apiKey == "" {
		return LocalGuidance(req), nil
	}
	return queryOpenAIRaw(ctx, apiKey, BuildGuidedPrompt(req), func() string { return LocalGuidance(req) })
}

// QueryOpenAIPrompt sends a custom prompt to the model and falls back to
// the provided local function if the API key is missing or the call fails.
// Used by the event-driven guidance engine.
func QueryOpenAIPrompt(ctx context.Context, prompt string, fallback func() string) (string, error) {
	apiKey := os.Getenv("OPENAI_API_KEY")
	if apiKey == "" {
		return fallback(), nil
	}
	return queryOpenAIRaw(ctx, apiKey, prompt, fallback)
}

func queryOpenAIRaw(ctx context.Context, apiKey, prompt string, fallback func() string) (string, error) {
	payload := openAIRequest{
		Model: "gpt-4o-mini",
		Input: prompt,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.openai.com/v1/responses", bytes.NewBuffer(body))
	if err != nil {
		return "", err
	}
	httpReq.Header.Set("Authorization", "Bearer "+apiKey)
	httpReq.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 20 * time.Second}
	httpRes, err := client.Do(httpReq)
	if err != nil {
		return "", err
	}
	defer httpRes.Body.Close()

	if httpRes.StatusCode >= 300 {
		return fallback(), nil
	}

	var parsed openAIResponse
	if err := json.NewDecoder(httpRes.Body).Decode(&parsed); err != nil {
		return "", err
	}

	for _, block := range parsed.Output {
		for _, content := range block.Content {
			if content.Type == "output_text" && content.Text != "" {
				return content.Text, nil
			}
		}
	}

	return fallback(), nil
}
