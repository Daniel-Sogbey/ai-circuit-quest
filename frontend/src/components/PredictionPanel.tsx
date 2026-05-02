import { PredictionInput } from '../types/circuit';

interface PredictionPanelProps {
  prediction: PredictionInput;
  setPrediction: (next: PredictionInput) => void;
}

export function PredictionPanel({
  prediction,
  setPrediction,
}: PredictionPanelProps) {
  return (
    <section className="panel soft-shadow p-4">
      <h3 className="font-display text-lg font-semibold">Predict Mode</h3>
      <p className="mt-1 text-sm text-slate-700">
        Before simulating, estimate total resistance and current.
      </p>

      <div className="mt-4 space-y-3">
        <label className="block text-sm font-medium">
          What is the total resistance (ohms)?
          <input
            type="number"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            value={prediction.totalResistance ?? ''}
            onChange={(e) =>
              setPrediction({
                ...prediction,
                totalResistance:
                  e.target.value.trim() === ''
                    ? undefined
                    : Number(e.target.value),
              })
            }
            placeholder="e.g. 6"
          />
        </label>

        <label className="block text-sm font-medium">
          What do you expect current to be (A)?
          <input
            type="number"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            value={prediction.current ?? ''}
            onChange={(e) =>
              setPrediction({
                ...prediction,
                current:
                  e.target.value.trim() === ''
                    ? undefined
                    : Number(e.target.value),
              })
            }
            placeholder="e.g. 2"
          />
        </label>

        <label className="block text-sm font-medium">
          Why do you think this will happen?
          <textarea
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            rows={3}
            value={prediction.reflection ?? ''}
            onChange={(e) =>
              setPrediction({ ...prediction, reflection: e.target.value })
            }
            placeholder="Explain your reasoning in terms of V, I, and R."
          />
        </label>
      </div>
    </section>
  );
}
