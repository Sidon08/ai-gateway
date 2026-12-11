# AI Gateway (`sidons.xyz`)

Hub AI centralizzato per il server self-hosted **Oracle Cloud Ampere ARM64** (`sidons.xyz`), pronto per il deploy via **GitHub + Portainer GitOps**.

## Architettura

- **`ai-dashboard`** (Node 22 + Express + React/Tailwind, porta interna `3000`): Mini-Dashboard web su `https://ai.sidons.xyz`, protetta da login con cookie `HttpOnly` firmato HMAC-SHA256. Collegata solo a `proxy-net` e `ai-internal`.
- **`litellm`** (`ghcr.io/berriai/litellm:main-stable`, porta interna `4000`): Proxy OpenAI-compatibile condiviso per tutte le future app del server (`http://litellm:4000/v1`). Collegato **solo** a `ai-net` e `ai-internal` (mai esposto su Internet).
- **`litellm-db`** (`postgres:16-alpine`): Database dedicato con `healthcheck` isolato su `ai-internal`.
- **`ollama`** (`ollama/ollama:latest`): Motore per modelli locali isolato su `ai-internal`, con limiti (`2.5` vCPU, `10G` RAM) e `OLLAMA_KEEP_ALIVE=2m`.

---

## 1. Preliminari via SSH (rete `ai-net` e spazio disco)

Collegati alla VM:

```bash
ssh -i /Users/sidon08/Creation/Cloud/key/bigprivate.key ubuntu@152.67.70.217
```

Verifica lo spazio disco disponibile e crea la rete condivisa `ai-net` (richiesta come `external: true`):

```bash
df -h
docker system df
docker network inspect ai-net >/dev/null 2>&1 || docker network create ai-net
docker network ls | grep -E "proxy-net|ai-net"
```

---

## 2. Deploy via GitHub + Portainer GitOps

1. **Push su GitHub:** carica questa cartella `ai-gateway` in un repository GitHub sul branch `main`.
2. **Genera i segreti** (dal tuo PC o dalla VM):

   ```bash
   echo "DASHBOARD_USER=admin"
   echo "DASHBOARD_PASSWORD=$(openssl rand -hex 16)"
   echo "SESSION_SECRET=$(openssl rand -hex 32)"
   echo "MONTHLY_BUDGET_USD=10"
   echo "LITELLM_MASTER_KEY=sk-$(openssl rand -hex 32)"
   echo "LITELLM_SALT_KEY=sk-$(openssl rand -hex 32)"
   echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
   ```

   > **Attenzione:** non modificare mai `LITELLM_SALT_KEY` dopo aver aggiunto i primi modelli, perché LiteLLM la usa per cifrare le API key su PostgreSQL.

3. **Crea lo stack su Portainer (`https://portainer.sidons.xyz`):**
   - Vai su **Stacks -> + Add stack**.
   - **Name:** `ai-gateway`
   - **Build method:** `Repository`
   - **Repository URL:** URL del repository GitHub (attiva **Authentication** con Personal Access Token se privato).
   - **Reference:** `refs/heads/main`
   - **Compose path:** `docker-compose.yml`
   - Attiva **GitOps updates -> Webhook** e copia l'URL del webhook.
   - Nella sezione **Environment variables**, inserisci tutte le variabili presenti in `.env.example`.
   - Clicca **Deploy the stack**.
4. **Collega il Webhook su GitHub:** in **Settings -> Webhooks -> Add webhook**, incolla l'URL di Portainer, imposta `Content type: application/json` e seleziona **Just the push event**.

---

## 3. Configurazione DNS e Caddy (`/opt/core/Caddyfile`)

1. Su **GoDaddy DNS** (`sidons.xyz`), verifica/crea il record **A**: `ai` -> `152.67.70.217` (TTL `600`).
2. Via SSH sulla VM, assicurati che `/opt/core/Caddyfile` punti a `ai-dashboard:3000` (e **non** a `litellm:4000`):

```bash
cat << 'EOF' >> /opt/core/Caddyfile

ai.sidons.xyz {
	reverse_proxy ai-dashboard:3000
}
EOF

docker exec -w /etc/caddy caddy caddy fmt --overwrite
docker exec -w /etc/caddy caddy caddy reload
docker logs caddy --tail 20
```

---

## 4. Guida rapida post-deploy (Gemini + Ollama + Test `curl`)

1. **Accedi alla Mini-Dashboard:** apri `https://ai.sidons.xyz` ed effettua il login con `DASHBOARD_USER` e `DASHBOARD_PASSWORD`.
2. **Aggiungi il primo modello Gemini (Google Cloud / AI Studio):**
   - Vai nella scheda **Modelli** -> sezione **API Cloud (Gemini)**.
   - Inserisci **Alias modello** (es. `gemini-flash`), **Modello Gemini** (es. `gemini-2.5-flash`) e la tua **Gemini API Key**, poi clicca **Aggiungi Modello Cloud**.
3. **Scarica `qwen2.5:3b` direttamente dalla dashboard:**
   - Nella stessa scheda **Modelli** -> sezione **Modelli Locali (Ollama)**, scrivi `qwen2.5:3b` e clicca **Scarica & Registra**.
   - La dashboard mostra l'avanzamento in tempo reale e registra automaticamente `ollama_chat/qwen2.5:3b` su LiteLLM.
4. **Genera una Virtual Key per le app:**
   - Vai nella scheda **Chiavi App**, crea una chiave (es. `test-locale`) con budget mensile `10` e copia il token `sk-...`.
5. **Testa entrambi i modelli da `ai-net`:**
   Poiché `litellm` non è esposto su Internet ma solo su `ai-net`, esegui i test dalla VM dentro la rete `ai-net` (o da qualsiasi app collegata ad `ai-net`):

   ```bash
   # Test Cloud (Gemini)
   docker run --rm --network ai-net curlimages/curl:latest \
     -sS http://litellm:4000/v1/chat/completions \
     -H "Authorization: Bearer sk-LA_TUA_VIRTUAL_KEY" \
     -H "Content-Type: application/json" \
     -d '{
       "model": "gemini-flash",
       "messages": [{"role": "user", "content": "Ciao! Rispondi con una frase breve."}]
     }'

   # Test Locale (Ollama ARM64)
   docker run --rm --network ai-net curlimages/curl:latest \
     -sS http://litellm:4000/v1/chat/completions \
     -H "Authorization: Bearer sk-LA_TUA_VIRTUAL_KEY" \
     -H "Content-Type: application/json" \
     -d '{
       "model": "qwen2.5:3b",
       "messages": [{"role": "user", "content": "Ciao! Rispondi con una frase breve in italiano."}]
     }'
   ```

Per collegare una futura app (es. PC Builder o Open WebUI), aggiungi semplicemente la rete esterna `ai-net` nel suo `docker-compose.yml` e imposta:

```env
OPENAI_BASE_URL=http://litellm:4000/v1
OPENAI_API_KEY=sk-LA_TUA_VIRTUAL_KEY
```
