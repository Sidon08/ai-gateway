import crypto from "node:crypto";

const COOKIE_NAME = "ai_gw_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Fallback efimero solo per sviluppo locale senza .env; in produzione impostare SESSION_SECRET.
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString("hex");

function getSecret() {
  return process.env.SESSION_SECRET || EPHEMERAL_SECRET;
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest();
}

export function verifyCredentials(username, password) {
  const expectedUser = process.env.DASHBOARD_USER || "admin";
  const expectedPass = process.env.DASHBOARD_PASSWORD || "";

  if (!expectedPass || !username || !password) {
    return false;
  }

  const userOk = crypto.timingSafeEqual(sha256(username), sha256(expectedUser));
  const passOk = crypto.timingSafeEqual(sha256(password), sha256(expectedPass));
  return userOk && passOk;
}

function signPayload(payloadB64) {
  return crypto
    .createHmac("sha256", getSecret())
    .update(payloadB64)
    .digest("hex");
}

export function createSessionToken(username) {
  const payload = JSON.stringify({
    sub: username,
    exp: Date.now() + SESSION_TTL_MS
  });
  const payloadB64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) {
    return null;
  }

  const [payloadB64, sig] = token.split(".");
  if (!payloadB64 || !sig) {
    return null;
  }

  const expectedSig = signPayload(payloadB64);
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!parsed.sub || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setSessionCookie(req, res, token) {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    maxAge: SESSION_TTL_MS,
    path: "/"
  });
}

export function clearSessionCookie(req, res) {
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/"
  });
}

export function getSessionFromRequest(req) {
  const token = req.cookies?.[COOKIE_NAME];
  return verifySessionToken(token);
}

export function requireAuth(req, res, next) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({ error: "Autenticazione richiesta" });
  }
  req.user = session.sub;
  return next();
}
