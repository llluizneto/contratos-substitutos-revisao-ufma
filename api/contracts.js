const TABLE = "professores_contratos";
const { randomUUID } = require("node:crypto");
const { authenticatedUser, sameOrigin } = require("./_auth");
const contractImport = require("../src/import-contracts");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return sendJson(res, 503, { error: "Supabase não configurado no servidor." });
    }

    if (req.method === "GET" && req.query?.health === "1") {
      return sendJson(res, 200, { ok: true });
    }
    const user = await authenticatedUser(req, res);
    if (!user) return sendJson(res, 401, { error: "Entre para acessar os contratos." });

    if (req.method === "GET") {
      const rows = [];
      for (let offset = 0; ; offset += 1000) {
        const page = await supabaseRequest(supabaseUrl, serviceRoleKey, `/${TABLE}?select=*&order=nome_servidor.asc,id.asc&offset=${offset}&limit=1000`);
        rows.push(...page);
        if (page.length < 1000) break;
      }
      return sendJson(res, 200, { rows: rows.map(fromDatabaseRow) });
    }

    if (["POST", "PATCH"].includes(req.method)) {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: "Origem não autorizada." });
      if (req.method === "POST" && ["preview", "commit"].includes(req.query?.import)) {
        return await importContracts(req, res, supabaseUrl, serviceRoleKey, user);
      }
      const row = await readJsonBody(req);
      const validationError = validateContract(row);
      if (validationError) return sendJson(res, 400, { error: validationError });

      const payload = toDatabaseRow(row);
      const id = text(row.ID).trim();
      const editing = req.method === "PATCH" || Boolean(id);
      if (editing) {
        if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
          return sendJson(res, 400, { error: "Identificador do cadastro inválido. Atualize a página e abra o registro novamente." });
        }
        const current = await supabaseRequest(supabaseUrl, serviceRoleKey, `/${TABLE}?id=eq.${id}&select=id,powerapps_id,matricula_siape`);
        if (!Array.isArray(current) || current.length !== 1) {
          return sendJson(res, 404, { error: "O cadastro não foi encontrado. Atualize a lista; nenhum novo registro foi criado." });
        }
        const suppliedUuid = text(row.__PowerAppsId__).trim().toLowerCase();
        const actualUuid = text(current[0].powerapps_id).trim().toLowerCase();
        if (actualUuid && suppliedUuid && actualUuid !== suppliedUuid) {
          return sendJson(res, 409, { error: "O identificador do cadastro mudou. Atualize a página e abra o registro novamente." });
        }
        if (req.method === "POST" && !actualUuid) {
          return sendJson(res, 409, { error: "Este cadastro antigo deve ser salvo pela nova edição. Preserve suas alterações e recarregue a página com Ctrl + F5." });
        }
        // Preserve the original UUID and creator when editing a legacy row.
        delete payload.powerapps_id;
        delete payload.criado_por;
      } else {
        payload.powerapps_id = randomUUID();
        payload.criado_por = user.email || user.id;
      }
      const savedRows = await supabaseRequest(
        supabaseUrl,
        serviceRoleKey,
        editing ? `/${TABLE}?id=eq.${id}` : `/${TABLE}`,
        {
          method: editing ? "PATCH" : "POST",
          headers: {
            Prefer: "return=representation",
          },
          body: JSON.stringify(payload),
        },
      );
      if (editing && Array.isArray(savedRows) && !savedRows.length) {
        return sendJson(res, 404, { error: "O cadastro foi removido durante a edição. Atualize a lista." });
      }
      if (!Array.isArray(savedRows) || savedRows.length !== 1) {
        throw new Error("Supabase não retornou o contrato salvo.");
      }
      return sendJson(res, 200, { row: fromDatabaseRow(savedRows[0]) });
    }

    if (req.method === "DELETE") {
      if (!sameOrigin(req)) return sendJson(res, 403, { error: "Origem não autorizada." });
      const id = text(req.query?.id).trim();
      const field = toUuid(id) ? "powerapps_id" : (/^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? "id" : "");
      if (!field) return sendJson(res, 400, { error: "Identificador do contrato inválido." });
      const deletedRows = await supabaseRequest(
        supabaseUrl,
        serviceRoleKey,
        `/${TABLE}?${field}=eq.${id}&select=id,powerapps_id`,
        { method: "DELETE", headers: { Prefer: "return=representation" } },
      );
      if (!Array.isArray(deletedRows) || deletedRows.length !== 1) {
        return sendJson(res, 404, { error: "Contrato não encontrado." });
      }
      return sendJson(res, 200, { deleted: id });
    }

    res.setHeader("Allow", "GET, POST, PATCH, DELETE");
    return sendJson(res, 405, { error: "Método não permitido." });
  } catch (error) {
    if (error.code === "23505") return sendJson(res, 409, { error: "Esta matrícula SIAPE já está cadastrada. Localize o professor e use a edição individual." });
    if (error instanceof SyntaxError) return sendJson(res, 400, { error: "Dados enviados em formato inválido." });
    return sendJson(res, 500, { error: "Não foi possível concluir a operação com os contratos." });
  }
};

