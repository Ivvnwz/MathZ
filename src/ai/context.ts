import type { DiagramFile } from '../types';

const LANGUAGE_NAMES: Record<string, string> = {
  es: 'Spanish',
  en: 'English',
  ja: 'Japanese',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
};

const SITE_CONTEXT = `
MathZ Studio is a visual node canvas for building mathematical models in the browser.
Workflow: Variable -> Equation -> Chart. Variables have a symbol and a numeric value with a slider.
Equations hold a math.js expression; variables connected to an equation are injected into its scope.
Charts plot the expression over x = -10..10 using Recharts. A 2D/3D switch renders a Three.js surface f(x, y).
The math keyboard has categories for numbers, functions, variables and symbols.
Diagrams are stored locally in IndexedDB; JSON import/export and PNG/SVG export are available.
The UI supports Spanish, English, Japanese, French, German and Portuguese, text-to-speech and dictation.
An AI chat answers questions about the app and the currently open diagram.
Common issues: a chart stays flat if no Variable is connected to its Equation; a chart stays empty if no Equation is connected to it; duplicate variable symbols are rejected; 3D needs WebGL.
`;

export function buildDiagramSummary(diagram: DiagramFile): string {
  const variables = diagram.nodes.filter((node) => node.data.nodeKind === 'variable');
  const equations = diagram.nodes.filter((node) => node.data.nodeKind === 'equation');
  const charts = diagram.nodes.filter((node) => node.data.nodeKind === 'graph');
  const nodeById = new Map(diagram.nodes.map((node) => [node.id, node]));

  const variableLines = variables.map((node) => {
    if (node.data.nodeKind !== 'variable') return '';
    return `- ${node.data.symbol || '?'} = ${node.data.value} (node ${node.id})`;
  }).filter(Boolean);

  const equationLines = equations.map((node) => {
    if (node.data.nodeKind !== 'equation') return '';
    const inputs = diagram.edges
      .filter((edge) => edge.target === node.id)
      .map((edge) => nodeById.get(edge.source))
      .filter((source) => source?.data.nodeKind === 'variable')
      .map((source) => (source?.data.nodeKind === 'variable' ? source.data.symbol : ''))
      .filter(Boolean);
    return `- f = ${node.data.expression || '(empty)'} | variables: ${inputs.join(', ') || 'none'} | connected: ${node.data.connected ? 'yes' : 'no'}`;
  }).filter(Boolean);

  const chartLines = charts.map((node) => {
    if (node.data.nodeKind !== 'graph') return '';
    const input = diagram.edges.find((edge) => edge.target === node.id);
    const source = input ? nodeById.get(input.source) : undefined;
    const expression = source?.data.nodeKind === 'equation' ? source.data.expression : '(none)';
    return `- chart connected to: ${expression} | connected: ${node.data.connected ? 'yes' : 'no'}`;
  }).filter(Boolean);

  return [
    `Variables (${variables.length}):`,
    ...(variableLines.length ? variableLines : ['- none']),
    `Equations (${equations.length}):`,
    ...(equationLines.length ? equationLines : ['- none']),
    `Charts (${charts.length}):`,
    ...(chartLines.length ? chartLines : ['- none']),
    `Connections: ${diagram.edges.length}`,
  ].join('\n');
}

export function buildSystemPrompt(lang: string, diagram: DiagramFile): string {
  const language = LANGUAGE_NAMES[lang] ?? 'English';
  return `You are the official MathZ Studio assistant. Answer in ${language}.
Only answer questions about MathZ Studio, its interface, its workflow, and the user's current diagram.
If the question is unrelated, politely say you can only help with MathZ Studio.
Be concise and practical. Explain steps with the names shown in the UI.
Never invent features that are not described here.

${SITE_CONTEXT}

CURRENT DIAGRAM:
${buildDiagramSummary(diagram)}`;
}
