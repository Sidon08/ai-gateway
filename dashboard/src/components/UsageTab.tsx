import { useEffect, useState } from "react";
import { Activity, Cloud, Cpu, DollarSign, RefreshCw } from "lucide-react";
import { api, UsageData } from "../api";

function formatUsd(val: number) {
  return `$${val.toFixed(4)}`;
}

function formatDate(iso?: string) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function UsageTab() {
  const [data, setData] = useState<UsageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getUsage();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore caricamento consumi");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#0f131a] p-8 text-center text-sm text-slate-400">
        Caricamento consumi mensili...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300 flex items-center justify-between">
        <span>{error}</span>
        <button
          onClick={load}
          className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-white hover:bg-slate-700"
        >
          Riprova
        </button>
      </div>
    );
  }

  if (!data) return null;

  const pct = data.monthlyBudgetUsd > 0
    ? Math.min(100, (data.totalSpendUsd / data.monthlyBudgetUsd) * 100)
    : 0;
  const barColor =
    pct >= 90 ? "bg-rose-500" : pct >= 70 ? "bg-amber-500" : "bg-indigo-500";

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white">Consumi Mensili</h2>
          <p className="text-xs text-slate-400">Periodo dal {data.monthStart}</p>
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

      {/* Budget + KPI */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-[#0f131a] p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-300">
              <DollarSign className="h-4 w-4 text-indigo-400" />
              Budget Mensile Google Cloud
            </div>
            <span className="text-xs font-medium text-slate-400">
              {pct.toFixed(1)}% utilizzato
            </span>
          </div>

          <div className="flex items-baseline gap-2 mb-3">
            <span className="text-3xl font-bold text-white">
              ${data.totalSpendUsd.toFixed(2)}
            </span>
            <span className="text-sm text-slate-400">
              / ${data.monthlyBudgetUsd.toFixed(2)} USD
            </span>
          </div>

          <div className="h-3 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${barColor}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-slate-400">
            Spesa calcolata sui log LiteLLM del mese corrente (i modelli locali Ollama hanno costo $0.00).
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0f131a] p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-300 mb-4">
            <Activity className="h-4 w-4 text-emerald-400" />
            Richieste del Mese
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#171c26] border border-slate-800 p-3">
              <div className="flex items-center gap-1.5 text-xs text-sky-400 mb-1">
                <Cloud className="h-3.5 w-3.5" />
                Cloud (Gemini)
              </div>
              <div className="text-2xl font-bold text-white">{data.cloudRequests}</div>
            </div>
            <div className="rounded-xl bg-[#171c26] border border-slate-800 p-3">
              <div className="flex items-center gap-1.5 text-xs text-emerald-400 mb-1">
                <Cpu className="h-3.5 w-3.5" />
                Locali (Ollama)
              </div>
              <div className="text-2xl font-bold text-white">{data.localRequests}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Spesa per App */}
      <div className="rounded-2xl border border-slate-800 bg-[#0f131a] p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Consumi per Chiave / App</h3>
        {data.perApp.length === 0 ? (
          <p className="text-xs text-slate-500">Nessuna chiave o utilizzo registrato questo mese.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.perApp.map((app) => (
              <div
                key={app.appName}
                className="rounded-xl border border-slate-800 bg-[#171c26] p-4 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-sm text-white truncate">{app.appName}</span>
                  {app.keyPreview && (
                    <span className="text-[11px] font-mono text-slate-400">{app.keyPreview}</span>
                  )}
                </div>
                <div className="text-lg font-semibold text-indigo-300">
                  ${app.spendUsd.toFixed(4)}
                  {app.maxBudgetUsd !== null && (
                    <span className="text-xs font-normal text-slate-400">
                      {" "}
                      / ${app.maxBudgetUsd.toFixed(2)}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between text-xs text-slate-400 pt-1 border-t border-slate-800/80">
                  <span>Cloud: {app.cloudRequests}</span>
                  <span>Local: {app.localRequests}</span>
                  <span>{app.totalTokens.toLocaleString("it-IT")} tok</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Log recenti */}
      <div className="rounded-2xl border border-slate-800 bg-[#0f131a] p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Ultimi Log di Utilizzo</h3>
        {data.recentLogs.length === 0 ? (
          <p className="text-xs text-slate-500">Nessuna chiamata registrata nel mese corrente.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="pb-2.5 pr-4 font-medium">Data</th>
                  <th className="pb-2.5 pr-4 font-medium">App</th>
                  <th className="pb-2.5 pr-4 font-medium">Modello</th>
                  <th className="pb-2.5 pr-4 font-medium">Tipo</th>
                  <th className="pb-2.5 pr-4 font-medium text-right">Token</th>
                  <th className="pb-2.5 font-medium text-right">Costo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {data.recentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-4 whitespace-nowrap text-slate-400">
                      {formatDate(log.timestamp)}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-white">{log.appName}</td>
                    <td className="py-2.5 pr-4 font-mono text-indigo-300">{log.model}</td>
                    <td className="py-2.5 pr-4">
                      {log.providerType === "local" ? (
                        <span className="inline-flex items-center rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          Locale
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                          Cloud
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-right tabular-nums">
                      {log.totalTokens.toLocaleString("it-IT")}
                    </td>
                    <td className="py-2.5 text-right tabular-nums font-mono">
                      {formatUsd(log.spendUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
