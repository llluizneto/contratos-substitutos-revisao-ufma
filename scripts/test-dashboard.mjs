import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { aggregate, normalize, render } = require("../src/dashboard.js");
const panel = require("../api/public-panel.js");
const contracts = require("../api/contracts.js");
const now = new Date("2026-11-11T15:00:00Z");
const record = (siape, extra = {}) => ({ matricula_siape: siape, cargo: "PROFESSOR MAGISTERIO SUPERIOR-", situacao_funcional: "CDT-52", data_ingresso_cargo: "2026-01-01", sit_seis_meses: "RENOVADO", sit_doze_meses: "PENDENTE DE SIT", sit_dezoito_meses: "PENDENTE DE SIT", sit_vinte_quatro_meses: "VIGENTE", nome_uorg: "Unidade A", jornada_trabalho: "40h sem", fundamento_contratacao: "Vacância do cargo", ...extra });
const rows = [
  record(123), record("00123", { nome_uorg: "Unidade B", data_ingresso_cargo: "2026-11-01", sit_seis_meses: "PENDENTE DE SIT" }),
  record(456, { sit_seis_meses: "PENDENTE DE SIT" }),
  record(789, { data_ingresso_cargo: "2020-01-01" }),
  record(777, { sit_doze_meses: "RESCISÃO" }),
  record(888, { sit_vinte_quatro_meses: "EXTINTO" }),
  record(999, { situacao_funcional: "CDT-53", nacionalidade_visitante: "ESTRANGEIRO" }),
  record(null, { data_ingresso_cargo: null, nome_uorg: null }),
];
const data = aggregate(rows, now);
assert.equal(data.total, 8);
assert.equal(data.uniqueSiapes, 6);
assert.equal(data.duplicateRecords, 1);
assert.equal(data.withoutSiape, 1);
assert.equal(data.active, 4);
assert.equal(data.ended, 2);
assert.equal(data.expired, 1);
assert.equal(data.attention, 2);
assert.equal(data.newContracts, 1);
assert.equal(data.visitors, 1);
assert.equal(normalize(rows[6], now).end.toISOString().slice(0, 10), "2030-01-01");
assert.equal(data.calendarOutside, 4);
assert.equal(data.calendar.length, 12);
for (const category of ["prazoItems", "situations", "types", "functional", "reasons", "workloads", "units", "windows"]) assert.equal(data[category].reduce((sum, r) => sum + r.count, 0), data.total, `${category} must reconcile with total`);
assert.equal(aggregate([], now).uniqueSiapes, 0);
assert.doesNotMatch(render(aggregate([], now)), /NaN|Infinity/);
const serialized = JSON.stringify(data);
assert.equal(serialized.includes('"matricula_siape"'), false);
assert.equal(serialized.includes('"siapes"'), false);
const escaped = render(aggregate([record(123, { nome_uorg: '<img src=x onerror="alert(1)">' })], now), { publicMode: true });
assert.equal(escaped.includes('<img src=x'), false);
assert.equal(escaped.includes('data-action="panel-prazo"'), false);
assert.ok(render(data).includes('data-action="panel-prazo"'));
assert.ok(render(data, { publicMode: true }).includes('Todas as unidades'));
assert.ok(render(aggregate([record(123)], now)).includes('<circle cx="120"'), "A single pie category renders a complete circle");

// The same logical record, using the app field names, must produce identical totals.
const canonical = { "MATRÍCULA SIAPE": "123", CARGO: rows[0].cargo, "SITUAÇÃO_FUNCIONAL": rows[0].situacao_funcional, DATA_INGRESSO_CARGO: "01/01/2026", SIT_6_MESES: "RENOVADO", SIT_12_MESES: "PENDENTE DE SIT", SIT_18_MESES: "PENDENTE DE SIT", SIT_24_MESES: "VIGENTE", NOME_UORG: "Unidade A", JORNADA_TRABALHO: "40h sem", FUNDAMENTO_CONTRATACAO: "Vacância do cargo" };
assert.deepEqual(aggregate([canonical], now), aggregate([rows[0]], now));
const unknownNation = record(123, { situacao_funcional: "CDT-53", nacionalidade_visitante: null });
const canonicalUnknown = { ...canonical, "SITUAÇÃO_FUNCIONAL": "CDT-53", NACIONALIDADE_VISITANTE: "BRASILEIRO", __NationalityMissing__: true };
assert.deepEqual(aggregate([canonicalUnknown], now), aggregate([unknownNation], now), "Preserve unknown nationality across private API defaults");
assert.equal(normalize(record(1, { data_ingresso_cargo: "2026-11-11" }), new Date("2026-11-11T01:00:00Z")).newContract, false);

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = "test-anon-key";
process.env.SACOPS_ALLOWED_USER_IDS = "test-user";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only";
const urls = [];
const many = Array.from({ length: 1000 }, (_, i) => record(1000000 + i, { nome_servidor: "NOME PRIVADO", email_pessoal: "segredo@example.org", processo: "PROCESSO PRIVADO" }));
globalThis.fetch = async (url) => { urls.push(url); return { ok: true, json: async () => url.includes("offset=1000") ? [record(9999999)] : many }; };
let result = await invoke();
assert.equal(result.status, 200);
assert.equal(result.body.total, 1001);
assert.equal(urls.length, 2);
assert.match(urls[0], /order=id.asc/);
assert.equal(JSON.stringify(result.body).includes("NOME PRIVADO"), false);
assert.equal(JSON.stringify(result.body).includes("segredo@example.org"), false);
assert.equal(JSON.stringify(result.body).includes("PROCESSO PRIVADO"), false);
assert.equal(JSON.stringify(result.body).includes("1000000"), false);
assert.equal(new URL(urls[0]).searchParams.get("select").includes("nome_servidor"), false);
globalThis.fetch = async (url) => ({ ok: true, json: async () => url.includes("/auth/v1/user") ? { id: "test-user" } : url.includes("offset=1000") ? [record(9999999)] : many });
const internal = await new Promise((resolve) => contracts({ method: "GET", headers: { cookie: "contratos_access=test" } }, { statusCode: 200, setHeader() {}, end(body) { resolve(JSON.parse(body)); } }));
assert.equal(internal.rows.length, 1001);
assert.equal(aggregate(internal.rows).total, result.body.total, "Private and public APIs must both paginate the whole source");
globalThis.fetch = async () => ({ ok: false });
result = await invoke(); assert.equal(result.status, 503);
console.log("OK: totais reconciliados, SIAPEs distintos, duplicidades, prazos recalculados, calendário, dados vazios, privacidade, paginação e equivalência interno/público");
function invoke() { return new Promise((resolve) => panel({ method: "GET" }, { statusCode: 200, setHeader() {}, end(body) { resolve({ status: this.statusCode, body: JSON.parse(body) }); } })); }
