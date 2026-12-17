import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const functionsSource = extractFunctions(source, [
  "applyBusinessRules",
  "getMilestoneStatus",
  "isMilestoneClosed",
  "isRenewed",
  "getTerminalStatus",
  "getMaxMonths",
  "isVisitorContract",
  "parseDate",
  "formatDate",
  "addMonths",
  "diffDays",
  "stripTime",
  "normalizeText",
]);

const factory = new Function(`${functionsSource}; return { applyBusinessRules };`);
const { applyBusinessRules } = factory();

const renewedUntilFinal = applyBusinessRules({
  DATA_INGRESSO_CARGO: "02/01/2026",
  CARGO: "PROFESSOR MAGISTERIO SUPERIOR-",
  "SITUAÇÃO_FUNCIONAL": "CDT-52",
  SIT_6_MESES: "RENOVADO",
  SIT_12_MESES: "RENOVADO",
  SIT_18_MESES: "RENOVADO",
  SIT_24_MESES: "VIGENTE",
  PRAZOS_2: "RESCISÃO",
});

if (renewedUntilFinal.PRAZOS_2 === "RESCISÃO") {
  throw new Error("PRAZOS_2 ficou preso em RESCISÃO, mas deveria ser recalculado.");
}

const activeFinalStatus = applyBusinessRules({
  DATA_INGRESSO_CARGO: "02/01/2026",
  CARGO: "PROFESSOR MAGISTERIO SUPERIOR-",
  "SITUAÇÃO_FUNCIONAL": "CDT-52",
  SIT_6_MESES: "PENDENTE DE SIT",
  SIT_12_MESES: "PENDENTE DE SIT",
  SIT_18_MESES: "PENDENTE DE SIT",
  SIT_24_MESES: "VIGENTE",
});

if (activeFinalStatus.PRAZOS_2 !== "6 MESES") {
  throw new Error(`SIT_24_MESES=VIGENTE deveria manter os prazos normais. Recebido: ${activeFinalStatus.PRAZOS_2}`);
}

const extinctFinalStatus = applyBusinessRules({
  DATA_INGRESSO_CARGO: "02/01/2026",
  CARGO: "PROFESSOR MAGISTERIO SUPERIOR-",
  "SITUAÇÃO_FUNCIONAL": "CDT-52",
  SIT_6_MESES: "RENOVADO",
  SIT_12_MESES: "RENOVADO",
  SIT_18_MESES: "RENOVADO",
  SIT_24_MESES: "EXTINTO",
});

if (extinctFinalStatus.PRAZOS_2 !== "EXTINTO") {
  throw new Error(`SIT_24_MESES=EXTINTO deveria marcar contrato extinto. Recebido: ${extinctFinalStatus.PRAZOS_2}`);
}

const renewedThirdTerm = applyBusinessRules({
  DATA_INGRESSO_CARGO: "23/06/2025",
  CARGO: "PROFESSOR MAGISTERIO SUPERIOR-",
  "SITUAÇÃO_FUNCIONAL": "CDT-52",
  SIT_6_MESES: "RENOVADO",
  SIT_12_MESES: "RENOVADO",
  SIT_18_MESES: "RENOVADO",
  SIT_24_MESES: "VIGENTE",
});

if (renewedThirdTerm.PRAZOS_2 !== "18 MESES" || renewedThirdTerm.NOTIFICAR_PRAZO !== "NÃO") {
  throw new Error(
    `Contrato renovado até 18 meses deveria ficar em 18 MESES sem notificar prazo. Recebido: ${renewedThirdTerm.PRAZOS_2}/${renewedThirdTerm.NOTIFICAR_PRAZO}`,
  );
}

console.log(
  `OK: final vigente=${activeFinalStatus.PRAZOS_2}; final extinto=${extinctFinalStatus.PRAZOS_2}; renovado 18=${renewedThirdTerm.PRAZOS_2}`,
);

function extractFunctions(text, names) {
  return names.map((name) => extractFunction(text, name)).join("\n\n");
}

function extractFunction(text, name) {
  const start = text.indexOf(`function ${name}`);
  if (start < 0) throw new Error(`Função não encontrada: ${name}`);
  const bodyStart = text.indexOf("{", start);
  let depth = 0;
  for (let index = bodyStart; index < text.length; index += 1) {
    if (text[index] === "{") depth += 1;
    if (text[index] === "}") depth -= 1;
    if (depth === 0) return text.slice(start, index + 1);
  }
  throw new Error(`Função incompleta: ${name}`);
}
