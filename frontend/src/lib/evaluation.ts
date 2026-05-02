import { PredictionEvaluation, PredictionInput } from '../types/circuit';

const TOLERANCE = 0.08;

function withinTolerance(predicted: number, actual: number): boolean {
  if (actual === 0) {
    return predicted === 0;
  }
  return Math.abs(predicted - actual) / Math.abs(actual) <= TOLERANCE;
}

export function evaluatePrediction(
  prediction: PredictionInput,
  actualResistance: number,
  actualCurrent: number,
): PredictionEvaluation {
  const messages: string[] = [];
  let hitCount = 0;
  let checks = 0;

  if (typeof prediction.totalResistance === 'number') {
    checks += 1;
    if (withinTolerance(prediction.totalResistance, actualResistance)) {
      hitCount += 1;
      messages.push('Your total resistance estimate is close.');
    } else {
      messages.push(
        `Resistance estimate is off. Expected about ${actualResistance.toFixed(2)} ohms.`,
      );
    }
  }

  if (typeof prediction.current === 'number') {
    checks += 1;
    if (withinTolerance(prediction.current, actualCurrent)) {
      hitCount += 1;
      messages.push('Your current estimate is close.');
    } else {
      messages.push(
        `Current estimate is off. Expected about ${actualCurrent.toFixed(2)} A.`,
      );
    }
  }

  if (checks === 0) {
    return {
      result: 'incorrect',
      messages: ['Add at least one prediction before simulating.'],
    };
  }

  if (hitCount === checks) {
    return {
      result: 'correct',
      messages,
    };
  }

  if (hitCount > 0) {
    return {
      result: 'partially_correct',
      messages,
    };
  }

  return {
    result: 'incorrect',
    messages,
  };
}
