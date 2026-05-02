import {
  CircuitComponent,
  ComputedValues,
  PredictionInput,
} from '../types/circuit';

export type GameStatus = 'building' | 'predicted' | 'simulated' | 'completed';

export interface SuccessCondition {
  current?: number;
  current_gt?: number;
  total_resistance?: number;
  tolerance?: number;
  structure?: 'series' | 'parallel' | 'mixed';
  min_resistors?: number;
}

export interface LevelConstraints {
  battery_voltage?: number;
  required_components?: string[];
}

export interface Level {
  level_id: string;
  title: string;
  objective: string;
  constraints: LevelConstraints;
  expected_concepts: string[];
  success_condition: SuccessCondition;
}

export interface GameState {
  level_id: string;
  status: GameStatus;
  attempts: number;
  completed_levels: string[];
}

export interface LevelEvalResult {
  passed: boolean;
  reasons: string[];
}

export const LEVELS: Level[] = [
  {
    level_id: 'L1',
    title: 'Basic Flow',
    objective: 'Build a working circuit where current flows.',
    constraints: { required_components: ['battery'] },
    expected_concepts: ['closed_loop', 'battery_role'],
    success_condition: { current_gt: 0 },
  },
  {
    level_id: 'L2',
    title: "Ohm's Law",
    objective: 'Build a circuit with a 10V battery so current = 2A.',
    constraints: { battery_voltage: 10 },
    expected_concepts: ['V=IR'],
    success_condition: { current: 2, tolerance: 0.2 },
  },
  {
    level_id: 'L3',
    title: 'Series Circuit',
    objective: 'Build a series circuit with total resistance = 6 ohm.',
    constraints: {},
    expected_concepts: ['series_R_sum'],
    success_condition: {
      structure: 'series',
      total_resistance: 6,
      tolerance: 0.4,
    },
  },
  {
    level_id: 'L4',
    title: 'Parallel Circuit',
    objective:
      'Create a circuit where current splits across two parallel branches.',
    constraints: {},
    expected_concepts: ['parallel_branches'],
    success_condition: { structure: 'parallel', min_resistors: 2 },
  },
  {
    level_id: 'L5',
    title: 'Mixed Circuit',
    objective:
      'Build a circuit with total resistance = 3 ohm using both series and parallel.',
    constraints: {},
    expected_concepts: ['series_parallel_combo'],
    success_condition: {
      structure: 'mixed',
      total_resistance: 3,
      tolerance: 0.4,
    },
  },
];

export function getLevel(id: string): Level {
  return LEVELS.find((level) => level.level_id === id) ?? LEVELS[0];
}

export function nextLevelId(id: string): string | null {
  const idx = LEVELS.findIndex((level) => level.level_id === id);
  if (idx < 0 || idx >= LEVELS.length - 1) {
    return null;
  }
  return LEVELS[idx + 1].level_id;
}

/**
 * Mirror of backend EvaluateLevelCompletion. Pure function so the UI
 * can show success/close feedback immediately.
 */
export function evaluateLevel(
  level: Level,
  components: CircuitComponent[],
  actual: ComputedValues,
  _prediction: PredictionInput,
): LevelEvalResult {
  const reasons: string[] = [];
  const cond = level.success_condition;

  if (cond.current_gt !== undefined && !(actual.current > cond.current_gt)) {
    reasons.push(`Current must be greater than ${cond.current_gt} A.`);
  }
  if (cond.current !== undefined) {
    const tol = cond.tolerance ?? 0.2;
    if (Math.abs(actual.current - cond.current) > tol) {
      reasons.push(
        `Target current ${cond.current} A (±${tol}); got ${actual.current.toFixed(2)} A.`,
      );
    }
  }
  if (cond.total_resistance !== undefined) {
    const tol = cond.tolerance ?? 0.4;
    if (Math.abs(actual.total_resistance - cond.total_resistance) > tol) {
      reasons.push(
        `Target R_total ${cond.total_resistance} Ω (±${tol}); got ${actual.total_resistance.toFixed(2)} Ω.`,
      );
    }
  }
  if (cond.structure && actual.structure !== cond.structure) {
    reasons.push(
      `Structure must be ${cond.structure}; got ${actual.structure}.`,
    );
  }
  if (cond.min_resistors !== undefined) {
    const count = components.filter(
      (c) => c.type === 'resistor' || c.type === 'bulb',
    ).length;
    if (count < cond.min_resistors) {
      reasons.push(`Need at least ${cond.min_resistors} resistors/bulbs.`);
    }
  }
  if (level.constraints.battery_voltage !== undefined) {
    const want = level.constraints.battery_voltage;
    const ok = components.some(
      (c) => c.type === 'battery' && Math.abs(c.voltage - want) < 0.01,
    );
    if (!ok) {
      reasons.push(`Battery must be ${want} V.`);
    }
  }

  return { passed: reasons.length === 0, reasons };
}
