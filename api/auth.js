const { authRequest, authenticatedUser, clearSession, hasTokens, isTeamMember, sameOrigin, setSession } = require("./_auth");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      const user = await authenticatedUser(req, res);
      return user ? send(res, 200, { user: { email: user.email } }) : send(res, 401, { error: "Entre para acessar os contratos." });
    }
    if (req.method !== "POST" && req.method !== "DELETE") {
      res.setHeader("Allow", "GET, POST, DELETE");
      return send(res, 405, { error: "Método não permitido." });
    }
    if (!sameOrigin(req)) return send(res, 403, { error: "Origem não autorizada." });
    if (req.method === "DELETE") {
      clearSession(res);
      return send(res, 200, { ok: true });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return send(res, 400, { error: "Dados enviados em formato inválido." });
    }
    if (body.action === "accept-invite") return await acceptInvite(res, body);

    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) return send(res, 400, { error: "Informe e-mail e senha." });

    const result = await authRequest("/token?grant_type=password", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (result.status === 429) return send(res, 429, { error: "Muitas tentativas. Aguarde antes de tentar novamente." });
    if (result.status >= 500) return send(res, 503, { error: "Autenticação temporariamente indisponível." });
    if (!result.ok || !hasTokens(result.payload) || !isTeamMember(result.payload.user)) {
      return send(res, 401, { error: "Acesso não autorizado. Verifique as credenciais ou consulte a equipe responsável." });
    }
    setSession(res, result.payload);
    return send(res, 200, { user: { email: result.payload.user.email } });
  } catch (error) {
    if (error instanceof SyntaxError) return send(res, 400, { error: "Dados enviados em formato inválido." });
    return send(res, 503, { error: "Autenticação temporariamente indisponível." });
  }
};

async function acceptInvite(res, body) {
  if (!hasTokens(body) || typeof body.password !== "string" || body.password.length < 8) {
    return send(res, 400, { error: "Link inválido ou senha com menos de 8 caracteres." });
  }
  const headers = { Authorization: `Bearer ${body.access_token}` };
  const user = await authRequest("/user", { headers });
  if (!user.ok || !isTeamMember(user.payload)) {
    return send(res, 403, { error: "Link inválido ou acesso não autorizado. Consulte a equipe responsável." });
  }
  const result = await authRequest("/user", {
    method: "PUT",
    headers,
    body: JSON.stringify({ password: body.password }),
  });
  if (!result.ok || result.payload.id !== user.payload.id) {
    return send(res, 400, { error: "Link expirado ou senha não aceita. Solicite um novo link de acesso." });
  }
  setSession(res, { access_token: body.access_token, refresh_token: body.refresh_token });
  return send(res, 200, { user: { email: result.payload.email } });
}

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.end(JSON.stringify(payload));
}
