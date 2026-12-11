import { FormEvent, useEffect, useState } from "react";
import { Check, Copy, KeyRound, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api, ModelsResponse, VirtualKeyItem } from "../api";

type ModelScope = "all" | "local" | "cloud" | "custom";

export function KeysTab() {
  const [keys, setKeys] = useState<VirtualKeyItem[]>([]);
  const [modelsData, setModelsData] = useState<ModelsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form
  const [alias, setAlias] = useState("");
  const [maxBudget, setMaxBudget] = useState("10");
  const [budgetDuration, setBudgetDuration] = useState("30d");
  const [rpmLimit, setRpmLimit] = useState("");
  const [scope, setScope] = useState<ModelScope>("all");
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  // Nuova chiave appena creata
  const [createdSecret, setCreatedSecret] = useState<{ alias: string; key: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedEnv, setCopiedEnv] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [keysRes, modelsRes] = await Promise.all([api.getKeys(), api.getModels()]);
      setKeys(keysRes.keys);
      setModelsData(modelsRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore caricamento chiavi");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const cloudAliases = modelsData?.cloudModels.map((m) => m.alias) || [];
  const localAliases =
    modelsData?.localModels.filter((m) => m.registeredInLiteLLM).map((m) => m.litellmAlias) || [];
  const allAliases = Array.from(new Set([...cloudAliases, ...localAliases]));

  function toggleCustomModel(name: string) {
    setSelectedModels((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);

    let allowedModels: string[] = [];
    if (scope === "local") allowedModels = localAliases;
    if (scope === "cloud") allowedModels = cloudAliases;
    if (scope === "custom") allowedModels = selectedModels;

    if ((scope === "local" || scope === "cloud" || scope === "custom") && allowedModels.length === 0) {
      setError("Nessun modello disponibile per la selezione scelta.");
      setCreating(false);
      return;
    }

    try {
      const created = await api.createKey({
        alias: alias.trim(),
        maxBudgetUsd: maxBudget ? Number(maxBudget) : null,
        budgetDuration,
        models: allowedModels,
        rpmLimit: rpmLimit ? Number(rpmLimit) : null
      });
      setCreatedSecret({ alias: created.alias, key: created.key });
      setCopiedKey(false);
      setCopiedEnv(false);
      setAlias("");
      setRpmLimit("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore creazione Virtual Key");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(token: string, keyAlias: string) {
    if (!confirm(`Revocare definitivamente la chiave "${keyAlias}"?`)) return;
    setError(null);
    try {
      await api.deleteKey(token);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore revoca chiave");
    }
  }

  async function copyText(text: string, type: "key" | "env") {
    await navigator.clipboard.writeText(text);
    if (type === "key") {
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } else {
      setCopiedEnv(true);
      setTimeout(() => setCopiedEnv(false), 2000);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white">Chiavi App (Virtual Keys)</h2>
          <p className="text-xs text-slate-400">
            Genera chiavi isolate per ogni applicazione su ai-net con budget mensile e modelli consentiti.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#171c26] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Aggiorna
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Banner chiave appena creata */}
      {createdSecret && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-emerald-300">
              Chiave creata per "{createdSecret.alias}" — copiala ora (non sarà più visibile)
            </span>
            <button
              onClick={() => setCreatedSecret(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Chiudi
            </button>
          </div>

          <div className="flex items-center gap-2 rounded-lg bg-[#090b10] border border-slate-800 px-3 py-2">
            <code className="flex-1 text-xs text-emerald-300 font-mono break-all">
              {createdSecret.key}
            </code>
            <button
              onClick={() => copyText(createdSecret.key, "key")}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-xs font-medium text-white"
            >
              {copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey ? "Copiata" : "Copia chiave"}
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>Snippet .env pronto per le app collegate alla rete ai-net:</span>
              <button
                onClick={() =>
                  copyText(
                    `OPENAI_BASE_URL=http://litellm:4000/v1\nOPENAI_API_KEY=${createdSecret.key}`,
                    "env"
                  )
                }
                className="text-indigo-300 hover:text-indigo-200 underline"
              >
                {copiedEnv ? "Snippet copiato!" : "Copia snippet .env"}
              </button>
            </div>
            <pre className="rounded-lg bg-[#090b10] border border-slate-800 p-3 text-[11px] text-slate-300 font-mono overflow-x-auto">
{`OPENAI_BASE_URL=http://litellm:4000/v1
OPENAI_API_KEY=${createdSecret.key}`}
            </pre>
          </div>
        </div>
      )}

      {/* Form creazione chiave */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-slate-800 bg-[#0f131a] p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <KeyRound className="h-4 w-4 text-indigo-400" />
          Nuova Virtual Key
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Nome App
            </label>
            <input
              type="text"
              required
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="es. pc-builder"
              className="w-full rounded-lg border border-slate-700 bg-[#171c26] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Budget Massimo (USD)
            </label>
            <input
              type="number"
              step="0.5"
              min="0"
              value={maxBudget}
              onChange={(e) => setMaxBudget(e.target.value)}
              placeholder="10"
              className="w-full rounded-lg border border-slate-700 bg-[#171c26] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Reset Budget
            </label>
            <select
              value={budgetDuration}
              onChange={(e) => setBudgetDuration(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#171c26] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            >
              <option value="30d">Mensile (30d)</option>
              <option value="7d">Settimanale (7d)</option>
              <option value="never">Nessun reset</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Rate Limit RPM (opzionale)
            </label>
            <input
              type="number"
              min="1"
              value={rpmLimit}
              onChange={(e) => setRpmLimit(e.target.value)}
              placeholder="es. 30"
              className="w-full rounded-lg border border-slate-700 bg-[#171c26] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-[11px] font-medium text-slate-400">
            Modelli Consentiti
          </label>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["all", "Tutti i modelli"],
                ["local", "Solo Locali (Ollama)"],
                ["cloud", "Solo Cloud (Gemini)"],
                ["custom", "Selezione manuale"]
              ] as [ModelScope, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setScope(val)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
                  scope === val
                    ? "border-indigo-500 bg-indigo-500/20 text-indigo-200"
                    : "border-slate-700 bg-[#171c26] text-slate-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {scope === "custom" && (
            <div className="flex flex-wrap gap-2 pt-2">
              {allAliases.length === 0 ? (
                <span className="text-xs text-slate-500">Nessun modello registrato.</span>
              ) : (
                allAliases.map((name) => {
                  const checked = selectedModels.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleCustomModel(name)}
                      className={`rounded-md px-2.5 py-1 text-xs font-mono border ${
                        checked
                          ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                          : "border-slate-700 bg-[#171c26] text-slate-400"
                      }`}
                    >
                      {name}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2 text-xs font-medium text-white"
        >
          <Plus className="h-3.5 w-3.5" />
          {creating ? "Generazione..." : "Genera Virtual Key"}
        </button>
      </form>

      {/* Lista chiavi */}
      <div className="rounded-2xl border border-slate-800 bg-[#0f131a] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Chiavi Attive</h3>
        {keys.length === 0 ? (
          <p className="text-xs text-slate-500">Nessuna Virtual Key presente.</p>
        ) : (
          <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800 bg-[#171c26]">
            {keys.map((k) => {
              const pct =
                k.maxBudgetUsd && k.maxBudgetUsd > 0
                  ? Math.min(100, (k.spendUsd / k.maxBudgetUsd) * 100)
                  : 0;

              return (
                <div
                  key={k.token}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-white">{k.alias}</span>
                      <span className="font-mono text-[11px] text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                        {k.keyPreview}
                      </span>
                      {k.rpmLimit && (
                        <span className="text-[11px] text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded">
                          {k.rpmLimit} RPM
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400">
                        Modelli: {k.models.length > 0 ? k.models.join(", ") : "Tutti"}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-300">
                      <span>
                        Speso: <strong>${k.spendUsd.toFixed(4)}</strong>
                        {k.maxBudgetUsd !== null && ` / $${k.maxBudgetUsd.toFixed(2)}`}
                        {k.budgetDuration ? ` (${k.budgetDuration})` : ""}
                      </span>
                      {k.maxBudgetUsd !== null && (
                        <div className="w-32 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-indigo-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => handleRevoke(k.token, k.alias)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 self-start sm:self-center"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Revoca
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