async function importContracts(req, res, supabaseUrl, serviceRoleKey, user) {
  const body = await readJsonBody(req);
  if (!Array.isArray(body?.entries) || !body.entries.length || body.entries.length > contractImport.MAX_ROWS) {
    return sendJson(res, 400, { error: `Envie de 1 a ${contractImport.MAX_ROWS} professores por arquivo.` });
  }
  if (body.entries.some((entry) => !entry || typeof entry !== "object" || !entry.row || typeof entry.row !== "object" || Array.isArray(entry.row))) {
    return sendJson(res, 400, { error: "Formato de linha inválido." });
  }
  const preliminary = contractImport.prepareEntries(body.entries);
  const siapes = [...new Set(preliminary.map((entry) => entry.row["MATRÍCULA SIAPE"]).filter(Boolean))];
  const existing = [];
  // Query only the uploaded SIAPEs; the result does not depend on the main list's page size.
  for (let offset = 0; offset < siapes.length; offset += 100) {
    const matches = await supabaseRequest(supabaseUrl, serviceRoleKey,
      `/${TABLE}?select=matricula_siape&matricula_siape=in.(${siapes.slice(offset, offset + 100).join(",")})`);
    existing.push(...matches.map((row) => row.matricula_siape));
  }
  const entries = contractImport.prepareEntries(body.entries, existing);
  let savedRows = [];
  if (req.query.import === "commit") {
    const candidates = entries.filter((entry) => entry.status === "new");
    if (candidates.length) {
      try {
        // The RPC inserts only new SIAPEs. A private key registry serializes races
        // without requiring historical duplicates to be removed or renumbered.
        savedRows = await supabaseRequest(supabaseUrl, serviceRoleKey, "/rpc/import_new_contracts", {
          method: "POST",
          body: JSON.stringify({ p_rows: candidates.map(({ row }) => toDatabaseRow(contractImport.newContract(row, user.email || user.id))) }),
        });
      } catch (error) {
        if (["42883", "55000", "PGRST202", "PGRST204"].includes(error.code)) {
          return sendJson(res, 503, { error: "A importação precisa ser habilitada no banco pela equipe responsável. Nenhum registro foi importado nesta tentativa." });
        }
        throw error;
      }
      const inserted = new Set(savedRows.map((row) => contractImport.normalizeSiape(row.matricula_siape)));
      for (const entry of candidates) {
        const wasInserted = inserted.has(entry.row["MATRÍCULA SIAPE"]);
        entry.status = wasInserted ? "imported" : "existing";
        entry.message = wasInserted ? "Professor cadastrado com sucesso." : "Cadastrado por outra importação; registro preservado.";
      }
    }
  }
  const counts = entries.reduce((result, entry) => { result[entry.status] = (result[entry.status] || 0) + 1; return result; }, {});
  return sendJson(res, 200, { entries, counts, rows: savedRows.map(fromDatabaseRow) });
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const textBody = Buffer.concat(chunks).toString("utf8");
  return textBody ? JSON.parse(textBody) : {};
}

