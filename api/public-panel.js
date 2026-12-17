const { aggregate } = require("../src/dashboard");

module.exports = async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: "Método não permitido." }));
  }
  const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ error: "Painel indisponível." }));
  }
  try {
    const rows = [];
    for (let offset = 0; ; offset += 1000) {
      const fields = "cargo,situacao_funcional,prazos,matricula_siape,data_ingresso_cargo,nome_uorg,jornada_trabalho,fundamento_contratacao,nacionalidade_visitante,sit_seis_meses,sit_doze_meses,sit_dezoito_meses,sit_vinte_quatro_meses";
      const response = await fetch(`${url}/rest/v1/professores_contratos?select=${fields}&order=id.asc&offset=${offset}&limit=1000`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      });
      if (!response.ok) throw new Error("Consulta indisponível.");
      const page = await response.json();
      rows.push(...page);
      if (page.length < 1000) break;
    }
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return res.end(JSON.stringify(aggregate(rows)));
  } catch {
    res.statusCode = 503;
    return res.end(JSON.stringify({ error: "Painel temporariamente indisponível." }));
  }
};
