import {
  CircuitComponent,
  CircuitState,
  ComputedValues,
  TerminalRef,
  WireConnection,
} from '../types/circuit';

interface DSU {
  find: (x: string) => string;
  union: (a: string, b: string) => void;
}

function createDSU(items: string[]): DSU {
  const parent = new Map<string, string>();
  items.forEach((item) => parent.set(item, item));

  const find = (x: string): string => {
    const p = parent.get(x);
    if (!p) {
      parent.set(x, x);
      return x;
    }
    if (p !== x) {
      const root = find(p);
      parent.set(x, root);
      return root;
    }
    return p;
  };

  const union = (a: string, b: string): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent.set(ra, rb);
    }
  };

  return { find, union };
}

function terminalKey(ref: TerminalRef): string {
  return `${ref.componentId}:${ref.terminal}`;
}

function getTerminals(component: CircuitComponent): TerminalRef[] {
  if (component.type === 'battery') {
    return [
      { componentId: component.id, terminal: 'positive' },
      { componentId: component.id, terminal: 'negative' },
    ];
  }
  return [
    { componentId: component.id, terminal: 'left' },
    { componentId: component.id, terminal: 'right' },
  ];
}

function passiveResistance(component: CircuitComponent): number | null {
  switch (component.type) {
    case 'resistor':
      return component.resistance;
    case 'bulb':
      return component.resistance;
    case 'switch':
      return component.closed ? 0.05 : null;
    default:
      return null;
  }
}

function solveLinearSystem(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(m[row][col]) > Math.abs(m[pivot][col])) {
        pivot = row;
      }
    }

    if (Math.abs(m[pivot][col]) < 1e-10) {
      continue;
    }

    [m[col], m[pivot]] = [m[pivot], m[col]];

    const factor = m[col][col];
    for (let c = col; c <= n; c += 1) {
      m[col][c] /= factor;
    }

    for (let row = 0; row < n; row += 1) {
      if (row === col) {
        continue;
      }
      const scale = m[row][col];
      for (let c = col; c <= n; c += 1) {
        m[row][c] -= scale * m[col][c];
      }
    }
  }

  return m.map((row) => row[n]);
}

function classifyStructure(
  resistorNodePairs: Array<[string, string]>,
  source: string,
  ground: string,
): 'series' | 'parallel' | 'mixed' {
  if (resistorNodePairs.length === 0) {
    return 'mixed';
  }

  const allParallel = resistorNodePairs.every(([a, b]) => {
    const s = new Set([a, b]);
    return s.has(source) && s.has(ground);
  });
  if (allParallel) {
    return 'parallel';
  }

  const degree = new Map<string, number>();
  resistorNodePairs.forEach(([a, b]) => {
    degree.set(a, (degree.get(a) ?? 0) + 1);
    degree.set(b, (degree.get(b) ?? 0) + 1);
  });

  const isSeries = Array.from(degree.entries()).every(([node, d]) => {
    if (node === source || node === ground) {
      return d === 1;
    }
    return d === 2;
  });

  if (isSeries) {
    return 'series';
  }

  return 'mixed';
}

function defaultComputedValues(): ComputedValues {
  return {
    total_resistance: 0,
    current: 0,
    voltage_map: {},
    current_map: {},
    power_map: {},
    structure: 'mixed',
  };
}

