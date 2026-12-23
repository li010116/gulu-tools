import { create } from 'zustand';
import { normalizeAppError, type AppError } from '@/shared/errors';
import {
  apiDebugger,
  type ApiExecution,
  type ApiGrpcResult,
  type ApiField,
  type ApiRequest,
  type ApiResponse,
  type ApiWorkspace,
} from '@/shared/ipc/apiDebugger';
import {
  emptyWorkspace,
  newField,
  newRequest,
  protocolOf,
  switchProtocol,
  type Protocol,
} from './requestModel';

export type ResponseMode = 'pretty' | 'raw' | 'preview' | 'tree' | 'hex';

interface TabSession {
  comparisonSection?: string;
  drafts?: Partial<Record<Protocol, ApiRequest>>;
  ws?: { kind: string; body: string };
  viewer?: { mode: ResponseMode; offset: number; responseId: string };
}

export type ComparisonSource = Pick<
  ApiResponse,
  'id' | 'url' | 'status' | 'totalMs' | 'bytes' | 'headers' | 'contentType' | 'receivedAt'
>;

export interface Operation {
  streaming?: boolean;
  previous?: boolean;
  baseline?: ComparisonSource;
  id: string;
  pending: boolean;
  response?: ApiResponse;
  grpc?: ApiGrpcResult;
  error?: AppError;
}

type SaveDetails = Pick<ApiRequest, 'name' | 'collectionId' | 'folderId'>;

interface WorkspaceState {
  saveDialogId?: string;
  sessions: Record<string, TabSession>;
  updateSession: (id: string, patch: Partial<TabSession>) => void;
  selectProtocol: (id: string, protocol: Protocol) => void;
  sections: Record<string, string>;
  responseSections: Record<string, string>;
  data: ApiWorkspace | null;
  operations: Record<string, Operation>;
  temporary: Record<string, ApiField[]>;
  loading: boolean;
  persistPending: boolean;
  error?: AppError;
  historyVersion: number;
  initialize: () => Promise<void>;
  change: (update: (data: ApiWorkspace) => ApiWorkspace) => void;
  flush: () => Promise<void>;
  add: (request?: ApiRequest, savedId?: string) => void;
  edit: (id: string, request: ApiRequest) => void;
  save: (details?: SaveDetails) => Promise<void>;
  close: (id: string, others?: boolean) => void;
  restore: () => void;
  send: (id: string) => Promise<void>;
  cancel: (id: string) => Promise<void>;
}

let timer: ReturnType<typeof setTimeout> | undefined;
let pendingSave = Promise.resolve();
let revision = 0;

export function makeExecution(state: WorkspaceState, id: string): ApiExecution | undefined {
  const data = state.data;
  const tab = data?.tabs.find((item) => item.id === id);
  if (!data || !tab) return;
  const environment = data.environments.find((item) => item.id === data.environmentId);
  return {
    request: tab.request,
    collection: data.collections.find((item) => item.id === tab.request.collectionId),
    global: data.global,
    workspace: data.variables,
    environment: environment?.variables ?? [],
    temporary: state.temporary[id] ?? [],
    environmentName: environment?.name ?? '',
  };
}

