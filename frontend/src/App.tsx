import { useEffect, useMemo, useRef, useState } from 'react';
import { AIChatPanel } from './components/AIChatPanel';
import { CircuitCanvas } from './components/CircuitCanvas';
import { LevelPanel } from './components/LevelPanel';
import { PredictionModal } from './components/PredictionModal';
import { TeacherPanel } from './components/TeacherPanel';
import { askAI, logInteraction, sendEvent } from './lib/api';
import { computeCircuit } from './lib/circuitSolver';
import { evaluatePrediction } from './lib/evaluation';
import { dispatchEvent, subscribe } from './lib/eventBus';
import {
  GameState,
  LEVELS,
  LevelEvalResult,
  evaluateLevel,
  getLevel,
  nextLevelId,
} from './lib/levels';
import { AppEvent, AppEventType, InteractionState } from './types/events';
import {
  AIMsg,
  CircuitComponent,
  CircuitState,
  ComputedValues,
  LearningMode,
  PredictionEvaluation,
  PredictionInput,
  TerminalRef,
  WireConnection,
} from './types/circuit';

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function detectMisconceptions(
  prediction: PredictionInput,
  computed: ComputedValues,
): string[] {
  const tags = new Set<string>();

  if (
    typeof prediction.totalResistance === 'number' &&
    prediction.totalResistance > 0 &&
    prediction.totalResistance < computed.total_resistance * 0.4
  ) {
    tags.add('wrong_formula');
  }

  if (
    typeof prediction.current === 'number' &&
    prediction.current > computed.current * 1.8 &&
    computed.current > 0
  ) {
    tags.add('incorrect_assumption');
  }

  if (!prediction.reflection || prediction.reflection.trim().length < 8) {
    tags.add('skipped_step');
  }

  return Array.from(tags);
}

function summarizeCircuitForChat(circuit: CircuitState): string {
  const parts = circuit.components
    .map((component) => {
      switch (component.type) {
        case 'battery':
          return `${component.voltage}V battery`;
        case 'resistor':
          return `${component.resistance}ohm resistor`;
        case 'bulb':
          return `${component.resistance}ohm bulb`;
        case 'switch':
          return component.closed ? 'closed switch' : 'open switch';
      }
    })
    .join(', ');

  return `Current setup: ${parts || 'empty canvas'}. Wires: ${circuit.connections.length}. Total resistance: ${circuit.computed_values.total_resistance.toFixed(2)} ohm. Current: ${circuit.computed_values.current.toFixed(2)} A. Structure: ${circuit.computed_values.structure}.`;
}

const defaultComputed: ComputedValues = {
  total_resistance: 0,
  current: 0,
  voltage_map: {},
  current_map: {},
  power_map: {},
  structure: 'mixed',
};

const emptyPrediction: PredictionInput = {};

const SESSION_ID = 'student-001';

function isCircuitComplete(values: ComputedValues): boolean {
  return values.total_resistance > 0 && values.current > 0;
}

function shouldSurfaceAutoGuidance(type: AppEventType): boolean {
  return (
    type === 'circuit_completed' ||
    type === 'prediction_submitted' ||
    type === 'simulation_run' ||
    type === 'reflection_submitted'
  );
}

