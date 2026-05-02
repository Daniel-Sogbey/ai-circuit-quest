import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CircuitComponent,
  ComputedValues,
  TerminalRef,
  TerminalType,
  WireConnection,
} from '../types/circuit';

interface CircuitCanvasProps {
  components: CircuitComponent[];
  connections: WireConnection[];
  computed: ComputedValues;
  simulating: boolean;
  onAddComponentAt: (
    type: 'battery' | 'resistor' | 'bulb' | 'switch',
    x: number,
    y: number,
    initialValue?: number,
  ) => void;
  onMoveComponent: (id: string, x: number, y: number) => void;
  onConnectTerminals: (from: TerminalRef, to: TerminalRef) => void;
  onConnectToWire: (from: TerminalRef, wireId: string, t?: number) => void;
  onRemoveConnection: (id: string) => void;
  onRemoveComponent: (id: string) => void;
  onUpdateResistance: (id: string, resistance: number) => void;
  onToggleSwitch: (id: string) => void;
  onLoadSampleCircuit: () => void;
  onResetCanvas: () => void;
}

type DragState = {
  id: string;
  offsetX: number;
  offsetY: number;
} | null;

const COMPONENT_WIDTH = 94;
const COMPONENT_HEIGHT = 54;

const QUICK_ADD_PARTS = [
  {
    label: '9V',
    type: 'battery' as const,
    value: 9,
    tone: 'bg-amber-100 text-amber-950 border-amber-300',
    hint: "A smaller source for simple Ohm's law loops.",
  },
  {
    label: '12V',
    type: 'battery' as const,
    value: 12,
    tone: 'bg-circuit-brass text-circuit-ink border-amber-500',
    hint: 'Standard source for the current starter challenge.',
  },
  {
    label: '2Ω',
    type: 'resistor' as const,
    value: 2,
    tone: 'bg-emerald-100 text-emerald-950 border-emerald-300',
    hint: 'Lower resistance means higher current.',
  },
  {
    label: '5Ω',
    type: 'resistor' as const,
    value: 5,
    tone: 'bg-sky-100 text-sky-950 border-sky-300',
    hint: 'A good midpoint for comparing current changes.',
  },
  {
    label: '10Ω',
    type: 'resistor' as const,
    value: 10,
    tone: 'bg-violet-100 text-violet-950 border-violet-300',
    hint: 'Higher resistance means lower current.',
  },
  {
    label: '8Ω',
    type: 'bulb' as const,
    value: 8,
    tone: 'bg-rose-100 text-rose-950 border-rose-300',
    hint: 'A bulb behaves like a resistive load and shows power use.',
  },
  {
    label: 'Switch',
    type: 'switch' as const,
    value: 0,
    tone: 'bg-slate-100 text-slate-950 border-slate-300',
    hint: 'Open or close the circuit path with one click.',
  },
];

function partKindLabel(type: (typeof QUICK_ADD_PARTS)[number]['type']): string {
  switch (type) {
    case 'battery':
      return 'Battery';
    case 'resistor':
      return 'Resistor';
    case 'bulb':
      return 'Bulb';
    case 'switch':
      return 'Switch';
    default:
      return 'Part';
  }
}

function partIcon(type: (typeof QUICK_ADD_PARTS)[number]['type']): JSX.Element {
  switch (type) {
    case 'battery':
      return (
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M7 7v10" />
          <path d="M11 5v14" />
          <path d="M4 12h4" />
          <path d="M11 12h9" />
        </svg>
      );
    case 'resistor':
      return (
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M2 12h4l2-4 3 8 3-8 2 4h6" />
        </svg>
      );
    case 'bulb':
      return (
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M9 18h6" />
          <path d="M10 21h4" />
          <path d="M8 14a5 5 0 1 1 8 0c-.6.7-1.2 1.6-1.4 3h-5.2c-.2-1.4-.8-2.3-1.4-3Z" />
        </svg>
      );
    case 'switch':
      return (
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <circle cx="5" cy="15" r="1.5" fill="currentColor" />
          <circle cx="19" cy="9" r="1.5" fill="currentColor" />
          <path d="M6.5 14 17.5 10" />
        </svg>
      );
    default:
      return <span className="h-5 w-5" />;
  }
}

