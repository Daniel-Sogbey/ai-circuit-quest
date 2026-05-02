import { FormEvent, ReactNode, useState } from 'react';
import { AIMsg } from '../types/circuit';

interface AIChatPanelProps {
  messages: AIMsg[];
  loading: boolean;
  onSend: (input: string) => Promise<void>;
  onReset: () => void;
}

const SUGGESTIONS = [
  'What is happening in my circuit?',
  'Why is the current low?',
  'Is this series or parallel?',
];

function ChatSparkIcon(): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="M12 3 13.8 8.2 19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" />
      <path d="M19 3v4" />
      <path d="M21 5h-4" />
    </svg>
  );
}

function ResetIcon(): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="M20 11a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v6h-6" />
    </svg>
  );
}

function normalizeAssistantContent(content: string): string {
  return content
    .replace(/\s+(?=\d+\.\s)/g, '\n')
    .replace(/\s+(?=Next step:)/gi, '\n')
    .replace(/\s+(?=Question:)/gi, '\n');
}

function renderInlineFormatting(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);

  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={`${part}-${index}`}>{part.slice(2, -2)}</strong>;
    }

    return part;
  });
}

function renderAssistantContent(content: string): JSX.Element {
  const normalized = normalizeAssistantContent(content);
  const blocks = normalized.split(/\n\s*\n/).filter((block) => block.trim());

  return (
    <div className="space-y-2 leading-relaxed">
      {blocks.map((block, index) => {
        const lines = block
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean);

        const numbered = lines.every((line) => /^\d+\.\s+/.test(line));
        const bulleted = lines.every((line) => /^[-*]\s+/.test(line));

        if (numbered) {
          return (
            <ol key={index} className="list-decimal space-y-1 pl-5">
              {lines.map((line) => (
                <li key={line}>
                  {renderInlineFormatting(line.replace(/^\d+\.\s+/, ''))}
                </li>
              ))}
            </ol>
          );
        }

        if (bulleted) {
          return (
            <ul key={index} className="list-disc space-y-1 pl-5">
              {lines.map((line) => (
                <li key={line}>
                  {renderInlineFormatting(line.replace(/^[-*]\s+/, ''))}
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={index} className="whitespace-pre-wrap">
            {renderInlineFormatting(block)}
          </p>
        );
      })}
    </div>
  );
}

export function AIChatPanel({
  messages,
  loading,
  onSend,
  onReset,
}: AIChatPanelProps) {
  const [draft, setDraft] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) {
      return;
    }
    setDraft('');
    await onSend(trimmed);
  };

  return (
    <section className="panel soft-shadow mb-3 flex min-h-[420px] flex-col overflow-hidden p-3 xl:h-[calc(100vh-13.5rem)] xl:max-h-[calc(100vh-13.5rem)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="rounded-full bg-emerald-100 p-2 text-emerald-700">
            <ChatSparkIcon />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold">
              Circuit Coach
            </h3>
            <p className="text-[11px] text-slate-500">
              About your current setup
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
            {messages.length} msgs
          </div>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-200"
            onClick={onReset}
            title="Reset chat"
          >
            <ResetIcon />
            Reset
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200"
            onClick={() => setDraft(suggestion)}
          >
            {suggestion}
          </button>
        ))}
      </div>

      <div className="mt-3 min-h-0 flex-1 overflow-y-auto rounded-2xl bg-slate-50 p-2">
        {messages.length === 0 ? (
          <div className="flex h-full min-h-32 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/70 p-4 text-center text-sm text-slate-500">
            Ask about the circuit on the canvas.
          </div>
        ) : null}
        <div className="space-y-2">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm shadow-sm ${
                msg.role === 'student'
                  ? 'ml-auto bg-circuit-ink text-white'
                  : 'bg-white text-slate-800'
              }`}
            >
              {msg.role === 'assistant' ? (
                renderAssistantContent(msg.content)
              ) : (
                <p className="whitespace-pre-wrap">{msg.content}</p>
              )}
            </div>
          ))}
          {loading ? (
            <div className="inline-flex items-center gap-2 rounded-2xl bg-white px-3 py-2 text-sm text-slate-500 shadow-sm">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              Thinking
            </div>
          ) : null}
        </div>
      </div>

      <form className="mt-3" onSubmit={submit}>
        <textarea
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="w-full resize-none rounded-2xl border border-slate-200 px-3 py-2 text-sm"
          placeholder="Ask about this circuit..."
        />
        <button
          disabled={loading}
          className="mt-2 w-full rounded-2xl bg-circuit-ink px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          Ask About My Setup
        </button>
      </form>
    </section>
  );
}
