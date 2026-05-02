import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createTeacherEventsSource,
  getTeacherSessionDetail,
  getTeacherSessions,
  updateTeacherControls,
} from '../lib/api';
import {
  InteractionLog,
  TeacherEvent,
  TeacherSessionDetail,
  TeacherSessionSummary,
} from '../types/circuit';

function safeParseObject(raw: string): Record<string, unknown> | null {
  if (!raw || raw === '-') return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function shortTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function summarizePrediction(log: InteractionLog): string {
  const parsed = safeParseObject(log.prediction);
  if (!parsed)
    return log.prediction && log.prediction !== '{}'
      ? log.prediction
      : 'No prediction';

  const parts: string[] = [];
  if (typeof parsed.totalResistance === 'number') {
    parts.push(`R ${parsed.totalResistance.toFixed(2)} ohm`);
  }
  if (typeof parsed.current === 'number') {
    parts.push(`I ${parsed.current.toFixed(2)} A`);
  }
  if (
    typeof parsed.reflection === 'string' &&
    parsed.reflection.trim().length > 0
  ) {
    const text = parsed.reflection.trim();
    parts.push(
      `Reflection: ${text.slice(0, 48)}${text.length > 48 ? '...' : ''}`,
    );
  }
  return parts.length > 0 ? parts.join(' | ') : 'Prediction logged';
}

function summarizeActual(log: InteractionLog): string {
  const parsed = safeParseObject(log.actual_result);
  if (!parsed) return log.actual_result || '-';

  const r = parsed.total_resistance;
  const i = parsed.current;
  const structure = parsed.structure;
  if (
    typeof r === 'number' &&
    typeof i === 'number' &&
    (structure === 'series' ||
      structure === 'parallel' ||
      structure === 'mixed')
  ) {
    return `R ${r.toFixed(2)} ohm, I ${i.toFixed(2)} A, ${structure}`;
  }
  return 'Computed values captured';
}

function modeTone(mode: InteractionLog['mode']): string {
  switch (mode) {
    case 'simulate':
      return 'bg-emerald-100 text-emerald-800';
    case 'predict':
      return 'bg-sky-100 text-sky-800';
    case 'challenge':
      return 'bg-violet-100 text-violet-800';
    default:
      return 'bg-slate-100 text-slate-700';
  }
}

export function TeacherPanel() {
  const [sessions, setSessions] = useState<TeacherSessionSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [detail, setDetail] = useState<TeacherSessionDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [liveStatus, setLiveStatus] = useState<
    'connected' | 'connecting' | 'offline'
  >('connecting');

  const loadSessions = useCallback(async () => {
    try {
      const next = await getTeacherSessions();
      setSessions(next);
      setSelectedId((prev) => prev || next[0]?.id || '');
      setError('');
    } catch {
      setError('Could not load sessions.');
    }
  }, []);

  const loadDetail = useCallback(async (sessionId: string) => {
    if (!sessionId) return;
    setLoading(true);
    try {
      const res = await getTeacherSessionDetail(sessionId);
      setDetail(res);
      setError('');
    } catch {
      setError('Could not load session detail.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  useEffect(() => {
    const source = createTeacherEventsSource();
    setLiveStatus('connecting');

    const onLiveUpdate = (raw: MessageEvent) => {
      const payload = JSON.parse(raw.data) as TeacherEvent;
      setLiveStatus('connected');
      loadSessions();
      if (!payload.session_id || payload.session_id === selectedId) {
        const sid = payload.session_id || selectedId;
        if (sid) loadDetail(sid);
      }
    };

    source.addEventListener('ready', () => setLiveStatus('connected'));
    source.addEventListener('session_updated', onLiveUpdate);
    source.addEventListener('controls_updated', onLiveUpdate);
    source.onerror = () => setLiveStatus('offline');

    return () => source.close();
  }, [selectedId, loadSessions, loadDetail]);

  const applyControls = async (next: TeacherSessionDetail['ai_controls']) => {
    if (!detail) return;

    setDetail({ ...detail, ai_controls: next });
    try {
      await updateTeacherControls(detail.id, next);
    } catch {
      setError('Unable to save AI controls.');
    }
  };

  const dashboard = useMemo(() => {
    if (!detail) return null;

    const logs = [...detail.interaction_logs].sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
    const messages = logs.flatMap((log) => log.ai_messages);
    const studentPrompts = messages.filter((m) => m.role === 'student').length;
    const assistantReplies = messages.filter(
      (m) => m.role === 'assistant',
    ).length;
    const predictionAttempts = logs.filter((log) => {
      const parsed = safeParseObject(log.prediction);
      return (
        parsed !== null &&
        (typeof parsed.totalResistance === 'number' ||
          typeof parsed.current === 'number' ||
          typeof parsed.reflection === 'string')
      );
    }).length;
    const simulateRuns = logs.filter((log) => log.mode === 'simulate').length;

    const misconceptionMap = new Map<string, number>();
    logs.forEach((log) => {
      (log.misconception_tags ?? []).forEach((tag) => {
        misconceptionMap.set(tag, (misconceptionMap.get(tag) ?? 0) + 1);
      });
    });
    detail.misconception_tags.forEach((tag) => {
      if (!misconceptionMap.has(tag)) misconceptionMap.set(tag, 1);
    });

    const recentConversation = logs
      .flatMap((log) =>
        log.ai_messages.map((msg) => ({
          ...msg,
          at: log.timestamp,
        })),
      )
      .slice(-8)
      .reverse();

    return {
      logs,
      studentPrompts,
      assistantReplies,
      predictionAttempts,
      simulateRuns,
      misconceptionCounts: Array.from(misconceptionMap.entries()).sort(
        (a, b) => b[1] - a[1],
      ),
      latestCircuit: logs[0]?.circuit_state ?? null,
      recentConversation,
    };
  }, [detail]);

  return (
    <section className="panel soft-shadow p-4">
      <h2 className="font-display text-xl font-semibold">Teacher Mode</h2>
      <p className="mt-1 text-sm text-slate-600">
        Structured view of student activity, AI interactions, prediction
        quality, and circuit progression.
      </p>
      <p className="mt-2 text-xs">
        Live stream:{' '}
        <span
          className={`font-semibold ${
            liveStatus === 'connected'
              ? 'text-emerald-700'
              : liveStatus === 'connecting'
                ? 'text-amber-700'
                : 'text-red-700'
          }`}
        >
          {liveStatus}
        </span>
      </p>

      {error ? (
        <div className="mt-3 rounded bg-red-100 p-2 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-[300px_1fr]">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <h3 className="font-semibold">Active Sessions</h3>
          <p className="mt-1 text-xs text-slate-500">
            Select a student to inspect structured analytics.
          </p>
          <ul className="mt-2 space-y-2">
            {sessions.map((session) => (
              <li key={session.id}>
                <button
                  className={`w-full rounded-lg border px-2 py-2 text-left text-sm ${
                    selectedId === session.id
                      ? 'border-circuit-ink bg-circuit-ink text-white'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                  onClick={() => setSelectedId(session.id)}
                >
                  <div className="font-medium">{session.student_id}</div>
                  <div className="text-xs opacity-80">{session.status}</div>
                  <div className="mt-1 text-[11px] opacity-75">
                    {shortTime(session.updated_at)}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3">
          {loading ? (
            <p className="text-sm text-slate-600">Loading session...</p>
          ) : null}
          {!loading && !detail ? (
            <p className="text-sm text-slate-600">Select a session.</p>
          ) : null}

          {detail && dashboard ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">{detail.student_id}</h3>
                    <p className="text-sm text-slate-600">
                      Current problem: {detail.current_problem}
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
                    {detail.status}
                  </span>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs uppercase tracking-wider text-slate-500">
                    Interactions
                  </p>
                  <p className="mt-1 text-2xl font-bold text-circuit-ink">
                    {dashboard.logs.length}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs uppercase tracking-wider text-slate-500">
                    AI Prompts / Replies
                  </p>
                  <p className="mt-1 text-2xl font-bold text-circuit-ink">
                    {dashboard.studentPrompts} / {dashboard.assistantReplies}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs uppercase tracking-wider text-slate-500">
                    Prediction Attempts
                  </p>
                  <p className="mt-1 text-2xl font-bold text-circuit-ink">
                    {dashboard.predictionAttempts}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs uppercase tracking-wider text-slate-500">
                    Simulations
                  </p>
                  <p className="mt-1 text-2xl font-bold text-circuit-ink">
                    {dashboard.simulateRuns}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
                <div className="space-y-4">
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <h4 className="font-semibold">AI Guidance Controls</h4>
                    <p className="mt-1 text-xs text-slate-500">
                      Adjust AI coaching behavior for this session.
                    </p>
                    <div className="mt-3 grid gap-3 md:grid-cols-3">
                      <label className="rounded border p-2 text-sm">
                        <input
                          type="checkbox"
                          checked={detail.ai_controls.strict_guidance}
                          onChange={(e) =>
                            applyControls({
                              ...detail.ai_controls,
                              strict_guidance: e.target.checked,
                            })
                          }
                        />{' '}
                        Strict guidance
                      </label>

                      <label className="rounded border p-2 text-sm">
                        Hint level
                        <select
                          className="mt-1 w-full rounded border p-1"
                          value={detail.ai_controls.hint_level}
                          onChange={(e) =>
                            applyControls({
                              ...detail.ai_controls,
                              hint_level: e.target.value as
                                | 'low'
                                | 'medium'
                                | 'high',
                            })
                          }
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                        </select>
                      </label>

                      <label className="rounded border p-2 text-sm">
                        <input
                          type="checkbox"
                          checked={detail.ai_controls.step_enforcement}
                          onChange={(e) =>
                            applyControls({
                              ...detail.ai_controls,
                              step_enforcement: e.target.checked,
                            })
                          }
                        />{' '}
                        Step enforcement
                      </label>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <h4 className="font-semibold">Learning Timeline</h4>
                    <div className="mt-2 max-h-[360px] space-y-2 overflow-auto rounded bg-slate-50 p-2">
                      {dashboard.logs.length === 0 ? (
                        <p className="text-sm text-slate-500">
                          No interactions logged yet.
                        </p>
                      ) : (
                        dashboard.logs.map((log, index) => (
                          <article
                            key={`${log.timestamp}-${index}`}
                            className="rounded bg-white p-2 text-sm shadow-sm"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${modeTone(log.mode)}`}
                              >
                                {log.mode}
                              </span>
                              <span className="text-xs text-slate-500">
                                {shortTime(log.timestamp)}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-700">
                              <strong>Prediction:</strong>{' '}
                              {summarizePrediction(log)}
                            </p>
                            <p className="mt-1 text-slate-700">
                              <strong>Actual:</strong> {summarizeActual(log)}
                            </p>
                          </article>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <h4 className="font-semibold">Misconception Tracker</h4>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {dashboard.misconceptionCounts.length === 0 ? (
                        <span className="text-sm text-slate-500">
                          No tags yet
                        </span>
                      ) : (
                        dashboard.misconceptionCounts.map(([tag, count]) => (
                          <span
                            key={tag}
                            className="rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-800"
                          >
                            {tag} ({count})
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <h4 className="font-semibold">Latest Circuit Snapshot</h4>
                    {dashboard.latestCircuit ? (
                      <div className="mt-2 space-y-1 text-sm text-slate-700">
                        <p>
                          Components:{' '}
                          {dashboard.latestCircuit.components.length}
                        </p>
                        <p>
                          Wires: {dashboard.latestCircuit.connections.length}
                        </p>
                        <p>
                          Structure:{' '}
                          {dashboard.latestCircuit.computed_values.structure}
                        </p>
                        <p>
                          Total R:{' '}
                          {dashboard.latestCircuit.computed_values.total_resistance.toFixed(
                            2,
                          )}{' '}
                          ohm
                        </p>
                        <p>
                          Total I:{' '}
                          {dashboard.latestCircuit.computed_values.current.toFixed(
                            2,
                          )}{' '}
                          A
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500">
                        No circuit data yet.
                      </p>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <h4 className="font-semibold">Recent AI Conversation</h4>
                    <div className="mt-2 max-h-60 space-y-2 overflow-auto rounded bg-slate-50 p-2">
                      {dashboard.recentConversation.length === 0 ? (
                        <p className="text-sm text-slate-500">
                          No AI activity yet.
                        </p>
                      ) : (
                        dashboard.recentConversation.map((msg) => (
                          <article
                            key={`${msg.id}-${msg.timestamp}`}
                            className="rounded bg-white p-2 text-xs shadow-sm"
                          >
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <span
                                className={`rounded-full px-2 py-0.5 font-semibold ${
                                  msg.role === 'assistant'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-sky-100 text-sky-800'
                                }`}
                              >
                                {msg.role}
                              </span>
                              <span className="text-slate-500">
                                {shortTime(msg.at)}
                              </span>
                            </div>
                            <p className="line-clamp-4 text-slate-700">
                              {msg.content}
                            </p>
                          </article>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