export function computeCircuit(state: CircuitState): ComputedValues {
  const battery = state.components.find((c) => c.type === 'battery');
  if (!battery || battery.type !== 'battery') {
    return defaultComputedValues();
  }

  const allTerminals: string[] = [];
  state.components.forEach((component) => {
    getTerminals(component).forEach((t) => allTerminals.push(terminalKey(t)));
  });

  const dsu = createDSU(allTerminals);
  state.connections.forEach((wire: WireConnection) => {
    dsu.union(terminalKey(wire.from), terminalKey(wire.to));
  });

  const batteryPositive = dsu.find(`${battery.id}:positive`);
  const batteryNegative = dsu.find(`${battery.id}:negative`);

  if (batteryPositive === batteryNegative) {
    return defaultComputedValues();
  }

  const passiveComponents = state.components.filter(
    (component) => component.type !== 'battery',
  );
  if (passiveComponents.length === 0) {
    return defaultComputedValues();
  }

  const passiveEdges = passiveComponents
    .map((component) => {
      const resistance = passiveResistance(component);
      if (
        resistance === null ||
        !Number.isFinite(resistance) ||
        resistance <= 0
      ) {
        return null;
      }

      const left = dsu.find(`${component.id}:left`);
      const right = dsu.find(`${component.id}:right`);
      if (left === right) {
        return null;
      }
      return {
        id: component.id,
        type: component.type,
        resistance,
        a: left,
        b: right,
      };
    })
    .filter(
      (
        x,
      ): x is {
        id: string;
        type: 'resistor' | 'bulb' | 'switch';
        resistance: number;
        a: string;
        b: string;
      } => Boolean(x),
    );

  if (passiveEdges.length === 0) {
    return defaultComputedValues();
  }

  const nodeSet = new Set<string>();
  passiveEdges.forEach((e) => {
    nodeSet.add(e.a);
    nodeSet.add(e.b);
  });

  const unknownNodes = Array.from(nodeSet).filter(
    (n) => n !== batteryPositive && n !== batteryNegative,
  );
  const nodeIndex = new Map<string, number>();
  unknownNodes.forEach((n, i) => nodeIndex.set(n, i));

  const n = unknownNodes.length;
  const matrix = Array.from({ length: n }, () => Array(n).fill(0));
  const rhs = Array(n).fill(0);

  const batteryVoltage = battery.voltage;

  passiveEdges.forEach((e) => {
    const g = 1 / e.resistance;
    const nodes = [e.a, e.b] as const;

    for (let i = 0; i < 2; i += 1) {
      const ni = nodes[i];
      const nj = nodes[1 - i];
      const idx = nodeIndex.get(ni);
      if (idx === undefined) {
        continue;
      }

      matrix[idx][idx] += g;

      const jdx = nodeIndex.get(nj);
      if (jdx !== undefined) {
        matrix[idx][jdx] -= g;
      } else if (nj === batteryPositive) {
        rhs[idx] += g * batteryVoltage;
      } else if (nj === batteryNegative) {
        rhs[idx] += 0;
      }
    }
  });

  const solvedUnknowns = n > 0 ? solveLinearSystem(matrix, rhs) : [];

  const nodeVoltages = new Map<string, number>();
  nodeVoltages.set(batteryPositive, batteryVoltage);
  nodeVoltages.set(batteryNegative, 0);
  unknownNodes.forEach((node, i) => {
    nodeVoltages.set(node, solvedUnknowns[i]);
  });

  const voltageMap: Record<string, number> = {};
  const currentMap: Record<string, number> = {};
  const powerMap: Record<string, number> = {};

  passiveEdges.forEach((e) => {
    const va = nodeVoltages.get(e.a) ?? 0;
    const vb = nodeVoltages.get(e.b) ?? 0;
    const dv = Math.abs(va - vb);
    const i = dv / e.resistance;
    voltageMap[e.id] = dv;
    currentMap[e.id] = i;
    powerMap[e.id] = dv * i;
  });

  let totalCurrent = 0;
  passiveEdges.forEach((e) => {
    if (e.a === batteryPositive || e.b === batteryPositive) {
      const other = e.a === batteryPositive ? e.b : e.a;
      const vOther = nodeVoltages.get(other) ?? 0;
      totalCurrent += (batteryVoltage - vOther) / e.resistance;
    }
  });

  if (totalCurrent <= 0) {
    return defaultComputedValues();
  }

  const totalResistance = batteryVoltage / totalCurrent;
  const structure = classifyStructure(
    passiveEdges
      .filter((edge) => edge.type !== 'switch')
      .map((e) => [e.a, e.b]),
    batteryPositive,
    batteryNegative,
  );

  return {
    total_resistance: totalResistance,
    current: totalCurrent,
    voltage_map: voltageMap,
    current_map: currentMap,
    power_map: powerMap,
    structure,
  };
}
