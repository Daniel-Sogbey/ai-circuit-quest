import axios from 'axios';
import {
  AIRequestContext,
  InteractionLog,
  TeacherSessionDetail,
  TeacherSessionSummary,
} from '../types/circuit';
import { AppEvent, EventResponse } from '../types/events';

const api = axios.create({
  baseURL: '/api',
});

export async function askAI(payload: AIRequestContext): Promise<string> {
  const { data } = await api.post<{ response: string }>('/ai/respond', payload);
  return data.response;
}

export async function sendEvent(event: AppEvent): Promise<EventResponse> {
  const body = {
    event_type: event.type,
    session_id: event.sessionId,
    student_id: event.sessionId,
    payload: event.payload,
    circuit_data: event.circuit,
    state: event.state,
    prediction: event.prediction ?? null,
    actual_result: event.actual ?? null,
    problem: event.problem ?? '',
    timestamp: event.timestamp,
    level_id: event.levelId ?? '',
    attempt_count: event.attemptCount ?? 0,
    predicted_value: event.predicted_value ?? 0,
    actual_value: event.actual_value ?? 0,
    reasoning_text: event.reasoning_text ?? '',
  };
  const { data } = await api.post<EventResponse>('/event', body);
  return data;
}

export async function logInteraction(payload: InteractionLog): Promise<void> {
  await api.post('/logs/interaction', payload);
}

export async function getTeacherSessions(): Promise<TeacherSessionSummary[]> {
  const { data } = await api.get<TeacherSessionSummary[]>('/teacher/sessions');
  return data;
}

export async function getTeacherSessionDetail(
  sessionId: string,
): Promise<TeacherSessionDetail> {
  const { data } = await api.get<TeacherSessionDetail>(
    `/teacher/sessions/${sessionId}`,
  );
  return data;
}

export async function updateTeacherControls(
  sessionId: string,
  controls: TeacherSessionDetail['ai_controls'],
): Promise<void> {
  await api.post(`/teacher/ai-controls`, {
    session_id: sessionId,
    ...controls,
  });
}

export function createTeacherEventsSource(): EventSource {
  return new EventSource('/api/teacher/events');
}
