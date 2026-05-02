import { FormEvent, useState } from 'react';
import { PredictionInput } from '../types/circuit';

interface PredictionModalProps {
  open: boolean;
  initial: PredictionInput;
  onSubmit: (prediction: PredictionInput) => void;
  onClose: () => void;
}

/**
 * Required prediction step shown automatically when the circuit
 * becomes complete. Simulation stays disabled until this is filled in.
 */
export function PredictionModal({
  open,
  initial,
  onSubmit,
  onClose,
}: PredictionModalProps) {
  const [current, setCurrent] = useState<string>(
    initial.current !== undefined ? String(initial.current) : '',
  );
  const [reflection, setReflection] = useState<string>(
    initial.reflection ?? '',
  );

  if (!open) {
    return null;
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed: PredictionInput = {
      current: current.trim() === '' ? undefined : Number(current),
      reflection: reflection.trim(),
      totalResistance: initial.totalResistance,
    };
    if (parsed.current === undefined || Number.isNaN(parsed.current)) {
      return;
    }
    if (!parsed.reflection || parsed.reflection.length < 4) {
      return;
    }
    onSubmit(parsed);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <h3 className="font-display text-lg font-semibold text-slate-900">
          Predict before simulating
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          Your circuit is complete. Estimate the current and explain your
          reasoning before running the simulation.
        </p>

        <form className="mt-4 space-y-3" onSubmit={submit}>
          <label className="block text-sm font-medium text-slate-800">
            What do you think the current will be? (A)
            <input
              type="number"
              step="0.01"
              autoFocus
              required
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              placeholder="e.g. 2"
            />
          </label>

          <label className="block text-sm font-medium text-slate-800">
            Explain your reasoning (V = IR)
            <textarea
              rows={3}
              required
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              placeholder="Because the loop has..."
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-circuit-ink px-4 py-2 text-sm font-semibold text-white"
            >
              Submit prediction
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
