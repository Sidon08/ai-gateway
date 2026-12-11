import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import {
  clearSessionCookie,
  createSessionToken,
  getSessionFromRequest,
  requireAuth,
  setSessionCookie,
  verifyCredentials
} from "./auth.js";
import {
  addModel,
  deleteKey,
  deleteModel,
  generateKey,
  getModels,
  getSpendLogs,
  listKeys
} from "./litellm.js";
import {
  deleteLocalModel,
  listLocalModels,
  pullLocalModelStream
} from "./ollama.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, "../dist-client");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const OLLAMA_API_BASE = process.env.OLLAMA_URL || "http://ollama:11434";

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

function isLocalModelEntry(entry) {
  const rawModel = String(entry?.litellm_params?.model || entry?.model_info?.key || "").toLowerCase();
  const apiBase = String(entry?.litellm_params?.api_base || "").toLowerCase();
  return rawModel.startsWith("ollama") || apiBase.includes("ollama");
}

function isLocalLogEntry(log) {
  const provider = String(log?.custom_llm_provider || "").toLowerCase();
  const model = String(log?.model || "").toLowerCase();
  const apiBase = String(log?.api_base || "").toLowerCase();
  return provider.startsWith("ollama") || model.startsWith("ollama") || apiBase.includes("ollama");
}

function stripOllamaPrefix(modelString) {
  return String(modelString || "").replace(/^ollama(_chat)?\//i, "");
}

function getCurrentMonthBounds() {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: tomorrow.toISOString().slice(0, 10)
  };
}

// --- Public Health & Auth ---
app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/auth/me", (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({ authenticated: false });
  }
  return res.json({ authenticated: true, user: session.sub });
});

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body || {};
  if (!verifyCredentials(username, password)) {
    return res.status(401).json({ error: "Credenziali non valide" });
  }

  const token = createSessionToken(String(username));
  setSessionCookie(req, res, token);
  return res.json({ authenticated: true, user: String(username) });
});

app.post("/api/auth/logout", (req, res) => {
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});

// --- Usage / Consumi Mensili ---
app.get("/api/usage", requireAuth, async (_req, res) => {
  try {
    const monthlyBudgetUsd = Number(process.env.MONTHLY_BUDGET_USD || 10);
    const { startDate, endDate } = getCurrentMonthBounds();

    const [keys, logs] = await Promise.all([
      listKeys().catch(() => []),
      getSpendLogs(startDate, endDate).catch(() => [])
    ]);

    const keyAliasByToken = new Map();
    const appSummaryMap = new Map();

    for (const k of keys) {
      const appName = k.key_alias || k.key_name || "Senza nome";
      if (k.token) {
        keyAliasByToken.set(k.token, appName);
      }
      appSummaryMap.set(appName, {
        appName,
        keyPreview: k.key_name || "",
        spendUsd: Number(k.spend || 0),
        maxBudgetUsd: k.max_budget ?? null,
        cloudRequests: 0,
        localRequests: 0,
        totalTokens: 0
      });
    }

    let logsTotalSpend = 0;
    let cloudRequests = 0;
    let localRequests = 0;

    for (const log of logs) {
      const spend = Number(log.spend || 0);
      const isLocal = isLocalLogEntry(log);
      logsTotalSpend += spend;

      if (isLocal) {
        localRequests += 1;
      } else {
        cloudRequests += 1;
      }

      const tokenRef = log.api_key || log.metadata?.user_api_key || "";
      const appName = keyAliasByToken.get(tokenRef) || (tokenRef ? "Altra chiave / Master" : "Master Key");

      if (!appSummaryMap.has(appName)) {
        appSummaryMap.set(appName, {
          appName,
          keyPreview: "",
          spendUsd: 0,
          maxBudgetUsd: null,
          cloudRequests: 0,
          localRequests: 0,
          totalTokens: 0
        });
      }

      const entry = appSummaryMap.get(appName);
      if (!keyAliasByToken.has(tokenRef)) {
        entry.spendUsd += spend;
      }
      if (isLocal) {
        entry.localRequests += 1;
      } else {
        entry.cloudRequests += 1;
      }
      entry.totalTokens += Number(log.total_tokens || 0);
    }

    const keysTotalSpend = keys.reduce((sum, k) => sum + Number(k.spend || 0), 0);
    const totalSpendUsd = Math.max(logsTotalSpend, keysTotalSpend);

    const recentLogs = [...logs]
      .sort((a, b) => new Date(b.startTime || 0).getTime() - new Date(a.startTime || 0).getTime())
      .slice(0, 30)
      .map((log) => {
        const tokenRef = log.api_key || log.metadata?.user_api_key || "";
        return {
          id: log.request_id,
          timestamp: log.startTime || log.endTime,
          appName: keyAliasByToken.get(tokenRef) || "Master / Altra",
          model: log.model_group || stripOllamaPrefix(log.model),
          providerType: isLocalLogEntry(log) ? "local" : "cloud",
          totalTokens: Number(log.total_tokens || 0),
          promptTokens: Number(log.prompt_tokens || 0),
          completionTokens: Number(log.completion_tokens || 0),
          spendUsd: Number(log.spend || 0)
        };
      });

    return res.json({
      monthStart: startDate,
      monthlyBudgetUsd,
      totalSpendUsd,
      cloudRequests,
      localRequests,
      totalRequests: cloudRequests + localRequests,
      perApp: Array.from(appSummaryMap.values()).sort((a, b) => b.spendUsd - a.spendUsd),
      recentLogs
    });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Errore nel recupero dei consumi" });
  }
});