function actionIcon(
  kind: 'sample' | 'move' | 'wire' | 'cancel' | 'reset',
): JSX.Element {
  switch (kind) {
    case 'sample':
      return (
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M4 7h16" />
          <path d="M4 12h9" />
          <path d="M4 17h16" />
          <circle cx="17" cy="12" r="3" />
        </svg>
      );
    case 'move':
      return (
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M12 2v20" />
          <path d="m8 6 4-4 4 4" />
          <path d="m8 18 4 4 4-4" />
          <path d="M2 12h20" />
          <path d="m6 8-4 4 4 4" />
          <path d="m18 8 4 4-4 4" />
        </svg>
      );
    case 'wire':
      return (
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <circle cx="5" cy="18" r="2" />
          <circle cx="19" cy="6" r="2" />
          <path d="M7 17c4 0 4-5 8-5h2" />
        </svg>
      );
    case 'cancel':
      return (
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="m6 6 12 12" />
          <path d="M18 6 6 18" />
        </svg>
      );
    case 'reset':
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
    default:
      return <span className="h-4 w-4" />;
  }
}

function terminalLabel(terminal: TerminalType): string {
  switch (terminal) {
    case 'positive':
      return '+';
    case 'negative':
      return '-';
    case 'left':
      return 'L';
    case 'right':
      return 'R';
    default:
      return '?';
  }
}

function terminalDisplayName(terminal: TerminalType): string {
  switch (terminal) {
    case 'positive':
      return 'Positive terminal';
    case 'negative':
      return 'Negative terminal';
    case 'left':
      return 'Left terminal';
    case 'right':
      return 'Right terminal';
    default:
      return 'Terminal';
  }
}

function terminalPolarityLabel(
  componentType: CircuitComponent['type'],
  terminal: TerminalType,
): string | null {
  if (componentType !== 'battery') {
    return null;
  }
  if (terminal === 'positive') {
    return '+';
  }
  if (terminal === 'negative') {
    return '-';
  }
  return null;
}

function terminalLugTone(
  componentType: CircuitComponent['type'],
  terminal: TerminalType,
): string {
  if (componentType === 'battery') {
    return 'terminal-lug terminal-lug-brass';
  }
  return 'terminal-lug terminal-lug-chrome';
}

function terminalPinTone(
  componentType: CircuitComponent['type'],
  terminal: TerminalType,
  selected: boolean,
  connCount: number,
): string {
  if (componentType === 'battery') {
    const base =
      terminal === 'positive'
        ? 'terminal-pin terminal-pin-positive'
        : 'terminal-pin terminal-pin-negative';

    if (selected) {
      return `${base} ring-2 ring-fuchsia-300`;
    }
    if (connCount >= 2) {
      return `${base} ring-2 ring-amber-300`;
    }
    if (connCount === 1) {
      return `${base} ring-2 ring-emerald-300`;
    }
    return base;
  }

  if (selected) {
    return 'terminal-pin border-fuchsia-700 bg-fuchsia-300';
  }
  if (connCount >= 2) {
    return 'terminal-pin border-amber-500 bg-amber-400 ring-2 ring-amber-300';
  }
  if (connCount === 1) {
    return 'terminal-pin border-emerald-600 bg-emerald-400';
  }
  return 'terminal-pin border-circuit-ink bg-white';
}

function componentCaption(component: CircuitComponent): string {
  switch (component.type) {
    case 'battery':
      return `${component.voltage} V source`;
    case 'resistor':
      return `${component.resistance} ohm resistor`;
    case 'bulb':
      return `${component.resistance} ohm bulb`;
    case 'switch':
      return component.closed ? 'closed switch' : 'open switch';
    default:
      return 'component';
  }
}

function terminalOffset(
  type: CircuitComponent['type'],
  terminal: TerminalType,
): { x: number; y: number } {
  if (type === 'battery') {
    if (terminal === 'negative') {
      return { x: -14, y: COMPONENT_HEIGHT / 2 };
    }
    return { x: COMPONENT_WIDTH + 14, y: COMPONENT_HEIGHT / 2 };
  }

  if (terminal === 'left') {
    return { x: -12, y: COMPONENT_HEIGHT / 2 };
  }
  return { x: COMPONENT_WIDTH + 12, y: COMPONENT_HEIGHT / 2 };
}

function terminalPosition(
  component: CircuitComponent,
  terminal: TerminalType,
): { x: number; y: number } {
  const offset = terminalOffset(component.type, terminal);
  return {
    x: component.x + offset.x,
    y: component.y + offset.y,
  };
}

// Which horizontal direction does a terminal face (for bezier control points)
function terminalFacing(
  type: CircuitComponent['type'],
  terminal: TerminalType,
): 'left' | 'right' {
  if (type === 'battery') {
    return terminal === 'negative' ? 'left' : 'right';
  }
  return terminal === 'left' ? 'left' : 'right';
}

