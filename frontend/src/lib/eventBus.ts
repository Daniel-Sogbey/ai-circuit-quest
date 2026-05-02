import { AppEvent, AppEventType } from '../types/events';

type Listener = (event: AppEvent) => void;

const listeners = new Set<Listener>();

/**
 * Centralised event dispatcher. UI components call dispatchEvent for
 * meaningful actions; the App subscribes once and forwards events to
 * the backend AI guidance loop.
 */
export function dispatchEvent(event: AppEvent): void {
  // Snapshot to avoid mutation during iteration.
  Array.from(listeners).forEach((listener) => {
    try {
      listener(event);
    } catch (error) {
      // Swallow listener failures so one broken consumer cannot stop
      // the rest of the loop.
      // eslint-disable-next-line no-console
      console.error('event listener failed', error);
    }
  });
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const EVENT_TYPES: Record<string, AppEventType> = {
  COMPONENT_ADDED: 'component_added',
  COMPONENT_REMOVED: 'component_removed',
  CONNECTION_MADE: 'connection_made',
  CIRCUIT_COMPLETED: 'circuit_completed',
  PREDICTION_SUBMITTED: 'prediction_submitted',
  SIMULATION_RUN: 'simulation_run',
  REFLECTION_SUBMITTED: 'reflection_submitted',
};