async function supabaseRequest(supabaseUrl, serviceRoleKey, path, options = {}) {
  const response = await fetch(`${supabaseUrl}/rest/v1${path}`, {
    method: options.method || "GET",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    body: options.body,
  });

  if (!response.ok) {
    const details = await response.text();
    const error = new Error(`Falha na consulta ao Supabase (HTTP ${response.status}).`);
    try { error.code = JSON.parse(details).code; } catch { /* Non-JSON upstream response. */ }
    throw error;
  }

  if (response.status === 204) return null;
  return response.json();
}

function fromDatabaseRow(row) {
  if (!row) return null;
  return {
    ID: String(row.id || ""),
    __CreatedAt__: text(row.created_at),
    __NationalityMissing__: !text(row.nacionalidade_visitante).trim(),
    "MATRÍCULA SIAPE": text(row.matricula_siape),
    PROCESSO: text(row.processo),
    NOME_SERVIDOR: text(row.nome_servidor),
    CARGO: text(row.cargo),
    DATA_INGRESSO_CARGO: fromIsoDate(row.data_ingresso_cargo),
    NOME_UORG: text(row.nome_uorg),
    JORNADA_TRABALHO: text(row.jornada_trabalho),
    "SITUAÇÃO_FUNCIONAL": text(row.situacao_funcional),
    "6_MESES_2": fromIsoDate(row.seis_meses),
    SIT_6_MESES: text(row.sit_seis_meses),
    "12_MESES": fromIsoDate(row.doze_meses),
    "12_MESES_2": fromIsoDate(row.doze_meses),
    SIT_12_MESES: text(row.sit_doze_meses),
    "18_MESES_2": fromIsoDate(row.dezoito_meses),
    SIT_18_MESES: text(row.sit_dezoito_meses),
    SIT_24_MESES: text(row.sit_vinte_quatro_meses),
    VENCIMENTO: fromIsoDate(row.vencimento),
    VENCIMENTO_2: fromIsoDate(row.vencimento),
    PRAZOS_2: text(row.prazos),
    NOTIFICAR_PRAZO: row.notificar_prazo ? "SIM" : "NÃO",
    NOTIFICAR_EXTINCAO: row.notificar_extincao ? "SIM" : "NÃO",
    "OBSERVAÇÃO": text(row.observacao),
    "E-MAIL UNIDADE": text(row.email_unidade),
    "E-MAIL PESSOAL": text(row.email_pessoal),
    "GERADOR VAGA": text(row.gerador_vaga),
    FUNDAMENTO_CONTRATACAO: text(row.fundamento_contratacao),
    DOCENTE_EFETIVO_RELACIONADO: text(row.docente_efetivo_relacionado),
    AFASTAMENTO_INICIO: fromIsoDate(row.afastamento_inicio),
    AFASTAMENTO_FIM: fromIsoDate(row.afastamento_fim),
    NACIONALIDADE_VISITANTE: text(row.nacionalidade_visitante) || "BRASILEIRO",
    HOJE: "",
    "Criado por": text(row.criado_por),
    __PowerAppsId__: text(row.powerapps_id),
  };
}

