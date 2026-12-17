const ACCESS_COOKIE = "contratos_access";
const REFRESH_COOKIE = "contratos_refresh";

function cookie(req, name) {
  const item = (req.headers.cookie || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!item) return "";
  try {
    return decodeURIComponent(item.slice(name.length + 1));
  } catch {
    return "";
  }
}

function setSession(res, session) {
  const secure = process.env.VERCEL && process.env.VERCEL_ENV !== "development" ? "; Secure" : "";
  const options = `Path=/; HttpOnly; SameSite=Lax${secure}`;
  res.setHeader("Set-Cookie", [
    `${ACCESS_COOKIE}=${encodeURIComponent(session.access_token)}; ${options}; Max-Age=${Math.max(1, session.expires_in || 3600)}`,
    `${REFRESH_COOKIE}=${encodeURIComponent(session.refresh_token)}; ${options}; Max-Age=2592000`,
  ]);
}

function clearSession(res) {
  const secure = process.env.VERCEL && process.env.VERCEL_ENV !== "development" ? "; Secure" : "";
  res.setHeader("Set-Cookie", [ACCESS_COOKIE, REFRESH_COOKIE].map((name) =>
    `${name}=; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=0`,
  ));
}

function authConfig() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Autenticação do Supabase não configurada.");
  return { url, key };
}

async function authRequest(path, options = {}) {
  const { url, key } = authConfig();
  const response = await fetch(`${url}/auth/v1${path}`, {
    ...options,
    headers: { apikey: key, "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const payload = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, payload };
}

function isTeamMember(user) {
  if (!user?.id) return false;
  const allowedIds = (process.env.SACOPS_ALLOWED_USER_IDS || "").split(",").map((id) => id.trim());
  return allowedIds.includes(user.id);
}

async function authenticatedUser(req, res) {
  const access = cookie(req, ACCESS_COOKIE);
  if (access) {
    const result = await authRequest("/user", { headers: { Authorization: `Bearer ${access}` } });
    if (result.ok) {
      if (isTeamMember(result.payload)) return result.payload;
      clearSession(res);
      return null;
    }
    if (result.status >= 500 || result.status === 429) throw new Error("Autenticação indisponível.");
  }
  const refresh = cookie(req, REFRESH_COOKIE);
  if (!refresh) return null;
  const renewed = await authRequest("/token?grant_type=refresh_token", {
    method: "POST",
    body: JSON.stringify({ refresh_token: refresh }),
  });
  if (renewed.status >= 500 || renewed.status === 429) throw new Error("Autenticação indisponível.");
  if (!renewed.ok || !hasTokens(renewed.payload) || !isTeamMember(renewed.payload.user)) {
    clearSession(res);
    return null;
  }
  setSession(res, renewed.payload);
  return renewed.payload.user;
}

function hasTokens(session) {
  return typeof session?.access_token === "string" && session.access_token.length > 0 &&
    typeof session?.refresh_token === "string" && session.refresh_token.length > 0;
}

function sameOrigin(req) {
  const { origin, host } = req.headers;
  if (!origin || !host) return false;
  const secure = process.env.VERCEL && process.env.VERCEL_ENV !== "development";
  return origin === `${secure ? "https" : "http"}://${host}`;
}

module.exports = { authRequest, authenticatedUser, clearSession, hasTokens, isTeamMember, sameOrigin, setSession };