export default function App() {
  const [components, setComponents] = useState<CircuitComponent[]>([
    {
      id: 'battery-main',
      type: 'battery',
      x: 64,
      y: 210,
      voltage: 12,
    },
  ]);
  const [connections, setConnections] = useState<WireConnection[]>([]);
  const [computed, setComputed] = useState<ComputedValues>(defaultComputed);
  const [mode, setMode] = useState<LearningMode>('build');
  const [interactionState, setInteractionState] =
    useState<InteractionState>('building');
  const [prediction, setPrediction] = useState<PredictionInput>({});
  const [predictionEvaluation, setPredictionEvaluation] =
    useState<PredictionEvaluation | null>(null);
  const [aiMessages, setAiMessages] = useState<AIMsg[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [activeView, setActiveView] = useState<'student' | 'teacher'>(
    'student',
  );
  const [activeChallengeId, setActiveChallengeId] = useState('C1');
  const [game, setGame] = useState<GameState>({
    level_id: LEVELS[0].level_id,
    status: 'building',
    attempts: 0,
    completed_levels: [],
  });
  const [levelEval, setLevelEval] = useState<LevelEvalResult | null>(null);
  const [predictionModalOpen, setPredictionModalOpen] = useState(false);
  const [predictionSubmitted, setPredictionSubmitted] = useState(false);
  const [misconceptionTags, setMisconceptionTags] = useState<string[]>([]);
  const [nextRequiredAction, setNextRequiredAction] = useState<string>('');
  const wasCompleteRef = useRef(false);
  const lastAutoGuidanceRef = useRef<{ content: string; at: number } | null>(
    null,
  );

  const currentLevel = getLevel(game.level_id);
  const challenges: never[] = useMemo(() => [], []);
  void challenges;
  void activeChallengeId;
  void setActiveChallengeId;

  const circuitState: CircuitState = {
    components,
    connections,
    computed_values: computed,
  };

  const liveComputed = useMemo(
    () =>
      computeCircuit({
        components,
        connections,
        computed_values: defaultComputed,
      }),
    [components, connections],
  );
  const isComplete = isCircuitComplete(liveComputed);

  const activeChallengePrompt = `Level ${currentLevel.level_id} - ${currentLevel.title}: ${currentLevel.objective}`;

  const buildEvent = (
    type: AppEventType,
    payload: Record<string, unknown>,
    overrides: Partial<AppEvent> = {},
  ): AppEvent => ({
    type,
    payload,
    state: interactionState,
    circuit: {
      components,
      connections,
      computed_values: liveComputed,
    },
    prediction: predictionSubmitted ? prediction : undefined,
    timestamp: new Date().toISOString(),
    sessionId: SESSION_ID,
    problem: activeChallengePrompt,
    levelId: game.level_id,
    attemptCount: game.attempts,
    ...overrides,
  });

  // Subscribe once: every dispatched event is forwarded to the backend
  // and any guidance returned is appended to the chat panel.
  useEffect(() => {
    const unsubscribe = subscribe(async (event) => {
      try {
        setAiBusy(true);
        const response = await sendEvent(event);
        if (response.ai_message && shouldSurfaceAutoGuidance(event.type)) {
          setAiMessages((prev) => {
            const content = response.ai_message.trim();
            if (!content) {
              return prev;
            }

            const now = Date.now();
            const last = lastAutoGuidanceRef.current;
            if (last && last.content === content && now - last.at < 15000) {
              return prev;
            }

            lastAutoGuidanceRef.current = { content, at: now };
            return [
              ...prev,
              {
                id: uid('ai-msg'),
                role: 'assistant',
                content,
                timestamp: new Date().toISOString(),
              },
            ];
          });
        }
        if (response.updated_state) {
          setInteractionState(response.updated_state);
        }
        if (response.misconception_tags?.length) {
          setMisconceptionTags((prev) =>
            Array.from(
              new Set([...prev, ...(response.misconception_tags ?? [])]),
            ),
          );
        }
        if (response.next_required_action !== undefined) {
          setNextRequiredAction(response.next_required_action);
        }
      } catch {
        // Soft-fail: keep UI working without backend guidance.
      } finally {
        setAiBusy(false);
      }
    });
    return unsubscribe;
  }, []);

  // Auto-detect circuit completion and trigger the prediction step.
  useEffect(() => {
    if (isComplete && !wasCompleteRef.current) {
      wasCompleteRef.current = true;
      setInteractionState('complete');
      setPredictionModalOpen(true);
      setPredictionSubmitted(false);
      setPredictionEvaluation(null);
      dispatchEvent(
        buildEvent(
          'circuit_completed',
          {
            total_resistance: liveComputed.total_resistance,
            current: liveComputed.current,
            structure: liveComputed.structure,
          },
          { state: 'complete' },
        ),
      );
    } else if (!isComplete && wasCompleteRef.current) {
      wasCompleteRef.current = false;
      setInteractionState('building');
      setPredictionModalOpen(false);
      setPredictionSubmitted(false);
    }
    // We intentionally exclude buildEvent from deps to avoid loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isComplete, liveComputed.total_resistance, liveComputed.current]);

  const onAddComponentAt = (
    type: 'battery' | 'resistor' | 'bulb' | 'switch',
    x: number,
    y: number,
    initialValue?: number,
  ): void => {
    if (type === 'battery' && components.some((c) => c.type === 'battery')) {
      return;
    }

    const newComponent: CircuitComponent =
      type === 'battery'
        ? {
            id: uid('battery'),
            type: 'battery',
            x,
            y,
            voltage: initialValue ?? 12,
          }
        : type === 'resistor'
          ? {
              id: uid('res'),
              type: 'resistor',
              x,
              y,
              resistance: initialValue ?? 6,
            }
          : type === 'bulb'
            ? {
                id: uid('bulb'),
                type: 'bulb',
                x,
                y,
                resistance: initialValue ?? 8,
                ratingWatts: 5,
              }
            : { id: uid('switch'), type: 'switch', x, y, closed: true };

    setComponents((prev) => [...prev, newComponent]);
    dispatchEvent(
      buildEvent('component_added', {
        component: type,
        id: newComponent.id,
        value: initialValue,
      }),
    );
  };

  const onMoveComponent = (id: string, x: number, y: number): void => {
    setComponents((prev) =>
      prev.map((c) => (c.id === id ? { ...c, x, y } : c)),
    );
  };

  const onConnectTerminals = (from: TerminalRef, to: TerminalRef): void => {
    if (from.componentId === to.componentId) {
      return;
    }

    const already = connections.some(
      (c) =>
        (c.from.componentId === from.componentId &&
          c.from.terminal === from.terminal &&
          c.to.componentId === to.componentId &&
          c.to.terminal === to.terminal) ||
        (c.from.componentId === to.componentId &&
          c.from.terminal === to.terminal &&
          c.to.componentId === from.componentId &&
          c.to.terminal === from.terminal),
    );

    if (already) {
      return;
    }

    setConnections((prev) => [...prev, { id: uid('wire'), from, to }]);
    dispatchEvent(buildEvent('connection_made', { from, to }));
  };

  const onConnectToWire = (
    from: TerminalRef,
    wireId: string,
    t = 0.5,
  ): void => {
    setConnections((prev) => {
      const hostWire = prev.find((wire) => wire.id === wireId);
      if (!hostWire) {
        return prev;
      }

      const candidates = [hostWire.from, hostWire.to].filter(
        (terminal) =>
          !(
            terminal.componentId === from.componentId &&
            terminal.terminal === from.terminal
          ),
      );
      const target = candidates[0];
      if (!target) {
        return prev;
      }

      const already = prev.some(
        (c) =>
          (c.from.componentId === from.componentId &&
            c.from.terminal === from.terminal &&
            c.to.componentId === target.componentId &&
            c.to.terminal === target.terminal) ||
          (c.from.componentId === target.componentId &&
            c.from.terminal === target.terminal &&
            c.to.componentId === from.componentId &&
            c.to.terminal === from.terminal),
      );

      if (already) {
        return prev;
      }

      return [
        ...prev,
        {
          id: uid('wire'),
          from,
          to: target,
          via: {
            wireId,
            t: Math.max(0.1, Math.min(0.9, t)),
          },
        },
      ];
    });
  };

  const onRemoveConnection = (id: string): void => {
    setConnections((prev) => prev.filter((connection) => connection.id !== id));
    setComputed(defaultComputed);
    setMode('build');
  };

  const onRemoveComponent = (id: string): void => {
    const removed = components.find((c) => c.id === id);
    setComponents((prev) => prev.filter((c) => c.id !== id));
    setConnections((prev) =>
      prev.filter((c) => c.from.componentId !== id && c.to.componentId !== id),
    );
    setComputed(defaultComputed);
    setMode('build');
    if (removed) {
      dispatchEvent(
        buildEvent('component_removed', {
          component: removed.type,
          id: removed.id,
        }),
      );
    }
  };

  const onUpdateResistance = (id: string, resistance: number): void => {
    setComponents((prev) =>
      prev.map((component) => {
        if (
          component.id !== id ||
          (component.type !== 'resistor' && component.type !== 'bulb')
        ) {
          return component;
        }
        return {
          ...component,
          resistance,
        };
      }),
    );
  };

  const onToggleSwitch = (id: string): void => {
    setComponents((prev) =>
      prev.map((component) => {
        if (component.id !== id || component.type !== 'switch') {
          return component;
        }

        return {
          ...component,
          closed: !component.closed,
        };
      }),
    );
    // Any topology change invalidates previous simulation values.
    setComputed(defaultComputed);
    setMode('build');
  };

  const loadSampleCircuit = (): void => {
    setComponents([
      {
        id: 'battery-sample',
        type: 'battery',
        x: 70,
        y: 320,
        voltage: 12,
      },
      {
        id: 'switch-sample',
        type: 'switch',
        x: 70,
        y: 120,
        closed: true,
      },
      {
        id: 'resistor-sample',
        type: 'resistor',
        x: 320,
        y: 120,
        resistance: 6,
      },
      {
        id: 'bulb-sample',
        type: 'bulb',
        x: 320,
        y: 320,
        resistance: 12,
        ratingWatts: 5,
      },
    ]);
    setConnections([
      {
        id: 'wire-s1',
        from: { componentId: 'battery-sample', terminal: 'positive' },
        to: { componentId: 'bulb-sample', terminal: 'left' },
      },
      {
        id: 'wire-s2',
        from: { componentId: 'bulb-sample', terminal: 'right' },
        to: { componentId: 'resistor-sample', terminal: 'right' },
      },
      {
        id: 'wire-s3',
        from: { componentId: 'resistor-sample', terminal: 'left' },
        to: { componentId: 'switch-sample', terminal: 'right' },
      },
      {
        id: 'wire-s4',
        from: { componentId: 'switch-sample', terminal: 'left' },
        to: { componentId: 'battery-sample', terminal: 'negative' },
      },
    ]);
    setComputed(defaultComputed);
    setPredictionEvaluation(null);
    setMode('build');
  };

  const runSimulation = async (): Promise<void> => {
    if (!predictionSubmitted) {
      // Re-open the modal instead of running silently.
      setPredictionModalOpen(true);
      return;
    }

    const nextComputed = computeCircuit({
      components,
      connections,
      computed_values: defaultComputed,
    });
    setComputed(nextComputed);
    setMode('simulate');
    setInteractionState('simulated');

    const evaluation = evaluatePrediction(
      prediction,
      nextComputed.total_resistance,
      nextComputed.current,
    );
    setPredictionEvaluation(evaluation);

    const result = evaluateLevel(
      currentLevel,
      components,
      nextComputed,
      prediction,
    );
    setLevelEval(result);

    const nextAttempts = game.attempts + 1;
    setGame((prev) => ({
      ...prev,
      attempts: nextAttempts,
      status: result.passed ? 'completed' : 'simulated',
      completed_levels: result.passed
        ? Array.from(new Set([...prev.completed_levels, prev.level_id]))
        : prev.completed_levels,
    }));

    dispatchEvent(
      buildEvent(
        'simulation_run',
        {
          actual: nextComputed,
          prediction,
          level_passed: result.passed,
          reasons: result.reasons,
        },
        {
          state: 'simulated',
          actual: nextComputed,
          prediction,
          attemptCount: nextAttempts,
          predicted_value:
            typeof prediction.current === 'number' ? prediction.current : 0,
          actual_value: nextComputed.current,
          reasoning_text: prediction.reflection ?? '',
        },
      ),
    );

    const interaction = {
      student_id: SESSION_ID,
      mode,
      prediction: JSON.stringify(prediction),
      actual_result: JSON.stringify(nextComputed),
      ai_messages: aiMessages,
      timestamp: new Date().toISOString(),
      circuit_state: {
        components,
        connections,
        computed_values: nextComputed,
      },
      misconception_tags: detectMisconceptions(prediction, nextComputed),
    };

    try {
      await logInteraction(interaction);
    } catch {
      // The UI continues even if telemetry fails.
    }
  };

  const sendAI = async (input: string): Promise<void> => {
    const studentMsg: AIMsg = {
      id: uid('ai-msg'),
      role: 'student',
      content: input,
      timestamp: new Date().toISOString(),
    };
    setAiMessages((prev) => [...prev, studentMsg]);
    setAiBusy(true);

    try {
      const response = await askAI({
        mode: 'guided_solve',
        circuit_data: circuitState,
        student_input: input,
        problem: `${activeChallengePrompt} ${summarizeCircuitForChat(circuitState)}`,
      });

      setAiMessages((prev) => [
        ...prev,
        {
          id: uid('ai-msg'),
          role: 'assistant',
          content: response,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch {
      setAiMessages((prev) => [
        ...prev,
        {
          id: uid('ai-msg'),
          role: 'assistant',
          content:
            'I could not reach the guidance API. Start by identifying series vs parallel branches.',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setAiBusy(false);
    }
  };

  const resetAIChat = (): void => {
    setAiMessages([]);
    setAiBusy(false);
  };

  const resetWorkspace = (): void => {
    setComponents([]);
    setConnections([]);
    setComputed(defaultComputed);
    setMode('build');
    setPrediction(emptyPrediction);
    setPredictionEvaluation(null);
    setPredictionSubmitted(false);
    setPredictionModalOpen(false);
    setInteractionState('building');
    setMisconceptionTags([]);
    setNextRequiredAction('');
    setLevelEval(null);
    wasCompleteRef.current = false;
    resetAIChat();
  };

  const handlePredictionSubmit = (next: PredictionInput): void => {
    setPrediction(next);
    setPredictionSubmitted(true);
    setPredictionModalOpen(false);
    setInteractionState('predicted');
    setMode('predict');
    setGame((prev) => ({ ...prev, status: 'predicted' }));
    dispatchEvent(
      buildEvent(
        'prediction_submitted',
        { current: next.current, reflection: next.reflection },
        {
          state: 'predicted',
          prediction: next,
          predicted_value: typeof next.current === 'number' ? next.current : 0,
          reasoning_text: next.reflection ?? '',
        },
      ),
    );
  };

  const selectLevel = (id: string): void => {
    if (id === game.level_id) {
      return;
    }
    setGame((prev) => ({
      ...prev,
      level_id: id,
      status: 'building',
      attempts: 0,
    }));
    setLevelEval(null);
    resetWorkspace();
  };

  const goToNextLevel = (): void => {
    const nextId = nextLevelId(game.level_id);
    if (!nextId) {
      return;
    }
    selectLevel(nextId);
  };

  if (activeView === 'teacher') {
    return (
      <main className="mx-auto max-w-7xl p-4 md:p-6">
        <header className="mb-4 flex items-center justify-between">
          <h1 className="font-display text-2xl font-bold">AI Circuit Lab</h1>
          <button
            className="rounded-lg bg-circuit-ink px-3 py-2 text-sm font-semibold text-white"
            onClick={() => setActiveView('student')}
          >
            Back to Student View
          </button>
        </header>
        <TeacherPanel />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1400px] p-4 md:p-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl font-bold">Circuit Quest</h1>
          <p className="text-sm text-slate-700">
            AI-guided reasoning game · Level {currentLevel.level_id}:{' '}
            {currentLevel.title}
          </p>
        </div>

        <div className="flex gap-2">
          {(['build', 'predict', 'simulate', 'challenge'] as const).map((m) => (
            <button
              key={m}
              className={`rounded-full px-3 py-2 text-sm font-medium ${
                mode === m
                  ? 'bg-circuit-ink text-white'
                  : 'bg-white text-circuit-ink'
              }`}
              onClick={() => setMode(m)}
            >
              {m}
            </button>
          ))}
          <button
            className="rounded-full bg-circuit-brass px-3 py-2 text-sm font-semibold text-circuit-ink"
            onClick={() => setActiveView('teacher')}
          >
            Teacher Mode
          </button>
        </div>
      </header>

      <section className="grid items-start gap-4 xl:grid-cols-[280px_1fr_320px]">
        <div className="space-y-4 xl:sticky xl:top-4">
          <div className="panel soft-shadow p-4">
            <h3 className="font-display text-lg font-semibold">
              Run Simulation
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Compute values for your current build.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                className="rounded-lg bg-circuit-ink px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
                onClick={runSimulation}
                disabled={!predictionSubmitted || !isComplete}
                title={
                  !isComplete
                    ? 'Complete the circuit first'
                    : !predictionSubmitted
                      ? 'Submit a prediction first'
                      : 'Run simulation'
                }
              >
                Simulate
              </button>
              {isComplete && !predictionSubmitted ? (
                <button
                  className="rounded-lg bg-emerald-100 px-4 py-2 text-sm font-semibold text-emerald-900"
                  onClick={() => setPredictionModalOpen(true)}
                >
                  Predict first
                </button>
              ) : null}
              <button
                className="rounded-lg bg-amber-100 px-4 py-2 text-sm font-semibold text-amber-950"
                onClick={loadSampleCircuit}
              >
                Load Example
              </button>
            </div>

            <p className="mt-2 text-[11px] uppercase tracking-wide text-slate-500">
              State:{' '}
              <strong className="text-slate-800">{interactionState}</strong>
              {nextRequiredAction ? (
                <>
                  {' '}
                  · Next:{' '}
                  <strong className="text-slate-800">
                    {nextRequiredAction}
                  </strong>
                </>
              ) : null}
            </p>

            <p className="mt-3 text-sm text-slate-700">
              Total resistance:{' '}
              <strong>{computed.total_resistance.toFixed(2)} Ω</strong> | Total
              current: <strong>{computed.current.toFixed(2)} A</strong> |
              Layout: <strong>{computed.structure}</strong>
            </p>

            {predictionEvaluation ? (
              <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
                <strong>
                  {predictionEvaluation.result === 'correct'
                    ? 'Correct'
                    : predictionEvaluation.result === 'partially_correct'
                      ? 'Partially correct'
                      : 'Incorrect'}
                </strong>
                <ul className="mt-1 list-disc pl-5">
                  {predictionEvaluation.messages.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
                {prediction.current !== undefined ? (
                  <p className="mt-2 text-slate-700">
                    You predicted{' '}
                    <strong>{Number(prediction.current).toFixed(2)} A</strong>,
                    actual is <strong>{computed.current.toFixed(2)} A</strong>{' '}
                    (Δ{' '}
                    <span
                      className={
                        Math.abs(
                          Number(prediction.current) - computed.current,
                        ) < 0.2
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }
                    >
                      {(Number(prediction.current) - computed.current).toFixed(
                        2,
                      )}{' '}
                      A
                    </span>
                    ).{' '}
                    {(() => {
                      const err = Math.abs(
                        Number(prediction.current) - computed.current,
                      );
                      const label =
                        err < 0.1 ? 'Correct' : err < 0.5 ? 'Close' : 'Far';
                      const cls =
                        label === 'Correct'
                          ? 'bg-emerald-100 text-emerald-800'
                          : label === 'Close'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800';
                      return (
                        <span
                          className={`ml-1 inline-block rounded px-2 py-0.5 text-xs font-semibold ${cls}`}
                        >
                          {label}
                        </span>
                      );
                    })()}
                  </p>
                ) : null}
                <p className="mt-2 italic text-slate-700">
                  Why do you think this happened?
                </p>
              </div>
            ) : null}
            {misconceptionTags.length ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {misconceptionTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-medium text-rose-800"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <LevelPanel
            level={currentLevel}
            game={game}
            evaluation={levelEval}
            onSelectLevel={selectLevel}
            onNextLevel={goToNextLevel}
            hasNext={nextLevelId(game.level_id) !== null}
          />
        </div>

        <CircuitCanvas
          components={components}
          connections={connections}
          computed={computed}
          simulating={mode === 'simulate'}
          onAddComponentAt={onAddComponentAt}
          onMoveComponent={onMoveComponent}
          onConnectTerminals={onConnectTerminals}
          onConnectToWire={onConnectToWire}
          onRemoveConnection={onRemoveConnection}
          onRemoveComponent={onRemoveComponent}
          onUpdateResistance={onUpdateResistance}
          onToggleSwitch={onToggleSwitch}
          onLoadSampleCircuit={loadSampleCircuit}
          onResetCanvas={resetWorkspace}
        />

        <AIChatPanel
          messages={aiMessages}
          loading={aiBusy}
          onSend={sendAI}
          onReset={resetAIChat}
        />
      </section>

      <PredictionModal
        open={predictionModalOpen}
        initial={prediction}
        onSubmit={handlePredictionSubmit}
        onClose={() => setPredictionModalOpen(false)}
      />
    </main>
  );
}
