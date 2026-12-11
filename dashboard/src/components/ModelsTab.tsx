import { FormEvent, useEffect, useState } from "react";
import { CheckCircle2, Cloud, Cpu, Download, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api, ModelsResponse, PullProgressEvent } from "../api";

function formatBytes(bytes: number) {
  if (!bytes) return "-";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

export function ModelsTab() {
  const [data, setData] = useState<ModelsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Cloud form (Gemini)
  const [cloudAlias, setCloudAlias] = useState("gemini-flash");
  const [cloudModel, setCloudModel] = useState("gemini-2.5-flash");
  const [cloudApiKey, setCloudApiKey] = useState("");
  const [addingCloud, setAddingCloud] = useState(false);

  // Local pull (Ollama)
  const [pullName, setPullName] = useState("qwen2.5:3b");
  const [pullAlias, setPullAlias] = useState("");
  const [pulling, setPulling] = useState(false);
  const [pullStatus, setPullStatus] = useState<PullProgressEvent | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getModels();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore caricamento modelli");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleAddCloud(e: FormEvent) {
    e.preventDefault();
    setActionError(null);
    setAddingCloud(true);
    try {
      await api.addCloudModel(cloudAlias.trim(), cloudModel.trim(), cloudApiKey.trim());
      setCloudApiKey("");
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Errore aggiunta modello cloud");
    } finally {
      setAddingCloud(false);
    }
  }

  async function handleDeleteCloud(id: string, alias: string) {
    if (!confirm(`Rimuovere il modello cloud "${alias}" da LiteLLM?`)) return;
    setActionError(null);
    try {
      await api.deleteCloudModel(id);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Errore eliminazione modello cloud");
    }
  }

  async function handlePullLocal(e: FormEvent) {
    e.preventDefault();
    if (!pullName.trim()) return;
    setActionError(null);
    setPulling(true);
    setPullStatus({ status: "Avvio download su Ollama..." });

    try {
      await api.pullLocalModel(pullName.trim(), pullAlias.trim() || pullName.trim(), (ev) => {
        setPullStatus(ev);
      });
      setPullAlias("");
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Errore pull modello Ollama");
    } finally {
      setPulling(false);
    }
  }

  async function handleRegisterLocal(name: string) {
    setActionError(null);
    try {
      await api.registerLocalModel(name, name);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Errore registrazione su LiteLLM");
    }
  }

  async function handleDeleteLocal(name: string) {
    if (!confirm(`Eliminare "${name}" da Ollama (disco) e da LiteLLM?`)) return;
    setActionError(null);
    try {
      await api.deleteLocalModel(name);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Errore eliminazione modello locale");
    }
  }

  const pullPct =
    pullStatus?.total && pullStatus?.completed
      ? Math.min(100, Math.round((pullStatus.completed / pullStatus.total) * 100))
      : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white">Modelli (Cloud + Locali)</h2>
          <p className="text-xs text-slate-400">
            Gestisci modelli Gemini su Google Cloud e modelli locali Ollama ARM64.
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

      {(error || actionError) && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {error || actionError}
        </div>
      )}

      {/* Sezione 1: API Cloud (Gemini) */}
      <div className="rounded-2xl border border-slate-800 bg-[#0f131a] p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Cloud className="h-4 w-4 text-sky-400" />
          <h3 className="text-sm font-semibold text-white">API Cloud (Gemini / Google Cloud)</h3>
        </div>

        <form onSubmit={handleAddCloud} className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Alias per le app
            </label>
            <input
              type="text"
              required
              value={cloudAlias}
              onChange={(e) => setCloudAlias(e.target.value)}
              placeholder="gemini-flash"
              className="w-full rounded-lg border border-slate-700 bg-[#171c26] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Modello Gemini
            </label>
            <input
              type="text"
              required
              value={cloudModel}
              onChange={(e) => setCloudModel(e.target.value)}
              placeholder="gemini-2.5-flash"
              className="w-full rounded-lg border border-slate-700 bg-[#171c26] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Gemini API Key
            </label>
            <input
              type="password"
              required
              value={cloudApiKey}
              onChange={(e) => setCloudApiKey(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full rounded-lg border border-slate-700 bg-[#171c26] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={addingCloud}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3 py-2 text-xs font-medium text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              {addingCloud ? "Salvataggio..." : "Aggiungi Cloud"}
            </button>
          </div>
        </form>

        <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800 bg-[#171c26]">
          {!data || data.cloudModels.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">Nessun modello Gemini configurato.</p>
          ) : (
            data.cloudModels.map((m) => (
              <div
                key={m.id || m.alias}
                className="flex items-center justify-between px-4 py-3 text-xs"
              >
                <div>
                  <span className="font-semibold text-white">{m.alias}</span>
                  <span className="ml-2 font-mono text-slate-400">→ {m.targetModel}</span>
                </div>
                <button
                  onClick={() => handleDeleteCloud(m.id, m.alias)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-rose-400 hover:bg-rose-500/10"
                  title="Rimuovi da LiteLLM"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Rimuovi
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Sezione 2: Modelli Locali (Ollama) */}
      <div className="rounded-2xl border border-slate-800 bg-[#0f131a] p-5 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">Modelli Locali (Ollama ARM64)</h3>
          </div>
          {data && (
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                data.ollamaOnline
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-rose-500/15 text-rose-300"
              }`}
            >
              {data.ollamaOnline ? "Ollama online" : "Ollama non raggiungibile"}
            </span>
          )}
        </div>

        <form onSubmit={handlePullLocal} className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Modello da scaricare (es. qwen2.5:3b, llama3.2:3b)
            </label>
            <input
              type="text"
              required
              disabled={pulling}
              value={pullName}
              onChange={(e) => setPullName(e.target.value)}
              placeholder="qwen2.5:3b"
              className="w-full rounded-lg border border-slate-700 bg-[#171c26] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Alias LiteLLM (opzionale)
            </label>
            <input
              type="text"
              disabled={pulling}
              value={pullAlias}
              onChange={(e) => setPullAlias(e.target.value)}
              placeholder="uguale al nome"
              className="w-full rounded-lg border border-slate-700 bg-[#171c26] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={pulling}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-2 text-xs font-medium text-white"
            >
              <Download className="h-3.5 w-3.5" />
              {pulling ? "Download..." : "Scarica & Registra"}
            </button>
          </div>
        </form>

        {pullStatus && (
          <div className="rounded-xl border border-slate-800 bg-[#171c26] p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-200 font-medium">{pullStatus.status}</span>
              {pullPct !== null && <span className="text-emerald-400 font-mono">{pullPct}%</span>}
            </div>
            {pullPct !== null && (
              <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${pullPct}%` }}
                />
              </div>
            )}
          </div>
        )}

        <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800 bg-[#171c26]">
          {!data || data.localModels.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">Nessun modello locale presente su Ollama.</p>
          ) : (
            data.localModels.map((m) => (
              <div
                key={m.name}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-white">{m.name}</span>
                  <span className="text-slate-400">{formatBytes(m.sizeBytes)}</span>
                  {m.registeredInLiteLLM ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      Attivo su LiteLLM ({m.litellmAlias})
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-300">
                      Solo Ollama
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {!m.registeredInLiteLLM && (
                    <button
                      onClick={() => handleRegisterLocal(m.name)}
                      className="rounded-md bg-indigo-600/20 border border-indigo-500/30 px-2.5 py-1 text-indigo-300 hover:bg-indigo-600/30"
                    >
                      Registra in LiteLLM
                    </button>
                  )}
                  <button
                    onClick={() => handleDeleteLocal(m.name)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Elimina
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
