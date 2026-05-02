import { Challenge, CircuitComponent, ComputedValues } from '../types/circuit';

interface ChallengePanelProps {
  challenges: Challenge[];
  activeChallengeId: string;
  setActiveChallengeId: (id: string) => void;
  computed: ComputedValues;
  components: CircuitComponent[];
}

export function ChallengePanel({
  challenges,
  activeChallengeId,
  setActiveChallengeId,
  computed,
  components,
}: ChallengePanelProps) {
  const active =
    challenges.find((c) => c.id === activeChallengeId) ?? challenges[0];
  const solved = active ? active.validate(computed, components) : false;

  return (
    <section className="panel soft-shadow p-4">
      <h3 className="font-display text-lg font-semibold">Challenge Mode</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {challenges.map((challenge) => (
          <button
            key={challenge.id}
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              challenge.id === activeChallengeId
                ? 'bg-circuit-ink text-white'
                : 'bg-slate-100 text-slate-700'
            }`}
            onClick={() => setActiveChallengeId(challenge.id)}
          >
            {challenge.id}
          </button>
        ))}
      </div>

      <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
        {active?.prompt}
      </p>

      <div
        className={`mt-3 rounded-lg px-3 py-2 text-sm font-medium ${
          solved
            ? 'bg-emerald-100 text-emerald-800'
            : 'bg-amber-100 text-amber-800'
        }`}
      >
        {solved
          ? 'Challenge complete'
          : 'Not complete yet. Build and simulate to check.'}
      </div>
    </section>
  );
}
