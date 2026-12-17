import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const rules = require("../src/import-contracts.js");
const handler = require("../api/contracts.js");

const professor = (siape, extra = {}) => ({
  "MATRÍCULA SIAPE": siape, NOME_SERVIDOR: "Professor de Teste", CARGO: "Professor substituto",
  DATA_INGRESSO_CARGO: "11/11/2026", JORNADA_TRABALHO: "40h", NOME_UORG: "Unidade de Teste",
  "E-MAIL UNIDADE": "unidade@example.org", "E-MAIL PESSOAL": "pessoa@example.org",
  "GERADOR VAGA": "Docente de Teste", FUNDAMENTO_CONTRATACAO: "Vacância do cargo", EXCLUSAO_DW: "S/Exclusão", ...extra,
});
const entry = (siape, extra = {}, line = 2) => ({ line, row: professor(siape, extra) });

assert.equal(rules.normalizeSiape("0012345"), "12345");
for (const value of ["", "123abc", "1.234", "1e6", "-12", "0", "123456789012"]) assert.equal(rules.normalizeSiape(value), "");
assert.equal(rules.normalizeDate("29/02/2024"), "29/02/2024");
assert.equal(rules.normalizeDate("29/02/2025"), "");
assert.equal(rules.normalizeDate("31/04/2026"), "");
assert.equal(rules.normalizeDate("2026-11-11"), "11/11/2026");
assert.equal(rules.normalizeDate(new Date(2026, 10, 11)), "11/11/2026");
assert.equal(rules.normalizeImportRow(professor("123")).errors.length, 0);
assert.equal(rules.normalizeImportRow(professor("123", { "E-MAIL PESSOAL": "errado" })).errors.length, 1);
assert.equal(rules.normalizeImportRow(professor("123", { CARGO: "PROFESSOR MAGISTERIO SUPERIOR-" })).row.CARGO, "PROFESSOR MAGISTERIO SUPERIOR-");
assert.ok(rules.normalizeImportRow(professor("123", { CARGO: "Visitante" })).errors.length >= 1);
assert.equal(rules.normalizeImportRow(professor("123", { JORNADA_TRABALHO: "20 horas semanais" })).row.JORNADA_TRABALHO, "20 h sem");
assert.equal(rules.normalizeImportRow(professor("123", { FUNDAMENTO_CONTRATACAO: "vacancia do cargo" })).row.FUNDAMENTO_CONTRATACAO, "Vacância do cargo");
const headers = rules.fields.map(([, label]) => label);
assert.equal(Object.keys(rules.mapHeaders(headers)).length, rules.fields.length);
assert.equal(Object.keys(rules.mapHeaders(rules.fields.map(([name]) => name))).length, rules.fields.length);
assert.throws(() => rules.mapHeaders(headers.slice(1)), /SIAPE/);
assert.throws(() => rules.mapHeaders([...headers, "Matrícula SIAPE"]), /mais de uma/);
const plan = rules.prepareEntries([entry("000123", { NOME_SERVIDOR: "" }), entry("456"), entry("00456"), entry(""), { ...entry("789"), formula: true }], [123]);
assert.deepEqual(plan.map((item) => item.status), ["existing", "new", "duplicate", "invalid", "invalid"]);
const recoverInvalid = rules.prepareEntries([entry("777", { DATA_INGRESSO_CARGO: "31/02/2026" }), entry("777")]);
assert.deepEqual(recoverInvalid.map((item) => item.status), ["invalid", "new"]);
const contract = rules.newContract(professor("123", { DATA_INGRESSO_CARGO: "31/08/2026" }), "test@example.org", new Date("2026-11-11T12:00:00Z"));
assert.equal(contract["6_MESES_2"], "28/02/2027");
assert.equal(contract.VENCIMENTO_2, "31/08/2028");
assert.equal(contract.NOTIFICAR_PRAZO, "NÃO");
assert.equal(rules.normalizeImportRow(professor("26272-0290343")).row["MATRÍCULA SIAPE"], "290343");
const visitorInput = professor("123", { "SITUAÇÃO_FUNCIONAL": "CDT-53", NACIONALIDADE_VISITANTE: "ESTRANGEIRO" });
const visitor = rules.normalizeImportRow(visitorInput);
assert.equal(visitor.errors.length, 0);
assert.equal(rules.newContract(visitor.row, "test", new Date("2026-11-11T12:00:00Z")).VENCIMENTO_2, "11/11/2030");
assert.equal(rules.normalizeImportRow(professor("123", { "SITUAÇÃO_FUNCIONAL": "CDT-53" })).errors.length, 1);
assert.equal(rules.normalizeImportRow(professor("123", { "E-MAIL UNIDADE": "", "E-MAIL PESSOAL": "" })).errors.length, 0);
assert.deepEqual(rules.prepareEntries([entry("123", { EXCLUSAO_DW: "Término de Contrato" }), entry("456", { EXCLUSAO_DW: "Outro encerramento" }), entry("789", { EXCLUSAO_DW: "" })], [123]).map(({ status }) => status), ["ended_existing", "ended", "invalid"]);

