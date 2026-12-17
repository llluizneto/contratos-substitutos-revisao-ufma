import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
const require = createRequire(import.meta.url);
const presentation = require("../src/contract-presentation.js");
const now = new Date("2026-11-11T15:00:00Z");
const row = (extra = {}) => ({ DATA_INGRESSO_CARGO: "01/01/2026", SIT_6_MESES: "PENDENTE DE SIT", SIT_12_MESES: "PENDENTE DE SIT", SIT_18_MESES: "PENDENTE DE SIT", SIT_24_MESES: "VIGENTE", ...extra });

assert.equal(presentation.isNewContract(row({ DATA_INGRESSO_CARGO: "12/08/2026" }), now), true);
assert.equal(presentation.isNewContract(row({ DATA_INGRESSO_CARGO: "11/08/2026" }), now), false, "Exactly three calendar months is no longer new");
assert.equal(presentation.isNewContract(row({ DATA_INGRESSO_CARGO: "12/11/2026" }), now), false, "Future ingress must not be labelled new");
assert.equal(presentation.isNewContract(row({ DATA_INGRESSO_CARGO: "11/11/2026" }), new Date("2026-11-11T02:00:00Z")), false, "Use the Sao Paulo calendar day");
assert.equal(presentation.isNewContract(row({ DATA_INGRESSO_CARGO: "31/08/2026" }), new Date("2026-11-30T15:00:00Z")), false, "Clamp the three month boundary to month end");
assert.equal(presentation.isNewContract(row({ DATA_INGRESSO_CARGO: "01/11/2026", SIT_6_MESES: "RESCISÃO" }), now), false);
assert.equal(presentation.isNewContract(row({ DATA_INGRESSO_CARGO: "31/02/2026" }), now), false);

const old = row({ ID: "1", DATA_INGRESSO_CARGO: "01/01/2025" });
const a = row({ ID: "2", DATA_INGRESSO_CARGO: "01/10/2026", __CreatedAt__: "2026-11-01T12:00:00Z" });
const b = row({ ID: "3", DATA_INGRESSO_CARGO: "01/09/2026", __CreatedAt__: "2026-11-02T12:00:00Z" });
assert.deepEqual([old, a, b].sort((x, y) => presentation.compareNewContracts(x, y, now)).map(({ ID }) => ID), ["3", "2", "1"], "New rows stay first, newest insertion first");
assert.equal(presentation.compareNewContracts(old, row({ ID: "4" }), now), 0, "Existing rows keep the table's chosen sort");
assert.equal(presentation.compareNewContracts(a, { ...b, __CreatedAt__: a.__CreatedAt__ }, now) < 0, true, "Same import batch falls back to newest ingress");

let notice = presentation.noticeFor(row(), 24, now);
assert.equal(notice.date, "01/07/2026", "Do not hide an unresolved overdue milestone behind a future date");
assert.equal(notice.blink, true);
assert.match(notice.description, /Pendente há/);
notice = presentation.noticeFor(row({ SIT_6_MESES: "RENOVADO" }), 24, now);
assert.equal(notice.date, "01/01/2027");
assert.equal(notice.blink, true, "Next pending milestone flashes even before its date");
notice = presentation.noticeFor(row({ SIT_6_MESES: "RENOVADO" }), 24, new Date("2026-08-01T15:00:00Z"));
assert.equal(notice.date, "01/07/2026");
assert.equal(notice.resolved, true);
assert.equal(notice.blink, false, "Closest past renewed milestone is green and static");
notice = presentation.noticeFor(row(), 24, new Date("2026-07-01T15:00:00Z"));
assert.equal(notice.description, "Pendente: vence hoje");
for (const status of ["EXTINTO", "RESCISÃO", "ENCERRADO", "CONTRATO ENCERRADO"]) {
  notice = presentation.noticeFor(row({ SIT_12_MESES: status }), 24, now);
  assert.equal(notice.resolved, true);
  assert.equal(notice.blink, false);
  assert.equal(notice.months, 12, "Recorded termination overrides older pending entries");
}
notice = presentation.noticeFor(row({ DATA_INGRESSO_CARGO: "01/01/2023", SIT_6_MESES: "RENOVADO", SIT_12_MESES: "RENOVADO", SIT_18_MESES: "RENOVADO", SIT_24_MESES: "EXTINTO" }), 48, now);
assert.equal(notice.date, "01/01/2027", "Foreign visitor uses its 48 month final milestone");
assert.equal(notice.resolved, true);
assert.equal(presentation.noticeFor(row({ DATA_INGRESSO_CARGO: "" }), 24, now), null);

const source = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const start = source.indexOf("function renderContractNotice(");
const end = source.indexOf("\nfunction ", start + 1);
const render = new Function("ContractPresentation", "getMaxMonths", "escapeAttr", "escapeHtml", `${source.slice(start, end)}; return renderContractNotice;`)(presentation, () => 24, (text) => String(text).replaceAll('"', "&quot;"), String);
const pendingMarkup = render(row());
assert.match(pendingMarkup, /<time /);
assert.match(pendingMarkup, /contract-notice pending/);
assert.equal((pendingMarkup.match(/<time /g) || []).length, 1);
assert.doesNotMatch(pendingMarkup, /Prazo:|Extinção:/);
assert.match(render(row({ SIT_6_MESES: "RESCISÃO" })), /contract-notice resolved/);
console.log("OK: novos por três meses, ordem de chegada, calendário de São Paulo, data única, pendências vermelhas e marcos resolvidos estáticos");
