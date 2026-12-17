const rules = globalThis.ContractImport;
let excelPromise;

function loadExcel() {
  if (globalThis.XLSX) return Promise.resolve(globalThis.XLSX);
  if (excelPromise) return excelPromise;
  excelPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = setTimeout(failed, 20000);
    script.src = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
    script.integrity = "sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT";
    script.crossOrigin = "anonymous";
    script.onload = () => {
      clearTimeout(timeout);
      if (!globalThis.XLSX) return failed();
      resolve(globalThis.XLSX);
    };
    script.onerror = failed;
    function failed() {
      clearTimeout(timeout);
      script.remove();
      excelPromise = null;
      reject(new Error("Não foi possível carregar o leitor de Excel. Verifique a conexão e tente novamente."));
    }
    document.head.append(script);
  });
  return excelPromise;
}

export function createImportUI({ app, state, renderShell, refreshRows, normalizeRow, applyBusinessRules, escapeHtml }) {
  let current = null;
  const labels = { new: "Novo", existing: "Já cadastrado", duplicate: "Repetido no arquivo", invalid: "Corrigir", imported: "Importado", ended: "Encerrado no DW", ended_existing: "Conferir exclusão individual" };
  const count = (status) => current?.entries.filter((entry) => entry.status === status).length || 0;

  function open() {
    current = { entries: [], rawEntries: [], fileName: "", busy: "", error: "", complete: false };
    renderShell();
  }

  function close() {
    if (current?.busy) return;
    current = null;
    renderShell();
    app.querySelector('[data-action="import-excel"]')?.focus();
  }

  function render() {
    if (!current) return "";
    const disabled = current.busy ? "disabled" : "";
    return `<div class="modal-backdrop import-backdrop">
      <section class="editor import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title" aria-busy="${Boolean(current.busy)}" tabindex="-1">
        <header class="editor-header">
          <div><p class="eyebrow">Professores substitutos e visitantes</p><h2 id="import-title">Importar Excel</h2></div>
          <button class="secondary-button" type="button" data-import="close" ${disabled}>Fechar</button>
        </header>
        <div class="import-body">
          <p>Somente matrículas SIAPE que ainda não existem serão cadastradas. Professores já cadastrados serão ignorados e seus dados serão preservados. Para alterar um cadastro, use a edição individual.</p>
          <div class="import-controls">
            <button class="secondary-button" type="button" data-import="template" ${disabled}>Baixar modelo Excel</button>
            <label class="field"><span>Selecionar planilha (.xlsx ou .xls)</span><input data-import-file type="file" accept=".xlsx,.xls" ${disabled} /></label>
          </div>
          <p class="import-help">Use a primeira aba, com os títulos na primeira linha. Máximo: ${rules.MAX_ROWS} professores e 5 MB. SIAPE é obrigatório. E-mails e fundamento podem ficar em branco ou ser acrescentados depois. A coluna Exclusão deve informar S/Exclusão para novos cadastros. Outros motivos indicam vínculo encerrado; nenhum cadastro será apagado automaticamente. Para visitantes, informe também a nacionalidade.</p>
          ${current.fileName ? `<p><strong>Arquivo:</strong> ${escapeHtml(current.fileName)}</p>` : ""}
          <div aria-live="polite">${current.busy ? `<p class="import-notice">${escapeHtml(current.busy)}</p>` : ""}
          ${current.complete ? `<p class="import-success" role="status">Importação concluída: ${count("imported")} novos professores cadastrados. Os registros anteriores foram preservados.</p>` : ""}</div>
          ${current.error ? `<p class="login-error" role="alert">${escapeHtml(current.error)}</p>` : ""}
          ${current.entries.length ? `<div class="import-counts" aria-label="Resultado da conferência">
            ${Object.entries(labels).map(([status, label]) => `<span class="import-count ${status}"><strong>${count(status)}</strong> ${label}</span>`).join("")}
          </div>
          <p class="import-help">Linhas com erro e matrículas repetidas serão ignoradas. Corrija-as no arquivo e envie novamente. Confira os dados abaixo antes de cadastrar.</p>
          <div class="import-table-wrap" tabindex="0" role="region" aria-label="Conferência da planilha">
            <table class="import-table"><thead><tr><th>Linha</th><th>Situação</th>${rules.fields.map(([, label]) => `<th>${escapeHtml(label)}</th>`).join("")}<th>Detalhes</th></tr></thead>
            <tbody>${current.entries.map((entry) => `<tr><td>${entry.line}</td><td><span class="import-count ${entry.status}">${labels[entry.status]}</span></td>${rules.fields.map(([name]) => `<td>${escapeHtml(entry.row[name])}</td>`).join("")}<td>${escapeHtml(entry.message)}</td></tr>`).join("")}</tbody></table>
          </div>` : ""}
        </div>
        <footer class="import-footer">
          <button class="secondary-button" type="button" data-import="report" ${disabled || !current.entries.length ? "disabled" : ""}>Baixar relatório</button>
          <button class="primary-button" type="button" data-import="commit" ${disabled || !count("new") || current.complete ? "disabled" : ""}>Cadastrar ${count("new")} novos professores</button>
        </footer>
      </section>
    </div>`;
  }

  function bind() {
    if (!current) return;
    const dialog = app.querySelector(".import-dialog");
    dialog.querySelector('[data-import="close"]').addEventListener("click", close);
    dialog.querySelector('[data-import="template"]').addEventListener("click", downloadTemplate);
    dialog.querySelector('[data-import="report"]').addEventListener("click", downloadReport);
    dialog.querySelector('[data-import="commit"]').addEventListener("click", commit);
    dialog.querySelector("[data-import-file]").addEventListener("change", readFile);
    dialog.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { event.preventDefault(); close(); }
      if (event.key === "Tab") {
        const items = [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex="0"]')];
        const first = items[0], last = items.at(-1);
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && [first, dialog].includes(document.activeElement)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && [last, dialog].includes(document.activeElement)) { event.preventDefault(); first.focus(); }
      }
    });
    dialog.focus();
  }

  async function request(action, entries) {
    const response = await fetch(`./api/contracts?import=${action}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Não foi possível conferir ou importar a planilha. Tente novamente.");
    return payload;
  }

  async function readFile(event) {
    const file = event.target.files[0];
    if (!file || current.busy) return;
    Object.assign(current, { entries: [], rawEntries: [], error: "", complete: false, fileName: file.name });
    if (!/\.(xlsx|xls)$/i.test(file.name)) { current.error = "Selecione uma planilha Excel .xlsx ou .xls."; renderShell(); return; }
    if (file.size > 5 * 1024 * 1024) { current.error = "O arquivo deve ter no máximo 5 MB."; renderShell(); return; }
    current.busy = "Lendo a planilha e conferindo as matrículas na base...";
    renderShell();
    try {
      const XLSX = await loadExcel();
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false, cellFormula: true });
      current.rawEntries = rules.readWorksheet(XLSX, workbook);
      const result = await request("preview", current.rawEntries);
      current.entries = result.entries;
    } catch (error) { current.error = error.message; }
    finally { current.busy = ""; renderShell(); }
  }

  async function commit() {
    if (current.busy || current.complete || !count("new")) return;
    current.busy = "Cadastrando os novos professores. Aguarde a conclusão...";
    current.error = "";
    renderShell();
    try {
      const result = await request("commit", current.rawEntries);
      current.entries = result.entries;
      current.complete = true;
      for (const row of result.rows) {
        const siape = rules.normalizeSiape(row["MATRÍCULA SIAPE"]);
        if (!state.rows.some((item) => rules.normalizeSiape(item["MATRÍCULA SIAPE"]) === siape)) state.rows.push(applyBusinessRules(normalizeRow(row)));
      }
      refreshRows();
    } catch (error) {
      current.error = `${error.message} Você pode tentar novamente com o mesmo arquivo; matrículas já gravadas serão ignoradas.`;
    } finally { current.busy = ""; renderShell(); }
  }

  async function downloadTemplate() {
    if (current.busy) return;
    current.busy = "Preparando o modelo Excel...";
    current.error = "";
    renderShell();
    try {
      const XLSX = await loadExcel();
      const workbook = XLSX.utils.book_new();
      const sheet = XLSX.utils.aoa_to_sheet([rules.fields.map(([, label]) => label)]);
      sheet["!cols"] = rules.fields.map(() => ({ wch: 30 }));
      XLSX.utils.book_append_sheet(workbook, sheet, "Novos professores");
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
        ["Orientações"],
        ["Preencha a primeira aba. Não altere os títulos. Até 500 professores por arquivo (5 MB)."],
        ["SIAPE é obrigatório. Aceita números ou VÍNCULO SERVIDOR do DW (ex.: 26272-0290343). Matrículas já cadastradas serão ignoradas, sem alteração."],
        ["Nome, cargo, data de ingresso, jornada, subunidade/UORG e gerador da vaga são obrigatórios."],
        ["E-mails e fundamento podem ficar em branco para edição posterior."],
        ["Data de ingresso: DD/MM/AAAA (por exemplo, 11/11/2026) ou data nativa do Excel."],
        ["Cargo: Professor substituto; PROFESSOR MAGISTERIO SUPERIOR-; PROFESSOR MAGISTERIO SUPERIOR; PROF ENS BAS TEC TECNOLOGICO-S; PROFESSOR MAGISTERIO SUPERIOR-VISIT."],
        ["Situação funcional: preserve o código do DW. Aceitos: CDT-52, CDT-53, CDT-53-VIST. Se ausente, será inferido pelo cargo."],
        ["Exclusão: S/Exclusão permite cadastrar SIAPE novo. Outros motivos indicam encerramento e são ignorados. Em branco: conferir antes de importar."],
        ["Vínculos encerrados já na base serão listados para conferência e eventual exclusão individual. Nenhum cadastro é apagado automaticamente."],
        ["Nacionalidade visitante: BRASILEIRO ou ESTRANGEIRO. Obrigatória para visitantes; identifica se o limite é 24 ou 48 meses."],
        ["Escolaridade e Situação vínculo do DW podem permanecer no arquivo; serão ignoradas."],
        ["Jornada: 20 h sem; 40 h sem; Dedc exclus."],
        ["Fundamento da contratação (quando preenchido):", ...rules.fundamentos],
        ["Use valores nas células; fórmulas não serão importadas."],
      ]), "Instruções");
      XLSX.writeFile(workbook, "modelo-novos-professores-ufma.xlsx");
    } catch (error) { current.error = error.message; }
    finally { current.busy = ""; renderShell(); }
  }

  function downloadReport() {
    const cell = (value) => {
      let text = String(value ?? "");
      if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const rows = [["Linha", "Situação", ...rules.fields.map(([, label]) => label), "Detalhes"], ...current.entries.map((entry) => [entry.line, labels[entry.status], ...rules.fields.map(([name]) => entry.row[name]), entry.message])];
    const blob = new Blob(["\uFEFF", rows.map((row) => row.map(cell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "relatorio-importacao-professores.csv"; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return { open, render, bind, isOpen: () => Boolean(current) };
}
