import { GameState, LEVELS, Level, LevelEvalResult } from '../lib/levels';

const CONCEPT_LABELS: Record<string, string> = {
  closed_loop: 'Closed loop',
  battery_role: 'Battery role',
  'V=IR': "Ohm's law (V = I × R)",
  series_R_sum: 'Series resistance adds up',
  parallel_branches: 'Parallel branches',
  series_parallel_combo: 'Series + parallel combined',
};

function conceptLabel(key: string): string {
  return CONCEPT_LABELS[key] ?? key.replace(/_/g, ' ');
}

interface LevelPanelProps {
  level: Level;
  game: GameState;
  evaluation: LevelEvalResult | null;
  onSelectLevel: (id: string) => void;
  onNextLevel: () => void;
  hasNext: boolean;
}

/**
 * Compact game UI: level indicator, objective, attempts, and a
 * progress strip across all five levels.
 */
export function LevelPanel({
  level,
  game,
  evaluation,
  onSelectLevel,
  onNextLevel,
  hasNext,
}: LevelPanelProps) {
  const levelIdx = LEVELS.findIndex((l) => l.level_id === level.level_id);
  const passed = evaluation?.passed ?? false;

  return (
    <section className="panel soft-shadow p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-emerald-700">
            Circuit Quest · Level {levelIdx + 1} / {LEVELS.length}
          </p>
          <h3 className="font-display text-lg font-semibold text-slate-900">
            {level.title}
          </h3>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
            game.status === 'completed'
              ? 'bg-emerald-100 text-emerald-800'
              : game.status === 'simulated'
                ? 'bg-sky-100 text-sky-800'
                : game.status === 'predicted'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-100 text-slate-700'
          }`}
        >
          {game.status}
        </span>
      </div>

      <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-800">
        {level.objective}
      </p>

      <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
        <span>
          Attempts: <strong className="text-slate-800">{game.attempts}</strong>
        </span>
        <span>
          Concepts:{' '}
          <strong className="text-slate-800">
            {level.expected_concepts.map(conceptLabel).join(', ')}
          </strong>
        </span>
      </div>

      <div className="mt-3 flex gap-1">
        {LEVELS.map((l) => {
          const done = game.completed_levels.includes(l.level_id);
          const active = l.level_id === level.level_id;
          return (
            <button
              key={l.level_id}
              type="button"
              onClick={() => onSelectLevel(l.level_id)}
              title={l.title}
              className={`h-2 flex-1 rounded-full transition ${
                done
                  ? 'bg-emerald-500'
                  : active
                    ? 'bg-circuit-ink'
                    : 'bg-slate-200 hover:bg-slate-300'
              }`}
            />
          );
        })}
      </div>

      {evaluation ? (
        <div
          className={`mt-3 rounded-lg p-3 text-sm ${
            passed
              ? 'bg-emerald-50 text-emerald-900'
              : 'bg-rose-50 text-rose-900'
          }`}
        >
          <strong>{passed ? 'Level complete' : 'Not yet'}</strong>
          {!passed && evaluation.reasons.length ? (
            <ul className="mt-1 list-disc pl-5">
              {evaluation.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          ) : null}
          {passed && hasNext ? (
            <button
              type="button"
              className="mt-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
              onClick={onNextLevel}
            >
              Next level →
            </button>
          ) : null}
          {passed && !hasNext ? (
            <p className="mt-1 text-xs">All levels cleared.</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
