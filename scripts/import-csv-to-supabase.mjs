import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const env = await loadEnv(path.join(root, ".env.local"));
const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");

const supabaseUrl = env.SUPABASE_URL?.replace(/\/$/, "");
const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
const csvPath = path.resolve(root, env.CSV_PATH || "PROFESSORES SUBSTITUTOS DA UFMA.csv");
const table = env.SUPABASE_TABLE || "professores_contratos";
const batchSize = Number(env.BATCH_SIZE || 100);
const targetColumns = [
  "powerapps_id",
  "matricula_siape",
  "processo",
  "nome_servidor",
  "cargo",
  "data_ingresso_cargo",
  "nome_uorg",
  "jornada_trabalho",
  "situacao_funcional",
  "seis_meses",
  "sit_seis_meses",
  "doze_meses",
  "sit_doze_meses",
  "dezoito_meses",
  "sit_dezoito_meses",
  "sit_vinte_quatro_meses",
  "vencimento",
  "prazos",
  "notificar_prazo",
  "notificar_extincao",
  "observacao",
  "email_unidade",
  "email_pessoal",
  "gerador_vaga",
  "nacionalidade_visitante",
  "criado_por",
];

if (!existsSync(csvPath)) {
  throw new Error(`CSV não encontrado: ${csvPath}`);
}

const csv = await readFile(csvPath, "utf8");
const sourceRows = parseCsv(csv);
const rows = sourceRows.map(mapRow).filter((row) => row.nome_servidor && row.data_ingresso_cargo);

console.log(`CSV: ${csvPath}`);
console.log(`Registros lidos: ${sourceRows.length}`);
console.log(`Registros válidos para envio: ${rows.length}`);

if (dryRun) {
  console.log("Modo teste: nenhum dado foi enviado ao Supabase.");
  console.log(JSON.stringify(rows.slice(0, 3), null, 2));
  process.exit(0);
}

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Preencha SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no arquivo .env.local.");
}

for (let index = 0; index < rows.length; index += batchSize) {
  const batch = rows.slice(index, index + batchSize);
  const response = await fetch(`${supabaseUrl}/rest/v1/${table}?on_conflict=powerapps_id`, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(batch),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Falha no lote ${index + 1}-${index + batch.length}: ${response.status} ${details}`);
  }

  console.log(`Enviado lote ${index + 1}-${index + batch.length}`);
}

console.log("Importação concluída.");

async function loadEnv(filePath) {
  const values = {};
  if (!existsSync(filePath)) return values;
  const text = await readFile(filePath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 0) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim().replace(/^["']|["']$/g, "");
    values[key] = value;
  }
  return values;
}

function mapRow(row) {
  return withAllColumns({
    powerapps_id: toUuid(row.__PowerAppsId__),
    matricula_siape: toInteger(row["MATRÍCULA SIAPE"]),
    processo: text(row.PROCESSO),
    nome_servidor: text(row.NOME_SERVIDOR),
    cargo: text(row.CARGO),
    data_ingresso_cargo: toIsoDate(row.DATA_INGRESSO_CARGO),
    nome_uorg: text(row.NOME_UORG),
    jornada_trabalho: text(row.JORNADA_TRABALHO),
    situacao_funcional: text(row["SITUAÇÃO_FUNCIONAL"]),
    seis_meses: toIsoDate(row["6_MESES_2"]),
    sit_seis_meses: text(row.SIT_6_MESES),
    doze_meses: toIsoDate(row["12_MESES_2"] || row["12_MESES"]),
    sit_doze_meses: text(row.SIT_12_MESES),
    dezoito_meses: toIsoDate(row["18_MESES_2"]),
    sit_dezoito_meses: text(row.SIT_18_MESES),
    sit_vinte_quatro_meses: text(row.SIT_24_MESES),
    vencimento: toIsoDate(row.VENCIMENTO_2 || row.VENCIMENTO),
    prazos: text(row.PRAZOS_2),
    notificar_prazo: toBoolean(row.NOTIFICAR_PRAZO),
    notificar_extincao: toBoolean(row.NOTIFICAR_EXTINCAO),
    observacao: text(row["OBSERVAÇÃO"]),
    email_unidade: text(row["E-MAIL UNIDADE"]),
    email_pessoal: text(row["E-MAIL PESSOAL"]),
    gerador_vaga: text(row["GERADOR VAGA"]),
    nacionalidade_visitante: text(row.NACIONALIDADE_VISITANTE) || "BRASILEIRO",
    criado_por: text(row["Criado por"]),
  });
}

function withAllColumns(record) {
  return Object.fromEntries(targetColumns.map((column) => [column, record[column] ?? null]));
}

function text(value) {
  const normalized = String(value ?? "").trim();
  return normalized || undefined;
}

function toInteger(value) {
  const normalized = String(value ?? "").replace(/\D/g, "");
  return normalized ? Number(normalized) : undefined;
}

function toBoolean(value) {
  return String(value ?? "").trim().toUpperCase() === "SIM";
}

function toUuid(value) {
  const normalized = text(value);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalized)
    ? normalized
    : undefined;
}

function toIsoDate(value) {
  const normalized = text(value);
  if (!normalized) return undefined;
  const br = normalized.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return normalized;
  return undefined;
}

function parseCsv(textValue) {
  const rows = [];
  let row = [];
  let value = "";
  let inQuotes = false;

  for (let index = 0; index < textValue.length; index += 1) {
    const char = textValue[index];
    const next = textValue[index + 1];

    if (char === '"' && inQuotes && next === '"') {
      value += '"';
      index += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(value);
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }

  const headers = rows.shift();
  return rows.map((cells) =>
    headers.reduce((record, header, index) => {
      record[header] = cells[index] || "";
      return record;
    }, {}),
  );
}