// --- Models (Cloud Gemini + Local Ollama) ---
app.get("/api/models", requireAuth, async (_req, res) => {
  try {
    const [litellmModels, ollamaResult] = await Promise.all([
      getModels(),
      listLocalModels()
        .then((models) => ({ online: true, models }))
        .catch(() => ({ online: false, models: [] }))
    ]);

    const cloudModels = [];
    const localLiteLLMMap = new Map();

    for (const entry of litellmModels) {
      const id = entry.model_info?.id || "";
      const alias = entry.model_name;
      const targetModel = entry.litellm_params?.model || entry.model_info?.key || "";

      if (isLocalModelEntry(entry)) {
        const cleanName = stripOllamaPrefix(targetModel);
        localLiteLLMMap.set(cleanName, {
          litellmId: id,
          alias,
          targetModel,
          apiBase: entry.litellm_params?.api_base || OLLAMA_API_BASE
        });
      } else {
        cloudModels.push({
          id,
          alias,
          targetModel
        });
      }
    }

    const localModels = ollamaResult.models.map((m) => {
      const reg = localLiteLLMMap.get(m.name);
      if (reg) localLiteLLMMap.delete(m.name);
      return {
        name: m.name,
        sizeBytes: Number(m.size || 0),
        modifiedAt: m.modified_at || null,
        registeredInLiteLLM: Boolean(reg),
        litellmId: reg?.litellmId || null,
        litellmAlias: reg?.alias || m.name
      };
    });

    // Eventuali modelli Ollama registrati su LiteLLM ma non presenti su disco
    for (const [name, reg] of localLiteLLMMap.entries()) {
      localModels.push({
        name,
        sizeBytes: 0,
        modifiedAt: null,
        missingOnDisk: true,
        registeredInLiteLLM: true,
        litellmId: reg.litellmId,
        litellmAlias: reg.alias
      });
    }

    return res.json({
      ollamaOnline: ollamaResult.online,
      cloudModels,
      localModels
    });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Errore nel caricamento modelli" });
  }
});

app.post("/api/models/cloud", requireAuth, async (req, res) => {
  try {
    const alias = String(req.body?.alias || "").trim();
    const rawModel = String(req.body?.model || "").trim();
    const apiKey = String(req.body?.apiKey || "").trim();

    if (!alias || !rawModel || !apiKey) {
      return res.status(400).json({ error: "Compila alias, modello Gemini e API key" });
    }

    const normalizedModel = rawModel.includes("/") ? rawModel : `gemini/${rawModel}`;

    const created = await addModel({
      model_name: alias,
      litellm_params: {
        model: normalizedModel,
        api_key: apiKey
      }
    });

    return res.status(201).json({ ok: true, model: created });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Errore aggiunta modello Gemini" });
  }
});

app.delete("/api/models/:id", requireAuth, async (req, res) => {
  try {
    const id = req.params.id;
    if (!id) {
      return res.status(400).json({ error: "ID modello mancante" });
    }
    await deleteModel(id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Errore rimozione modello" });
  }
});

async function ensureLocalModelRegistered(name, alias) {
  const existing = await getModels().catch(() => []);
  const alreadyExists = existing.some(
    (m) => isLocalModelEntry(m) && stripOllamaPrefix(m.litellm_params?.model) === name
  );
  if (alreadyExists) {
    return { alreadyRegistered: true };
  }

  const created = await addModel({
    model_name: alias || name,
    litellm_params: {
      model: `ollama_chat/${name}`,
      api_base: OLLAMA_API_BASE
    }
  });
  return { alreadyRegistered: false, model: created };
}

app.post("/api/models/local/register", requireAuth, async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    const alias = String(req.body?.alias || name).trim();
    if (!name) {
      return res.status(400).json({ error: "Nome modello mancante" });
    }
    const result = await ensureLocalModelRegistered(name, alias);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Errore registrazione modello su LiteLLM" });
  }
});

