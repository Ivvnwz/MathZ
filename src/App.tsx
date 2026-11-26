import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  Controls,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
} from '@xyflow/react';
import type {
  Connection,
  Edge,
  EdgeChange,
  NodeChange,
  NodeProps,
  ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './App.css';
import * as math from 'mathjs';
import * as THREE from 'three';
import { toPng, toSvg } from 'html-to-image';
import {
  Activity, Calculator, Download, FolderOpen, Languages, Menu, MessageCircle, Moon, Pencil, Plus,
  RotateCcw, Save, Sigma, Sliders, Sun, Trash2, Upload, X,
} from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useTranslation } from 'react-i18next';
import i18n, { LANGUAGES, normalizeLanguage } from './i18n';
import type { LanguageCode } from './i18n';
import {
  DEFAULT_DIAGRAM_ID,
  createDiagram,
  deleteDiagramRecord,
  getPreference,
  listDiagrams,
  migrateLegacy,
  saveDiagramRecord,
  setPreference,
} from './data/db';
import type {
  AppNode,
  DiagramFile,
  DiagramRecord,
  EquationChange,
  EquationNode,
  GraphNode,
  Theme,
  VariableChange,
  VariableNode,
} from './types';
import ChatPanel from './components/ChatPanel';
import PageReader from './components/PageReader';

const STORAGE_KEY = 'mathcanvas-diagram-v1';

const expressionKeys = [
  { label: 'x', value: 'x' },
  { label: 'pi', value: 'pi' }, { label: 'sin(', value: 'sin(' }, { label: 'cos(', value: 'cos(' },
  { label: 'tan(', value: 'tan(' }, { label: 'asin(', value: 'asin(' }, { label: 'acos(', value: 'acos(' },
  { label: 'atan(', value: 'atan(' }, { label: 'sqrt(', value: 'sqrt(' }, { label: 'log(', value: 'log(' },
  { label: 'ln(', value: 'log(' }, { label: 'exp(', value: 'exp(' }, { label: 'abs(', value: 'abs(' },
  { label: 'ceil(', value: 'ceil(' }, { label: 'floor(', value: 'floor(' }, { label: 'e', value: 'e' },
  { label: '%', value: '%' }, { label: '∞', value: 'Infinity' }, { label: '^', value: '^' },
  { label: '(', value: '(' }, { label: ')', value: ')' }, { label: '+', value: '+' },
  { label: '-', value: '-' }, { label: '*', value: '*' }, { label: '/', value: '/' },
  { label: '7', value: '7' }, { label: '8', value: '8' }, { label: '9', value: '9' },
  { label: '4', value: '4' }, { label: '5', value: '5' }, { label: '6', value: '6' },
  { label: '1', value: '1' }, { label: '2', value: '2' }, { label: '3', value: '3' },
  { label: '0', value: '0' }, { label: '.', value: '.' },
];

const functionKeys = [
  { label: 'sin(', value: 'sin(' }, { label: 'cos(', value: 'cos(' }, { label: 'tan(', value: 'tan(' },
  { label: 'asin(', value: 'asin(' }, { label: 'acos(', value: 'acos(' }, { label: 'atan(', value: 'atan(' },
  { label: 'ln(', value: 'log(' }, { label: 'log(', value: 'log10(' }, { label: 'exp(', value: 'exp(' },
  { label: 'sqrt(', value: 'sqrt(' }, { label: 'abs(', value: 'abs(' }, { label: 'floor(', value: 'floor(' },
];

const symbolKeys = [
  { label: '∞', value: 'Infinity' }, { label: 'π', value: 'pi' }, { label: 'e', value: 'e' },
  { label: '%', value: '%' }, { label: '^', value: '^' }, { label: '≤', value: '<=' },
  { label: '≥', value: '>=' }, { label: '≠', value: '!=' }, { label: '∫', value: 'integral(' },
  { label: '∂', value: 'derivative(' }, { label: '(', value: '(' }, { label: ')', value: ')' },
];

function formatExpression(expression: string, variables: Record<string, number>, lang: string) {
  const formatter = new Intl.NumberFormat(lang, { maximumFractionDigits: 6 });
  return Object.entries(variables).reduce(
    (result, [symbol, value]) => result.replace(new RegExp(`\\b${symbol}\\b`, 'g'), formatter.format(value)),
    expression,
  );
}