// Build a cubic bezier SVG path between two terminals.
// laneOffset fans parallel wires vertically so they don't overlap.
function wirePathD(
  from: { x: number; y: number },
  fromFacing: 'left' | 'right',
  to: { x: number; y: number },
  toFacing: 'left' | 'right',
  laneOffset: number,
): string {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const tension = Math.max(50, Math.min((dx + dy) * 0.4, 100));
  const p1x = from.x + (fromFacing === 'right' ? tension : -tension);
  const p1y = from.y + laneOffset;
  const p2x = to.x + (toFacing === 'right' ? tension : -tension);
  const p2y = to.y + laneOffset;
  return `M ${from.x} ${from.y} C ${p1x} ${p1y}, ${p2x} ${p2y}, ${to.x} ${to.y}`;
}

function wirePointAt(
  from: { x: number; y: number },
  fromFacing: 'left' | 'right',
  to: { x: number; y: number },
  toFacing: 'left' | 'right',
  laneOffset: number,
  t: number,
): { x: number; y: number } {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const tension = Math.max(50, Math.min((dx + dy) * 0.4, 100));
  const p1x = from.x + (fromFacing === 'right' ? tension : -tension);
  const p1y = from.y + laneOffset;
  const p2x = to.x + (toFacing === 'right' ? tension : -tension);
  const p2y = to.y + laneOffset;

  const mt = 1 - t;
  const x =
    mt * mt * mt * from.x +
    3 * mt * mt * t * p1x +
    3 * mt * t * t * p2x +
    t * t * t * to.x;
  const y =
    mt * mt * mt * from.y +
    3 * mt * mt * t * p1y +
    3 * mt * t * t * p2y +
    t * t * t * to.y;
  return { x, y };
}

