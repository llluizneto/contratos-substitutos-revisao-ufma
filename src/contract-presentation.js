(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ContractPresentation = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const dayMs = 86400000;
  const statusKey = (value) => String(value || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const closed = (value) => ["RENOVADO", "EXTINTO", "EXTINTOS", "RESCISAO", "ENCERRADO", "CONTRATO ENCERRADO"].includes(statusKey(value));
  const terminal = (value) => closed(value) && statusKey(value) !== "RENOVADO";

  function civilDate(value) {
    const text = String(value || "").trim();
    const br = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!br && !iso) return null;
    const [y, m, d] = br ? [Number(br[3]), Number(br[2]), Number(br[1])] : [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    const date = new Date(Date.UTC(y, m - 1, d));
    return y >= 1900 && date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null;
  }

  function today(now) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map(({ type, value }) => [type, value]));
    return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  }

  function plusMonths(date, months) {
    const y = date.getUTCFullYear(), m = date.getUTCMonth() + months;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(date.getUTCDate(), last)));
  }

  function isNewContract(row, now = new Date()) {
    const start = civilDate(row.DATA_INGRESSO_CARGO);
    const current = today(now);
    const ended = [row.SIT_6_MESES, row.SIT_12_MESES, row.SIT_18_MESES, row.SIT_24_MESES].some(terminal);
    return Boolean(start && !ended && start <= current && current < plusMonths(start, 3));
  }

  function compareNewContracts(a, b, now = new Date()) {
    const aNew = isNewContract(a, now), bNew = isNewContract(b, now);
    if (aNew !== bNew) return aNew ? -1 : 1;
    if (!aNew) return 0;
    const aCreated = Date.parse(a.__CreatedAt__ || ""), bCreated = Date.parse(b.__CreatedAt__ || "");
    if (Number.isFinite(aCreated) && Number.isFinite(bCreated) && aCreated !== bCreated) return bCreated - aCreated;
    const startOrder = civilDate(b.DATA_INGRESSO_CARGO) - civilDate(a.DATA_INGRESSO_CARGO);
    return startOrder || (Number(b.ID) || 0) - (Number(a.ID) || 0);
  }

  function noticeFor(row, maxMonths = 24, now = new Date()) {
    const start = civilDate(row.DATA_INGRESSO_CARGO);
    if (!start) return null;
    const current = today(now);
    const events = [[6, "SIT_6_MESES"], [12, "SIT_12_MESES"], [18, "SIT_18_MESES"], [maxMonths, "SIT_24_MESES"]].map(([months, field]) => ({
      months, date: plusMonths(start, months), status: String(row[field] || "").trim(), resolved: closed(row[field]),
    }));
    // A recorded end takes precedence over every pending renewal.
    const ended = events.filter((event) => terminal(event.status)).sort((a, b) => a.date - b.date);
    const overdue = events.filter((event) => !event.resolved && event.date <= current).sort((a, b) => a.date - b.date);
    // Otherwise show just the closest milestone, including a recently resolved one.
    const closest = [...events].sort((a, b) => Math.abs(a.date - current) - Math.abs(b.date - current) || Number(a.resolved) - Number(b.resolved) || a.date - b.date);
    const selected = ended[0] || overdue[0] || closest[0];
    const dateText = `${String(selected.date.getUTCDate()).padStart(2, "0")}/${String(selected.date.getUTCMonth() + 1).padStart(2, "0")}/${selected.date.getUTCFullYear()}`;
    const days = Math.round((selected.date - current) / dayMs);
    const description = selected.resolved ? selected.status : days < 0 ? `Pendente há ${-days} dias` : days === 0 ? "Pendente: vence hoje" : `Pendente: vence em ${days} dias`;
    return { date: dateText, months: selected.months, resolved: selected.resolved, blink: !selected.resolved, description, label: `Marco de ${selected.months} meses: ${dateText}. ${description}.` };
  }

  return { isNewContract, compareNewContracts, noticeFor };
});
