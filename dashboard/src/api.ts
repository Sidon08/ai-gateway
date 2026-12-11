export interface UsageAppSummary {
  appName: string;
  keyPreview: string;
  spendUsd: number;
  maxBudgetUsd: number | null;
  cloudRequests: number;
  localRequests: number;
  totalTokens: number;
}

export interface UsageLogEntry {
  id: string;
  timestamp: string;
  appName: string;
  model: string;
  providerType: "cloud" | "local";
  totalTokens: number;
  promptTokens: number;
  completionTokens: number;
  spendUsd: number;
}

export interface UsageData {
  monthStart: string;
  monthlyBudgetUsd: number;
  totalSpendUsd: number;
  cloudRequests: number;
  localRequests: number;
  totalRequests: number;
  perApp: UsageAppSummary[];
  recentLogs: UsageLogEntry[];
}

export interface CloudModel {
  id: string;
  alias: string;
  targetModel: string;
}

export interface LocalModel {
  name: string;
  sizeBytes: number;
  modifiedAt: string | null;
  missingOnDisk?: boolean;
  registeredInLiteLLM: boolean;
  litellmId: string | null;
  litellmAlias: string;
}

export interface ModelsResponse {
  ollamaOnline: boolean;
  cloudModels: CloudModel[];
  localModels: LocalModel[];
}

export interface VirtualKeyItem {
  token: string;
  keyPreview: string;
  alias: string;
  spendUsd: number;
  maxBudgetUsd: number | null;
  budgetDuration: string | null;
  budgetResetAt: string | null;
  models: string[];
  rpmLimit: number | null;
  createdAt: string | null;
}

export interface PullProgressEvent {
  status?: string;
  completed?: number;
  total?: number;
  error?: string;
  message?: string;
}

async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {})
    },
    ...options
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Errore HTTP ${res.status}`);
  }
  return data as T;
}

export const api = {
  me: () => apiFetch<{ authenticated: boolean; user?: string }>("/api/auth/me"),
  login: (username: string, password: string) =>
    apiFetch<{ authenticated: boolean; user: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password })
    }),
  logout: () => apiFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  getUsage: () => apiFetch<UsageData>("/api/usage"),
  getModels: () => apiFetch<ModelsResponse>("/api/models"),
  addCloudModel: (alias: string, model: string, apiKey: string) =>
    apiFetch<{ ok: boolean }>("/api/models/cloud", {
      method: "POST",
      body: JSON.stringify({ alias, model, apiKey })
    }),
  deleteCloudModel: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/models/${encodeURIComponent(id)}`, {
      method: "DELETE"
    }),
  registerLocalModel: (name: string, alias?: string) =>
    apiFetch<{ ok: boolean }>("/api/models/local/register", {
      method: "POST",
      body: JSON.stringify({ name, alias })
    }),
  deleteLocalModel: (name: string) =>
    apiFetch<{ ok: boolean }>(`/api/models/local/${encodeURIComponent(name)}`, {
      method: "DELETE"
    }),
  getKeys: () => apiFetch<{ keys: VirtualKeyItem[] }>("/api/keys"),
  createKey: (payload: {
    alias: string;
    maxBudgetUsd?: number | null;
    budgetDuration?: string;
    models?: string[];
    rpmLimit?: number | null;
  }) =>
    apiFetch<{ ok: boolean; key: string; token: string; alias: string }>("/api/keys", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  deleteKey: (token: string) =>
    apiFetch<{ ok: boolean }>(`/api/keys/${encodeURIComponent(token)}`, {
      method: "DELETE"
    }),
  async pullLocalModel(
    name: string,
    alias: string,
    onProgress: (ev: PullProgressEvent) => void
  ): Promise<void> {
    const res = await fetch("/api/models/local/pull", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, alias })
    });

    if (!res.ok || !res.body) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Errore HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line) as PullProgressEvent;
          if (parsed.error) {
            throw new Error(parsed.error);
          }
          onProgress(parsed);
        } catch (err) {
          if (err instanceof Error && err.message !== "Unexpected end of JSON input") {
            throw err;
          }
        }
      }
    }

    if (buffer.trim()) {
      const parsed = JSON.parse(buffer) as PullProgressEvent;
      if (parsed.error) throw new Error(parsed.error);
      onProgress(parsed);
    }
  }
};
