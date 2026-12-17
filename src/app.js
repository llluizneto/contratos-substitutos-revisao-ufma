import { createImportUI } from "./import-ui.js?v=20261111-importacao";

const columns = [
  "ID",
  "MATRÍCULA SIAPE",
  "PROCESSO",
  "NOME_SERVIDOR",
  "CARGO",
  "DATA_INGRESSO_CARGO",
  "NOME_UORG",
  "JORNADA_TRABALHO",
  "SITUAÇÃO_FUNCIONAL",
  "6_MESES_2",
  "SIT_6_MESES",
  "12_MESES",
  "12_MESES_2",
  "SIT_12_MESES",
  "18_MESES_2",
  "SIT_18_MESES",
  "SIT_24_MESES",
  "VENCIMENTO",
  "VENCIMENTO_2",
  "PRAZOS_2",
  "NOTIFICAR_PRAZO",
  "NOTIFICAR_EXTINCAO",
  "OBSERVAÇÃO",
  "E-MAIL UNIDADE",
  "E-MAIL PESSOAL",
  "GERADOR VAGA",
  "FUNDAMENTO_CONTRATACAO",
  "DOCENTE_EFETIVO_RELACIONADO",
  "AFASTAMENTO_INICIO",
  "AFASTAMENTO_FIM",
  "NACIONALIDADE_VISITANTE",
  "HOJE",
  "Criado por",
  "__PowerAppsId__",
];

const choiceSets = {
  cargo: [
    "PROFESSOR MAGISTERIO SUPERIOR-",
    "PROFESSOR MAGISTERIO SUPERIOR",
    "PROFESSOR MAGISTERIO SUPERIOR-VISIT",
    "PROF ENS BAS TEC TECNOLOGICO-S",
  ],
  jornada: ["40 h sem", "40h sem", "20 h sem", "20h sem", "Dedc exclus"],
  situacaoFuncional: ["CDT-52", "CDT-53", "CDT-53-VIST"],
  situacaoMarco: ["RENOVADO", "VIGENTE", "PENDENTE DE SIT", "RESCISÃO", "EXTINTO"],
  fundamento: ["Vacância do cargo", "Afastamento ou licença", "Nomeação para cargo de direção", "Outra hipótese admitida"],
  situacaoFinal: ["VIGENTE", "EXTINTO"],
  simNao: ["SIM", "NÃO"],
  visitante: ["BRASILEIRO", "ESTRANGEIRO"],
};

const state = {
  rows: [],
  filteredRows: [],
  dataSource: "supabase",
  activeTab: "gestao",
  search: "",
  searchDraft: "",
  prazoFilter: "Todos",
  uorgFilter: "Todos",
  statusFilter: "Todos",
  panelPrazoFilter: "",
  panelSortBy: "vencimento",
  panelSortDir: "asc",
  selectedIds: new Set(),
  editing: null,
  sortBy: "NOME_SERVIDOR",
  sortDir: "asc",
  toast: "",
  user: null,
  inviteSession: null,
};

const app = document.querySelector("#app");
const importUI = createImportUI({ app, state, renderShell, refreshRows, normalizeRow, applyBusinessRules, escapeHtml });

init();

async function init() {
  const invite = new URLSearchParams(location.hash.slice(1));
  if (["invite", "recovery"].includes(invite.get("type")) && invite.get("access_token") && invite.get("refresh_token")) {
    state.inviteSession = { access_token: invite.get("access_token"), refresh_token: invite.get("refresh_token") };
    history.replaceState(null, "", location.pathname + location.search);
    renderInvite();
    return;
  }
  renderLogin(true);
  try {
    const session = await fetch("./api/auth", { cache: "no-store" });
    if (!session.ok) { renderLogin(); return; }
    state.user = (await session.json()).user;
    renderShell(true);
    state.rows = await loadRows();
    state.rows = state.rows.map((row) => applyBusinessRules(row));
    refreshRows();
    renderShell();
  } catch (error) {
    renderLogin(false, "Não foi possível carregar os dados. Tente entrar novamente.");
  }
}

function renderInvite(error = "") {
  app.innerHTML = `<main class="login-page"><section class="login-card">
    <img class="ufma-logo" src="${SacopsDashboard.logoUrl}" alt="Brasão oficial da Universidade Federal do Maranhão" width="72" height="88" referrerpolicy="no-referrer" /><p class="eyebrow">PROGEP/COSAP</p>
    <h1>Definir senha de acesso</h1><p>Escolha uma senha para acessar o controle de contratos.</p>
    <form data-invite-form>
      <label class="field"><span>Nova senha</span><input name="password" type="password" autocomplete="new-password" minlength="8" required /></label>
      <label class="field"><span>Confirme a senha</span><input name="confirm" type="password" autocomplete="new-password" minlength="8" required /></label>
      ${error ? `<p class="login-error" role="alert">${escapeHtml(error)}</p>` : ""}
      <button class="primary-button" type="submit">Concluir acesso</button>
    </form>
  </section></main>`;
  app.querySelector("[data-invite-form]").addEventListener("submit", acceptInvite);
}

async function acceptInvite(event) {
  event.preventDefault();
  const data = new FormData(event.target);
  if (data.get("password") !== data.get("confirm")) return renderInvite("As senhas não conferem.");
  event.target.querySelector("button").disabled = true;
  try {
    const response = await fetch("./api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "accept-invite", ...state.inviteSession, password: data.get("password") }) });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Não foi possível concluir o convite.");
    state.inviteSession = null;
    state.user = payload.user;
    renderShell(true);
    state.rows = (await loadRows()).map(applyBusinessRules);
    refreshRows();
    renderShell();
  } catch (error) { renderInvite(error.message); }
}

function renderLogin(loading = false, error = "") {
  app.innerHTML = `<main class="login-page"><section class="login-card">
    <img class="ufma-logo" src="${SacopsDashboard.logoUrl}" alt="Brasão oficial da Universidade Federal do Maranhão" width="72" height="88" referrerpolicy="no-referrer" /><p class="eyebrow">PROGEP/COSAP</p>
    <h1>Controle de contratos</h1><p>Acesso da equipe responsável pelo acompanhamento de professores substitutos e visitantes.</p>
    ${loading ? loadingMarkup() : `<form data-login-form>
      <label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="username" required /></label>
      <label class="field"><span>Senha</span><input name="password" type="password" autocomplete="current-password" required /></label>
      ${error ? `<p class="login-error" role="alert">${escapeHtml(error)}</p>` : ""}
      <button class="primary-button" type="submit">Entrar</button>
    </form>`}
    <a href="./painel-publico.html">Ver painel público</a>
  </section></main>`;
  app.querySelector("[data-login-form]")?.addEventListener("submit", login);
}

async function login(event) {
  event.preventDefault();
  event.target.querySelector("button").disabled = true;
  const data = new FormData(event.target);
  try {
    const response = await fetch("./api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: data.get("email"), password: data.get("password") }) });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Não foi possível entrar.");
    state.user = payload.user;
    renderShell(true);
    state.rows = (await loadRows()).map(applyBusinessRules);
    refreshRows();
    renderShell();
  } catch (error) { renderLogin(false, error.message); }
}

