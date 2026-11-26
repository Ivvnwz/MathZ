import type { Edge, Node } from '@xyflow/react';

export type Point = { x: number; y: number };
export type VariableValues = { symbol: string; value: number };
export type VariableChange = (id: string, values: Partial<VariableValues>) => void;
export type EquationChange = (id: string, expression: string) => void;

export type VariableNodeData = VariableValues & {
  nodeKind: 'variable';
  number: number;
  onChange: VariableChange;
};

export type EquationNodeData = {
  nodeKind: 'equation';
  number: number;
  expression: string;
  variables: Record<string, number>;
  connected: boolean;
  onChange: EquationChange;
  onFocus: (id: string) => void;
  onBlur: (id: string) => void;
};

export type GraphNodeData = {
  nodeKind: 'graph';
  number: number;
  points: Point[];
  connected: boolean;
  theme: 'dark' | 'light';
};

export type VariableNode = Node<VariableNodeData, 'variable'>;
export type EquationNode = Node<EquationNodeData, 'equation'>;
export type GraphNode = Node<GraphNodeData, 'graph'>;
export type AppNode = VariableNode | EquationNode | GraphNode;

export type DiagramFile = {
  nodes: AppNode[];
  edges: Edge[];
};

export type DiagramRecord = {
  id: string;
  name: string;
  nodes: AppNode[];
  edges: Edge[];
  createdAt: number;
  updatedAt: number;
};

export type ChatRole = 'user' | 'assistant';

export type ChatMessageRecord = {
  id?: number;
  diagramId: string;
  role: ChatRole;
  content: string;
  lang: string;
  createdAt: number;
};

export type PreferenceRecord = {
  key: string;
  value: unknown;
};

export type Theme = 'dark' | 'light';
