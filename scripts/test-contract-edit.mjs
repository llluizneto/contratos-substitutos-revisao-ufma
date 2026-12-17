import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const require = createRequire(import.meta.url);
const handler = require("../api/contracts.js");
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = "test-anon-key";
process.env.SACOPS_ALLOWED_USER_IDS = "tester";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only";
const original = { id: 8, powerapps_id: null, matricula_siape: 9000035, nome_servidor: "Professora Teste", data_ingresso_cargo: "2026-03-31", sit_doze_meses: "PENDENTE DE SIT", observacao: "Observação anterior" };
const sibling = { ...original, id: 9, powerapps_id: "019442ff-9c63-7000-8000-000000000009", nome_servidor: "Outro cadastro antigo" };
const db = new Map([[8, structuredClone(original)], [9, structuredClone(sibling)]]);
const calls = [];
globalThis.fetch = async (url, options = {}) => {
  calls.push({ url, options });
  if (url.includes("/auth/v1/user")) return json(200, { id: "tester" });
  const parsed = new URL(url);
  const id = Number((parsed.searchParams.get("id") || "").slice(3));
  if (!options.method || options.method === "GET") return json(200, db.has(id) ? [db.get(id)] : []);
  const payload = JSON.parse(options.body);
  if (options.method === "PATCH") {
    assert.equal(parsed.searchParams.get("id"), `eq.${id}`);
    assert.equal(parsed.searchParams.has("matricula_siape"), false, "Never update a historical group by SIAPE");
    assert.equal("powerapps_id" in payload, false, "Keep the original UUID, even if null or version 7");
    assert.equal("id" in payload, false);
    assert.equal("criado_por" in payload, false);
    if (!db.has(id)) return json(200, []);
    if ([...db.values()].some((row) => row.id !== id && row.matricula_siape === payload.matricula_siape) && payload.matricula_siape !== db.get(id).matricula_siape) return json(409, { code: "23505" });
    const saved = { ...db.get(id), ...payload }; db.set(id, saved); return json(200, [saved]);
  }
  assert.equal(options.method, "POST");
  assert.equal(parsed.searchParams.has("on_conflict"), false, "Creating must never upsert an old row");
  if ([...db.values()].some((row) => row.matricula_siape === payload.matricula_siape)) return json(409, { code: "23505" });
  const saved = { id: 10, ...payload }; db.set(10, saved); return json(201, [saved]);
};
const form = (extra = {}) => ({ ID: "8", __PowerAppsId__: "", "MATRÍCULA SIAPE": "9000035", NOME_SERVIDOR: "Professora Teste", DATA_INGRESSO_CARGO: "31/03/2026", SIT_12_MESES: "RENOVADO", "OBSERVAÇÃO": "Observação atualizada", ...extra });
const req = (body, method = "PATCH", headers = {}) => ({ method, body, headers: { host: "localhost:4173", origin: "http://localhost:4173", cookie: "contratos_access=test", ...headers } });
let result = await invoke(req(form()));
assert.equal(result.status, 200);
assert.equal(result.body.row.ID, "8");
assert.equal(db.size, 2);
assert.equal(db.get(8).sit_doze_meses, "RENOVADO");
assert.equal(db.get(8).powerapps_id, null);
assert.deepEqual(db.get(9), sibling, "Its sibling with the same SIAPE must remain entirely unchanged");
result = await invoke(req(form({ ID: "9", __PowerAppsId__: sibling.powerapps_id, NOME_SERVIDOR: sibling.nome_servidor }), "POST"));
assert.equal(result.status, 200, "Existing open forms keep working when their original UUID matches");
assert.equal(db.get(9).powerapps_id, sibling.powerapps_id);
const before = structuredClone([...db.values()]);
assert.equal((await invoke(req(form({ ID: "9", __PowerAppsId__: "123e4567-e89b-42d3-a456-426614174000" })))).status, 409);
assert.equal((await invoke(req(form({ ID: "8" }), "POST"))).status, 409, "Old clients cannot accidentally reuse an invented numeric ID");
assert.equal((await invoke(req(form({ ID: "999" })))).status, 404);
assert.equal((await invoke(req(form({ ID: "8&matricula_siape=eq.9000035" })))).status, 400);
assert.equal((await invoke(req(form({ ID: "" })))).status, 400);
assert.equal((await invoke(req(form(), "PATCH", { cookie: "" }))).status, 401);
assert.equal((await invoke(req(form(), "PATCH", { origin: "https://foreign.example" }))).status, 403);
assert.equal((await invoke(req(form({ ID: "" }), "POST"))).status, 409, "A new duplicate SIAPE must still be rejected");
assert.deepEqual([...db.values()], before);
result = await invoke(req(form({ ID: "", "MATRÍCULA SIAPE": "7777777", __PowerAppsId__: sibling.powerapps_id }), "POST"));
assert.equal(result.status, 200);
assert.equal(result.body.row.ID, "10");
assert.notEqual(db.get(10).powerapps_id, sibling.powerapps_id);
assert.equal(db.size, 3);
assert.deepEqual(db.get(9), before.find((row) => row.id === 9));

// The editor must preserve persisted IDs and must not invent IDs for new rows.
const source = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
function extract(name) { const start = source.indexOf(`function ${name}(`); const end = source.indexOf("\nfunction ", start + 1); return source.slice(start, end); }
const normalize = new Function("columns", "crypto", "normalizeFinalStatus", `${extract("normalizeRow")};return normalizeRow;`)(["ID", "__PowerAppsId__"], { randomUUID: () => "new-local-uuid" }, (x) => x);
assert.equal(normalize({ ID: "8", __PowerAppsId__: "" }).__PowerAppsId__, "");
assert.equal(normalize({ ID: "" }).__PowerAppsId__, "new-local-uuid");
console.log("OK: edição exata por ID, cadastro legado sem UUID, UUID v7, SIAPE repetido preservado, novos cadastros separados e validação de origem/identificador");
function json(status, body) { return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) }; }
function invoke(request) { return new Promise((resolve) => handler(request, { statusCode: 200, setHeader() {}, end(body) { resolve({ status: this.statusCode, body: JSON.parse(body) }); } })); }
