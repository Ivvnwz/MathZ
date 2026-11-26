import Dexie, { type Table } from 'dexie';
import type {
  AppNode,
  ChatMessageRecord,
  DiagramFile,
  DiagramRecord,
  PreferenceRecord,
  Theme,
} from '../types';

export const DEFAULT_DIAGRAM_ID = 'main';

class MathZDatabase extends Dexie {
  diagrams!: Table<DiagramRecord, string>;
  messages!: Table<ChatMessageRecord, number>;
  preferences!: Table<PreferenceRecord, string>;

  constructor() {
    super('mathz-studio-db');
    this.version(1).stores({
      diagrams: 'id, updatedAt, name',
      messages: '++id, diagramId, createdAt',
      preferences: 'key',
    });
  }
}

export const db = new MathZDatabase();

export async function getPreference<T>(key: string, fallback: T): Promise<T> {
  try {
    const record = await db.preferences.get(key);
    return record ? (record.value as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function setPreference(key: string, value: unknown): Promise<void> {
  try {
    await db.preferences.put({ key, value });
  } catch {
    /* IndexedDB can be unavailable in private browsing; the app still works in memory. */
  }
}

export async function listDiagrams(): Promise<DiagramRecord[]> {
  try {
    return await db.diagrams.orderBy('updatedAt').reverse().toArray();
  } catch {
    return [];
  }
}

export async function getDiagram(id: string): Promise<DiagramRecord | undefined> {
  try {
    return await db.diagrams.get(id);
  } catch {
    return undefined;
  }
}

export async function saveDiagramRecord(record: DiagramRecord): Promise<void> {
  const existing = await db.diagrams.get(record.id);
  await db.diagrams.put({
    ...record,
    createdAt: existing?.createdAt ?? record.createdAt,
    updatedAt: Date.now(),
  });
}

export async function createDiagram(name: string): Promise<DiagramRecord> {
  const now = Date.now();
  const record: DiagramRecord = {
    id: `diagram_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    nodes: [],
    edges: [],
    createdAt: now,
    updatedAt: now,
  };
  await db.diagrams.put(record);
  return record;
}

export async function deleteDiagramRecord(id: string): Promise<void> {
  await db.transaction('rw', db.diagrams, db.messages, async () => {
    await db.diagrams.delete(id);
    await db.messages.where('diagramId').equals(id).delete();
  });
}

export async function getMessages(diagramId: string): Promise<ChatMessageRecord[]> {
  try {
    return await db.messages.where('diagramId').equals(diagramId).sortBy('createdAt');
  } catch {
    return [];
  }
}

export async function addMessage(message: ChatMessageRecord): Promise<void> {
  try {
    await db.messages.add(message);
  } catch {
    /* Chat history is best-effort; conversations still work without persistence. */
  }
}

export async function clearMessages(diagramId: string): Promise<void> {
  try {
    await db.messages.where('diagramId').equals(diagramId).delete();
  } catch {
    /* Ignore storage errors. */
  }
}

export async function migrateLegacy(rawValue: string | null, theme: Theme): Promise<void> {
  if (await db.diagrams.count() > 0) {
    return;
  }

  let diagram: DiagramFile = { nodes: [], edges: [] };
  if (rawValue) {
    try {
      const parsed = JSON.parse(rawValue) as Partial<DiagramFile>;
      diagram = {
        nodes: Array.isArray(parsed.nodes) ? (parsed.nodes as AppNode[]) : [],
        edges: Array.isArray(parsed.edges) ? parsed.edges : [],
      };
    } catch {
      diagram = { nodes: [], edges: [] };
    }
  }

  const now = Date.now();
  await db.diagrams.put({
    id: DEFAULT_DIAGRAM_ID,
    name: 'Mi diagrama',
    nodes: diagram.nodes,
    edges: diagram.edges,
    createdAt: now,
    updatedAt: now,
  });

  const savedTheme = await getPreference<Theme | null>('theme', null);
  if (savedTheme === null) {
    await setPreference('theme', theme);
  }
}
