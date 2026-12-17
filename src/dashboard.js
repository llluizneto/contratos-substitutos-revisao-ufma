(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SacopsDashboard = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const logoUrl = "https://portalpadrao.ufma.br/site/institucional/superintendencias/sce/manual-da-marca/png-logo-ufma-colorido.png/@@images/5808bbc4-bcc7-4cec-8eee-1271a4602a8a.png";
  const colors = ["#760c35", "#168074", "#d49728", "#416d9c", "#9a6eaf", "#dd795e", "#6b7f8b", "#b64870"];
  const key = (value) => String(value || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const number = (value) => Number(value || 0).toLocaleString("pt-BR");
  const percent = (n, total) => total ? (100 * n / total).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%" : "0%";
  function date(value) {
    const text = String(value || "").slice(0, 10);
    const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/), br = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!iso && !br) return null;
    const [y, m, d] = iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : [Number(br[3]), Number(br[2]), Number(br[1])];
    const result = new Date(Date.UTC(y, m - 1, d));
    return result.getUTCFullYear() === y && result.getUTCMonth() === m - 1 && result.getUTCDate() === d ? result : null;
  }
  function addMonths(start, months) {
    const y = start.getUTCFullYear(), m = start.getUTCMonth() + months;
    return new Date(Date.UTC(y, m, Math.min(start.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate())));
  }
  function currentDate(now) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map((x) => [x.type, x.value]));
    return new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)));
  }
  function normalize(row, now = new Date()) {
    const get = (db, app) => row[db] ?? row[app] ?? "";
    const result = {
      siape: String(get("matricula_siape", "MATRÍCULA SIAPE")).trim(),
      cargo: get("cargo", "CARGO"), functional: get("situacao_funcional", "SITUAÇÃO_FUNCIONAL"),
      unit: String(get("nome_uorg", "NOME_UORG")).trim() || "Unidade não informada",
      reason: String(get("fundamento_contratacao", "FUNDAMENTO_CONTRATACAO")).trim() || "Não informado",
      workload: String(get("jornada_trabalho", "JORNADA_TRABALHO")).trim() || "Não informada",
      nation: row.__NationalityMissing__ ? "" : key(get("nacionalidade_visitante", "NACIONALIDADE_VISITANTE")),
      start: date(get("data_ingresso_cargo", "DATA_INGRESSO_CARGO")),
      states: [get("sit_seis_meses", "SIT_6_MESES"), get("sit_doze_meses", "SIT_12_MESES"), get("sit_dezoito_meses", "SIT_18_MESES"), get("sit_vinte_quatro_meses", "SIT_24_MESES")].map(key),
    };
    const today = currentDate(now);
    result.visitor = /VISIT/.test(key(result.cargo)) || ["CDT-53", "CDT-53-VIST"].includes(key(result.functional));
    result.maxMonths = result.visitor && result.nation === "ESTRANGEIRO" ? 48 : 24;
    result.type = result.visitor ? `Visitantes ${result.nation === "ESTRANGEIRO" ? "estrangeiros" : result.nation === "BRASILEIRO" ? "brasileiros" : "sem nacionalidade informada"}` : key(result.functional) === "CDT-52" ? "Substitutos" : "Outros vínculos";
    result.functional = String(result.functional).trim() || "Não informada";
    const [s6, s12, s18, final] = result.states;
    result.terminal = [s6, s12, s18].includes("RESCISAO") ? "RESCISÃO" : [s6, s12, s18, final].includes("EXTINTO") ? "EXTINTO" : [s6, s12, s18].includes("ENCERRADO") ? "CONTRATO ENCERRADO" : "";
    result.end = result.start ? addMonths(result.start, result.maxMonths) : null;
    result.daysToEnd = result.end ? Math.round((result.end - today) / 86400000) : null;
    result.newContract = Boolean(result.start && !result.terminal && result.start <= today && today < addMonths(result.start, 3));
    result.schedule = result.start ? Array.from({ length: result.maxMonths / 6 - 1 }, (_, i) => {
      const months = (i + 1) * 6;
      const state = result.states[({ 6: 0, 12: 1, 18: 2, 24: 3 })[months]] || "";
      return { months, date: addMonths(result.start, months), state, closed: ["RENOVADO", "EXTINTO", "ENCERRADO", "RESCISAO"].includes(state) };
    }) : [];
    result.renewal = result.schedule.find((event) => (event.date - today) / 86400000 <= 30 && !event.closed);
    result.finalSoon = !result.terminal && result.daysToEnd !== null && result.daysToEnd >= 0 && result.daysToEnd <= 30;
    const upcoming = result.schedule.find((event) => event.date >= today && !event.closed);
    const lastRenewed = [...result.schedule].reverse().find((event) => event.state === "RENOVADO");
    const reference = lastRenewed || result.renewal || upcoming;
    result.prazo = result.terminal || (!result.start ? get("prazos", "PRAZOS_2") || "Não informado" : result.daysToEnd < 0 ? "VENCEU" : reference ? `${reference.months} MESES` : result.visitor ? "VISITANTE" : `${result.maxMonths} MESES`);
    result.active = Boolean(result.start && !result.terminal && result.daysToEnd >= 0);
    result.renewalDue = Boolean(result.active && result.renewal);
    result.renewalOverdue = Boolean(result.renewalDue && result.renewal.date < today);
    result.expired = !result.terminal && result.daysToEnd !== null && result.daysToEnd < 0;
    result.attention = result.expired || result.renewalDue || result.finalSoon;
    result.situation = result.terminal === "RESCISÃO" ? "Rescindidos" : result.terminal === "EXTINTO" ? "Extintos" : result.terminal ? "Encerrados" : !result.start ? "Sem data de ingresso" : result.expired ? "Prazo total vencido" : result.renewalDue ? "Renovação em atenção" : "Em acompanhamento";
    const next = result.schedule.find((event) => !event.closed);
    const referenceDate = result.expired ? result.end : next?.date || result.end;
    const days = referenceDate ? Math.round((referenceDate - today) / 86400000) : null;
    result.window = result.terminal ? "Contratos encerrados" : days === null ? "Sem data" : days < 0 ? "Pendências vencidas" : days <= 30 ? "Até 30 dias" : days <= 60 ? "31 a 60 dias" : days <= 90 ? "61 a 90 dias" : "Mais de 90 dias";
    return result;
  }
  function aggregate(rows, now = new Date()) {
    const data = rows.map((row) => normalize(row, now));
    function group(selector, order = []) {
      const groups = new Map();
      for (const row of data) {
        const label = selector(row);
        if (!groups.has(label)) groups.set(label, { label, count: 0, siapes: new Set(), unidentified: 0 });
        const item = groups.get(label); item.count++;
        if (/^\d+$/.test(row.siape) && Number(row.siape) > 0) item.siapes.add(String(Number(row.siape))); else item.unidentified++;
      }
      return [...groups.values()].map(({ label, count, siapes, unidentified }) => ({ label, count, teachers: siapes.size, unidentified })).sort((a, b) => {
        const ai = order.indexOf(a.label), bi = order.indexOf(b.label);
        return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) || b.count - a.count || a.label.localeCompare(b.label, "pt-BR");
      });
    }
    const identified = data.filter((row) => /^\d+$/.test(row.siape) && Number(row.siape) > 0);
    const distinct = new Set(identified.map((row) => String(Number(row.siape)))).size;
    const today = currentDate(now);
    const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + i, 1)));
    const calendar = months.map((month) => ({ label: new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" }).format(month).replace(" de ", "/").replace(".", ""), count: data.filter((row) => row.active && row.end.getUTCFullYear() === month.getUTCFullYear() && row.end.getUTCMonth() === month.getUTCMonth()).length }));
    const byPrazo = group((r) => r.prazo, ["6 MESES", "12 MESES", "18 MESES", "24 MESES", "30 MESES", "36 MESES", "42 MESES", "48 MESES", "VISITANTE", "VENCEU", "RESCISÃO", "EXTINTO", "CONTRATO ENCERRADO", "Não informado"]);
    return {
      version: 2, total: data.length, uniqueSiapes: distinct, duplicateRecords: identified.length - distinct, withoutSiape: data.length - identified.length,
      active: data.filter((r) => r.active).length, attention: data.filter((r) => r.attention).length,
      visitors: data.filter((r) => r.visitor).length, newContracts: data.filter((r) => r.newContract).length,
      expired: data.filter((r) => r.expired).length, ended: data.filter((r) => r.terminal).length,
      renewalDue: data.filter((r) => r.renewalDue).length, renewalOverdue: data.filter((r) => r.renewalOverdue).length,
      finalSoon: data.filter((r) => r.finalSoon).length,
      byPrazo: Object.fromEntries(byPrazo.map((r) => [r.label, r.count])), prazoItems: byPrazo,
      situations: group((r) => r.situation, ["Em acompanhamento", "Renovação em atenção", "Prazo total vencido", "Rescindidos", "Extintos", "Encerrados", "Sem data de ingresso"]),
      types: group((r) => r.type), functional: group((r) => ({ "CDT-52": "CDT-52 · Substitutos", "CDT-53": "CDT-53 · Visitantes", "CDT-53-VIST": "CDT-53-VIST · Visitantes" }[key(r.functional)] || r.functional)), reasons: group((r) => r.reason), workloads: group((r) => r.workload.replace(/^([24]0)\s*h\s*sem$/i, "$1 h sem")), units: group((r) => r.unit),
      windows: group((r) => r.window, ["Pendências vencidas", "Até 30 dias", "31 a 60 dias", "61 a 90 dias", "Mais de 90 dias", "Contratos encerrados", "Sem data"]),
      calendar, calendarOutside: data.filter((r) => r.active && r.end >= new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 12, 1))).length,
      updatedAt: now.toISOString(),
    };
  }
  function table(items, total, title) {
    return `<details class="ds-data"><summary>${esc(title)} · dados completos</summary><div class="ds-table-scroll"><table><thead><tr><th>Categoria</th><th>Contratos</th><th>% do total</th>${items.some((x) => x.teachers !== undefined) ? "<th>SIAPEs distintos</th><th>Sem SIAPE</th>" : ""}</tr></thead><tbody>${items.map((item) => `<tr><td>${esc(item.label)}</td><td>${number(item.count)}</td><td>${percent(item.count, total)}</td>${item.teachers !== undefined ? `<td>${number(item.teachers)}</td><td>${number(item.unidentified)}</td>` : ""}</tr>`).join("") || '<tr><td colspan="5">Sem registros.</td></tr>'}</tbody></table></div></details>`;
  }
  function vertical(items, total, { action = "", active = "", title = "Gráfico de barras verticais" } = {}) {
    if (!items.length) return '<div class="ds-empty">Nenhum registro disponível.</div>';
    const max = Math.max(4, Math.ceil(Math.max(...items.map((x) => x.count), 1) / 4) * 4), w = Math.max(520, items.length * 78 + 65), h = 315, top = 32, bottom = 238, left = 46, plot = bottom - top;
    const width = (w - left - 18) / items.length;
    return `<div class="ds-chart-scroll"><svg class="ds-columns" viewBox="0 0 ${w} ${h}" style="min-width:${w}px" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>
      ${[0, 1, 2, 3, 4].map((i) => { const y = bottom - plot * i / 4; return `<line x1="${left}" y1="${y}" x2="${w - 15}" y2="${y}" stroke="#e6e9ed" stroke-dasharray="3 5"/><text x="${left - 10}" y="${y + 4}" text-anchor="end" class="ds-axis">${number(Math.round(max * i / 4))}</text>`; }).join("")}
      ${items.map((item, i) => { const barH = item.count / max * plot, x = left + width * i + width * 0.23, barW = width * 0.54, y = bottom - barH; return `<g ${action ? `role="button" tabindex="0" data-action="${esc(action)}" data-prazo="${esc(item.label)}" aria-label="${esc(item.label)}: ${item.count} contratos. Abrir relação."` : ""} class="ds-bar-group ${item.label === active ? "selected" : ""}"><title>${esc(item.label)}: ${item.count} contratos · ${percent(item.count, total)}</title><rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="5" fill="${colors[i % colors.length]}"/><text x="${x + barW / 2}" y="${y - 9}" text-anchor="middle" class="ds-value">${number(item.count)}</text><text x="${x + barW / 2}" y="261" text-anchor="middle" class="ds-label">${esc(item.label)}</text><text x="${x + barW / 2}" y="280" text-anchor="middle" class="ds-axis">${percent(item.count, total)}</text></g>`; }).join("")}</svg></div>`;
  }
  function pie(items, total) {
    if (!total) return '<div class="ds-empty">Nenhum registro disponível.</div>';
    let angle = -Math.PI / 2;
    return `<div class="ds-pie-layout"><svg class="ds-pie" viewBox="0 0 240 240" role="img" aria-label="Distribuição dos contratos por situação"><title>Distribuição dos contratos por situação</title>${items.map((item, i) => {
      const next = angle + item.count / total * 2 * Math.PI;
      const path = item.count === total ? `<circle cx="120" cy="120" r="105" fill="${colors[i % colors.length]}"/>` : `<path d="M120,120 L${120 + 105 * Math.cos(angle)},${120 + 105 * Math.sin(angle)} A105,105 0 ${next - angle > Math.PI ? 1 : 0},1 ${120 + 105 * Math.cos(next)},${120 + 105 * Math.sin(next)} Z" fill="${colors[i % colors.length]}" stroke="white" stroke-width="2"/>`;
      angle = next; return `<g><title>${esc(item.label)}: ${item.count} · ${percent(item.count, total)}</title>${path}</g>`;
    }).join("")}</svg><ul class="ds-legend">${items.map((item, i) => `<li><span class="ds-dot" style="background:${colors[i % colors.length]}"></span><span>${esc(item.label)}<small>${percent(item.count, total)} do total</small></span><strong>${number(item.count)}</strong></li>`).join("")}</ul></div>`;
  }
  function ranking(items, total) {
    return `<div class="ds-ranking">${items.slice(0, 8).map((item, i) => `<div class="ds-rank"><span class="ds-rank-index">${String(i + 1).padStart(2, "0")}</span><div><span>${esc(item.label)}</span><div class="ds-track"><i style="width:${items[0]?.count ? item.count / items[0].count * 100 : 0}%;background:${colors[i % colors.length]}"></i></div></div><strong>${number(item.count)}<small>${percent(item.count, total)}</small></strong></div>`).join("") || '<p class="ds-empty">Sem registros.</p>'}</div>`;
  }
  function card(kicker, title, content, className = "") {
    return `<article class="ds-card ${className}"><header class="ds-card-title"><span>${esc(kicker)}</span><h3>${esc(title)}</h3></header>${content}</article>`;
  }
  function render(d, { publicMode = false, activePrazo = "" } = {}) {
    const kpis = [["Contratos cadastrados", d.total, "Todos os registros da base", "burgundy"], ["SIAPEs distintos", d.uniqueSiapes, "Matrículas únicas identificadas", "teal"], ["Em acompanhamento", d.active, "Prazo total ainda vigente", "blue"], ["Demandam atenção", d.attention, "Renovação, prazo final ou atraso", "amber"], ["Novos contratos", d.newContracts, "Menos de 3 meses de ingresso", "purple"], ["Prazo total vencido", d.expired, "Aguardam atualização ou providência", "coral"]];
    return `<section class="sacops-dashboard">
      <header class="ds-hero"><div class="ds-hero-copy"><span class="ds-mode">${publicMode ? "TRANSPARÊNCIA · PAINEL PÚBLICO" : "GESTÃO · VISÃO CONSOLIDADA"}</span><h2>Panorama dos contratos</h2><p>Professores substitutos e visitantes da Universidade Federal do Maranhão</p><div class="ds-update"><span></span>Posição em ${esc(new Date(d.updatedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }))} · horário de Brasília</div></div><div class="ds-hero-mark"><strong>SACOPS</strong><span>Informação para acompanhar.<br>Clareza para decidir.</span></div></header>
      <div class="ds-kpis">${kpis.map(([label, value, note, tone]) => `<article class="ds-kpi ${tone}"><span>${label}</span><strong>${number(value)}</strong><small>${note}</small></article>`).join("")}</div>
      <div class="ds-explainer"><strong>Como ler os números</strong><p>Os gráficos contam <b>registros de contrato</b>. Há ${number(d.uniqueSiapes)} matrículas SIAPE distintas, ${number(d.duplicateRecords)} registros adicionais com matrícula repetida e ${number(d.withoutSiape)} registros sem SIAPE válido. Uma matrícula pode aparecer em mais de uma categoria. Totais refletem os cadastros que permanecem na base, não o histórico de registros excluídos.</p></div>
      <div class="ds-primary-grid">
        ${card("DISTRIBUIÇÃO DOS PRAZOS", "Em qual etapa estão os contratos?", `<p class="ds-caption">${publicMode ? "Quantidade e participação de cada prazo na base." : "Clique em uma barra para consultar a relação nominal abaixo."}</p>${vertical(d.prazoItems, d.total, { title: "Contratos por prazo", action: publicMode ? "" : "panel-prazo", active: activePrazo })}${table(d.prazoItems, d.total, "Prazos")}`, "ds-card-main")}
        ${card("SITUAÇÃO DOS CONTRATOS", "Uma visão do conjunto", `${pie(d.situations, d.total)}${table(d.situations, d.total, "Situações")}`)}
      </div>
      <div class="ds-attention"><div><span>FOCO DO ACOMPANHAMENTO</span><h3>O que precisa de atenção?</h3><p>Os indicadores podem se sobrepor; o total de atenção conta cada contrato uma única vez.</p></div><div><strong>${number(d.renewalOverdue)}</strong><span>Renovações com prazo passado</span></div><div><strong>${number(d.renewalDue)}</strong><span>Renovações vencidas ou em até 30 dias</span></div><div><strong>${number(d.finalSoon)}</strong><span>Prazos finais em até 30 dias</span></div></div>
      ${card("AGENDA DOS PRÓXIMOS 12 MESES", "Quando os prazos finais se concentram?", `<p class="ds-caption">Somente contratos em acompanhamento. ${number(d.calendarOutside)} têm prazo final após esta janela; os ${number(d.expired)} já vencidos aparecem nos indicadores acima.</p>${vertical(d.calendar, d.total, { title: "Prazos finais nos próximos doze meses" })}${table(d.calendar, d.total, "Agenda mensal")}`)}
      <div class="ds-secondary-grid">
        ${card("PERFIL DOS VÍNCULOS", "Substitutos e visitantes", `${ranking(d.types, d.total)}${table(d.types, d.total, "Tipos de vínculo")}`)}
        ${card("SITUAÇÃO FUNCIONAL", "Categorias no cadastro", `${ranking(d.functional, d.total)}${table(d.functional, d.total, "Situações funcionais")}`)}
        ${card("JANELAS DE ACOMPANHAMENTO", "Próxima pendência de cada contrato", `${ranking(d.windows, d.total)}${table(d.windows, d.total, "Janelas de prazo")}`)}
      </div>
      <div class="ds-secondary-grid ds-two">
        ${card("FUNDAMENTO DA CONTRATAÇÃO", "Por que o vínculo foi estabelecido?", `${ranking(d.reasons, d.total)}${table(d.reasons, d.total, "Fundamentos")}`)}
        ${card("JORNADA DE TRABALHO", "Distribuição das jornadas", `${ranking(d.workloads, d.total)}${table(d.workloads, d.total, "Jornadas")}`)}
      </div>
      ${card("DISTRIBUIÇÃO INSTITUCIONAL", "Contratos por unidade acadêmica", `<p class="ds-caption">As oito maiores concentrações aparecem no gráfico. A tabela completa inclui todas as ${number(d.units.length)} unidades e os cadastros sem unidade informada.</p>${ranking(d.units, d.total)}${table(d.units, d.total, "Todas as unidades")}`)}
      <footer class="ds-method"><h3>Critérios dos indicadores</h3><p><b>Prazo:</b> etapa de acompanhamento calculada a partir do ingresso e dos marcos de renovação. <b>Atenção:</b> renovação vencida ou com até 30 dias, prazo final em até 30 dias ou prazo total já vencido, sem encerramento registrado. <b>Vínculos:</b> visitantes são reconhecidos pelo cargo ou pelos códigos CDT-53/CDT-53-VIST. <b>Limites:</b> 24 meses para substitutos e visitantes brasileiros; 48 meses para visitantes estrangeiros. Situações não informadas permanecem visíveis nas tabelas.</p><p>Fonte: base operacional do SACOPS / UFMA. ${publicMode ? "Consulta pública de indicadores agregados. Não inclui nomes, matrículas individuais, processos ou contatos." : "As relações nominais, os contatos, a agenda detalhada e a qualidade cadastral permanecem nas seções internas abaixo."} Percentuais são arredondados e podem não somar exatamente 100%.</p></footer>
    </section>`;
  }
  return { aggregate, normalize, render, logoUrl };
});
