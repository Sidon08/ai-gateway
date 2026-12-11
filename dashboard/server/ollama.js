function getOllamaUrl() {
  return (process.env.OLLAMA_URL || "http://ollama:11434").replace(/\/+$/, "");
}

export async function listLocalModels() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(`${getOllamaUrl()}/api/tags`, {
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`Ollama HTTP ${response.status}`);
    }
    const data = await response.json();
    return Array.isArray(data?.models) ? data.models : [];
  } finally {
    clearTimeout(timer);
  }
}

export async function pullLocalModelStream(name) {
  const response = await fetch(`${getOllamaUrl()}/api/pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, stream: true })
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => "");
    throw new Error(errText || `Ollama pull HTTP ${response.status}`);
  }

  return response;
}

export async function deleteLocalModel(name) {
  const response = await fetch(`${getOllamaUrl()}/api/delete`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name })
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(errText || `Ollama delete HTTP ${response.status}`);
  }

  return { ok: true };
}