function Surface3D({ expression, variables, variableControls, onVariableChange, theme }: {
  expression: string;
  variables: Record<string, number>;
  variableControls: Array<{ id: string; symbol: string; value: number }>;
  onVariableChange: VariableChange;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme === 'dark' ? '#0d0d0f' : '#f8fafc');
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(9, 8, 10);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);

    const light = new THREE.DirectionalLight('#ffffff', 2.2);
    light.position.set(4, 7, 5);
    scene.add(light, new THREE.AmbientLight('#8fa8c7', 1.2));

    const segments = canvas.clientWidth < 600 ? 20 : 36;
    const geometry = new THREE.PlaneGeometry(10, 10, segments, segments);
    const positions = geometry.attributes.position;
    const colors: number[] = [];
    const values: number[] = [];
    const source = expression.trim() || '0';

    for (let index = 0; index < positions.count; index += 1) {
      const x = positions.getX(index);
      const y = positions.getY(index);
      let z: number;
      try {
        const result = math.evaluate(source, { ...variables, x, y });
        z = Number.isFinite(result) ? Number(result) : 0;
      } catch {
        z = 0;
      }
      z = Math.max(-4, Math.min(4, z / 3));
      positions.setZ(index, z);
      values.push(z);
    }

    const min = Math.min(...values);
    const max = Math.max(...values);
    values.forEach((value) => {
      const color = new THREE.Color().setHSL(0.58 - ((value - min) / Math.max(max - min, 0.01)) * 0.52, 0.72, 0.55);
      colors.push(color.r, color.g, color.b);
    });
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();

    const surface = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.72, metalness: 0.05 }),
    );
    surface.rotation.x = -Math.PI / 2;
    scene.add(surface);
    const grid = new THREE.GridHelper(
      10, 20,
      theme === 'dark' ? '#34363b' : '#94a3b8',
      theme === 'dark' ? '#202025' : '#cbd5e1',
    );
    grid.position.y = -1.5;
    scene.add(grid);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    const render = () => renderer.render(scene, camera);
    const animate = () => {
      frame = requestAnimationFrame(animate);
      surface.rotation.z += 0.0015;
      render();
    };
    if (reducedMotion) render();
    else animate();

    const resize = () => {
      const width = canvas.clientWidth;
      const height = Math.max(canvas.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      geometry.dispose();
      surface.material.dispose();
      renderer.dispose();
    };
  }, [expression, variables, theme]);

  return (
    <div className="surface-3d">
      <canvas ref={canvasRef} />
      <div className="surface-3d-label">{t('node.surface3d')} · {expression || '0'}</div>
      <div className="surface-equation-card">
        <span>{t('node.function3d')}</span>
        <strong>f(x, y) = {expression || '0'}</strong>
        <em>= {formatExpression(expression || '0', variables, i18n.language)}</em>
      </div>
      {variableControls.length > 0 && (
        <div className="surface-variable-controls">
          <span>{t('node.variables')}</span>
          {variableControls.map((variable) => (
            <label key={variable.id}>
              <b>{variable.symbol || '?'}</b>
              <input
                className="nodrag nowheel"
                type="range"
                min="-10"
                max="10"
                step="0.5"
                value={variable.value}
                onChange={(event) => onVariableChange(variable.id, { value: Number(event.target.value) })}
                aria-label={`${variable.symbol}: ${variable.value}`}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

const VariableNodeComponent = memo(function VariableNodeComponent({ id, data }: NodeProps<VariableNode>) {
  const { t } = useTranslation();
  const stopInteraction = (event: React.SyntheticEvent) => event.stopPropagation();

  return (
    <div className="node-panel parameter-panel">
      <Handle type="source" position={Position.Right} id="variable-output" />
      <div className="node-heading"><Sliders size={13} /><strong className="node-title">{t('node.variable')}</strong><span className="node-number">#{String(data.number).padStart(2, '0')}</span></div>
      <label htmlFor={`${id}-symbol`}>{t('label.variableName')}:</label>
      <input
        id={`${id}-symbol`}
        className="nodrag nowheel symbol-input"
        type="text"
        maxLength={12}
        value={data.symbol}
        onPointerDown={stopInteraction}
        onChange={(event) => data.onChange(id, { symbol: event.target.value.replace(/[^a-zA-Z_]/g, '') })}
      />
      <label htmlFor={`${id}-value`}>{t('label.value')}:</label>
      <div className="value-control nodrag nowheel" onPointerDown={stopInteraction} onWheel={stopInteraction}>
        <input
          id={`${id}-value`}
          className="nodrag nowheel value-number"
          type="number"
          step="0.5"
          value={data.value}
          onPointerDown={stopInteraction}
          onChange={(event) => data.onChange(id, { value: Number(event.target.value) })}
        />
        <input
          className="nodrag nowheel value-range"
          type="range"
          min="-10"
          max="10"
          step="0.5"
          value={data.value}
          onPointerDown={stopInteraction}
          onChange={(event) => data.onChange(id, { value: Number(event.target.value) })}
          aria-label={`${t('label.value')} ${data.symbol}`}
        />
      </div>
    </div>
  );
});

const EquationNodeComponent = memo(function EquationNodeComponent({ id, data }: NodeProps<EquationNode>) {
  const { t, i18n } = useTranslation();
  const stopInteraction = (event: React.SyntheticEvent) => event.stopPropagation();

  return (
    <div className="node-panel equation-panel">
      <Handle type="target" position={Position.Left} id="equation-input" />
      <Handle type="source" position={Position.Right} id="equation-output" />
      <div className="node-heading"><Sigma size={13} /><strong className="node-title">{t('node.equation')}</strong><span className="node-number">#{String(data.number).padStart(2, '0')}</span></div>
      <input
        className="nodrag nowheel expression-input"
        type="text"
        value={data.expression}
        aria-label={t('label.expression')}
        onPointerDown={stopInteraction}
        onWheel={stopInteraction}
        onKeyDown={stopInteraction}
        onFocus={() => data.onFocus(id)}
        onBlur={() => data.onBlur(id)}
        onChange={(event) => data.onChange(id, event.target.value)}
      />
      <div className="equation-value" role="status">
        {data.connected ? `f(x) = ${formatExpression(data.expression, data.variables, i18n.language)}` : 'f(x) = 0'}
      </div>
      {!data.connected && <div className="node-status">{t('node.connectVariable')}</div>}
    </div>
  );
});

function ExpressionKeyboard({ disabled, variableKeys, onInsert, onDelete, onClear }: {
  disabled: boolean;
  variableKeys: string[];
  onInsert: (token: string) => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const keys = [...variableKeys.map((symbol) => ({ label: symbol, value: symbol })), ...expressionKeys, ...functionKeys, ...symbolKeys]
    .filter((key, index, allKeys) => allKeys.findIndex((candidate) => candidate.value === key.value) === index);

  return (
    <div className="math-keyboard nodrag nowheel">
      {keys.map((key) => (
        <button key={key.value} type="button" className="math-key" disabled={disabled} onClick={() => onInsert(key.value)}>{key.label}</button>
      ))}
      <button type="button" className="math-key math-key-action" disabled={disabled} onClick={onDelete}>{t('keyboard.delete')}</button>
      <button type="button" className="math-key math-key-action" disabled={disabled} onClick={onClear}>{t('keyboard.clear')}</button>
    </div>
  );
}

const GraphNodeComponent = memo(function GraphNodeComponent({ data }: NodeProps<GraphNode>) {
  const { t } = useTranslation();
  const axisColor = data.theme === 'dark' ? '#94a3b8' : '#64748b';

  return (
    <div className="node-panel chart-panel">
      <Handle type="target" position={Position.Left} id="graph-input" />
      <div className="node-heading"><Activity size={13} /><strong className="chart-title">{t('node.chartTitle')}</strong><span className="node-number">#{String(data.number).padStart(2, '0')}</span></div>
      <div className="chart-area">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data.points} margin={{ top: 5, right: 10, left: -25, bottom: 5 }} accessibilityLayer>
            <XAxis dataKey="x" stroke={axisColor} fontSize={9} />
            <YAxis stroke={axisColor} fontSize={9} />
            <Tooltip />
            <Line type="monotone" dataKey="y" stroke="#10b981" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {!data.connected && <div className="node-status">{t('node.connectEquation')}</div>}
    </div>
  );
});

const nodeTypes = {
  variable: VariableNodeComponent,
  equation: EquationNodeComponent,
  graph: GraphNodeComponent,
};

function evaluatePoints(expression: string, variables: Record<string, number>, enabled: boolean): { x: number; y: number }[] {
  const scope = enabled ? variables : {};

  try {
    return Array.from({ length: 21 }, (_, index) => {
      const x = index - 10;
      return { x, y: math.evaluate(expression, { ...scope, x }) as number };
    });
  } catch {
    return Array.from({ length: 21 }, (_, index) => ({ x: index - 10, y: 0 }));
  }
}

function pointsEqual(first: { x: number; y: number }[], second: { x: number; y: number }[]) {
  return first.length === second.length && first.every((point, index) => point.y === second[index].y);
}

function serializeNodes(nodes: AppNode[]): AppNode[] {
  return nodes.map((node) => {
    if (node.data.nodeKind === 'variable') {
      return {
        ...node,
        data: { nodeKind: 'variable', number: node.data.number, symbol: node.data.symbol, value: node.data.value },
      } as VariableNode;
    }

    if (node.data.nodeKind === 'equation') {
      return {
        ...node,
        data: {
          nodeKind: 'equation',
          number: node.data.number,
          expression: node.data.expression,
          variables: node.data.variables,
          connected: node.data.connected,
        },
      } as EquationNode;
    }

    return node;
  });
}

function downloadFile(contents: string, filename: string, type: string) {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadDataUrl(dataUrl: string, filename: string) {
  const anchor = document.createElement('a');
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export default function App() {
  const { t } = useTranslation();
  const [nodes, setNodes] = useState<AppNode[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [activeEquationId, setActiveEquationId] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(() => {
    const savedTheme = window.localStorage.getItem('mathcanvas-theme');
    return savedTheme === 'light' ? 'light' : 'dark';
  });
  const [language, setLanguage] = useState<LanguageCode>(() => normalizeLanguage(
    window.localStorage.getItem('mathz-language') ?? navigator.language,
  ));
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [diagramId, setDiagramId] = useState(DEFAULT_DIAGRAM_ID);
  const [diagramName, setDiagramName] = useState('Mi diagrama');
  const [diagrams, setDiagrams] = useState<DiagramRecord[]>([]);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'offline'>('saved');
  const [chatOpen, setChatOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const reactFlowRef = useRef<ReactFlowInstance<AppNode, Edge> | null>(null);
  const pointerPositionRef = useRef({ x: 260, y: 160 });
  const initialThemeRef = useRef(theme);

  const updateVariable = useCallback<VariableChange>((id, values) => {
    setNodes((currentNodes) => {
      if (values.symbol !== undefined) {
        const symbol = values.symbol.trim();
        if (symbol && currentNodes.some((node) => node.id !== id && node.data.nodeKind === 'variable' && node.data.symbol.toLowerCase() === symbol.toLowerCase())) {
          window.alert(i18n.t('message.duplicateVariable', { symbol }));
          return currentNodes;
        }
      }

      return currentNodes.map((node) => {
        if (node.id !== id || node.data.nodeKind !== 'variable') {
          return node;
        }
        return { ...node, data: { ...node.data, ...values } } as VariableNode;
      });
    });
  }, []);

  const updateEquation = useCallback<EquationChange>((id, expression) => {
    setNodes((currentNodes) => currentNodes.map((node) => {
      if (node.id !== id || node.data.nodeKind !== 'equation') {
        return node;
      }
      return { ...node, data: { ...node.data, expression } } as EquationNode;
    }));
  }, []);

  const focusEquation = useCallback((id: string) => setActiveEquationId(id), []);
  const blurEquation = useCallback(() => {
    window.setTimeout(() => {
      if (!document.activeElement?.closest('.keyboard-dock')) {
        setActiveEquationId(null);
      }
    }, 0);
  }, []);

  const updateActiveExpression = useCallback((change: (expression: string) => string) => {
    if (!activeEquationId) return;

    setNodes((currentNodes) => currentNodes.map((node) => {
      if (node.id !== activeEquationId || node.data.nodeKind !== 'equation') {
        return node;
      }
      return { ...node, data: { ...node.data, expression: change(node.data.expression) } } as EquationNode;
    }));
  }, [activeEquationId]);

  const hydrateNodes = useCallback((savedNodes: unknown): AppNode[] => {
    if (!Array.isArray(savedNodes)) return [];

    return savedNodes.flatMap<AppNode>((savedNode): AppNode[] => {
      if (!savedNode || typeof savedNode !== 'object' || !('id' in savedNode) || !('position' in savedNode) || !('data' in savedNode)) {
        return [];
      }

      const node = savedNode as AppNode;
      if (node.data.nodeKind === 'variable') {
        const legacyData = node.data as VariableNode['data'] & { mValue?: number };
        return [{ ...node, type: 'variable', data: { nodeKind: 'variable', number: Number(node.data.number) || 1, symbol: legacyData.symbol || 'a', value: Number(legacyData.value ?? legacyData.mValue) || 0, onChange: updateVariable } } as VariableNode];
      }

      if (node.data.nodeKind === 'equation') {
        return [{ ...node, type: 'equation', data: { nodeKind: 'equation', number: Number(node.data.number) || 1, expression: node.data.expression || 'a * x', variables: {}, connected: false, onChange: updateEquation, onFocus: focusEquation, onBlur: blurEquation } } as EquationNode];
      }

      if (node.data.nodeKind === 'graph') {
        return [{ ...node, type: 'graph', data: { nodeKind: 'graph', number: Number(node.data.number) || 1, points: evaluatePoints('0', {}, false), connected: false, theme: 'dark' } } as GraphNode];
      }

      return [];
    });
  }, [blurEquation, focusEquation, updateEquation, updateVariable]);

  const loadDiagram = useCallback((rawValue: string | null) => {
    if (!rawValue) return;
    try {
      const saved = JSON.parse(rawValue) as DiagramFile;
      setNodes(hydrateNodes(saved.nodes));
      setEdges(Array.isArray(saved.edges) ? saved.edges : []);
    } catch {
      window.alert(t('message.loadError'));
    }
  }, [hydrateNodes, t]);

  const refreshDiagrams = useCallback(async () => {
    setDiagrams(await listDiagrams());
  }, []);

  useEffect(() => {
    let active = true;

    void (async () => {
      await migrateLegacy(window.localStorage.getItem(STORAGE_KEY), initialThemeRef.current);

      const savedTheme = await getPreference<Theme | null>('theme', null);
      if (savedTheme === 'light' || savedTheme === 'dark') {
        if (active) setTheme(savedTheme);
        window.localStorage.setItem('mathcanvas-theme', savedTheme);
      }

      const savedLanguage = await getPreference<LanguageCode | null>('language', null);
      const detected = normalizeLanguage(savedLanguage ?? window.localStorage.getItem('mathz-language') ?? navigator.language);
      if (active) setLanguage(detected);
      await i18n.changeLanguage(detected);
      document.documentElement.lang = detected;

      const savedDiagrams = await listDiagrams();
      if (!active) return;
      setDiagrams(savedDiagrams);

      const target = savedDiagrams.find((item) => item.id === DEFAULT_DIAGRAM_ID) ?? savedDiagrams[0];
      if (target) {
        setDiagramId(target.id);
        setDiagramName(target.name);
        setNodes(hydrateNodes(target.nodes));
        setEdges(Array.isArray(target.edges) ? target.edges : []);
      }
      setIsHydrated(true);
    })();

    return () => { active = false; };
  }, [hydrateNodes]);

  useEffect(() => {
    if (!isHydrated) return;
    document.documentElement.lang = language;
    void i18n.changeLanguage(language);
    void setPreference('language', language);
    window.localStorage.setItem('mathz-language', language);
  }, [isHydrated, language]);

  const persistDiagram = useCallback(async (record: DiagramRecord) => {
    setSaveState('saving');
    try {
      await saveDiagramRecord(record);
      setSaveState('saved');
      await refreshDiagrams();
    } catch {
      setSaveState('offline');
    }
  }, [refreshDiagrams]);

  useEffect(() => {
    if (!isHydrated) return;
    const timer = window.setTimeout(() => {
      void persistDiagram({
        id: diagramId,
        name: diagramName,
        nodes: serializeNodes(nodes),
        edges,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [diagramId, diagramName, edges, isHydrated, nodes, persistDiagram]);

  const isValidConnection = useCallback((connection: Connection | Edge) => {
    const source = nodes.find((node) => node.id === connection.source);
    const target = nodes.find((node) => node.id === connection.target);

    if (!source || !target) return false;

    return (
      source.data.nodeKind === 'variable'
      && target.data.nodeKind === 'equation'
      && connection.sourceHandle === 'variable-output'
      && connection.targetHandle === 'equation-input'
    ) || (
      source.data.nodeKind === 'equation'
      && target.data.nodeKind === 'graph'
      && connection.sourceHandle === 'equation-output'
      && connection.targetHandle === 'graph-input'
    );
  }, [nodes]);

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    const removedNodeIds = new Set(changes.filter((change) => change.type === 'remove').map((change) => change.id));
    setNodes((currentNodes) => applyNodeChanges(changes, currentNodes) as AppNode[]);

    if (removedNodeIds.size > 0) {
      setEdges((currentEdges) => currentEdges.filter((edge) => !removedNodeIds.has(edge.source) && !removedNodeIds.has(edge.target)));
    }
  }, []);

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => setEdges((currentEdges) => applyEdgeChanges(changes, currentEdges)),
    []
  );

  const onConnect = useCallback((connection: Connection) => {
    if (isValidConnection(connection)) {
      setEdges((currentEdges) => addEdge({ ...connection, animated: true, style: { stroke: '#3b82f6', strokeWidth: 2 } }, currentEdges));
    }
  }, [isValidConnection]);

  const displayNodes = useMemo(() => {
    const variables = new Map(nodes.filter((node): node is VariableNode => node.data.nodeKind === 'variable').map((node) => [node.id, node.data]));
    const equations = new Map(nodes.filter((node): node is EquationNode => node.data.nodeKind === 'equation').map((node) => [node.id, node]));
    const equationValues = new Map<string, { expression: string; variables: Record<string, number>; connected: boolean }>();

    equations.forEach((equation, equationId) => {
      const connectedVariables = edges
        .filter((edge) => edge.target === equationId && variables.has(edge.source))
        .map((edge) => variables.get(edge.source)!)
        .filter((variable) => variable.symbol.trim().length > 0);
      const values = Object.fromEntries(connectedVariables.map((variable) => [variable.symbol, variable.value]));
      equationValues.set(equationId, { expression: equation.data.expression, variables: values, connected: connectedVariables.length > 0 });
    });

    const nodeNumbers = { variable: 0, equation: 0, graph: 0 };

    return nodes.map((node): AppNode => {
      const nodeKind = node.data.nodeKind;
      nodeNumbers[nodeKind] += 1;
      const number = nodeNumbers[nodeKind];

      if (node.data.nodeKind === 'variable') {
        const ariaLabel = t('a11y.nodeVariable', { symbol: node.data.symbol, value: node.data.value });
        return node.data.number === number && node.ariaLabel === ariaLabel
          ? node
          : { ...node, ariaLabel, data: { ...node.data, number } } as VariableNode;
      }

      if (node.data.nodeKind === 'equation') {
        const nextData = { ...node.data, number, ...(equationValues.get(node.id) as object) };
        const ariaLabel = t('a11y.nodeEquation', { number, expression: nextData.expression || '0' });
        const sameEquation = node.data.number === nextData.number
          && node.data.expression === nextData.expression
          && node.data.connected === nextData.connected
          && node.ariaLabel === ariaLabel
          && JSON.stringify(node.data.variables) === JSON.stringify(nextData.variables);
        return sameEquation ? node : { ...node, ariaLabel, data: nextData } as EquationNode;
      }

      if (node.data.nodeKind === 'graph') {
        const input = edges.find((edge) => edge.target === node.id && equations.has(edge.source));
        const values = input ? equationValues.get(input.source) : undefined;
        const connected = Boolean(values?.connected);
        const nextData = {
          ...node.data,
          number,
          theme,
          connected,
          points: evaluatePoints(values?.expression ?? '0', values?.variables ?? {}, connected),
        };
        const ariaLabel = t('a11y.nodeGraph', { number });
        const sameGraph = node.data.number === nextData.number
          && node.data.theme === nextData.theme
          && node.data.connected === nextData.connected
          && node.ariaLabel === ariaLabel
          && pointsEqual(node.data.points, nextData.points);
        return sameGraph ? node : { ...node, ariaLabel, data: nextData } as GraphNode;
      }

      return node;
    });
  }, [edges, nodes, t, theme]);

  const nextId = () => `node_${Date.now()}_${nodes.length}`;

  const addVariableNode = () => setNodes((currentNodes) => [...currentNodes, {
    id: nextId(), type: 'variable', position: pointerPositionRef.current,
    data: { nodeKind: 'variable', number: currentNodes.filter((node) => node.data.nodeKind === 'variable').length + 1, symbol: 'a', value: 2, onChange: updateVariable },
  } as VariableNode]);

  const addEquationNode = () => setNodes((currentNodes) => [...currentNodes, {
    id: nextId(), type: 'equation', position: { x: pointerPositionRef.current.x + 30, y: pointerPositionRef.current.y + 30 },
    data: { nodeKind: 'equation', number: currentNodes.filter((node) => node.data.nodeKind === 'equation').length + 1, expression: 'a * x', variables: {}, connected: false, onChange: updateEquation, onFocus: focusEquation, onBlur: blurEquation },
  } as EquationNode]);

  const addGraphNode = () => setNodes((currentNodes) => [...currentNodes, {
    id: nextId(), type: 'graph', position: { x: pointerPositionRef.current.x + 60, y: pointerPositionRef.current.y + 60 },
    data: { nodeKind: 'graph', number: currentNodes.filter((node) => node.data.nodeKind === 'graph').length + 1, points: evaluatePoints('0', {}, false), connected: false, theme },
  } as GraphNode]);

  const saveDiagram = () => {
    void persistDiagram({
      id: diagramId,
      name: diagramName,
      nodes: serializeNodes(nodes),
      edges,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  };

  const loadDiagramFromDb = (record: DiagramRecord) => {
    setDiagramId(record.id);
    setDiagramName(record.name);
    setNodes(hydrateNodes(record.nodes));
    setEdges(Array.isArray(record.edges) ? record.edges : []);
    setActiveEquationId(null);
    setSidebarOpen(false);
  };

  const resetDiagram = () => {
    setNodes([]);
    setEdges([]);
    setActiveEquationId(null);
    window.localStorage.removeItem(STORAGE_KEY);
    void persistDiagram({
      id: diagramId,
      name: diagramName,
      nodes: [],
      edges: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  };

  const handleNewDiagram = async () => {
    const record = await createDiagram(t('label.newDiagramName', { count: diagrams.length + 1 }));
    await refreshDiagrams();
    loadDiagramFromDb(record);
  };

  const handleRenameDiagram = async () => {
    const nextName = window.prompt(t('message.renamePrompt'), diagramName)?.trim();
    if (!nextName) return;
    setDiagramName(nextName);
    await persistDiagram({
      id: diagramId,
      name: nextName,
      nodes: serializeNodes(nodes),
      edges,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  };

  const handleDeleteDiagram = async () => {
    if (!window.confirm(t('message.deleteConfirm'))) return;
    await deleteDiagramRecord(diagramId);
    const remaining = await listDiagrams();
    await refreshDiagrams();
    if (remaining.length > 0) {
      loadDiagramFromDb(remaining[0]);
    } else {
      const record = await createDiagram(t('label.defaultDiagram'));
      await refreshDiagrams();
      loadDiagramFromDb(record);
    }
  };

  const exportConfig = () => downloadFile(JSON.stringify({ nodes: serializeNodes(nodes), edges }, null, 2), 'mathcanvas-config.json', 'application/json');

  const importConfig = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      loadDiagram(await file.text());
    }
    event.target.value = '';
  };

  const exportImage = async (format: 'png' | 'svg') => {
    if (!canvasRef.current) return;

    try {
      const backgroundColor = theme === 'dark' ? '#0f172a' : '#f8fafc';
      const dataUrl = format === 'png'
        ? await toPng(canvasRef.current, { backgroundColor, pixelRatio: 2, cacheBust: true })
        : await toSvg(canvasRef.current, { backgroundColor, cacheBust: true });
      downloadDataUrl(dataUrl, `mathcanvas-diagram.${format}`);
    } catch {
      window.alert(t('message.exportError'));
    }
  };

  const changeTheme = (nextTheme: Theme) => {
    setTheme(nextTheme);
    window.localStorage.setItem('mathcanvas-theme', nextTheme);
    void setPreference('theme', nextTheme);
  };

  const activeEquation = nodes.find((node): node is EquationNode => node.id === activeEquationId && node.data.nodeKind === 'equation');
  const availableVariableKeys = [...new Set(nodes
    .filter((node): node is VariableNode => node.data.nodeKind === 'variable')
    .map((node) => node.data.symbol)
    .filter(Boolean))];
  const equation3D = displayNodes.find((node): node is EquationNode => node.data.nodeKind === 'equation' && node.data.connected);
  const surfaceVariables = nodes
    .filter((node): node is VariableNode => node.data.nodeKind === 'variable')
    .filter((node) => equation3D ? Object.prototype.hasOwnProperty.call(equation3D.data.variables, node.data.symbol) : true)
    .map((node) => ({ id: node.id, symbol: node.data.symbol, value: node.data.value }));

  const insertIntoActiveEquation = (token: string) => updateActiveExpression((expression) => `${expression}${token}`);
  const deleteFromActiveEquation = () => updateActiveExpression((expression) => expression.slice(0, -1));
  const clearActiveEquation = () => updateActiveExpression(() => '');

  const getChatSnapshot = useCallback((): DiagramFile => ({ nodes: serializeNodes(nodes), edges }), [nodes, edges]);

  return (
    <div className={`app-shell theme-${theme}`}>
      <a className="skip-link" href="#model-canvas">{t('a11y.skip')}</a>

      <button
        type="button"
        className="mobile-menu-button"
        aria-label={sidebarOpen ? t('a11y.closeMenu') : t('a11y.openMenu')}
        aria-expanded={sidebarOpen}
        onClick={() => setSidebarOpen((open) => !open)}
      >
        {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
      </button>

      <aside className={`sidebar${sidebarOpen ? ' is-open' : ''}`} aria-label={t('a11y.sidebar')}>
        <div className="brand"><span className="brand-mark">ƒ</span><h3>MathZ<span>.studio</span></h3></div>
        <p>{t('app.tagline')}</p>
        <hr />

        <div className="sidebar-section tools-section">
          <strong>{t('nav.tools')}</strong>
          <button className="tool-button variable-button" onClick={addVariableNode}><Sliders size={16} /> {t('action.addVariable')}</button>
          <button className="tool-button equation-button" onClick={addEquationNode}><Calculator size={16} /> {t('action.addEquation')}</button>
          <button className="tool-button graph-button" onClick={addGraphNode}><Activity size={16} /> {t('action.addGraph')}</button>
        </div>

        <div className="sidebar-section">
          <strong>{t('label.diagrams')}</strong>
          <select
            className="diagram-select"
            value={diagramId}
            onChange={(event) => {
              const record = diagrams.find((item) => item.id === event.target.value);
              if (record) loadDiagramFromDb(record);
            }}
            aria-label={t('label.diagrams')}
          >
            {diagrams.map((record) => <option key={record.id} value={record.id}>{record.name}</option>)}
          </select>
          <div className="diagram-actions">
            <button className="action-button" onClick={() => void handleNewDiagram()}><Plus size={14} /> {t('action.newDiagram')}</button>
            <button className="action-button" onClick={() => void handleRenameDiagram()}><Pencil size={14} /> {t('action.renameDiagram')}</button>
            <button className="action-button danger-button" onClick={() => void handleDeleteDiagram()}><Trash2 size={14} /> {t('action.deleteDiagram')}</button>
          </div>
          <span className="save-status" role="status">
            {t(saveState === 'saving' ? 'status.saving' : saveState === 'offline' ? 'status.offline' : 'status.saved')}
          </span>
        </div>

        <div className="sidebar-section">
          <strong>{t('nav.diagram')}</strong>
          <button className="action-button" onClick={saveDiagram}><Save size={15} /> {t('action.save')}</button>
          <button className="action-button" onClick={() => loadDiagram(window.localStorage.getItem(STORAGE_KEY))}><FolderOpen size={15} /> {t('action.load')}</button>
          <button className="action-button danger-button" onClick={resetDiagram}><RotateCcw size={15} /> {t('action.reset')}</button>
        </div>

        <div className="sidebar-section">
          <strong>{t('label.export')}</strong>
          <button className="action-button" onClick={exportConfig}><Download size={15} /> {t('action.exportConfig')}</button>
          <button className="action-button" onClick={() => void exportImage('png')}><Download size={15} /> {t('action.exportPng')}</button>
          <button className="action-button" onClick={() => void exportImage('svg')}><Download size={15} /> {t('action.exportSvg')}</button>
          <label className="action-button file-button"><Upload size={15} /> {t('action.importJson')}<input ref={importInputRef} type="file" accept="application/json,.json" onChange={(event) => void importConfig(event)} /></label>
        </div>

        <details className="help-panel">
          <summary>{t('nav.help')}</summary>
          <p>{t('help.text')}</p>
        </details>

        <details className="settings-panel">
          <summary>{t('nav.settings')}</summary>
          <span className="settings-label">{t('label.language')}</span>
          <label className="language-field">
            <Languages size={14} />
            <select value={language} onChange={(event) => setLanguage(event.target.value as LanguageCode)} aria-label={t('a11y.language')}>
              {LANGUAGES.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
            </select>
          </label>

          <span className="settings-label">{t('label.theme')}</span>
          <div className="theme-buttons">
            <button className="theme-button" aria-label={t('theme.dark')} onClick={() => changeTheme('dark')}><Moon size={14} /> {t('theme.dark')}</button>
            <button className="theme-button" aria-label={t('theme.light')} onClick={() => changeTheme('light')}><Sun size={14} /> {t('theme.light')}</button>
          </div>

          <span className="settings-label">{t('label.viewer')}</span>
          <div className="theme-buttons">
            <button className="theme-button" aria-pressed={viewMode === '2d'} onClick={() => setViewMode('2d')}>{t('viewer.2d')}</button>
            <button className="theme-button" aria-pressed={viewMode === '3d'} onClick={() => setViewMode('3d')}>{t('viewer.3d')}</button>
          </div>
        </details>
      </aside>

      <main className="canvas-shell" ref={canvasRef} id="model-canvas" tabIndex={-1} aria-label={t('a11y.canvas')}>
        {viewMode === '2d' ? <ReactFlow
            nodes={displayNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            isValidConnection={isValidConnection}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onInit={(instance) => { reactFlowRef.current = instance; }}
            onPaneMouseMove={(event) => {
              if (reactFlowRef.current) {
                pointerPositionRef.current = reactFlowRef.current.screenToFlowPosition({ x: event.clientX, y: event.clientY });
              }
            }}
            deleteKeyCode={['Backspace', 'Delete']}
            fitView
          >
            <Background color={theme === 'dark' ? '#30343b' : '#94a3b8'} />
            <Controls />
            <Panel position="bottom-right" className="minimap-wrap"><span>MAPA</span><MiniMap nodeColor="#7c8795" /></Panel>
        </ReactFlow> : <Surface3D
            expression={equation3D?.data.expression ?? 'sin(sqrt(x^2 + y^2))'}
            variables={equation3D?.data.variables ?? {}}
            variableControls={surfaceVariables}
            onVariableChange={updateVariable}
            theme={theme}
          />}
      </main>

      {activeEquation && (
        <section className="keyboard-dock nodrag nowheel" onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()} aria-label={t('keyboard.title')}>
          <div className="keyboard-dock-header">
            <strong>{t('keyboard.title')}</strong>
            <button type="button" className="keyboard-close" aria-label={t('action.close')} onClick={() => setActiveEquationId(null)}><X size={16} /></button>
          </div>
          <ExpressionKeyboard
            disabled={false}
            variableKeys={availableVariableKeys}
            onInsert={insertIntoActiveEquation}
            onDelete={deleteFromActiveEquation}
            onClear={clearActiveEquation}
          />
        </section>
      )}

      <div className="page-reader-dock">
        <PageReader lang={language} />
      </div>

      <button
        type="button"
        className="chat-fab"
        onClick={() => setChatOpen(true)}
        aria-label={t('action.openChat')}
        title={t('action.openChat')}
      >
        <MessageCircle size={20} />
      </button>

      <ChatPanel
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        diagramId={diagramId}
        getSnapshot={getChatSnapshot}
        lang={language}
        theme={theme}
      />
    </div>
  );
}
