import { useEffect, useState } from "react";
import { BarChart3, Boxes, Cpu, KeyRound, LogOut } from "lucide-react";
import { api } from "./api";
import { LoginView } from "./components/LoginView";
import { UsageTab } from "./components/UsageTab";
import { ModelsTab } from "./components/ModelsTab";
import { KeysTab } from "./components/KeysTab";

type TabId = "usage" | "models" | "keys";

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("usage");

  useEffect(() => {
    api
      .me()
      .then((res) => setUser(res.authenticated ? res.user || "admin" : null))
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  async function handleLogout() {
    await api.logout().catch(() => {});
    setUser(null);
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#090b10] text-sm text-slate-400">
        Caricamento...
      </div>
    );
  }

  if (!user) {
    return <LoginView onLoggedIn={(u) => setUser(u)} />;
  }

  const navItems: { id: TabId; label: string; icon: typeof BarChart3 }[] = [
    { id: "usage", label: "Consumi Mensili", icon: BarChart3 },
    { id: "models", label: "Modelli", icon: Boxes },
    { id: "keys", label: "Chiavi App", icon: KeyRound }
  ];

  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#090b10]/90 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Cpu className="h-4 w-4" />
            </div>
            <span className="font-semibold text-sm sm:text-base tracking-tight text-white">
              AI Gateway
            </span>
          </div>

          <nav className="flex items-center gap-1 rounded-xl bg-[#0f131a] border border-slate-800 p-1">
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </nav>

          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0f131a] px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            title={`Esci (${user})`}
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Esci</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-6">
        {activeTab === "usage" && <UsageTab />}
        {activeTab === "models" && <ModelsTab />}
        {activeTab === "keys" && <KeysTab />}
      </main>
    </div>
  );
}