async function logout() {
  await fetch("./api/auth", { method: "DELETE" });
  state.user = null;
  state.rows = [];
  state.editing = null;
  renderLogin();
}

async function loadRows() {
    const response = await fetch("./api/contracts", { cache: "no-store" });
    if (!response.ok) throw new Error(await response.text());
    const payload = await response.json();
    state.dataSource = "supabase";
    return (payload.rows || []).map(normalizeRow);
}

function renderShell(loading = false) {
  app.innerHTML = `
    <div class="layout" ${importUI.isOpen() ? "inert" : ""}>
      <aside class="sidebar">
        <div class="brand">
          <img class="ufma-logo" src="${SacopsDashboard.logoUrl}" alt="Brasão oficial da Universidade Federal do Maranhão" width="72" height="88" referrerpolicy="no-referrer" />
          <div>
            <strong>SACOPS</strong>
            <span>Professores substitutos e visitantes</span>
          </div>
        </div>
        <nav class="tabs" aria-label="Navegação principal">
          ${navButton("gestao", icon("table"), "Gestão")}
          ${navButton("avisos", icon("mail"), "Avisos")}
          ${navButton("painel", icon("chart"), "Painel")}
          ${navButton("regras", icon("rules"), "Regras")}
        </nav>
      </aside>
      <main class="main">
        <header class="topbar">
          <div>
            <p class="eyebrow">PROGEP/COSAP</p>
            <h1 class="app-title">SACOPS - Sistema de Acompanhamento de Contratos de Professores Substitutos</h1>
          </div>
          <div class="top-actions">
            <span class="user-email">${escapeHtml(state.user?.email || "")}</span>
            <button class="secondary-button" data-action="logout">Sair</button>
            <button class="icon-button" data-action="export" title="Exportar Excel">${icon("download")}</button>
            <button class="secondary-button" data-action="import-excel" ${loading ? "disabled" : ""}>Importar Excel</button>
            <button class="primary-button" data-action="new">${icon("plus")} Novo servidor</button>
          </div>
        </header>
        <section id="content">${loading ? loadingMarkup() : renderContent()}</section>
      </main>
    </div>
    ${state.editing ? renderEditor() : ""}
    ${importUI.render()}
    ${state.toast ? `<div class="toast">${escapeHtml(state.toast)}</div>` : ""}
  `;

  bindEvents();
}

function renderContent() {
  if (state.activeTab === "painel") return renderPanel();
  if (state.activeTab === "avisos") return renderAlerts();
  if (state.activeTab === "regras") return renderRules();
  return renderManagement();
}