export function CircuitCanvas({
  components,
  connections,
  computed,
  simulating,
  onAddComponentAt,
  onMoveComponent,
  onConnectTerminals,
  onConnectToWire,
  onRemoveConnection,
  onRemoveComponent,
  onUpdateResistance,
  onToggleSwitch,
  onLoadSampleCircuit,
  onResetCanvas,
}: CircuitCanvasProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<DragState>(null);
  const [pendingConnection, setPendingConnection] =
    useState<TerminalRef | null>(null);
  const [editingValueId, setEditingValueId] = useState<string>('');
  const [valueDraft, setValueDraft] = useState<string>('');
  const [tooltip, setTooltip] = useState<string>(
    'Tip: Start with a 12V battery and one 6 ohm or 10 ohm resistor.',
  );
  const [wireMode, setWireMode] = useState(false);
  const [pointerPosition, setPointerPosition] = useState<{
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    function onMove(event: MouseEvent): void {
      if (!dragState || !canvasRef.current) {
        return;
      }
      const bounds = canvasRef.current.getBoundingClientRect();
      const x = event.clientX - bounds.left - dragState.offsetX;
      const y = event.clientY - bounds.top - dragState.offsetY;
      onMoveComponent(dragState.id, Math.max(0, x), Math.max(0, y));
    }

    function onUp(): void {
      setDragState(null);
    }

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);

    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragState, onMoveComponent]);

  const componentMap = useMemo(() => {
    const map = new Map<string, CircuitComponent>();
    components.forEach((c) => map.set(c.id, c));
    return map;
  }, [components]);

  const connectionMap = useMemo(() => {
    const map = new Map<string, WireConnection>();
    connections.forEach((connection) => map.set(connection.id, connection));
    return map;
  }, [connections]);

  const laneOffsetForConnection = (connection: WireConnection): number => {
    const fromKey = `${connection.from.componentId}:${connection.from.terminal}`;
    const toKey = `${connection.to.componentId}:${connection.to.terminal}`;
    const fromConns = terminalConnectionMap.get(fromKey) ?? [];
    const toConns = terminalConnectionMap.get(toKey) ?? [];
    const refConns = fromConns.length >= toConns.length ? fromConns : toConns;
    const wireIdx = refConns.indexOf(connection.id);
    const wireCount = refConns.length;
    return wireCount > 1 ? (wireIdx - (wireCount - 1) / 2) * 16 : 0;
  };

  // Map each terminal key → list of connection IDs at that terminal
  const terminalConnectionMap = useMemo(() => {
    const map = new Map<string, string[]>();
    connections.forEach((conn) => {
      const fk = `${conn.from.componentId}:${conn.from.terminal}`;
      const tk = `${conn.to.componentId}:${conn.to.terminal}`;
      if (!map.has(fk)) map.set(fk, []);
      if (!map.has(tk)) map.set(tk, []);
      map.get(fk)!.push(conn.id);
      map.get(tk)!.push(conn.id);
    });
    return map;
  }, [connections]);

  // Terminal positions that have ≥2 connections → draw junction dots
  const junctionDots = useMemo(() => {
    const dots: Array<{ x: number; y: number }> = [];
    terminalConnectionMap.forEach((connIds, termKey) => {
      if (connIds.length < 2) return;
      const lastColon = termKey.lastIndexOf(':');
      const compId = termKey.slice(0, lastColon);
      const terminal = termKey.slice(lastColon + 1) as TerminalType;
      const comp = componentMap.get(compId);
      if (comp) dots.push(terminalPosition(comp, terminal));
    });
    return dots;
  }, [terminalConnectionMap, componentMap]);

  // Set of component IDs carrying nonzero current during simulation
  const liveComponentIds = useMemo(() => {
    const set = new Set<string>();
    if (!simulating || computed.current <= 0) return set;
    const battery = components.find((c) => c.type === 'battery');
    if (battery) set.add(battery.id);
    Object.entries(computed.current_map).forEach(([id, i]) => {
      if (i > 0) set.add(id);
    });
    return set;
  }, [simulating, computed, components]);

  // Set of wire IDs that are live (both endpoints' components are live)
  const liveWireIds = useMemo(() => {
    const set = new Set<string>();
    if (liveComponentIds.size === 0) return set;
    connections.forEach((conn) => {
      if (
        liveComponentIds.has(conn.from.componentId) &&
        liveComponentIds.has(conn.to.componentId)
      ) {
        set.add(conn.id);
      }
    });
    return set;
  }, [liveComponentIds, connections]);

  // Clamp animation duration: faster = more current
  const flowDuration = (current: number): string => {
    const clamped = Math.min(Math.max(current, 0.01), 5);
    const ms = Math.round(1200 / Math.sqrt(clamped));
    return `${Math.max(ms, 250)}ms`;
  };

  const handleDrop: React.DragEventHandler<HTMLDivElement> = (event) => {
    event.preventDefault();
    const kind = event.dataTransfer.getData('component-type') as
      | 'battery'
      | 'resistor'
      | 'bulb'
      | 'switch';
    if (!kind || !canvasRef.current) {
      return;
    }
    const bounds = canvasRef.current.getBoundingClientRect();
    onAddComponentAt(
      kind,
      event.clientX - bounds.left - 30,
      event.clientY - bounds.top - 30,
    );
  };

  const quickAddPart = (
    type: 'battery' | 'resistor' | 'bulb' | 'switch',
    value: number,
  ): void => {
    const existingCount = components.filter(
      (component) => component.type === type,
    ).length;
    const x = type === 'battery' ? 56 : 180 + existingCount * 116;
    const y = type === 'battery' ? 210 : 100 + (existingCount % 3) * 110;
    onAddComponentAt(type, x, y, value);
  };

  const loadCount = components.filter(
    (component) => component.type === 'resistor' || component.type === 'bulb',
  ).length;
  const hasLoop = connections.length >= 2;

  const terminalSelection = (terminal: TerminalRef): void => {
    if (!wireMode) {
      setTooltip('Turn on Draw Wires mode to connect terminals.');
      return;
    }

    if (!pendingConnection) {
      const existingCount =
        terminalConnectionMap.get(
          `${terminal.componentId}:${terminal.terminal}`,
        )?.length ?? 0;
      setPendingConnection(terminal);
      setTooltip(
        existingCount > 0
          ? 'Junction start — adding another wire here creates a parallel branch.'
          : 'Start point selected. Click another terminal to finish the wire.',
      );
      return;
    }

    if (
      pendingConnection.componentId === terminal.componentId &&
      pendingConnection.terminal === terminal.terminal
    ) {
      setPendingConnection(null);
      return;
    }

    const toCount =
      terminalConnectionMap.get(`${terminal.componentId}:${terminal.terminal}`)
        ?.length ?? 0;
    onConnectTerminals(pendingConnection, terminal);
    setPendingConnection(null);
    setTooltip(
      toCount > 0
        ? 'Parallel branch added! Current will split across these components.'
        : 'Wire added. Continue connecting parts or press Simulate.',
    );
  };

  const beginEditValue = (id: string, resistance: number): void => {
    setEditingValueId(id);
    setValueDraft(String(resistance));
  };

  const saveValue = (): void => {
    if (!editingValueId) {
      return;
    }

    const parsed = Number(valueDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return;
    }

    onUpdateResistance(editingValueId, parsed);
    setEditingValueId('');
  };

  const previewStart = pendingConnection
    ? componentMap.get(pendingConnection.componentId)
    : null;
  const previewStartPoint =
    previewStart && pendingConnection
      ? terminalPosition(previewStart, pendingConnection.terminal)
      : null;

  const previewEndPoint = pointerPosition;

  const renderComponentTitle = (component: CircuitComponent): string => {
    switch (component.type) {
      case 'battery':
        return `${component.voltage}V Battery`;
      case 'resistor':
        return `${component.resistance} ohm`;
      case 'bulb':
        return `${component.resistance} ohm Bulb`;
      case 'switch':
        return component.closed ? 'Switch Closed' : 'Switch Open';
      default:
        return 'Component';
    }
  };

  const renderMeasuredDetails = (
    component: CircuitComponent,
  ): JSX.Element | null => {
    if (computed.voltage_map[component.id] === undefined) {
      return null;
    }

    return (
      <div className="absolute -bottom-12 left-1/2 w-32 -translate-x-1/2 rounded-md bg-white/90 p-1 text-center text-[11px] shadow">
        <div>{computed.voltage_map[component.id].toFixed(2)} V</div>
        <div>{computed.current_map[component.id].toFixed(2)} A</div>
        <div>{computed.power_map[component.id].toFixed(2)} W</div>
      </div>
    );
  };

  return (
    <div className="panel soft-shadow overflow-hidden p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold">Build Canvas</h3>
        <div className="flex items-center gap-2">
          <div className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {components.length} parts
          </div>
          <div className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {connections.length} wires
          </div>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full bg-circuit-ink px-3 py-2 text-sm font-semibold text-white"
            onClick={onLoadSampleCircuit}
            title="Load a sample circuit"
          >
            {actionIcon('sample')}
            Example
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full bg-rose-100 px-3 py-2 text-sm font-semibold text-rose-900"
            onClick={onResetCanvas}
            title="Clear the canvas and chat"
          >
            {actionIcon('reset')}
            Start Over
          </button>
        </div>
      </div>

      <div className="mb-3 rounded-2xl border border-circuit-ink/10 bg-white/70 p-3">
        <div className="flex flex-wrap items-start gap-2">
          {QUICK_ADD_PARTS.map((part) => (
            <button
              key={part.label}
              type="button"
              draggable
              onMouseEnter={() => setTooltip(part.hint)}
              onFocus={() => setTooltip(part.hint)}
              onDragStart={(event) =>
                event.dataTransfer.setData('component-type', part.type)
              }
              onClick={() => quickAddPart(part.type, part.value)}
              className={`flex min-w-[76px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-semibold transition hover:-translate-y-0.5 ${part.tone}`}
              title={part.hint}
              aria-label={`${partKindLabel(part.type)} ${part.label}`}
            >
              <span className="shrink-0">{partIcon(part.type)}</span>
              <div>
                <div>{part.label}</div>
                <div className="text-[10px] font-medium opacity-65">
                  {partKindLabel(part.type)}
                </div>
              </div>
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold ${
              !wireMode
                ? 'bg-circuit-ink text-white'
                : 'bg-white text-circuit-ink'
            }`}
            onClick={() => {
              setWireMode(false);
              setPendingConnection(null);
              setTooltip('Move parts mode: drag components around the canvas.');
            }}
            title="Move parts"
          >
            {actionIcon('move')}
            Move
          </button>
          <button
            type="button"
            className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold ${
              wireMode
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-circuit-ink'
            }`}
            onClick={() => {
              setWireMode(true);
              setTooltip(
                'Draw wires mode: click one terminal, then another to connect them.',
              );
            }}
            title="Draw wires"
          >
            {actionIcon('wire')}
            Wire
          </button>
          {pendingConnection ? (
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-full bg-slate-200 px-3 py-2 text-sm font-semibold text-slate-800"
              onClick={() => setPendingConnection(null)}
              title="Cancel wire"
            >
              {actionIcon('cancel')}
              Cancel
            </button>
          ) : null}
          <div className="ml-auto rounded-full bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">
            {loadCount === 0 ? 'Add load' : !hasLoop ? 'Finish loop' : tooltip}
          </div>
        </div>
      </div>

      <div
        ref={canvasRef}
        className="canvas-grid relative h-[520px] w-full rounded-xl border border-circuit-ink/15"
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        onMouseMove={(event) => {
          if (!canvasRef.current) {
            return;
          }

          const bounds = canvasRef.current.getBoundingClientRect();
          setPointerPosition({
            x: event.clientX - bounds.left,
            y: event.clientY - bounds.top,
          });
        }}
      >
        {connections.length === 0 ? (
          <div className="pointer-events-none absolute left-4 top-4 z-[1] flex items-center gap-2 rounded-full border border-dashed border-circuit-ink/20 bg-white/90 px-3 py-2 text-xs font-medium text-slate-700 shadow-sm">
            <span className="inline-flex items-center gap-1">
              {actionIcon('sample')} Example
            </span>
            <span className="inline-flex items-center gap-1">
              {actionIcon('wire')} Wire
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5">
              + / - / L / R
            </span>
          </div>
        ) : null}

        {/* Structure badge — shown after simulation with current */}
        {computed.current > 0 ? (
          <div
            className={`pointer-events-none absolute bottom-3 right-3 z-[2] rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider shadow ${
              computed.structure === 'parallel'
                ? 'bg-sky-100 text-sky-800'
                : computed.structure === 'series'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-violet-100 text-violet-800'
            }`}
          >
            {computed.structure}
          </div>
        ) : null}

        {/* Open circuit warning — no current despite simulate being pressed */}
        {simulating && computed.current === 0 ? (
          <div className="pointer-events-none absolute bottom-3 right-3 z-[2] flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-[11px] font-bold text-orange-700 shadow">
            <span>⚠</span>
            Circuit open — no current
          </div>
        ) : null}

        <svg
          className="absolute inset-0 h-full w-full"
          style={{ pointerEvents: 'none' }}
        >
          <g style={{ pointerEvents: 'all' }}>
            {connections.map((connection) => {
              const fromComponent = componentMap.get(
                connection.from.componentId,
              );
              const toComponent = componentMap.get(connection.to.componentId);
              if (!fromComponent || !toComponent) {
                return null;
              }

              const fromPt = terminalPosition(
                fromComponent,
                connection.from.terminal,
              );
              const toPt = terminalPosition(
                toComponent,
                connection.to.terminal,
              );
              const fromFacing = terminalFacing(
                fromComponent.type,
                connection.from.terminal,
              );
              let toFacing = terminalFacing(
                toComponent.type,
                connection.to.terminal,
              );

              const laneOffset = laneOffsetForConnection(connection);

              let displayToPt = toPt;
              let wireTapPoint: { x: number; y: number } | null = null;
              if (connection.via) {
                const host = connectionMap.get(connection.via.wireId);
                if (host) {
                  const hostFromComponent = componentMap.get(
                    host.from.componentId,
                  );
                  const hostToComponent = componentMap.get(host.to.componentId);
                  if (hostFromComponent && hostToComponent) {
                    const hostFromPt = terminalPosition(
                      hostFromComponent,
                      host.from.terminal,
                    );
                    const hostToPt = terminalPosition(
                      hostToComponent,
                      host.to.terminal,
                    );
                    const hostFromFacing = terminalFacing(
                      hostFromComponent.type,
                      host.from.terminal,
                    );
                    const hostToFacing = terminalFacing(
                      hostToComponent.type,
                      host.to.terminal,
                    );
                    const hostLaneOffset = laneOffsetForConnection(host);
                    wireTapPoint = wirePointAt(
                      hostFromPt,
                      hostFromFacing,
                      hostToPt,
                      hostToFacing,
                      hostLaneOffset,
                      connection.via.t,
                    );
                    displayToPt = wireTapPoint;
                    toFacing = wireTapPoint.x >= fromPt.x ? 'right' : 'left';
                  }
                }
              }

              const pathD = wirePathD(
                fromPt,
                fromFacing,
                displayToPt,
                toFacing,
                laneOffset,
              );

              return (
                <g key={connection.id}>
                  {/* Wide transparent hit area for click-to-remove */}
                  <path
                    d={pathD}
                    stroke="transparent"
                    strokeWidth={14}
                    fill="none"
                    strokeLinecap="round"
                    className="cursor-pointer"
                    onClick={(event) => {
                      event.stopPropagation();
                      if (wireMode && pendingConnection) {
                        onConnectToWire(pendingConnection, connection.id, 0.5);
                        setPendingConnection(null);
                        setTooltip(
                          'Branch connected to wire. This creates a parallel path.',
                        );
                        return;
                      }

                      onRemoveConnection(connection.id);
                      setTooltip('Wire removed.');
                    }}
                  />
                  {/* Idle/dead base wire */}
                  <path
                    d={pathD}
                    stroke={
                      simulating && !liveWireIds.has(connection.id)
                        ? '#94a3b8'
                        : '#0a8f6a'
                    }
                    strokeWidth={
                      simulating && !liveWireIds.has(connection.id) ? 2 : 3
                    }
                    fill="none"
                    strokeLinecap="round"
                    className={`pointer-events-none ${simulating && !liveWireIds.has(connection.id) ? 'wire-dead' : ''}`}
                  />
                  {/* Live wire — animated electron flow overlay */}
                  {simulating && liveWireIds.has(connection.id) ? (
                    <path
                      d={pathD}
                      stroke="#4ade80"
                      strokeWidth={3}
                      fill="none"
                      strokeLinecap="round"
                      strokeDasharray="10 8"
                      className="wire-live pointer-events-none"
                      style={{
                        animationDuration: flowDuration(computed.current),
                      }}
                    />
                  ) : null}

                  {wireTapPoint ? (
                    <circle
                      cx={wireTapPoint.x}
                      cy={wireTapPoint.y}
                      r={5}
                      fill="#0a8f6a"
                      stroke="white"
                      strokeWidth={1.5}
                      className="pointer-events-none"
                    />
                  ) : null}
                </g>
              );
            })}
          </g>

          {/* Junction dots at terminals with ≥2 wires */}
          {junctionDots.map((dot, i) => (
            <circle
              key={`jdot-${i}`}
              cx={dot.x}
              cy={dot.y}
              r={6}
              fill="#0a8f6a"
              stroke="white"
              strokeWidth={1.5}
              className="pointer-events-none"
            />
          ))}

          {wireMode && previewStartPoint && previewEndPoint ? (
            <line
              x1={previewStartPoint.x}
              y1={previewStartPoint.y}
              x2={previewEndPoint.x}
              y2={previewEndPoint.y}
              stroke="#2563eb"
              strokeWidth={3}
              strokeDasharray="8 6"
              strokeLinecap="round"
              className="pointer-events-none"
            />
          ) : null}
        </svg>

        {components.map((component) => {
          const terminals: TerminalType[] =
            component.type === 'battery'
              ? ['negative', 'positive']
              : ['left', 'right'];

          return (
            <div
              key={component.id}
              className="absolute select-none"
              style={{
                left: component.x,
                top: component.y,
                width: COMPONENT_WIDTH,
                height: COMPONENT_HEIGHT,
              }}
              onMouseDown={(e) => {
                if (editingValueId === component.id || wireMode) {
                  return;
                }
                const bounds = (
                  e.currentTarget as HTMLDivElement
                ).getBoundingClientRect();
                setDragState({
                  id: component.id,
                  offsetX: e.clientX - bounds.left,
                  offsetY: e.clientY - bounds.top,
                });
              }}
            >
              <div
                className={`flex h-full w-full items-center justify-center rounded-xl border-2 text-xs font-semibold ${
                  component.type === 'battery'
                    ? simulating && liveComponentIds.has(component.id)
                      ? 'border-emerald-500 bg-amber-100 text-amber-900 comp-live'
                      : 'border-circuit-brass bg-amber-100 text-amber-900'
                    : component.type === 'bulb'
                      ? simulating && liveComponentIds.has(component.id)
                        ? 'border-yellow-400 bg-yellow-50 text-rose-950 comp-live'
                        : 'border-rose-300 bg-rose-50 text-rose-950'
                      : component.type === 'switch'
                        ? simulating && !component.closed
                          ? 'border-orange-400 bg-orange-50 text-orange-900 comp-open'
                          : simulating &&
                              component.closed &&
                              liveComponentIds.has(component.id)
                            ? 'border-emerald-500 bg-slate-100 text-slate-900 comp-live'
                            : 'border-slate-400 bg-slate-100 text-slate-900'
                        : simulating && liveComponentIds.has(component.id)
                          ? 'border-emerald-500 bg-white text-circuit-ink comp-live'
                          : 'border-circuit-ink/70 bg-white text-circuit-ink'
                }`}
                onMouseEnter={() =>
                  setTooltip(
                    component.type === 'battery'
                      ? 'The battery sets the circuit voltage.'
                      : component.type === 'switch'
                        ? 'Toggle the switch to open or close the loop.'
                        : 'Edit the resistance value to see how current changes.',
                  )
                }
              >
                <div className="text-center leading-tight">
                  <div className="text-[10px] uppercase tracking-[0.2em] opacity-60">
                    {component.type}
                  </div>
                  <div>{renderComponentTitle(component)}</div>
                  {simulating &&
                  component.type === 'switch' &&
                  !component.closed ? (
                    <div className="mt-0.5 flex items-center justify-center gap-1 text-[10px] font-bold text-orange-600">
                      <span>— ✕ —</span>
                    </div>
                  ) : (
                    <div className="mt-1 text-[10px] font-medium opacity-70">
                      {componentCaption(component)}
                    </div>
                  )}
                </div>
              </div>

              {!wireMode ? (
                <button
                  className="absolute -top-2 left-0 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white hover:bg-rose-700"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveComponent(component.id);
                    setTooltip('Component removed.');
                  }}
                  title="Remove component"
                >
                  ×
                </button>
              ) : null}

              {component.type === 'resistor' || component.type === 'bulb' ? (
                <button
                  className="absolute -top-2 right-0 rounded bg-circuit-ink px-1.5 py-0.5 text-[10px] font-semibold text-white"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    beginEditValue(component.id, component.resistance);
                  }}
                >
                  edit
                </button>
              ) : null}

              {component.type === 'switch' ? (
                <button
                  className={`absolute -top-2 right-0 rounded px-1.5 py-0.5 text-[10px] font-semibold text-white ${
                    component.closed ? 'bg-emerald-700' : 'bg-rose-700'
                  }`}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSwitch(component.id);
                  }}
                >
                  {component.closed ? 'on' : 'off'}
                </button>
              ) : null}

              {(component.type === 'resistor' || component.type === 'bulb') &&
              editingValueId === component.id ? (
                <div
                  className="absolute -top-14 left-1/2 z-10 flex w-40 -translate-x-1/2 items-center gap-1 rounded-md border bg-white p-1 shadow"
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <input
                    type="number"
                    min={0.1}
                    step={0.1}
                    value={valueDraft}
                    onChange={(e) => setValueDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        saveValue();
                      }
                    }}
                    className="w-full rounded border px-1 py-0.5 text-[11px]"
                  />
                  <button
                    className="rounded bg-emerald-600 px-2 py-1 text-[10px] text-white"
                    onClick={saveValue}
                  >
                    save
                  </button>
                  <button
                    className="rounded bg-slate-300 px-2 py-1 text-[10px]"
                    onClick={() => setEditingValueId('')}
                  >
                    x
                  </button>
                </div>
              ) : null}

              {terminals.map((terminal) => {
                const offset = terminalOffset(component.type, terminal);
                const selected =
                  pendingConnection?.componentId === component.id &&
                  pendingConnection.terminal === terminal;
                const connCount =
                  terminalConnectionMap.get(`${component.id}:${terminal}`)
                    ?.length ?? 0;
                const terminalClass = terminalPinTone(
                  component.type,
                  terminal,
                  selected,
                  connCount,
                );

                const terminalTitle =
                  connCount >= 2
                    ? `Junction (${connCount} wires) — click another terminal to add a parallel branch`
                    : connCount === 1
                      ? `Connected — click another terminal to add a parallel branch`
                      : `Click to connect ${terminalDisplayName(terminal)}`;

                const polarityLabel = terminalPolarityLabel(
                  component.type,
                  terminal,
                );

                const lugNudgeX =
                  terminal === 'left' || terminal === 'negative' ? -5 : 5;

                const polarityColor =
                  polarityLabel === '+'
                    ? 'border-red-600 bg-red-600 text-white'
                    : 'border-slate-900 bg-slate-900 text-white';

                const polaritySideNudge =
                  terminal === 'negative'
                    ? -16
                    : terminal === 'positive'
                      ? 16
                      : 0;

                return (
                  <div
                    key={terminal}
                    className="absolute -translate-x-1/2 -translate-y-1/2"
                    style={{ left: offset.x, top: offset.y }}
                  >
                    <div
                      className={`pointer-events-none absolute left-1/2 top-1/2 h-4 w-8 -translate-x-1/2 -translate-y-1/2 ${terminalLugTone(
                        component.type,
                        terminal,
                      )}`}
                      style={{ marginLeft: lugNudgeX }}
                    />

                    <button
                      className={`absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 transition-colors ${terminalClass}`}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        terminalSelection({
                          componentId: component.id,
                          terminal,
                        });
                      }}
                      onMouseEnter={() =>
                        setTooltip(
                          connCount >= 2
                            ? `Junction at ${terminalDisplayName(terminal)} on ${componentCaption(component)} — ${connCount} wires share this node.`
                            : `Connect from ${terminalDisplayName(terminal)} on ${componentCaption(component)}.`,
                        )
                      }
                      title={terminalTitle}
                    />

                    {polarityLabel ? (
                      <div
                        className={`pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 rounded-full border px-1.5 py-0 text-[10px] font-bold shadow-sm ${polarityColor}`}
                        style={{ marginLeft: polaritySideNudge }}
                      >
                        {polarityLabel}
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {renderMeasuredDetails(component)}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <p>Click or drag parts. Draw wires in wire mode.</p>
        <p>Use Example for a ready-made loop.</p>
      </div>
    </div>
  );
}
