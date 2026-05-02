export type TerminalType = 'positive' | 'negative' | 'left' | 'right';

export type ComponentType = 'battery' | 'resistor' | 'bulb' | 'switch';

export interface BaseComponent {
  id: string;
  type: ComponentType;
  x: number;
  y: number;
}

export interface BatteryComponent extends BaseComponent {
  type: 'battery';
  voltage: number;
}

export interface ResistorComponent extends BaseComponent {
  type: 'resistor';
  resistance: number;
}

export interface BulbComponent extends BaseComponent {
  type: 'bulb';
  resistance: number;
  ratingWatts: number;
}

export interface SwitchComponent extends BaseComponent {
  type: 'switch';
  closed: boolean;
}

export type CircuitComponent =
  | BatteryComponent
  | ResistorComponent
  | BulbComponent
  | SwitchComponent;

export interface TerminalRef {
  componentId: string;
  terminal: TerminalType;
}

export interface WireConnection {
  id: string;
  from: TerminalRef;
  to: TerminalRef;
  // Optional visual anchor for branch wires that tap into an existing wire.
  via?: {
    wireId: string;
    t: number;
  };
}

export interface ComputedValues {
  total_resistance: number;
  current: number;
  voltage_map: Record<string, number>;
  current_map: Record<string, number>;
  power_map: Record<string, number>;
  structure: 'series' | 'parallel' | 'mixed';
}

export interface CircuitState {
  components: CircuitComponent[];
  connections: WireConnection[];
  computed_values: ComputedValues;
}

export type LearningMode = 'build' | 'predict' | 'simulate' | 'challenge';

export interface PredictionInput {
  totalResistance?: number;
  current?: number;
  reflection?: string;
}

export interface PredictionEvaluation {
  result: 'correct' | 'partially_correct' | 'incorrect';
  messages: string[];
}

export interface AIRequestContext {
  mode: 'guided_solve';
  circuit_data: CircuitState;
  student_input: string;
  problem: string;
}

export interface AIMsg {
  id: string;
  role: 'student' | 'assistant';
  content: string;
  timestamp: string;
}

export interface Challenge {
  id: string;
  prompt: string;
  validate: (
    computed: ComputedValues,
    components: CircuitComponent[],
  ) => boolean;
}

export interface InteractionLog {
  student_id: string;
  mode: LearningMode;
  prediction: string;
  actual_result: string;
  ai_messages: AIMsg[];
  timestamp: string;
  circuit_state: CircuitState;
  misconception_tags?: string[];
}

export interface TeacherEvent {
  type: 'session_updated' | 'controls_updated' | 'ready';
  session_id?: string;
  at?: string;
}

export interface TeacherSessionSummary {
  id: string;
  student_id: string;
  current_problem: string;
  status: string;
  updated_at: string;
}

export interface TeacherSessionDetail {
  id: string;
  student_id: string;
  current_problem: string;
  status: string;
  interaction_logs: InteractionLog[];
  ai_controls: {
    strict_guidance: boolean;
    hint_level: 'low' | 'medium' | 'high';
    step_enforcement: boolean;
  };
  misconception_tags: string[];
}