function toDatabaseRow(row) {
  return {
    powerapps_id: toUuid(row.__PowerAppsId__) || randomUUID(),
    matricula_siape: contractImport.normalizeSiape(row["MATRÍCULA SIAPE"]) ? Number(contractImport.normalizeSiape(row["MATRÍCULA SIAPE"])) : null,
    processo: nullableText(row.PROCESSO),
    nome_servidor: nullableText(row.NOME_SERVIDOR),
    cargo: nullableText(row.CARGO),
    data_ingresso_cargo: toIsoDate(row.DATA_INGRESSO_CARGO),
    nome_uorg: nullableText(row.NOME_UORG),
    jornada_trabalho: nullableText(row.JORNADA_TRABALHO),
    situacao_funcional: nullableText(row["SITUAÇÃO_FUNCIONAL"]),
    seis_meses: toIsoDate(row["6_MESES_2"]),
    sit_seis_meses: nullableText(row.SIT_6_MESES),
    doze_meses: toIsoDate(row["12_MESES_2"] || row["12_MESES"]),
    sit_doze_meses: nullableText(row.SIT_12_MESES),
    dezoito_meses: toIsoDate(row["18_MESES_2"]),
    sit_dezoito_meses: nullableText(row.SIT_18_MESES),
    sit_vinte_quatro_meses: nullableText(row.SIT_24_MESES),
    vencimento: toIsoDate(row.VENCIMENTO_2 || row.VENCIMENTO),
    prazos: nullableText(row.PRAZOS_2),
    notificar_prazo: toBoolean(row.NOTIFICAR_PRAZO),
    notificar_extincao: toBoolean(row.NOTIFICAR_EXTINCAO),
    observacao: nullableText(row["OBSERVAÇÃO"]),
    email_unidade: nullableText(row["E-MAIL UNIDADE"]),
    email_pessoal: nullableText(row["E-MAIL PESSOAL"]),
    gerador_vaga: nullableText(row["GERADOR VAGA"]),
    fundamento_contratacao: nullableText(row.FUNDAMENTO_CONTRATACAO),
    docente_efetivo_relacionado: nullableText(row.DOCENTE_EFETIVO_RELACIONADO),
    afastamento_inicio: row.FUNDAMENTO_CONTRATACAO === "Vacância do cargo" ? null : toIsoDate(row.AFASTAMENTO_INICIO),
    afastamento_fim: row.FUNDAMENTO_CONTRATACAO === "Vacância do cargo" ? null : toIsoDate(row.AFASTAMENTO_FIM),
    nacionalidade_visitante: nullableText(row.NACIONALIDADE_VISITANTE) || "BRASILEIRO",
    criado_por: nullableText(row["Criado por"]),
  };
}

function validateContract(row) {
  if (!row || typeof row !== "object") return "Contrato inválido.";
  if (nullableText(row["MATRÍCULA SIAPE"]) && !contractImport.normalizeSiape(row["MATRÍCULA SIAPE"])) return "Informe uma matrícula SIAPE válida, somente com números.";
  if (!nullableText(row.NOME_SERVIDOR)) return "Informe o nome do servidor.";
  if (!toIsoDate(row.DATA_INGRESSO_CARGO)) return "Informe uma data de início válida.";
  if (row.FUNDAMENTO_CONTRATACAO && !["Vacância do cargo", "Afastamento ou licença", "Nomeação para cargo de direção", "Outra hipótese admitida"].includes(row.FUNDAMENTO_CONTRATACAO)) return "Fundamento da contratação inválido.";
  if (row.AFASTAMENTO_INICIO && !toIsoDate(row.AFASTAMENTO_INICIO)) return "Data inicial do afastamento inválida.";
  if (row.AFASTAMENTO_FIM && !toIsoDate(row.AFASTAMENTO_FIM)) return "Data final do afastamento inválida.";
  if (row.AFASTAMENTO_INICIO && row.AFASTAMENTO_FIM && toIsoDate(row.AFASTAMENTO_FIM) < toIsoDate(row.AFASTAMENTO_INICIO)) return "A data final não pode ser anterior à inicial.";
  return "";
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function text(value) {
  return value === null || value === undefined ? "" : String(value);
}

function nullableText(value) {
  const normalized = text(value).trim();
  return normalized || null;
}

function toInteger(value) {
  const normalized = text(value).replace(/\D/g, "");
  return normalized ? Number(normalized) : null;
}

function toBoolean(value) {
  return text(value).trim().toUpperCase() === "SIM";
}

function toUuid(value) {
  const normalized = nullableText(value);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalized)
    ? normalized
    : null;
}

function toIsoDate(value) {
  const normalized = nullableText(value);
  if (!normalized) return null;
  const br = normalized.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return iso ? normalized : null;
}

function fromIsoDate(value) {
  if (!value) return "";
  const iso = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : String(value);
}
