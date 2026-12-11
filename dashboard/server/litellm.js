const DEFAULT_TIMEOUT_MS = 15000;

function getLiteLLMConfig() {
  const baseUrl = (process.env.LITELLM_URL || "http://litellm:4000").replace(/\/+$/, "");
  const masterKey = process.env.LITELLM_MASTER_KEY || "";
  return { baseUrl, masterKey };
}

async function litellmFetch(path, options = {}) {
  const { baseUrl, masterKey } = getLiteLLMConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || DEFAULT_TIMEOUT_MS);

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: options.method || "GET",
      headers: {
        Authorization: `Bearer ${masterKey}`,
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal
    });

    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    if (!response.ok) {
      const msg =
        (data && (data.error?.message || data.detail || data.message)) ||
        `LiteLLM HTTP ${response.status}`;
      const err = new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
      err.status = response.status;
      throw err;
    }

    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function getModels() {
  const res = await litellmFetch("/model/info");
  return Array.isArray(res?.data) ? res.data : [];
}

export async function addModel(payload) {
  return litellmFetch("/model/new", {
    method: "POST",
    body: payload
  });
}

export async function deleteModel(modelId) {
  return litellmFetch("/model/delete", {
    method: "POST",
    body: { id: modelId }
  });
}

export async function listKeys() {
  const res = await litellmFetch("/key/list?return_full_object=true");
  if (Array.isArray(res?.keys)) return res.keys;
  if (Array.isArray(res)) return res;
  return [];
}

export async function generateKey(payload) {
  return litellmFetch("/key/generate", {
    method: "POST",
    body: payload
  });
}

export async function deleteKey(token) {
  return litellmFetch("/key/delete", {
    method: "POST",
    body: { keys: [token] }
  });
}

export async function getSpendLogs(startDate, endDate) {
  const params = new URLSearchParams({ summarize: "false" });
  if (startDate) params.set("start_date", startDate);
  if (endDate) params.set("end_date", endDate);

  const res = await litellmFetch(`/spend/logs?${params.toString()}`);
  return Array.isArray(res) ? res : [];
}
