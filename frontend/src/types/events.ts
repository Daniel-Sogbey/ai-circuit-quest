import { CircuitState, ComputedValues, PredictionInput } from './circuit';

export type InteractionState =
  | 'building'
  | 'incomplete'
  | 'complete'
  | 'predicted'
  | 'simulated'
  | 'reflecting';

export type AppEventType =
  | 'component_added'
  | 'component_removed'
  | 'connection_made'
  | 'circuit_completed'
  | 'prediction_submitted'
  | 'simulation_run'
  | 'reflection_submitted';

export interface AppEvent<T = Record<string, unknown>> {
  type: AppEventType;
  payload: T;
  state: InteractionState;
  circuit: CircuitState;
  prediction?: PredictionInput;
  actual?: ComputedValues;
  timestamp: string;
  sessionId: string;
  problem?: string;
  levelId?: string;
  attemptCount?: number;
  predicted_value?: number;
  actual_value?: number;
  reasoning_text?: string;
}

export interface EventResponse {
  ai_message: string;
  updated_state: InteractionState;
  misconception_tags?: string[];
  next_required_action?: string;
  level_complete?: boolean;
  level_id?: string;
  attempt_count?: number;
  predicted_value?: number;
  actual_value?: number;
  prediction_error?: number;
}