function renderManagement() {
  const stats = getStats(state.rows);
  const uorgOptions = ["Todos", ...unique(state.rows.map((row) => row.NOME_UORG).filter(Boolean)).slice(0, 220)];
  const prazoOptions = ["Todos", ...unique(state.rows.map((row) => row.PRAZOS_2).filter(Boolean))];
  const statusOptions = ["Todos", ...unique(state.rows.map((row) => row.SITUAÇÃO_FUNCIONAL).filter(Boolean))];

  return `
    <section class="metrics">
      ${metricCard("Registros", stats.total, "Base de acompanhamento")}
      ${metricCard("A renovar", stats.toRenew, "Até 30 dias")}
      ${metricCard("Extinção", stats.toExpire, "Aviso final")}
      ${metricCard("Visitantes", stats.visitors, "24 ou 48 meses")}
    </section>

    <section class="toolbar">
      <div class="search-control">
        <label class="search-field">
          ${icon("search")}
          <input data-search-input value="${escapeAttr(
            state.searchDraft,
          )}" placeholder="Digite a palavra completa e pressione Enter" />
        </label>
        <button class="secondary-button search-button" data-action="apply-search">${icon("search")} Pesquisar</button>
      </div>
      ${selectFilter("prazoFilter", "Prazo", prazoOptions, state.prazoFilter)}
      ${selectFilter("statusFilter", "Vínculo", statusOptions, state.statusFilter)}
      ${selectFilter("uorgFilter", "Subunidade", uorgOptions, state.uorgFilter)}
    </section>

    <section class="workbench">
      <div class="table-header">
        <strong>${state.filteredRows.length} contratos</strong>
        <span>${state.selectedIds.size} selecionados</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th><input type="checkbox" data-action="toggle-all" ${state.selectedIds.size && state.selectedIds.size === state.filteredRows.length ? "checked" : ""}/></th>
              ${sortableTh("NOME_SERVIDOR", "Nome")}
              ${sortableTh("GERADOR VAGA", "Gerador")}
              ${sortableTh("DATA_INGRESSO_CARGO", "Ingresso")}
              <th>Renovações</th>
              ${sortableTh("VENCIMENTO_2", "Vencimento")}
              ${sortableTh("PRAZOS_2", "Prazo")}
              <th>Avisos</th>
              <th class="actions-heading">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${state.filteredRows.map(renderRow).join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderRow(row) {
  const id = row.__PowerAppsId__ || row.ID;
  const classification = classifyRow(row);
  return `
    <tr class="${classification.isUrgent ? "urgent-row" : ""}">
      <td><input type="checkbox" data-action="select-row" data-id="${escapeAttr(id)}" ${state.selectedIds.has(id) ? "checked" : ""}/></td>
      <td>
        <button class="link-cell" data-action="edit" data-id="${escapeAttr(id)}">
          <strong>${ContractPresentation.isNewContract(row) ? '<em class="new-contract-badge">NOVO CONTRATO</em> ' : ""}${escapeHtml(row.NOME_SERVIDOR || "Sem nome")}</strong>
          <span>${escapeHtml(row["MATRÍCULA SIAPE"] || "SIAPE não informado")} · ${escapeHtml(row.SITUAÇÃO_FUNCIONAL || "")}</span>
        </button>
      </td>
      <td>${escapeHtml(row["GERADOR VAGA"] || "-")}</td>
      <td>${escapeHtml(row.DATA_INGRESSO_CARGO || "-")}</td>
      <td>${timeline(row)}</td>
      <td>${escapeHtml(row.VENCIMENTO_2 || row.VENCIMENTO || "-")}</td>
      <td>${badge(row.PRAZOS_2 || classification.label, classification.tone)}</td>
      <td>
        ${renderContractNotice(row)}
      </td>
      <td class="actions-cell">
        <button type="button" class="icon-button small danger" data-action="delete-row" data-id="${escapeAttr(id)}"
          aria-label="Excluir contrato de ${escapeAttr(row.NOME_SERVIDOR || "servidor sem nome")}" title="Excluir contrato">
          ${icon("trash")}
        </button>
      </td>
    </tr>
  `;
}

function renderEditor() {
  const row = applyBusinessRules({ ...state.editing });
  const isVisitor = isVisitorContract(row);
  const maxMonths = getMaxMonths(row);
  return `
    <div class="modal-backdrop" data-action="close-editor">
      <form class="editor" data-editor>
        <header class="editor-header">
          <button type="button" class="icon-button" data-action="close-editor" title="Fechar">${icon("close")}</button>
          <div>
            <p class="eyebrow">${row.ID ? "Editar servidor" : "Novo servidor"}</p>
            <h2>${escapeHtml(row.NOME_SERVIDOR || "Cadastro de professor")}</h2>
          </div>
          <button type="submit" class="primary-button">${icon("save")} Salvar</button>
        </header>

        <div class="editor-body">
          <section class="form-grid">
            ${field("PROCESSO", "Processo SEI de contratação", row.PROCESSO, "text")}
            ${field("MATRÍCULA SIAPE", "SIAPE", row["MATRÍCULA SIAPE"], "number")}
            ${field("NOME_SERVIDOR", "Nome", row.NOME_SERVIDOR, "text", true)}
            ${selectField("CARGO", "Cargo", row.CARGO, choiceSets.cargo, true)}
            ${field("DATA_INGRESSO_CARGO", "Data de início de exercício", row.DATA_INGRESSO_CARGO, "date", true)}
            ${selectField("JORNADA_TRABALHO", "Jornada de trabalho", row.JORNADA_TRABALHO, choiceSets.jornada)}
            ${selectField("SITUAÇÃO_FUNCIONAL", "Situação funcional", row.SITUAÇÃO_FUNCIONAL, choiceSets.situacaoFuncional)}
            ${field("NOME_UORG", "Subunidade acadêmica", row.NOME_UORG, "text")}
            ${field("E-MAIL UNIDADE", "E-mail da unidade", row["E-MAIL UNIDADE"], "email")}
            ${field("E-MAIL PESSOAL", "E-mail pessoal", row["E-MAIL PESSOAL"], "email")}
            ${field("GERADOR VAGA", "Gerador da vaga", row["GERADOR VAGA"], "text", true)}
            ${selectField("FUNDAMENTO_CONTRATACAO", "Fundamento da contratação", row.FUNDAMENTO_CONTRATACAO, choiceSets.fundamento)}
            ${row.FUNDAMENTO_CONTRATACAO ? docenteField(row) : ""}
            ${row.FUNDAMENTO_CONTRATACAO && row.FUNDAMENTO_CONTRATACAO !== "Vacância do cargo" ? field("AFASTAMENTO_INICIO", "Início do afastamento/licença (se aplicável)", row.AFASTAMENTO_INICIO, "date") : ""}
            ${row.FUNDAMENTO_CONTRATACAO && row.FUNDAMENTO_CONTRATACAO !== "Vacância do cargo" ? field("AFASTAMENTO_FIM", "Fim do afastamento/licença (se aplicável)", row.AFASTAMENTO_FIM, "date") : ""}
            ${field("OBSERVAÇÃO", "Observação", row.OBSERVAÇÃO, "textarea")}
          </section>

          <section class="contract-card">
            <div class="contract-summary">
              <div>
                <span>Tipo de contrato</span>
                <strong>${isVisitor ? "Professor visitante" : "Professor contratado"}</strong>
              </div>
              <label class="${isVisitor ? "" : "muted-control"}">
                Nacionalidade
                <select name="NACIONALIDADE_VISITANTE" ${isVisitor ? "" : "disabled"}>
                  ${choiceSets.visitante.map((option) => optionTag(option, row.NACIONALIDADE_VISITANTE || "BRASILEIRO")).join("")}
                </select>
              </label>
              <div>
                <span>Limite aplicado</span>
                <strong>${maxMonths} meses</strong>
              </div>
            </div>

            <div class="milestones">
              ${milestoneEditor(row, "6_MESES_2", "SIT_6_MESES", "6 meses")}
              ${milestoneEditor(row, "12_MESES_2", "SIT_12_MESES", "12 meses")}
              ${milestoneEditor(row, "18_MESES_2", "SIT_18_MESES", "18 meses")}
              ${milestoneEditor(row, "VENCIMENTO_2", "SIT_24_MESES", `${maxMonths} meses`, choiceSets.situacaoFinal)}
            </div>

            <div class="status-grid">
              ${computedField("Prazo", row.PRAZOS_2 || "-")}
              ${computedField("Notificar prazo", row.NOTIFICAR_PRAZO || "NÃO")}
              ${computedField("Notificar extinção", row.NOTIFICAR_EXTINCAO || "NÃO")}
            </div>
          </section>
        </div>
      </form>
    </div>
  `;
}

function renderContractNotice(row) {
  const notice = ContractPresentation.noticeFor(row, getMaxMonths(row));
  if (!notice) return '<span class="contract-notice-empty" aria-label="Data de ingresso não informada">—</span>';
  return `<time class="contract-notice ${notice.resolved ? "resolved" : "pending"}" title="${escapeAttr(notice.label)}" aria-label="${escapeAttr(notice.label)}" datetime="${notice.date.split("/").reverse().join("-")}">${escapeHtml(notice.date)}</time>`;
}

function renderAlerts() {
  const alerts = state.rows
    .map((row) => ({ row, classification: classifyRow(row) }))
    .filter((item) => item.row.NOTIFICAR_PRAZO === "SIM" || item.row.NOTIFICAR_EXTINCAO === "SIM" || item.classification.isUrgent)
    .sort((a, b) => parseDate(a.row.VENCIMENTO_2) - parseDate(b.row.VENCIMENTO_2));

  return `
    <section class="page-section">
      <div class="section-title">
        <div>
          <p class="eyebrow">Disparo de e-mails</p>
          <h2>Contratos em ponto de atenção</h2>
        </div>
        <button class="primary-button" data-action="copy-mails">${icon("copy")} Copiar e-mails</button>
      </div>
      <div class="alert-list">
        ${alerts
          .map(
            ({ row, classification }) => `
              <article class="alert-item">
                <div>
                  <strong>${escapeHtml(row.NOME_SERVIDOR || "Sem nome")}</strong>
                  <span>${escapeHtml(row.NOME_UORG || "Subunidade não informada")}</span>
                </div>
                ${badge(row.PRAZOS_2 || classification.label, classification.tone)}
                <div class="mail-grid">
                  <span>${escapeHtml(row["E-MAIL UNIDADE"] || "sem e-mail da unidade")}</span>
                  <span>${escapeHtml(row["E-MAIL PESSOAL"] || "sem e-mail pessoal")}</span>
                </div>
              </article>
            `,
          )
          .join("") || emptyState("Nenhum contrato exige aviso agora.")}
      </div>
    </section>
  `;
}

function renderPanel() {
  const dashboard = buildDashboardData(state.rows);
  const summary = SacopsDashboard.aggregate(state.rows);
  return `
    <section class="panel-section">
      <div class="ds-toolbar">
        <span class="eyebrow">Painel interno de acompanhamento</span>
        <div class="top-actions">
          <a class="secondary-button" href="./painel-publico" target="_blank" rel="noopener">Abrir painel público ↗</a>
          <button class="secondary-button" data-tab="gestao">${icon("table")} Ver contratos</button>
        </div>
      </div>
      ${SacopsDashboard.render(summary, { activePrazo: state.panelPrazoFilter })}
      <section class="ds-private-section">
        <p class="eyebrow">Uso exclusivo da equipe</p><h2>Detalhamento operacional</h2>
        <div class="dashboard-grid">
          <article class="dashboard-card detail-wide">
            <div class="card-heading"><div><span>Controle por prazo</span><strong>${state.panelPrazoFilter ? `Relação: ${escapeHtml(state.panelPrazoFilter)}` : "Selecione uma barra do gráfico de prazos"}</strong></div>
              <div class="sort-actions">
                ${state.panelPrazoFilter ? `<button class="secondary-button compact" data-action="clear-panel-prazo">Limpar</button>` : ""}
                ${sortControl("nome", "Nome")}${sortControl("vencimento", "Vencimento")}${sortControl("dias", "Dias")}${sortControl("email", "E-mail")}
              </div>
            </div>${renderPrazoDetails(dashboard.selectedPrazoRows, state.panelPrazoFilter)}
          </article>
          <article class="dashboard-card"><div class="card-heading"><strong>Avisos e cadastro</strong></div><div class="notice-dashboard">${dashboard.notices.map((item) => `<div><span>${escapeHtml(item.label)}</span><strong>${item.value}</strong></div>`).join("")}</div></article>
          <article class="dashboard-card wide"><div class="card-heading"><strong>Próximos vencimentos · relação nominal</strong></div>${renderUpcomingList(dashboard.upcoming)}</article>
          <article class="dashboard-card"><div class="card-heading"><strong>Qualidade dos contatos</strong></div>${renderDataQuality(dashboard)}</article>
        </div>
      </section>
    </section>`;
}

function buildDashboardData(rows) {
  const today = stripTime(new Date());
  const decorated = rows.map((row) => {
    const classification = classifyRow(row);
    const expiration = parseDate(row.VENCIMENTO_2 || row.VENCIMENTO);
    return {
      row,
      classification,
      expiration,
      daysToExpiration: expiration ? diffDays(today, expiration) : null,
    };
  });

  const total = rows.length;
  const prazoOrder = [
    "6 MESES",
    "12 MESES",
    "18 MESES",
    "24 MESES",
    "30 MESES",
    "36 MESES",
    "42 MESES",
    "48 MESES",
    "VISITANTE",
    "VENCEU",
    "RESCISÃO",
    "EXTINTO",
    "CONTRATO ENCERRADO",
  ];
  const selectedPrazoRows = state.panelPrazoFilter
    ? decorated
        .filter((item) => getPrazoLabel(item.row) === state.panelPrazoFilter)
        .sort(comparePanelRows)
    : [];

  return {
    total,
    attention: decorated.filter((item) => item.classification.isUrgent).length,
    visitors: rows.filter(isVisitorContract).length,
    withUnitEmail: rows.filter((row) => row["E-MAIL UNIDADE"]).length,
    withPersonalEmail: rows.filter((row) => row["E-MAIL PESSOAL"]).length,
    withoutUnitEmail: rows.filter((row) => !row["E-MAIL UNIDADE"]).length,
    withoutPersonalEmail: rows.filter((row) => !row["E-MAIL PESSOAL"]).length,
    byPrazo: countBy(rows, getPrazoLabel, prazoOrder),
    byStatus: countBy(rows, (row) => row.SITUAÇÃO_FUNCIONAL || "Não informado"),
    byFundamento: countBy(rows, (row) => row.FUNDAMENTO_CONTRATACAO || "Não informado"),
    byUnit: countBy(rows, (row) => row.NOME_UORG || "Não informado").slice(0, 8),
    selectedPrazoRows,
    notices: [
      { label: "Notificar prazo", value: rows.filter((row) => row.NOTIFICAR_PRAZO === "SIM").length },
      { label: "Notificar extinção", value: rows.filter((row) => row.NOTIFICAR_EXTINCAO === "SIM").length },
      { label: "Rescisões", value: rows.filter((row) => (row.PRAZOS_2 || "").includes("RESCIS")).length },
      { label: "Sem e-mail unidade", value: rows.filter((row) => !row["E-MAIL UNIDADE"]).length },
    ],
    upcoming: decorated
      .filter((item) => item.expiration && item.daysToExpiration >= 0)
      .sort((a, b) => a.expiration - b.expiration)
      .slice(0, 10),
  };
}

function renderBarChart(items, total, options = {}) {
  if (!items.length) return emptyState("Sem dados para exibir.");
  const max = Math.max(...items.map((item) => item.count), 1);
  return `
    <div class="bar-chart">
      ${items
        .map((item) => {
          const percentOfTotal = total ? Math.round((item.count / total) * 100) : 0;
          const width = Math.max(4, Math.round((item.count / max) * 100));
          const isActive = item.label === options.activeLabel;
          const attrs = options.action
            ? `role="button" tabindex="0" data-action="${options.action}" data-prazo="${escapeAttr(item.label)}"`
            : "";
          return `
            <div class="bar-row ${options.action ? "clickable" : ""} ${isActive ? "active" : ""}" ${attrs}>
              <div class="bar-label">
                <strong>${escapeHtml(item.label)}</strong>
                <span>${item.count} · ${percentOfTotal}%</span>
              </div>
              <div class="bar-track"><span style="width: ${width}%"></span></div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderPrazoDetails(items, prazoLabel) {
  if (!prazoLabel) {
    return `<div class="empty-state compact">Clique em uma categoria de prazo para ver a relação nominal.</div>`;
  }

  if (!items.length) {
    return emptyState("Nenhum contrato encontrado para este prazo.");
  }

  return `
    <div class="prazo-detail-list">
      <div class="prazo-detail-summary">
        <strong>${items.length} contratos</strong>
        <span>${escapeHtml(prazoLabel)}</span>
      </div>
      ${items
        .map(({ row, classification, daysToExpiration }) => `
          <button class="prazo-detail-item" data-action="edit" data-id="${escapeAttr(row.__PowerAppsId__ || row.ID)}">
            <div>
              <strong>${escapeHtml(row.NOME_SERVIDOR || "Sem nome")}</strong>
              <span>${escapeHtml(row.NOME_UORG || "Subunidade não informada")}</span>
            </div>
            <div>
              <span>Vencimento</span>
              <strong>${escapeHtml(row.VENCIMENTO_2 || row.VENCIMENTO || "-")}</strong>
            </div>
            <div>
              <span>E-mails</span>
              <strong>${escapeHtml(formatEmailStatus(row))}</strong>
            </div>
            ${badge(row.PRAZOS_2 || classification.label, classification.tone)}
            <span class="days-chip">${daysToExpiration === null ? "-" : daysToExpiration < 0 ? "vencido" : `${daysToExpiration} dias`}</span>
          </button>
        `)
        .join("")}
    </div>
  `;
}

function sortControl(key, label) {
  const active = state.panelSortBy === key;
  const marker = active ? (state.panelSortDir === "asc" ? "↑" : "↓") : "";
  return `<button class="secondary-button compact ${active ? "active-sort" : ""}" data-action="panel-sort" data-sort="${key}">${label} ${marker}</button>`;
}

function comparePanelRows(a, b) {
  let result = 0;
  if (state.panelSortBy === "nome") {
    result = String(a.row.NOME_SERVIDOR || "").localeCompare(String(b.row.NOME_SERVIDOR || ""), "pt-BR");
  } else if (state.panelSortBy === "dias") {
    result = (a.daysToExpiration ?? 99999) - (b.daysToExpiration ?? 99999);
  } else if (state.panelSortBy === "email") {
    result = formatEmailStatus(a.row).localeCompare(formatEmailStatus(b.row), "pt-BR");
  } else {
    const timeA = a.expiration ? a.expiration.getTime() : Number.MAX_SAFE_INTEGER;
    const timeB = b.expiration ? b.expiration.getTime() : Number.MAX_SAFE_INTEGER;
    result = timeA - timeB;
  }
  return result * (state.panelSortDir === "asc" ? 1 : -1);
}

function renderUpcomingList(items) {
  if (!items.length) return emptyState("Nenhum vencimento futuro encontrado.");
  return `
    <div class="upcoming-list">
      ${items
        .map(({ row, classification, daysToExpiration }) => `
          <button class="upcoming-item" data-action="edit" data-id="${escapeAttr(row.__PowerAppsId__ || row.ID)}">
            <div>
              <strong>${escapeHtml(row.NOME_SERVIDOR || "Sem nome")}</strong>
              <span>${escapeHtml(row.NOME_UORG || "Subunidade não informada")}</span>
            </div>
            <div>
              <strong>${escapeHtml(row.VENCIMENTO_2 || row.VENCIMENTO)}</strong>
              <span>${daysToExpiration === 0 ? "vence hoje" : `${daysToExpiration} dias`}</span>
            </div>
            ${badge(row.PRAZOS_2 || classification.label, classification.tone)}
          </button>
        `)
        .join("")}
    </div>
  `;
}

function renderCompactRanking(items) {
  if (!items.length) return emptyState("Sem subunidades cadastradas.");
  return `
    <div class="compact-ranking">
      ${items
        .map(
          (item, index) => `
            <div>
              <span>${index + 1}</span>
              <strong>${escapeHtml(item.label)}</strong>
              <em>${item.count}</em>
            </div>
          `,
        )
        .join("")}
    </div>
  `;
}

function renderDataQuality(dashboard) {
  const unitPercent = dashboard.total ? Math.round((dashboard.withUnitEmail / dashboard.total) * 100) : 0;
  const personalPercent = dashboard.total ? Math.round((dashboard.withPersonalEmail / dashboard.total) * 100) : 0;
  return `
    <div class="quality-list">
      <div>
        <span>E-mail da unidade</span>
        <strong>${dashboard.withUnitEmail}/${dashboard.total}</strong>
        <div class="bar-track"><span style="width: ${unitPercent}%"></span></div>
      </div>
      <div>
        <span>E-mail pessoal</span>
        <strong>${dashboard.withPersonalEmail}/${dashboard.total}</strong>
        <div class="bar-track personal"><span style="width: ${personalPercent}%"></span></div>
      </div>
      <p>${dashboard.withoutUnitEmail} contratos sem e-mail institucional e ${dashboard.withoutPersonalEmail} sem e-mail pessoal.</p>
    </div>
  `;
}

function countBy(rows, selector, preferredOrder = []) {
  const counts = new Map();
  rows.forEach((row) => {
    const label = String(selector(row) || "Não informado").trim();
    counts.set(label, (counts.get(label) || 0) + 1);
  });

  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => {
      const indexA = preferredOrder.indexOf(a.label);
      const indexB = preferredOrder.indexOf(b.label);
      if (indexA >= 0 || indexB >= 0) {
        if (indexA < 0) return 1;
        if (indexB < 0) return -1;
        return indexA - indexB;
      }
      return b.count - a.count || a.label.localeCompare(b.label, "pt-BR");
    });
}

function renderRules() {
  return `
    <section class="page-section rules-page">
      <div class="section-title">
        <div>
          <p class="eyebrow">Regras de negócio</p>
          <h2>Motor de prazos do aplicativo</h2>
        </div>
      </div>
      <div class="rules-grid">
        ${ruleCard("Contratado", "Renova a cada seis meses, com limite de vinte e quatro meses.")}
        ${ruleCard("Visitante brasileiro", "Contrato de até vinte e quatro meses, tratado como visitante quando cargo ou vínculo indica VISIT.")}
        ${ruleCard("Visitante estrangeiro", "Contrato de até quarenta e oito meses quando marcado como estrangeiro na edição.")}
        ${ruleCard("Aviso de prazo", "Quando faltam até trinta dias para termo aditivo de renovação não renovado, NOTIFICAR_PRAZO muda para SIM.")}
        ${ruleCard("Extinção", "Quando faltam até trinta dias para o limite final do contrato, NOTIFICAR_EXTINCAO muda para SIM.")}
        ${ruleCard("Campos calculados", "Prazo, Notificar prazo e Notificar extinção são atualizados automaticamente pela data de início, vínculo, cargo e situações dos marcos.")}
      </div>
    </section>
  `;
}

function bindEvents() {
  importUI.bind();
  app.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      state.activeTab = button.dataset.tab;
      renderShell();
    });
  });

  app.querySelectorAll("[data-filter]").forEach((input) => {
    input.addEventListener("input", () => {
      state[input.dataset.filter] = input.value;
      refreshRows();
      renderShell();
    });
  });

  const searchInput = app.querySelector("[data-search-input]");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      state.searchDraft = searchInput.value;
    });
    searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        applySearch();
      }
    });
  }

  app.querySelectorAll("[data-sort]").forEach((button) => {
    button.addEventListener("click", () => {
      if (state.sortBy === button.dataset.sort) {
        state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      } else {
        state.sortBy = button.dataset.sort;
        state.sortDir = "asc";
      }
      refreshRows();
      renderShell();
    });
  });

  app.querySelectorAll("[data-action]").forEach((el) => {
    el.addEventListener("click", handleAction);
    if (el.getAttribute("role") === "button") {
      el.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          handleAction(event);
        }
      });
    }
  });

  const editor = app.querySelector("[data-editor]");
  if (editor) {
    editor.addEventListener("submit", saveEditor);
    editor.querySelectorAll("input, select, textarea").forEach((input) => {
      input.addEventListener("change", updateEditingFromForm);
    });
  }
}

function handleAction(event) {
  const actionEl = event.target.closest("[data-action]");
  if (!actionEl) return;
  const action = actionEl.dataset.action;
  const id = actionEl.dataset.id;

  if (action === "new") {
    state.editing = buildNewRow();
    renderShell();
  }
  if (action === "edit") {
    state.editing = { ...findRow(id) };
    renderShell();
  }
  if (action === "close-editor" && (event.target === actionEl || actionEl.classList.contains("icon-button"))) {
    state.editing = null;
    renderShell();
  }
  if (action === "select-row") {
    id && (actionEl.checked ? state.selectedIds.add(id) : state.selectedIds.delete(id));
  }
  if (action === "toggle-all") {
    state.selectedIds = actionEl.checked ? new Set(state.filteredRows.map((row) => row.__PowerAppsId__ || row.ID)) : new Set();
    renderShell();
  }
  if (action === "delete-row") void deleteContract(id);
  if (action === "export") exportExcel();
  if (action === "import-excel") importUI.open();
  if (action === "logout") logout();
  if (action === "apply-search") applySearch();
  if (action === "copy-mails") copyAlertEmails();
  if (action === "panel-prazo") {
    state.panelPrazoFilter = actionEl.dataset.prazo || "";
    renderShell();
  }
  if (action === "clear-panel-prazo") {
    state.panelPrazoFilter = "";
    renderShell();
  }
  if (action === "panel-sort") {
    const key = actionEl.dataset.sort;
    if (state.panelSortBy === key) {
      state.panelSortDir = state.panelSortDir === "asc" ? "desc" : "asc";
    } else {
      state.panelSortBy = key;
      state.panelSortDir = "asc";
    }
    renderShell();
  }
}

function applySearch() {
  state.search = state.searchDraft.trim();
  refreshRows();
  renderShell();
}

async function saveEditor(event) {
  event.preventDefault();
  const updated = applyBusinessRules(readEditorForm());
  if (!updated.NOME_SERVIDOR || !updated.DATA_INGRESSO_CARGO) {
    showToast("Informe nome e data de início para salvar.");
    return;
  }

  let rowToStore = updated;
  state.editing = updated;
  try {
    rowToStore = await saveRow(updated);
  } catch (error) {
    console.warn("Não foi possível salvar no Supabase.", error);
    if (state.dataSource === "supabase") {
      showToast(error.message || "Não consegui salvar no Supabase. Tente novamente.");
      return;
    }
  }

  const key = updated.__PowerAppsId__ || updated.ID;
  const existingIndex = state.rows.findIndex((row) => (row.__PowerAppsId__ || row.ID) === key);
  if (existingIndex >= 0) state.rows[existingIndex] = rowToStore;
  else state.rows.unshift(rowToStore);

  state.editing = null;
  persist();
  refreshRows();
  showToast(state.dataSource === "supabase" ? "Contrato salvo no Supabase." : "Contrato salvo localmente.");
}

async function saveRow(row) {
  if (state.dataSource !== "supabase") return row;
  const response = await fetch("./api/contracts", {
    method: row.ID ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(row),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || "Não foi possível salvar o contrato.");
  }
  const payload = await response.json();
  return normalizeRow(payload.row || row);
}

async function deleteContract(id) {
  const row = findRow(id);
  if (!row) return showToast("Contrato não encontrado. Atualize a página e tente novamente.");
  if (!window.confirm(`Tem certeza de que deseja excluir o contrato de ${row.NOME_SERVIDOR || "este servidor"}? Esta ação não pode ser desfeita.`)) return;

  const button = [...app.querySelectorAll('[data-action="delete-row"]')].find((item) => item.dataset.id === id);
  if (button) button.disabled = true;
  try {
    const response = await fetch(`./api/contracts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Não foi possível excluir o contrato.");
    state.rows = state.rows.filter((item) => (item.__PowerAppsId__ || item.ID) !== id);
    state.selectedIds.delete(id);
    refreshRows();
    showToast("Contrato excluído.");
  } catch (error) {
    if (button) button.disabled = false;
    showToast(error.message || "Não foi possível excluir o contrato.");
  }
}

function updateEditingFromForm(event) {
  const previousIsVisitor = isVisitorContract(state.editing || {});
  const previousMaxMonths = getMaxMonths(state.editing || {});
  const updated = readEditorForm();
  const shouldRefreshContractSummary =
    previousIsVisitor !== isVisitorContract(updated) || previousMaxMonths !== getMaxMonths(updated);
  const changedField = event?.target?.name;
  const shouldRecalculate = [
    "CARGO",
    "SITUAÇÃO_FUNCIONAL",
    "NACIONALIDADE_VISITANTE",
    "DATA_INGRESSO_CARGO",
    "SIT_6_MESES",
    "SIT_12_MESES",
    "SIT_18_MESES",
    "SIT_24_MESES",
  ].includes(changedField);

  state.editing = shouldRecalculate ? applyBusinessRules(updated) : updated;
  if (shouldRefreshContractSummary || shouldRecalculate || changedField === "FUNDAMENTO_CONTRATACAO") renderShell();
}

function readEditorForm() {
  const form = app.querySelector("[data-editor]");
  if (!form) return state.editing;
  const data = new FormData(form);
  const row = { ...state.editing };
  for (const [key, value] of data.entries()) row[key] = fromInputDate(value);
  if (row.FUNDAMENTO_CONTRATACAO === "Vacância do cargo") {
    row.AFASTAMENTO_INICIO = "";
    row.AFASTAMENTO_FIM = "";
  }
  return row;
}

function updateRow(id, updater) {
  const index = state.rows.findIndex((row) => (row.__PowerAppsId__ || row.ID) === id);
  if (index < 0) return;
  state.rows[index] = updater({ ...state.rows[index] });
  persist();
  refreshRows();
  showToast("Contrato atualizado.");
}

function applyBusinessRules(row) {
  const start = parseDate(row.DATA_INGRESSO_CARGO);
  if (!start) return row;

  const maxMonths = getMaxMonths(row);
  const renewalMonths = Array.from({ length: Math.max(0, Math.floor(maxMonths / 6) - 1) }, (_, index) => (index + 1) * 6);
  row["6_MESES_2"] = formatDate(addMonths(start, 6));
  row["12_MESES"] = formatDate(addMonths(start, 12));
  row["12_MESES_2"] = formatDate(addMonths(start, 12));
  row["18_MESES_2"] = formatDate(addMonths(start, 18));
  row.VENCIMENTO = formatDate(addMonths(start, maxMonths));
  row.VENCIMENTO_2 = formatDate(addMonths(start, maxMonths));
  row.HOJE = formatDate(new Date());

  const terminal = getTerminalStatus(row);
  if (terminal) {
    row.PRAZOS_2 = terminal;
    row.NOTIFICAR_PRAZO = "NÃO";
    row.NOTIFICAR_EXTINCAO = "NÃO";
    return row;
  }

  const today = stripTime(new Date());
  const finalDate = addMonths(start, maxMonths);
  const daysToEnd = diffDays(today, finalDate);

  if (daysToEnd < 0) {
    row.PRAZOS_2 = "VENCEU";
    row.NOTIFICAR_PRAZO = "NÃO";
    row.NOTIFICAR_EXTINCAO = "NÃO";
    return row;
  }

  const renewalSchedule = renewalMonths
    .map((months) => ({
      months,
      date: addMonths(start, months),
      days: diffDays(today, addMonths(start, months)),
      status: getMilestoneStatus(row, months),
    }));

  const renewalAlert = renewalSchedule.find((item) => item.days <= 30 && !isMilestoneClosed(item.status));
  const upcomingRenewal = renewalSchedule.find((item) => item.days >= 0 && !isMilestoneClosed(item.status));
  const lastRenewed = [...renewalSchedule].reverse().find((item) => isRenewed(item.status));

  const reference = lastRenewed || renewalAlert || upcomingRenewal;
  row.NOTIFICAR_PRAZO = renewalAlert ? "SIM" : "NÃO";
  row.NOTIFICAR_EXTINCAO = daysToEnd <= 30 ? "SIM" : "NÃO";
  row.PRAZOS_2 = reference ? `${reference.months} MESES` : isVisitorContract(row) ? "VISITANTE" : `${maxMonths} MESES`;

  return row;
}

function getMilestoneStatus(row, months) {
  const map = {
    6: "SIT_6_MESES",
    12: "SIT_12_MESES",
    18: "SIT_18_MESES",
    24: "SIT_24_MESES",
  };
  return row[map[months]] || "";
}

function isMilestoneClosed(status) {
  return ["RENOVADO", "EXTINTO", "ENCERRADO", "RESCISÃO"].includes(String(status || "").toUpperCase());
}

function isRenewed(status) {
  return String(status || "").toUpperCase() === "RENOVADO";
}

function getTerminalStatus(row) {
  const renewalStatuses = [row.SIT_6_MESES, row.SIT_12_MESES, row.SIT_18_MESES]
    .map((status) => String(status || "").toUpperCase());
  const finalStatus = String(row.SIT_24_MESES || "").toUpperCase();
  if (renewalStatuses.includes("RESCISÃO")) return "RESCISÃO";
  if (renewalStatuses.includes("EXTINTO") || finalStatus === "EXTINTO") return "EXTINTO";
  if (renewalStatuses.includes("ENCERRADO")) return "CONTRATO ENCERRADO";
  return "";
}

function classifyRow(row) {
  const prazo = (row.PRAZOS_2 || "").toUpperCase();
  const expiration = parseDate(row.VENCIMENTO_2 || row.VENCIMENTO);
  const days = expiration ? diffDays(stripTime(new Date()), expiration) : 999;

  if (prazo.includes("RESCIS")) return { label: "RESCISÃO", tone: "danger", isUrgent: true };
  if (prazo.includes("VENCEU")) return { label: "VENCEU", tone: "danger", isUrgent: true };
  if (prazo.includes("EXTINTO") || prazo.includes("ENCERRADO")) return { label: prazo, tone: "neutral", isUrgent: false };
  if (days <= 30 || row.NOTIFICAR_PRAZO === "SIM" || row.NOTIFICAR_EXTINCAO === "SIM") {
    return { label: prazo || "A renovar", tone: "warning", isUrgent: true };
  }
  if (prazo.includes("VISITANTE")) return { label: "VISITANTE", tone: "visitor", isUrgent: false };
  return { label: prazo || "Em acompanhamento", tone: "success", isUrgent: false };
}

function getPrazoLabel(row) {
  return row.PRAZOS_2 || classifyRow(row).label || "Não informado";
}

function formatEmailStatus(row) {
  const hasUnit = Boolean(row["E-MAIL UNIDADE"]);
  const hasPersonal = Boolean(row["E-MAIL PESSOAL"]);
  if (hasUnit && hasPersonal) return "unidade e pessoal";
  if (hasUnit) return "unidade";
  if (hasPersonal) return "pessoal";
  return "sem e-mail";
}

function isVisitorContract(row) {
  const cargo = normalizeText(row.CARGO);
  const situacao = normalizeText(row.SITUAÇÃO_FUNCIONAL);
  return cargo.includes("visit") || situacao === "cdt-53" || situacao === "cdt-53-vist";
}

function getMaxMonths(row) {
  if (!isVisitorContract(row)) return 24;
  return row.NACIONALIDADE_VISITANTE === "ESTRANGEIRO" ? 48 : 24;
}

function refreshRows() {
  const search = normalizeText(state.search);
  state.filteredRows = state.rows
    .filter((row) => {
      const haystack = normalizeText(
        `${row.NOME_SERVIDOR} ${row["GERADOR VAGA"]} ${row["MATRÍCULA SIAPE"]} ${row.PROCESSO}`,
      );
      const bySearch = !search || haystack.includes(search);
      const byPrazo = state.prazoFilter === "Todos" || row.PRAZOS_2 === state.prazoFilter;
      const byUorg = state.uorgFilter === "Todos" || row.NOME_UORG === state.uorgFilter;
      const byStatus = state.statusFilter === "Todos" || row.SITUAÇÃO_FUNCIONAL === state.statusFilter;
      return bySearch && byPrazo && byUorg && byStatus;
    })
    .sort((a, b) => ContractPresentation.compareNewContracts(a, b) || compareRows(a, b, state.sortBy) * (state.sortDir === "asc" ? 1 : -1));
}

function compareRows(a, b, key) {
  const dateA = parseDate(a[key]);
  const dateB = parseDate(b[key]);
  if (dateA && dateB) return dateA - dateB;
  return String(a[key] || "").localeCompare(String(b[key] || ""), "pt-BR", { sensitivity: "base" });
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (char === '"' && inQuotes && next === '"') {
      value += '"';
      i += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") i += 1;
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

function normalizeRow(row) {
  const record = { ...row };
  columns.forEach((column) => {
    if (!(column in record)) record[column] = "";
  });
  if (!record.__PowerAppsId__ && !record.ID) record.__PowerAppsId__ = crypto.randomUUID();
  if (!record.NACIONALIDADE_VISITANTE) record.NACIONALIDADE_VISITANTE = "BRASILEIRO";
  record.SIT_24_MESES = normalizeFinalStatus(record.SIT_24_MESES);
  return record;
}

function buildNewRow() {
  return normalizeRow({
    ID: "",
    CARGO: "PROFESSOR MAGISTERIO SUPERIOR-",
    JORNADA_TRABALHO: "40 h sem",
    "SITUAÇÃO_FUNCIONAL": "CDT-52",
    SIT_6_MESES: "PENDENTE DE SIT",
    SIT_12_MESES: "PENDENTE DE SIT",
    SIT_18_MESES: "PENDENTE DE SIT",
    SIT_24_MESES: "VIGENTE",
    NOTIFICAR_PRAZO: "NÃO",
    NOTIFICAR_EXTINCAO: "NÃO",
    HOJE: formatDate(new Date()),
    "Criado por": "APP CONTRATOS UFMA",
  });
}

function exportExcel() {
  const blob = new Blob([toExcelXml(state.rows)], { type: "application/vnd.ms-excel;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `contratos-ufma-${new Date().toISOString().slice(0, 10)}.xls`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function toExcelXml(rows) {
  const cell = (value) => `<Cell><Data ss:Type="String">${escapeXml(value)}</Data></Cell>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:html="http://www.w3.org/TR/REC-html40">
  <Worksheet ss:Name="Contratos">
    <Table>
      <Row>${columns.map(cell).join("")}</Row>
      ${rows.map((row) => `<Row>${columns.map((column) => cell(row[column])).join("")}</Row>`).join("")}
    </Table>
  </Worksheet>
</Workbook>`;
}

async function copyAlertEmails() {
  const emails = unique(
    state.rows
      .filter((row) => row.NOTIFICAR_PRAZO === "SIM" || row.NOTIFICAR_EXTINCAO === "SIM" || classifyRow(row).isUrgent)
      .flatMap((row) => [row["E-MAIL UNIDADE"], row["E-MAIL PESSOAL"]])
      .filter(Boolean),
  );
  await navigator.clipboard.writeText(emails.join("; "));
  showToast(`${emails.length} e-mails copiados.`);
}

function persist() {
  // Records are stored by the authenticated API.
}

function showToast(message) {
  state.toast = message;
  renderShell();
  setTimeout(() => {
    state.toast = "";
    renderShell();
  }, 2200);
}

function loadingMarkup() {
  return `<div class="loading"><span></span><strong>Carregando contratos...</strong></div>`;
}

function navButton(tab, iconSvg, label) {
  return `<button class="${state.activeTab === tab ? "active" : ""}" data-tab="${tab}">${iconSvg}<span>${label}</span></button>`;
}

function metricCard(label, value, caption) {
  return `<article class="metric"><span>${label}</span><strong>${value}</strong><small>${caption}</small></article>`;
}

function selectFilter(key, label, options, value) {
  return `
    <label class="select-filter">
      <span>${label}</span>
      <select data-filter="${key}">
        ${options.map((option) => optionTag(option, value)).join("")}
      </select>
    </label>
  `;
}

function sortableTh(key, label) {
  const active = state.sortBy === key ? state.sortDir : "";
  return `<th><button data-sort="${key}">${label} ${active === "asc" ? "↑" : active === "desc" ? "↓" : ""}</button></th>`;
}

function field(name, label, value = "", type = "text", required = false) {
  if (type === "textarea") {
    return `<label class="field wide"><span>${label}</span><textarea name="${name}">${escapeHtml(value)}</textarea></label>`;
  }
  return `
    <label class="field">
      <span>${label}${required ? " *" : ""}</span>
      <input name="${name}" type="${type}" value="${escapeAttr(toInputDate(value, type))}" ${required ? "required" : ""}/>
    </label>
  `;
}

function selectField(name, label, value, options, required = false) {
  return `
    <label class="field">
      <span>${label}${required ? " *" : ""}</span>
      <select name="${name}" ${required ? "required" : ""}>
        <option value="">Selecione</option>
        ${options.map((option) => optionTag(option, value)).join("")}
      </select>
    </label>
  `;
}

function docenteField(row) {
  const names = unique(state.rows.flatMap((item) => [item.DOCENTE_EFETIVO_RELACIONADO, item["GERADOR VAGA"]]).filter(Boolean)).sort((a, b) => a.localeCompare(b, "pt-BR"));
  return `<label class="field"><span>Docente efetivo relacionado</span>
    <input name="DOCENTE_EFETIVO_RELACIONADO" list="docentes-efetivos" value="${escapeAttr(row.DOCENTE_EFETIVO_RELACIONADO || "")}" placeholder="Selecione ou informe o nome" />
    <datalist id="docentes-efetivos">${names.map((name) => `<option value="${escapeAttr(name)}"></option>`).join("")}</datalist>
  </label>`;
}

function computedField(label, value) {
  return `
    <div class="computed-field">
      <span>${label}</span>
      <strong>${escapeHtml(value || "-")}</strong>
    </div>
  `;
}

function milestoneEditor(row, dateKey, statusKey, label, options = choiceSets.situacaoMarco) {
  const needsReview = row[statusKey] && !options.includes(row[statusKey]);
  return `
    <article class="milestone">
      <span>${label}</span>
      <strong>${escapeHtml(row[dateKey] || "-")}</strong>
      <select name="${statusKey}" required>
        ${needsReview ? `<option value="" selected disabled>Selecione a situação atual</option>` : ""}
        ${options.map((option) => optionTag(option, row[statusKey])).join("")}
      </select>
    </article>
  `;
}

function optionTag(option, selected) {
  return `<option value="${escapeAttr(option)}" ${option === selected ? "selected" : ""}>${escapeHtml(option)}</option>`;
}

function timeline(row) {
  return `
    <div class="timeline">
      ${timelineStep("6", row.SIT_6_MESES)}
      ${timelineStep("12", row.SIT_12_MESES)}
      ${timelineStep("18", row.SIT_18_MESES)}
      ${timelineStep(isVisitorContract(row) && getMaxMonths(row) === 48 ? "48" : "24", row.SIT_24_MESES)}
    </div>
  `;
}

function timelineStep(label, status) {
  const tone = status === "RENOVADO" ? "done" : status === "RESCISÃO" ? "stop" : status === "EXTINTO" ? "closed" : "pending";
  return `<span class="${tone}" title="${escapeAttr(status || "Pendente")}">${label}</span>`;
}

function badge(label, tone) {
  return `<span class="badge ${tone}">${escapeHtml(label || "-")}</span>`;
}

function miniBadge(label, value) {
  return `<span class="mini-badge ${value === "SIM" ? "yes" : ""}">${label}: ${escapeHtml(value || "NÃO")}</span>`;
}

function emptyState(message) {
  return `<div class="empty-state">${message}</div>`;
}

function ruleCard(title, text) {
  return `<article class="rule-card"><strong>${title}</strong><p>${text}</p></article>`;
}

function getStats(rows) {
  return rows.reduce(
    (stats, row) => {
      const classification = classifyRow(row);
      stats.total += 1;
      if (row.NOTIFICAR_PRAZO === "SIM" || classification.isUrgent) stats.toRenew += 1;
      if (row.NOTIFICAR_EXTINCAO === "SIM") stats.toExpire += 1;
      if (isVisitorContract(row)) stats.visitors += 1;
      return stats;
    },
    { total: 0, toRenew: 0, toExpire: 0, visitors: 0 },
  );
}

function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return stripTime(value);
  const normalized = String(value).trim();
  const br = normalized.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return new Date(Number(br[3]), Number(br[2]) - 1, Number(br[1]));
  const iso = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  return null;
}

function formatDate(date) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(date);
}

function addMonths(date, months) {
  const next = new Date(date);
  const originalDay = next.getDate();
  next.setMonth(next.getMonth() + months);
  if (next.getDate() !== originalDay) next.setDate(0);
  return stripTime(next);
}

function diffDays(a, b) {
  return Math.ceil((stripTime(b) - stripTime(a)) / 86400000);
}

function stripTime(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function toInputDate(value, type) {
  if (type !== "date") return value || "";
  const date = parseDate(value);
  if (!date) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function fromInputDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(parseDate(value)) : value;
}

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function normalizeFinalStatus(value) {
  return String(value || "").toUpperCase().includes("EXTINTO") ? "EXTINTO" : "VIGENTE";
}

function unique(values) {
  return [...new Set(values.filter((value) => value !== undefined && value !== null && value !== ""))].sort((a, b) =>
    String(a).localeCompare(String(b), "pt-BR"),
  );
}

function findRow(id) {
  return state.rows.find((row) => (row.__PowerAppsId__ || row.ID) === id);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function icon(name) {
  const paths = {
    table: '<path d="M3 5h18v14H3z"/><path d="M3 10h18M9 5v14M15 5v14"/>',
    mail: '<path d="M4 6h16v12H4z"/><path d="m4 8 8 5 8-5"/>',
    chart: '<path d="M4 19V5"/><path d="M4 19h16"/><path d="M8 16V9M13 16V6M18 16v-4"/>',
    rules: '<path d="M7 4h10l3 3v13H7z"/><path d="M17 4v4h4M10 12h7M10 16h7"/>',
    upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 20h16"/>',
    download: '<path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M4 20h16"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v6h-6"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    save: '<path d="M5 5h12l2 2v12H5z"/><path d="M8 5v6h8M8 19v-5h8v5"/>',
    calculator: '<path d="M6 3h12v18H6z"/><path d="M9 7h6M9 11h.01M12 11h.01M15 11h.01M9 15h.01M12 15h.01M15 15h.01"/>',
    copy: '<path d="M8 8h11v11H8z"/><path d="M5 16H4V4h12v1"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    external: '<path d="M14 4h6v6"/><path d="M10 14 20 4"/><path d="M20 14v5H5V4h5"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
}
