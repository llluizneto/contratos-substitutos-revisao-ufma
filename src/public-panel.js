const status = document.querySelector("#panel-status");
const refresh = document.querySelector("#refresh-panel");
const exporter = document.querySelector("#export-panel");
document.querySelector("#public-logo").src = SacopsDashboard.logoUrl;
let current;

async function load() {
  refresh.disabled = true;
  status.hidden = false;
  status.textContent = "Consultando os indicadores consolidados...";
  try {
    const response = await fetch(`./api/public-panel?refresh=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Os indicadores estão temporariamente indisponíveis. Tente atualizar novamente.");
    const data = await response.json();
    if (data.version !== 2) throw new Error("O painel está sendo atualizado. Tente novamente em instantes.");
    current = data;
    document.querySelector("#public-dashboard-content").innerHTML = SacopsDashboard.render(data, { publicMode: true });
    status.hidden = true;
    exporter.disabled = false;
  } catch (error) {
    status.textContent = current ? `${error.message} Os indicadores anteriores continuam exibidos, com a posição original.` : error.message;
  } finally { refresh.disabled = false; }
}
refresh.addEventListener("click", load);
exporter.addEventListener("click", () => {
  if (!current) return;
  const rows = [["SACOPS / UFMA", "Indicadores públicos", current.updatedAt], ["Indicador", "Quantidade"]];
  for (const [label, field] of [["Contratos", "total"], ["SIAPEs distintos", "uniqueSiapes"], ["Registros adicionais com SIAPE repetido", "duplicateRecords"], ["Sem SIAPE", "withoutSiape"], ["Em acompanhamento", "active"], ["Atenção", "attention"], ["Novos contratos", "newContracts"], ["Prazo total vencido", "expired"], ["Encerrados", "ended"]]) rows.push([label, current[field]]);
  for (const [label, field] of [["Prazos", "prazoItems"], ["Situações", "situations"], ["Vínculos", "types"], ["Situação funcional", "functional"], ["Fundamentos", "reasons"], ["Jornadas", "workloads"], ["Unidades", "units"], ["Janelas", "windows"], ["Agenda", "calendar"]]) {
    rows.push([], [label, "Contratos", "SIAPEs distintos", "Sem SIAPE"]);
    current[field].forEach((x) => rows.push([x.label, x.count, x.teachers ?? "", x.unidentified ?? ""]));
  }
  const cell = (value) => { let text = String(value ?? ""); if (/^\s*[=+@-]/.test(text)) text = "'" + text; return '"' + text.replaceAll('"', '""') + '"'; };
  const blob = new Blob(["\uFEFF", rows.map((r) => r.map(cell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob), anchor = document.createElement("a");
  anchor.href = url; anchor.download = `sacops-indicadores-${current.updatedAt.slice(0, 10)}.csv`; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
await load();
