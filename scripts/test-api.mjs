import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const auth = require("../api/auth.js");
const contracts = require("../api/contracts.js");
const panel = require("../api/public-panel.js");

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SACOPS_ALLOWED_USER_IDS = "user-1";
process.env.SUPABASE_ANON_KEY = "anon-test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-test";

const calls = [];
let userId = "user-1";
globalThis.fetch = async (url, options = {}) => {
  calls.push({ url, options });
  if (url.includes("/auth/v1/token?grant_type=password")) return json(200, { access_token: "access", refresh_token: "refresh", expires_in: 3600, user: { id: userId, email: "equipe@example.org" } });
  if (url.includes("grant_type=refresh_token")) return json(200, { access_token: "renewed", refresh_token: "rotated", user: { id: userId } });
  if (url.includes("/auth/v1/user")) return json(200, { id: userId, email: "equipe@example.org" });
  if (url.includes("/rest/v1/professores_contratos?select=cargo")) return json(200, [{ cargo: "PROFESSOR", situacao_funcional: "CDT-52", prazos: "6 MESES", notificar_prazo: true, notificar_extincao: false }]);
  if (url.endsWith("/rest/v1/professores_contratos") && options.method === "POST") return json(200, [{ id: 1, nome_servidor: "Pessoa Teste", data_ingresso_cargo: "2026-01-01", fundamento_contratacao: "Vacância do cargo", docente_efetivo_relacionado: "Docente Teste", afastamento_inicio: null, afastamento_fim: null }]);
  if (url.includes("/rest/v1/professores_contratos?powerapps_id=eq.")) return json(200, [{ id: 1, powerapps_id: "123e4567-e89b-42d3-a456-426614174000" }]);
  if (url.includes("/rest/v1/professores_contratos?id=eq.")) return json(200, [{ id: 2, powerapps_id: null }]);
  return json(200, []);
};

const denied = await invoke(contracts, { method: "GET", headers: {} });
assert.equal(denied.statusCode, 401);
assert.equal(calls.length, 0);

const loggedIn = await invoke(auth, { method: "POST", headers: { host: "localhost:4173", origin: "http://localhost:4173" }, body: { email: "equipe@example.org", password: "senha-teste" } });
assert.equal(loggedIn.statusCode, 200);
assert.equal(loggedIn.headers["Set-Cookie"].length, 2);

const originHeaders = { host: "localhost:4173", origin: "http://localhost:4173" };
const loginRequest = { method: "POST", headers: originHeaders, body: { email: "teste@example.org", password: "senha-teste" } };
const inviteRequest = { method: "POST", headers: originHeaders, body: { action: "accept-invite", access_token: "invite-access", refresh_token: "invite-refresh", password: "senha-segura" } };
const privateRequest = { method: "GET", headers: { cookie: "contratos_access=access" } };

assert.equal(denied.headers["Cache-Control"], "no-store");
assert.equal((await invoke(auth, { ...loginRequest, headers: { host: "localhost:4173" } })).statusCode, 403);
assert.equal((await invoke(auth, { ...loginRequest, body: "{" })).statusCode, 400);
assert.equal((await invoke(auth, { ...loginRequest, body: null })).statusCode, 400);
assert.equal((await invoke(contracts, { method: "GET", headers: { cookie: "contratos_access=%" } })).statusCode, 401);

userId = "outside-team";
const outsideLogin = await invoke(auth, loginRequest);
assert.equal(outsideLogin.statusCode, 401);
assert.equal(outsideLogin.headers["Set-Cookie"], undefined);
assert.equal((await invoke(auth, inviteRequest)).statusCode, 403);
assert.equal(calls.at(-1).options.method, undefined);
const outsideRequest = await invoke(contracts, privateRequest);
assert.equal(outsideRequest.statusCode, 401);
assert.equal(new URL(calls.at(-1).url).pathname, "/auth/v1/user");
assert(outsideRequest.headers["Set-Cookie"].every((cookie) => cookie.includes("Max-Age=0")));
const refreshRequest = { method: "GET", headers: { cookie: "contratos_refresh=refresh" } };
assert.equal((await invoke(contracts, refreshRequest)).statusCode, 401);
userId = "user-1";
const allowedIds = process.env.SACOPS_ALLOWED_USER_IDS;
delete process.env.SACOPS_ALLOWED_USER_IDS;
assert.equal((await invoke(contracts, privateRequest)).statusCode, 401);
process.env.SACOPS_ALLOWED_USER_IDS = allowedIds;
const refreshed = await invoke(contracts, refreshRequest);
assert.equal(refreshed.statusCode, 200);
assert.match(refreshed.headers["Set-Cookie"][0], /^contratos_access=renewed;/);

const invited = await invoke(auth, { method: "POST", headers: { host: "localhost:4173", origin: "http://localhost:4173" }, body: { action: "accept-invite", access_token: "invite-access", refresh_token: "invite-refresh", password: "senha-segura" } });
assert.equal(invited.statusCode, 200);
assert.equal(calls.at(-1).options.method, "PUT");

const saved = await invoke(contracts, {
  method: "POST",
  headers: { host: "localhost:4173", origin: "http://localhost:4173", cookie: "contratos_access=access" },
  body: { NOME_SERVIDOR: "Pessoa Teste", DATA_INGRESSO_CARGO: "01/01/2026", FUNDAMENTO_CONTRATACAO: "Vacância do cargo", DOCENTE_EFETIVO_RELACIONADO: "Docente Teste", AFASTAMENTO_INICIO: "", AFASTAMENTO_FIM: "", "Criado por": "origem enviada pelo cliente" },
});
assert.equal(saved.statusCode, 200);
const payload = JSON.parse(calls.at(-1).options.body);
assert.equal(payload.afastamento_inicio, null);
assert.equal(payload.afastamento_fim, null);
assert.equal(payload.criado_por, "equipe@example.org");

const deleteRequest = (id, origin = "http://localhost:4173") => ({
  method: "DELETE",
  query: { id },
  headers: { host: "localhost:4173", origin, cookie: "contratos_access=access" },
});
const invalidDelete = await invoke(contracts, deleteRequest("1&nome_servidor=eq.Teste"));
assert.equal(invalidDelete.statusCode, 400);
const foreignDelete = await invoke(contracts, deleteRequest("123e4567-e89b-42d3-a456-426614174000", "https://other.example"));
assert.equal(foreignDelete.statusCode, 403);
const deletedByUuid = await invoke(contracts, deleteRequest("123e4567-e89b-42d3-a456-426614174000"));
assert.equal(deletedByUuid.statusCode, 200);
assert.equal(calls.at(-1).options.method, "DELETE");
assert.equal(calls.at(-1).options.headers.Prefer, "return=representation");
const deletedById = await invoke(contracts, deleteRequest("2"));
assert.equal(deletedById.statusCode, 200);
assert.match(calls.at(-1).url, /\?id=eq\.2&select=/);

const publicPanel = await invoke(panel, { method: "GET", headers: {} });
assert.equal(publicPanel.statusCode, 200);
assert.deepEqual(JSON.parse(publicPanel.body).byPrazo, { "6 MESES": 1 });
assert.equal(publicPanel.body.includes("Pessoa Teste"), false);
console.log("OK: acesso privado, login, convite, exclusão por registro, datas opcionais e painel agregado");

function json(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
}

function invoke(handler, req) {
  return new Promise((resolve) => {
    const response = {
      statusCode: 200,
      headers: {},
      setHeader(key, value) { this.headers[key] = value; },
      end(body) { this.body = body; resolve(this); },
    };
    handler(req, response);
  });
}