// Exercise worksheet mapping, serial dates, blank lines and formula detection.
const sheet = { "!ref": "A1:J5", D2: { t: "n", v: 46337 }, A5: { t: "n", f: "1+1", v: 2 } };
const grid = [headers, [123, "Teste", "Professor substituto", 46337, "40", "Unidade", "", "", "Docente", ""], [], [456, "Teste", "Professor substituto", "2026-11-11", "20", "Unidade", "", "", "Docente", ""], [2, "Teste", "Professor substituto", "11/11/2026", "20", "Unidade", "", "", "Docente", ""]];
const XLSX = { utils: { decode_range: () => ({ e: { r: 4, c: 9 } }), sheet_to_json: () => grid, encode_cell: ({ r, c }) => `${String.fromCharCode(65 + c)}${r + 1}` }, SSF: { parse_date_code: () => ({ d: 11, m: 11, y: 2026 }) } };
const parsed = rules.readWorksheet(XLSX, { Sheets: { Test: sheet }, SheetNames: ["Test"] });
assert.deepEqual(parsed.map(({ line }) => line), [2, 4, 5]);
assert.equal(parsed[0].row.DATA_INGRESSO_CARGO, "11/11/2026");
assert.equal(parsed[2].formula, true);

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = "test-anon-key";
process.env.SACOPS_ALLOWED_USER_IDS = "test-user";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
const db = new Map([[123, { id: 1, powerapps_id: "123e4567-e89b-42d3-a456-426614174000", matricula_siape: 123, nome_servidor: "Nome original", processo: "Processo preservado", observacao: "Observação preservada", data_ingresso_cargo: "2024-01-01" }]]);
const original = structuredClone(db.get(123));
const historicalDuplicate = { ...original, id: 2, powerapps_id: "123e4567-e89b-42d3-a456-426614174001", nome_servidor: "Outra pessoa no legado" };
const historicalSnapshot = structuredClone(historicalDuplicate);
const calls = [];
let missingIndex = false, upstreamFailure = false, race = false;
globalThis.fetch = async (url, options = {}) => {
  calls.push({ url, options });
  if (url.includes("/auth/v1/user")) return json(200, { id: "test-user", email: "equipe@example.org" });
  const parsedUrl = new URL(url);
  if (!options.method || options.method === "GET") {
    if (parsedUrl.searchParams.has("id")) return json(200, [db.get(123)]);
    const numbers = (parsedUrl.searchParams.get("matricula_siape") || "").slice(4, -1).split(",").map(Number);
    return json(200, [...db.values(), historicalDuplicate].filter((row) => numbers.includes(row.matricula_siape)));
  }
  if (upstreamFailure) return json(500, { code: "internal", message: "Database unavailable" });
  if (missingIndex) return json(404, { code: "PGRST202", message: "import RPC missing" });
  if (parsedUrl.pathname.endsWith("/professores_contratos")) {
    const data = JSON.parse(options.body);
    if (options.method === "PATCH") {
      const saved = { ...db.get(123), ...data }; db.set(123, saved); return json(200, [saved]);
    }
    return json(409, { code: "23505", message: "duplicate SIAPE" });
  }
  assert.equal(parsedUrl.pathname, "/rest/v1/rpc/import_new_contracts");
  if (race) { db.set(888, { id: 999, matricula_siape: 888, nome_servidor: "Inserido em paralelo", data_ingresso_cargo: "2026-11-11" }); race = false; }
  const inserted = [];
  for (const row of JSON.parse(options.body).p_rows) {
    if (db.has(row.matricula_siape)) continue;
    const saved = { id: db.size + 1, ...row };
    db.set(row.matricula_siape, saved); inserted.push(saved);
  }
  return json(201, inserted);
};
const request = (action, entries, extra = {}) => ({ method: "POST", query: { import: action }, headers: { host: "localhost:4173", origin: "http://localhost:4173", cookie: "contratos_access=test" }, body: { entries }, ...extra });
const batch = [entry("00123", { NOME_SERVIDOR: "NÃO ALTERAR" }, 2), entry("456", { PROCESSO: "Não aceitar", SIT_6_MESES: "RENOVADO", __PowerAppsId__: original.powerapps_id }, 3), entry("00456", {}, 4), entry("789", { DATA_INGRESSO_CARGO: "31/02/2026" }, 5), entry("", {}, 6)];
let response = await invoke(request("preview", batch));
assert.equal(response.status, 200);
assert.deepEqual(response.payload.counts, { existing: 1, new: 1, duplicate: 1, invalid: 2 });
assert.equal(db.size, 1, "Preview must not write anything");
response = await invoke(request("commit", batch));
assert.equal(response.status, 200);
assert.deepEqual(response.payload.counts, { existing: 1, imported: 1, duplicate: 1, invalid: 2 });
assert.deepEqual(db.get(123), original, "Every existing column must stay intact");
assert.equal(db.get(456).processo, null, "Hidden payload fields must not be imported");
assert.equal(db.get(456).sit_seis_meses, "PENDENTE DE SIT");
assert.notEqual(db.get(456).powerapps_id, original.powerapps_id);
assert.equal(db.get(456).criado_por, "equipe@example.org");
assert.equal(response.payload.rows.length, 1);
response = await invoke(request("commit", batch));
assert.equal(response.payload.rows.length, 0, "Re-upload must be idempotent");
assert.equal(db.size, 2);
race = true;
response = await invoke(request("commit", [entry("888")]));
assert.equal(response.payload.counts.existing, 1);
assert.equal(db.get(888).nome_servidor, "Inserido em paralelo");
missingIndex = true;
response = await invoke(request("commit", [entry("999")]));
assert.equal(response.status, 503);
assert.equal(db.has(999), false, "Missing migration must fail closed");
missingIndex = false;
upstreamFailure = true;
response = await invoke(request("commit", [entry("999")]));
assert.equal(response.status, 500);
assert.equal(response.payload.error, "Não foi possível concluir a operação com os contratos.");
assert.equal(db.has(999), false);
upstreamFailure = false;
const beforeDenied = calls.length;
assert.equal((await invoke(request("commit", [entry("999")], { headers: {} }))).status, 401);
assert.equal(calls.length, beforeDenied);
assert.equal((await invoke(request("commit", [entry("999")], { headers: { host: "localhost:4173", origin: "https://foreign.example", cookie: "contratos_access=test" } }))).status, 403);
for (const entries of [[], Array.from({ length: 501 }, () => entry("999")), [null], [{ row: [] }]]) assert.equal((await invoke(request("commit", entries))).status, 400);
const manual = await invoke({ ...request("", []), body: professor("123") });
assert.equal(manual.status, 409, "Manual duplicate must display a useful conflict message");
assert.match(manual.payload.error, /edição individual/);
assert.deepEqual(db.get(123), original);
response = await invoke(request("commit", [entry("123", { EXCLUSAO_DW: "Término de Contrato" }), entry("777", { EXCLUSAO_DW: "Término de Contrato" }), entry("778", { EXCLUSAO_DW: "" })]));
assert.deepEqual(response.payload.counts, { ended_existing: 1, ended: 1, invalid: 1 });
assert.equal(db.has(777), false);
assert.deepEqual(db.get(123), original, "Ended existing rows must never be updated or deleted");
assert.deepEqual(historicalDuplicate, historicalSnapshot, "Import must preserve both different people sharing a historical SIAPE");
response = await invoke({ ...request("", []), method: "PATCH", body: professor("123", { ID: "1", __PowerAppsId__: original.powerapps_id, "OBSERVAÇÃO": "Edição individual" }) });
assert.equal(response.status, 200, "An existing duplicated SIAPE must remain individually editable");
assert.equal(db.get(123).observacao, "Edição individual");
assert.deepEqual(historicalDuplicate, historicalSnapshot, "Editing one legacy record must not modify its sibling");
assert.equal(calls.some(({ options }) => options.method === "DELETE"), false);
assert.equal(calls.filter(({ options }) => options.method === "PATCH").length, 1, "Only the explicit individual edit may update a row");
console.log("OK: cabeçalhos, datas, SIAPE, fórmulas, conferência, importação, reenvio, concorrência simulada, preservação integral, autenticação e falha sem migração");

function json(status, body) { return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) }; }
function invoke(req) { return new Promise((resolve) => handler(req, { setHeader() {}, statusCode: 200, end(body) { resolve({ status: this.statusCode, payload: JSON.parse(body) }); } })); }
