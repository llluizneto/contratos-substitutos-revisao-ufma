// Shared validation for the browser and authenticated API. Never updates existing rows.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ContractImport = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const MAX_ROWS = 500;
  const fields = [
    ["MATRÍCULA SIAPE", "SIAPE", ["matricula", "matricula siape", "vinculo servidor"]],
    ["NOME_SERVIDOR", "Nome", ["nome servidor", "nome do servidor"]],
    ["CARGO", "Cargo", []],
    ["DATA_INGRESSO_CARGO", "Data de Ingresso", ["data ingresso", "data de ingresso no cargo", "data de inicio de exercicio"]],
    ["JORNADA_TRABALHO", "Jornada de Trabalho", ["jornada"]],
    ["NOME_UORG", "Subunidade Acadêmica ou UORG", ["subunidade academica", "subunidade", "uorg"]],
    ["E-MAIL UNIDADE", "E-mail da unidade", ["email unidade", "email da unidade"]],
    ["E-MAIL PESSOAL", "E-mail pessoal", ["email pessoal"]],
    ["GERADOR VAGA", "Gerador da vaga", ["gerador vaga"]],
    ["FUNDAMENTO_CONTRATACAO", "Fundamento da contratação", ["fundamento contratacao"]],
    ["SITUAÇÃO_FUNCIONAL", "Situação funcional", []],
    ["EXCLUSAO_DW", "Exclusão", ["exclusao dw"]],
    ["NACIONALIDADE_VISITANTE", "Nacionalidade visitante", []],
  ];
  const cargos = ["PROFESSOR MAGISTERIO SUPERIOR-", "PROFESSOR MAGISTERIO SUPERIOR", "PROF ENS BAS TEC TECNOLOGICO-S", "PROFESSOR MAGISTERIO SUPERIOR-VISIT"];
  const fundamentos = ["Vacância do cargo", "Afastamento ou licença", "Nomeação para cargo de direção", "Outra hipótese admitida"];
  const clean = (value) => value == null ? "" : String(value).trim();
  const key = (value) => clean(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  function normalizeSiape(value) {
    const text = clean(value).replace(/^\d{5}-(\d{7})$/, "$1");
    if (!/^\d{1,10}$/.test(text) || Number(text) <= 0) return "";
    return String(Number(text));
  }

  function normalizeDate(value) {
    let year, month, day;
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      year = value.getFullYear(); month = value.getMonth() + 1; day = value.getDate();
    } else {
      const text = clean(value);
      const br = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (br) [, day, month, year] = br.map(Number);
      else if (iso) [, year, month, day] = iso.map(Number);
      else return "";
    }
    const date = new Date(Date.UTC(year, month - 1, day));
    if (year < 1900 || year > 9999 || date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return "";
    return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
  }

  function normalizeImportRow(input) {
    const row = Object.fromEntries(fields.map(([name]) => [name, clean(input?.[name])]));
    const errors = [];
    row["MATRÍCULA SIAPE"] = normalizeSiape(input?.["MATRÍCULA SIAPE"]);
    if (!row["MATRÍCULA SIAPE"]) errors.push("Informe um SIAPE válido, somente com números.");
    row.DATA_INGRESSO_CARGO = normalizeDate(input?.DATA_INGRESSO_CARGO);
    if (!row.DATA_INGRESSO_CARGO) errors.push("Data de ingresso inválida; use DD/MM/AAAA.");
    for (const [name, label] of fields.filter(([name]) => ["NOME_SERVIDOR", "CARGO", "JORNADA_TRABALHO", "NOME_UORG", "GERADOR VAGA"].includes(name))) {
      if (!row[name]) errors.push(`Informe ${label.toLowerCase()}.`);
    }
    const cargoKey = key(row.CARGO);
    if (["professor substituto", "professora substituta"].includes(cargoKey)) row.CARGO = cargos[0];
    else if (row.CARGO) {
      const cargo = cargos.find((value) => value.toUpperCase() === row.CARGO.toUpperCase()) || cargos.find((value) => key(value) === cargoKey);
      if (cargo) row.CARGO = cargo;
      else errors.push("Cargo não reconhecido para professor substituto.");
    }
    const jornada = key(row.JORNADA_TRABALHO);
    const hours = jornada.match(/^(20|40)(?:\s*(?:h|horas?))?(?:\s*(?:sem|semanal|semanais))?$/);
    if (hours) row.JORNADA_TRABALHO = `${hours[1]} h sem`;
    else if (["de", "dedc exclus", "dedicacao exclusiva"].includes(jornada)) row.JORNADA_TRABALHO = "Dedc exclus";
    else if (row.JORNADA_TRABALHO) errors.push("Jornada inválida; use 20 h sem, 40 h sem ou Dedc exclus.");
    for (const name of ["E-MAIL UNIDADE", "E-MAIL PESSOAL"]) {
      if (row[name] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row[name])) errors.push(`${name}: endereço inválido.`);
    }
    if (row.FUNDAMENTO_CONTRATACAO) {
      const fundamento = fundamentos.find((value) => key(value) === key(row.FUNDAMENTO_CONTRATACAO));
      if (fundamento) row.FUNDAMENTO_CONTRATACAO = fundamento;
      else errors.push("Fundamento da contratação não reconhecido; consulte o modelo.");
    }
    if (Object.values(row).some((value) => value.length > 2000)) errors.push("Há um campo com mais de 2.000 caracteres.");
    const situation = row["SITUAÇÃO_FUNCIONAL"].toUpperCase();
    row["SITUAÇÃO_FUNCIONAL"] = situation || (key(row.CARGO).includes("visit") ? "CDT-53" : "CDT-52");
    if (!["CDT-52", "CDT-53", "CDT-53-VIST"].includes(row["SITUAÇÃO_FUNCIONAL"])) errors.push("Situação funcional não reconhecida; confira o vínculo no cadastro individual.");
    row.NACIONALIDADE_VISITANTE = row.NACIONALIDADE_VISITANTE.toUpperCase();
    if (row.NACIONALIDADE_VISITANTE && !["BRASILEIRO", "ESTRANGEIRO"].includes(row.NACIONALIDADE_VISITANTE)) errors.push("Nacionalidade visitante inválida.");
    if (isVisitor(row) && !row.NACIONALIDADE_VISITANTE) errors.push("Informe a nacionalidade do visitante: BRASILEIRO ou ESTRANGEIRO.");
    if (!row.EXCLUSAO_DW) errors.push("Exclusão em branco; confira o vínculo no DW SIAPE.");
    return { row, errors };
  }

  function mapHeaders(headers) {
    const indexes = {};
    for (const [name, label, aliases] of fields) {
      const names = [name, label, ...aliases].map(key);
      const matches = headers.flatMap((header, index) => names.includes(key(header)) ? [index] : []);
      if (matches.length > 1) throw new Error(`A coluna ${label} aparece mais de uma vez.`);
      if (!matches.length && ["E-MAIL UNIDADE", "E-MAIL PESSOAL", "FUNDAMENTO_CONTRATACAO", "SITUAÇÃO_FUNCIONAL", "NACIONALIDADE_VISITANTE"].includes(name)) continue;
      if (!matches.length) throw new Error(`Coluna obrigatória ausente: ${label}. Baixe o modelo.`);
      indexes[name] = matches[0];
    }
    return indexes;
  }

  function readWorksheet(XLSX, workbook) {
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet?.["!ref"]) throw new Error("A primeira aba da planilha está vazia.");
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    if (range.e.r > MAX_ROWS + 1 || range.e.c > 99) throw new Error(`Use até ${MAX_ROWS} professores e 100 colunas na primeira aba.`);
    // Start at A1 so reported line numbers always match Excel.
    const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true, range: { s: { r: 0, c: 0 }, e: range.e } });
    const headerIndex = grid.findIndex((cells) => cells.some((value) => clean(value)));
    if (headerIndex < 0) throw new Error("A primeira aba da planilha está vazia.");
    const indexes = mapHeaders(grid[headerIndex]);
    const entries = [];
    grid.slice(headerIndex + 1).forEach((cells, offset) => {
      if (!cells.some((value) => clean(value))) return;
      const line = headerIndex + offset + 2;
      const row = {};
      let formula = false;
      for (const [name, index] of Object.entries(indexes)) {
        const cell = sheet[XLSX.utils.encode_cell({ r: line - 1, c: index })];
        formula ||= Boolean(cell?.f || cell?.t === "e");
        let value = cells[index] ?? "";
        if (name === "DATA_INGRESSO_CARGO" && typeof value === "number") {
          const parsed = XLSX.SSF.parse_date_code(value, { date1904: Boolean(workbook.Workbook?.WBProps?.date1904) });
          value = parsed ? `${parsed.d}/${parsed.m}/${parsed.y}` : "";
        }
        row[name] = value;
      }
      entries.push({ line, row, formula });
    });
    if (!entries.length) throw new Error("A planilha não contém professores para importar.");
    if (entries.length > MAX_ROWS) throw new Error(`Importe no máximo ${MAX_ROWS} professores por arquivo.`);
    return entries;
  }

  function prepareEntries(entries, existingSiapes = []) {
    const existing = new Set(existingSiapes.map(normalizeSiape).filter(Boolean));
    const seen = new Set();
    return entries.map((entry, index) => {
      const { row, errors } = normalizeImportRow(entry.row);
      const siape = row["MATRÍCULA SIAPE"];
      if (entry.formula) errors.push("Substitua fórmulas e erros de célula por valores antes de importar.");
      let status = "new", message = "Novo professor; pronto para cadastrar.";
      const ended = Boolean(row.EXCLUSAO_DW) && key(row.EXCLUSAO_DW) !== "s exclusao";
      // Existing records take precedence even when the spreadsheet has incomplete data.
      if (ended) {
        status = siape && existing.has(siape) ? "ended_existing" : "ended";
        message = status === "ended_existing" ? "Encerrado no DW; cadastro preservado. Confira o relatório e use a exclusão individual, se necessário." : "Encerrado no DW; não será cadastrado.";
      }
      else if (siape && existing.has(siape)) { status = "existing"; message = "Já cadastrado; será preservado. Use a edição individual para alterações."; }
      else if (siape && seen.has(siape)) { status = "duplicate"; message = "SIAPE repetido neste arquivo; esta linha será ignorada."; }
      else if (errors.length) { status = "invalid"; message = errors.join(" "); }
      if (status === "new") seen.add(siape);
      return { line: Number.isInteger(entry.line) && entry.line > 0 ? entry.line : index + 2, row, status, message };
    });
  }

  function newContract(row, author, now = new Date()) {
    const date = normalizeDate(row.DATA_INGRESSO_CARGO);
    const [day, month, year] = date.split("/").map(Number);
    const milestone = (months) => {
      const last = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
      const value = new Date(Date.UTC(year, month - 1 + months, Math.min(day, last)));
      return `${String(value.getUTCDate()).padStart(2, "0")}/${String(value.getUTCMonth() + 1).padStart(2, "0")}/${value.getUTCFullYear()}`;
    };
    const daysTo = (value) => {
      const [d, m, y] = value.split("/").map(Number);
      const today = now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
      return Math.round((Date.UTC(y, m - 1, d) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
    };
    const visitor = isVisitor(row);
    const maxMonths = visitor && row.NACIONALIDADE_VISITANTE === "ESTRANGEIRO" ? 48 : 24;
    const end = milestone(maxMonths), expired = daysTo(end) < 0;
    return {
      ...row, "SITUAÇÃO_FUNCIONAL": row["SITUAÇÃO_FUNCIONAL"] || "CDT-52", NACIONALIDADE_VISITANTE: row.NACIONALIDADE_VISITANTE || "BRASILEIRO",
      "6_MESES_2": milestone(6), "12_MESES_2": milestone(12), "18_MESES_2": milestone(18),
      SIT_6_MESES: "PENDENTE DE SIT", SIT_12_MESES: "PENDENTE DE SIT", SIT_18_MESES: "PENDENTE DE SIT", SIT_24_MESES: "VIGENTE",
      VENCIMENTO_2: end, PRAZOS_2: expired ? "VENCEU" : "6 MESES",
      NOTIFICAR_PRAZO: !expired && daysTo(milestone(6)) <= 30 ? "SIM" : "NÃO",
      NOTIFICAR_EXTINCAO: !expired && daysTo(end) <= 30 ? "SIM" : "NÃO",
      "Criado por": author,
    };
  }

  function isVisitor(row) {
    return key(row.CARGO).includes("visit") || ["CDT-53", "CDT-53-VIST"].includes(row["SITUAÇÃO_FUNCIONAL"]);
  }

  return { MAX_ROWS, fields, fundamentos, normalizeSiape, normalizeDate, normalizeImportRow, mapHeaders, readWorksheet, prepareEntries, newContract };
});