export const useApiWorkspace = create<WorkspaceState>((set, get) => ({
  sessions: {},
  updateSession(id, patch) {
    set((state) => ({
      sessions: { ...state.sessions, [id]: { ...state.sessions[id], ...patch } },
    }));
  },
  selectProtocol(id, protocol) {
    const state = get();
    const current = state.data?.tabs.find((tab) => tab.id === id)?.request;
    if (!current || state.operations[id]?.pending || protocolOf(current) === protocol) return;
    // Only the active protocol is persisted. Inactive drafts may contain credentials.
    const drafts = { ...state.sessions[id]?.drafts, [protocolOf(current)]: current };
    const restored = drafts[protocol];
    delete drafts[protocol];
    state.updateSession(id, { drafts });
    state.edit(
      id,
      restored
        ? {
            ...restored,
            name: current.name,
            collectionId: current.collectionId,
            folderId: current.folderId,
          }
        : switchProtocol(current, protocol),
    );
    set((value) => ({
      sections: {
        ...value.sections,
        [id]: protocol === 'gRPC' || protocol === 'GraphQL' ? 'body' : 'params',
      },
    }));
  },
  sections: {},
  responseSections: {},
  data: null,
  operations: {},
  temporary: {},
  loading: false,
  persistPending: false,
  historyVersion: 0,
  async initialize() {
    if (get().loading || get().data) return;
    set({ loading: true, error: undefined });
    try {
      const data = await apiDebugger.workspace();
      set({ data, loading: false });
      if (!data.tabs.length) get().add();
    } catch (error) {
      set({ loading: false, error: normalizeAppError(error) });
    }
  },
  change(update) {
    const data = get().data ?? emptyWorkspace;
    set({ data: update(data), persistPending: true, error: undefined });
    revision++;
    clearTimeout(timer);
    timer = setTimeout(() => void get().flush(), 220);
  },
  flush() {
    clearTimeout(timer);
    const current = revision;
    const data = get().data;
    if (!data) return pendingSave;
    pendingSave = pendingSave.then(async () => {
      if (current !== revision) return;
      try {
        await apiDebugger.save(data);
        if (current === revision) set({ persistPending: false, error: undefined });
      } catch (error) {
        if (current === revision) set({ persistPending: false, error: normalizeAppError(error) });
      }
    });
    return pendingSave;
  },
  add(request = newRequest(), savedId = '') {
    const data = get().data;
    if (!data) return;
    const open = savedId && data.tabs.find((tab) => tab.savedId === savedId);
    if (open) {
      get().change((old) => ({
        ...old,
        activeId: open.id,
        saved: old.saved.map((item) =>
          item.id === savedId ? { ...item, usedAt: Date.now() } : item,
        ),
      }));
      return;
    }
    if (data.tabs.length >= 40) return;
    const id = crypto.randomUUID();
    get().change((data) => ({
      ...data,
      tabs: [...data.tabs, { id, request, savedId, pinned: false }],
      activeId: id,
      saved: savedId
        ? data.saved.map((item) => (item.id === savedId ? { ...item, usedAt: Date.now() } : item))
        : data.saved,
    }));
  },
  edit(id, request) {
    const previous = get().data?.tabs.find((tab) => tab.id === id)?.request;
    if (previous && protocolOf(previous) === 'WebSocket' && protocolOf(request) !== 'WebSocket') {
      void apiDebugger.wsAction(id, 'disconnect').catch(() => undefined);
    }
    get().change((data) => ({
      ...data,
      tabs: data.tabs.map((tab) => (tab.id === id ? { ...tab, request } : tab)),
    }));
  },
  async save(details) {
    const data = get().data;
    const target = details ? get().saveDialogId : data?.activeId;
    const active = data?.tabs.find((tab) => tab.id === target);
    if (!active || !data) return;
    if (!details && !active.savedId) {
      set({ saveDialogId: active.id });
      return;
    }
    const request = details ? { ...active.request, ...details } : active.request;
    const id = active.savedId || crypto.randomUUID();
    const favorite = data.saved.find((item) => item.id === id)?.favorite ?? false;
    get().change((value) => ({
      ...value,
      tabs: value.tabs.map((tab) =>
        tab.id === active.id ? { ...tab, request, savedId: id } : tab,
      ),
      saved: value.saved.some((item) => item.id === id)
        ? value.saved.map((item) =>
            item.id === id ? { ...item, request, usedAt: Date.now() } : item,
          )
        : [{ id, request, favorite, usedAt: Date.now() }, ...value.saved],
    }));
    await get().flush();
    if (!get().error && get().saveDialogId === active.id) set({ saveDialogId: undefined });
  },
  close(id, others = false) {
    const snapshot = get();
    if (!snapshot.data) return;
    const close = snapshot.data.tabs.filter(
      (tab) =>
        (others ? tab.id !== id : tab.id === id) &&
        !tab.pinned &&
        !snapshot.operations[tab.id]?.pending,
    );
    const ids = new Set(close.map((tab) => tab.id));
    if (!ids.size) return;
    for (const tab of close) {
      if (protocolOf(tab.request) === 'WebSocket') {
        void apiDebugger.wsAction(tab.id, 'disconnect').catch(() => undefined);
      }
    }
    get().change((data) => {
      const oldIndex = data.tabs.findIndex((tab) => tab.id === data.activeId);
      const tabs = data.tabs.filter((tab) => !ids.has(tab.id));
      return {
        ...data,
        tabs,
        closed: [...close, ...data.closed].slice(0, 20),
        activeId: ids.has(data.activeId)
          ? (tabs[Math.min(oldIndex, tabs.length - 1)]?.id ?? '')
          : data.activeId,
      };
    });
    const retained = new Set(
      [...(get().data?.tabs ?? []), ...(get().data?.closed ?? [])].map((tab) => tab.id),
    );
    set((value) => ({
      sessions: Object.fromEntries(
        Object.entries(value.sessions).filter(([key]) => retained.has(key)),
      ),
      responseSections: Object.fromEntries(
        Object.entries(value.responseSections).filter(([key]) => retained.has(key)),
      ),
      sections: Object.fromEntries(
        Object.entries(value.sections).filter(([key]) => retained.has(key)),
      ),
      saveDialogId:
        value.saveDialogId && ids.has(value.saveDialogId) ? undefined : value.saveDialogId,
      operations: Object.fromEntries(
        Object.entries(value.operations).filter(([key]) => retained.has(key)),
      ),
      temporary: Object.fromEntries(
        Object.entries(value.temporary).filter(([key]) => retained.has(key)),
      ),
    }));
  },
  restore() {
    const data = get().data;
    const tab = data?.closed[0];
    if (!tab || !data || data.tabs.length >= 40) return;
    get().change((value) => ({
      ...value,
      tabs: [...value.tabs, tab],
      closed: value.closed.slice(1),
      activeId: tab.id,
    }));
  },
  async send(tabId) {
    const execution = makeExecution(get(), tabId);
    if (!execution || get().operations[tabId]?.pending) return;
    const id = crypto.randomUUID();
    const update = (operation: Operation) =>
      set((value) => ({
        operations: { ...value.operations, [tabId]: operation },
      }));
    const previous = get().operations[tabId];
    const streaming = execution.request.eventStream;
    const retained =
      !streaming && !execution.request.grpc && !previous?.streaming
        ? previous?.response
        : undefined;
    const baseline = retained ? previous?.baseline : undefined;
    update({
      id,
      pending: true,
      streaming,
      response: retained,
      previous: Boolean(retained),
      baseline,
    });
    try {
      if (execution.request.grpc) {
        const grpc = await apiDebugger.grpc(id, execution);
        update({ id, pending: false, grpc });
        return;
      }
      const response = await apiDebugger.send(id, execution);
      // Keep only the comparison metadata. Bodies stay in the bounded native response cache.
      update({
        id,
        pending: false,
        response,
        streaming,
        baseline: retained && {
          id: retained.id,
          url: retained.url,
          status: retained.status,
          totalMs: retained.totalMs,
          bytes: retained.bytes,
          headers: retained.headers,
          contentType: retained.contentType,
          receivedAt: retained.receivedAt,
        },
      });
      set((value) => {
        const working = new Map((value.temporary[tabId] ?? []).map((item) => [item.key, item]));
        for (const [key, text] of response.extracted) working.set(key, newField(key, text));
        return {
          historyVersion: value.historyVersion + 1,
          temporary: { ...value.temporary, [tabId]: [...working.values()].slice(0, 128) },
        };
      });
    } catch (error) {
      const partial = execution.request.eventStream
        ? await apiDebugger.progress(id).catch(() => null)
        : null;
      const failure = normalizeAppError(error);
      update({
        id,
        pending: false,
        error: failure,
        response: partial ?? retained,
        baseline,
        streaming,
        previous: Boolean(retained),
      });
      if (
        !execution.request.grpc &&
        (failure.code === 'NETWORK_ERROR' || failure.code === 'TIMEOUT')
      )
        set((state) => ({ historyVersion: state.historyVersion + 1 }));
    }
  },
  async cancel(tabId) {
    const operation = get().operations[tabId];
    if (!operation?.pending) return;
    try {
      await apiDebugger.cancel(operation.id);
    } catch (error) {
      set({ error: normalizeAppError(error) });
    }
  },
}));