app.post("/api/models/local/pull", requireAuth, async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const alias = String(req.body?.alias || name).trim();

  if (!name) {
    return res.status(400).json({ error: "Inserisci il nome del modello Ollama (es. qwen2.5:3b)" });
  }

  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("X-Accel-Buffering", "no");

  try {
    const upstream = await pullLocalModelStream(name);
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let pullSucceeded = false;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      res.write(chunk);

      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed.status === "success") {
            pullSucceeded = true;
          }
          if (parsed.error) {
            pullSucceeded = false;
          }
        } catch {
          // Ignora righe parziali non JSON
        }
      }
    }

    if (buffer.trim()) {
      try {
        const parsed = JSON.parse(buffer);
        if (parsed.status === "success") pullSucceeded = true;
      } catch {
        // Ignora
      }
    }

    if (pullSucceeded) {
      try {
        await ensureLocalModelRegistered(name, alias);
        res.write(JSON.stringify({ status: "registered", message: "Registrato su LiteLLM" }) + "\n");
      } catch (regErr) {
        res.write(
          JSON.stringify({
            status: "register_warning",
            error: `Modello scaricato, ma registrazione LiteLLM fallita: ${regErr.message}`
          }) + "\n"
        );
      }
    }

    return res.end();
  } catch (err) {
    if (!res.headersSent) {
      return res.status(502).json({ error: err.message || "Errore durante il pull Ollama" });
    }
    res.write(JSON.stringify({ error: err.message || "Errore streaming Ollama" }) + "\n");
    return res.end();
  }
});

app.delete("/api/models/local/:name", requireAuth, async (req, res) => {
  try {
    const name = decodeURIComponent(req.params.name || "");
    if (!name) {
      return res.status(400).json({ error: "Nome modello mancante" });
    }

    const litellmModels = await getModels().catch(() => []);
    const matching = litellmModels.filter(
      (m) => isLocalModelEntry(m) && stripOllamaPrefix(m.litellm_params?.model) === name
    );

    // Rimuove prima da Ollama (se esiste su disco) e poi da LiteLLM DB
    await deleteLocalModel(name).catch((err) => {
      if (!String(err.message || "").includes("404")) {
        throw err;
      }
    });

    for (const m of matching) {
      if (m.model_info?.id) {
        await deleteModel(m.model_info.id).catch(() => {});
      }
    }

    return res.json({ ok: true });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Errore eliminazione modello locale" });
  }
});

// --- Virtual Keys (Chiavi App) ---
app.get("/api/keys", requireAuth, async (_req, res) => {
  try {
    const keys = await listKeys();
    const formatted = keys.map((k) => ({
      token: k.token,
      keyPreview: k.key_name || "sk-...",
      alias: k.key_alias || "Senza nome",
      spendUsd: Number(k.spend || 0),
      maxBudgetUsd: k.max_budget ?? null,
      budgetDuration: k.budget_duration || null,
      budgetResetAt: k.budget_reset_at || null,
      models: Array.isArray(k.models) ? k.models : [],
      rpmLimit: k.rpm_limit ?? null,
      createdAt: k.created_at || null
    }));

    return res.json({ keys: formatted });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Errore nel caricamento delle chiavi" });
  }
});

app.post("/api/keys", requireAuth, async (req, res) => {
  try {
    const alias = String(req.body?.alias || "").trim();
    const maxBudgetRaw = req.body?.maxBudgetUsd;
    const budgetDuration = String(req.body?.budgetDuration || "30d").trim();
    const models = Array.isArray(req.body?.models) ? req.body.models : [];
    const rpmLimitRaw = req.body?.rpmLimit;

    if (!alias) {
      return res.status(400).json({ error: "Inserisci il nome dell'app (es. pc-builder)" });
    }

    const payload = {
      key_alias: alias
    };

    if (maxBudgetRaw !== "" && maxBudgetRaw !== null && maxBudgetRaw !== undefined) {
      const budget = Number(maxBudgetRaw);
      if (Number.isNaN(budget) || budget < 0) {
        return res.status(400).json({ error: "Budget non valido" });
      }
      payload.max_budget = budget;
      if (budgetDuration && budgetDuration !== "never") {
        payload.budget_duration = budgetDuration;
      }
    }

    if (models.length > 0) {
      payload.models = models;
    }

    if (rpmLimitRaw !== "" && rpmLimitRaw !== null && rpmLimitRaw !== undefined) {
      const rpm = Number(rpmLimitRaw);
      if (!Number.isInteger(rpm) || rpm <= 0) {
        return res.status(400).json({ error: "Rate limit RPM deve essere un intero positivo" });
      }
      payload.rpm_limit = rpm;
    }

    const created = await generateKey(payload);
    return res.status(201).json({
      ok: true,
      key: created.key,
      token: created.token,
      alias: created.key_alias || alias
    });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Errore creazione Virtual Key" });
  }
});

app.delete("/api/keys/:token", requireAuth, async (req, res) => {
  try {
    const token = req.params.token;
    if (!token) {
      return res.status(400).json({ error: "Token chiave mancante" });
    }
    await deleteKey(token);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(502).json({ error: err.message || "Errore revoca Virtual Key" });
  }
});

// --- Static SPA serving ---
app.use(express.static(distDir));
app.get("*", (req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "Endpoint non trovato" });
  }
  return res.sendFile(path.join(distDir, "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`ai-dashboard listening on http://0.0.0.0:${PORT}`);
});
