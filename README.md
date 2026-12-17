# SACOPS - UFMA

Aplicativo web para acompanhamento de contratos de professores substitutos e visitantes da UFMA.

Esta cópia reúne o código, o esquema do banco, as migrações e os testes do SACOPS para revisão técnica. Execute os testes com dados fictícios. Para testar o fluxo completo, use um projeto Supabase separado e uma conta de teste.

## Dashboard e transparência pública

Os painéis interno e público compartilham o cálculo de indicadores e a apresentação: barras verticais por prazo, pizza por situação dos contratos, agenda mensal de prazos finais nos próximos 12 meses, distribuição por vínculo, situação funcional, fundamento, jornada e todas as unidades acadêmicas. Indicadores gerais mostram contratos cadastrados, SIAPEs distintos, contratos em acompanhamento, atenção, novos ingressos e prazos totais vencidos. Renovações vencidas e prazos finais em até 30 dias aparecem em destaque, sem somar contratos duas vezes no total de atenção.

Cada gráfico possui quantidades, percentuais e uma tabela expansível com os dados completos. O ranking destaca oito unidades, mas a tabela inclui todas. A versão pública permite atualizar e baixar os dados agregados em CSV, informa os critérios de contagem e diferencia matrículas distintas dos registros repetidos. Não apresenta nomes, SIAPEs individuais, processos ou contatos. A consulta pública busca somente os campos necessários aos indicadores, recalcula os prazos a partir dos marcos e pagina a leitura para não limitar os totais aos primeiros mil contratos. O painel interno mantém a relação nominal por prazo, a agenda detalhada, avisos e qualidade dos contatos, sob login.

O brasão colorido oficial é referenciado diretamente do portal institucional da UFMA, com suas proporções preservadas, na identificação do aplicativo e no painel público. Fonte da marca: https://portalpadrao.ufma.br/site/institucional/superintendencias/sce/manual-da-marca .

O painel fica na rota /painel-publico. Para validar agregações, privacidade e paginação: `node scripts/test-dashboard.mjs`.

## Identificação e acompanhamento na lista

A edição individual usa `PATCH` e o ID numérico do contrato para atualizar somente a linha selecionada. Ela preserva o identificador auxiliar original, inclusive quando ausente, e não utiliza inserção ou upsert por UUID. Isso permite editar cadastros antigos com SIAPE repetido sem tentar inserir outra cópia. Cadastros novos recebem o ID do banco; o navegador não inventa IDs numéricos. A proteção contra novos SIAPEs repetidos continua ativa. Verificação: `node scripts/test-contract-edit.mjs`.

O cabeçalho identifica o aplicativo como **SACOPS - Sistema de Acompanhamento de Contratos de Professores Substitutos**. Contratos ativos com menos de três meses completos desde o ingresso recebem o selo **NOVO CONTRATO** e ficam no topo. Dentro desse grupo, aparecem primeiro os cadastros inseridos mais recentemente; empates de um mesmo lote são ordenados pelo ingresso mais recente e pelo ID. Os demais registros seguem a ordenação escolhida na tabela. Datas futuras não recebem o selo.

A coluna **AVISOS** mostra somente uma data de marco contratual. Situações de encerramento têm prioridade e aparecem em verde, sem animação. Nos contratos ativos, uma pendência vencida tem prioridade; nos demais casos, aparece o marco mais próximo de hoje, inclusive um marco recentemente renovado. Datas pendentes aparecem em vermelho piscante; datas de marcos renovados ou encerrados ficam verdes e estáticas. O título acessível da data informa o marco e sua situação; a data é a referência do marco, não uma data real de rescisão ou assinatura. A preferência de movimento reduzido do navegador é respeitada.

Para verificar essa apresentação: `node scripts/test-contract-presentation.mjs`.

## Como abrir localmente

Para visualizar apenas a interface, use um servidor estático na pasta do projeto:

```powershell
python -m http.server 4173
```

Depois acesse `http://localhost:4173`. Para testar login e dados, execute as funções serverless com `vercel dev` e configure `.env.local`; o servidor estático sozinho não fornece `/api`.

## O que já está implementado

- Leitura e gravação pela tabela Supabase `professores_contratos`, após login.
- Busca por professor, gerador, SIAPE e processo.
- Filtros por prazo, vínculo e subunidade.
- Edição de campos de texto, números, datas e escolhas.
- Regras de renovação a cada 6 meses.
- Limite de 24 meses para contratado e visitante brasileiro.
- Limite de 48 meses para visitante estrangeiro.
- Recalculo de vencimento, prazo e notificações.
- `PRAZOS_2`, `NOTIFICAR_PRAZO` e `NOTIFICAR_EXTINCAO` calculados automaticamente.
- Relação por prazo no painel com ordenação crescente/decrescente.
- Tela de avisos com cópia dos e-mails.
- Painel interno de acompanhamento com indicadores e gráficos.
- Fundamento da contratação, docente efetivo relacionado e período opcional de afastamento/licença.
- Painel público agregado, preparado para incorporação na página da PROGEP.
- Exportação em Excel (`.xls`).
- Importação de novos professores substitutos por Excel (`.xlsx` ou `.xls`), com modelo, conferência, relatório e proteção contra duplicidade por SIAPE.

## Ligação com Supabase

Crie um projeto de homologação no Supabase e rode o SQL em `supabase/schema.sql`. A tela usa a função serverless `api/contracts.js` para ler e salvar na tabela `professores_contratos`, sem expor a chave `service_role` no navegador.

### Importação de novos professores por Excel

Na aplicação autenticada, clique em **Importar Excel** e em **Baixar modelo Excel**. Preencha a primeira aba, com os títulos abaixo:

| Coluna | Preenchimento |
| --- | --- |
| SIAPE | Obrigatório, somente números. Identifica unicamente o professor. |
| Nome | Obrigatório. |
| Cargo | Obrigatório. Aceita `Professor substituto` ou os cargos de substituto/visitante usados no cadastro individual. |
| Data de Ingresso | Obrigatório. Data do Excel, `DD/MM/AAAA` ou `AAAA-MM-DD`. |
| Jornada de Trabalho | Obrigatório. `20 h sem`, `40 h sem` ou `Dedc exclus` (também aceita `20h`, `40h`, `20` e `40`). |
| Subunidade Acadêmica ou UORG | Obrigatório. |
| E-mail da unidade | Opcional; se preenchido, deve ser um endereço válido. |
| E-mail pessoal | Opcional; se preenchido, deve ser um endereço válido. |
| Gerador da vaga | Obrigatório. |
| Fundamento da contratação | Opcional. `Vacância do cargo`, `Afastamento ou licença`, `Nomeação para cargo de direção` ou `Outra hipótese admitida`. |
| Situação funcional | Preserve o código do DW: CDT-52, CDT-53 ou CDT-53-VIST. Sem essa coluna, o vínculo será inferido pelo cargo. Outros códigos são sinalizados para conferência. |
| Exclusão | Obrigatório. `S/Exclusão` permite cadastro novo. Outro motivo preenchido indica encerramento; em branco, sinaliza para conferência. |
| Nacionalidade visitante | Obrigatório para visitantes: `BRASILEIRO` (24 meses) ou `ESTRANGEIRO` (48 meses). |

Também são aceitos os títulos do DW SIAPE, incluindo `VÍNCULO SERVIDOR`, `NOME SERVIDOR`, `DATA INGRESSO CARGO`, `NOME UORG` e `JORNADA TRABALHO`. O valor `26272-0290343` é convertido para a matrícula `0290343`, comparada numericamente. As colunas Escolaridade e Situação vínculo podem permanecer na planilha, mas não são gravadas. As colunas de e-mail podem estar ausentes ou vazias.

Quando Exclusão contém um motivo de encerramento, a linha não é cadastrada. Se o SIAPE já existe na base, a conferência e o relatório indicam **Conferir exclusão individual**; o registro é preservado e nenhuma exclusão ou alteração automática ocorre. A informação de Exclusão é usada para essa conferência, sem sobrescrever a situação de um cadastro existente.

Selecione o arquivo e confira as linhas. O botão **Cadastrar N novos professores** grava apenas linhas válidas com SIAPE ainda ausente na base. Matrículas existentes são ignoradas, sem atualizar nenhum campo, mesmo se a planilha trouxer valores diferentes ou incompletos. Alterações em registros existentes continuam pela edição individual. Linhas repetidas no arquivo, sem SIAPE, com fórmulas ou dados inválidos são sinalizadas e ignoradas; podem ser corrigidas e reenviadas. Zeros à esquerda não distinguem matrículas: `0012345` e `12345` são a mesma chave numérica, como no banco atual.

O limite é de 500 professores e 5 MB por arquivo. A primeira aba é lida; as demais são ignoradas. O relatório em CSV abre no Excel e informa a linha, o resultado e o motivo. Os prazos e marcos dos novos professores seguem as regras existentes, com situações iniciais pendentes e limite de 24 meses para substitutos e visitantes brasileiros ou 48 meses para visitantes estrangeiros.

#### Habilitar na base existente antes de publicar

1. No SQL Editor do Supabase, execute o arquivo completo `supabase/migrations/20261111_preservar_duplicados_siape.sql` como administrador do projeto.
2. A migração preserva todos os contratos existentes, inclusive os SIAPEs repetidos, sem modificar ID, matrícula, nome ou outros dados. Não é necessário excluir, consolidar ou renumerar registros para ativar a importação.
3. Confirme a importação com um arquivo de teste no ambiente de homologação. Confira antes as variáveis e a ordem de implantação descritas em **Acesso e implantação**.

O arquivo `20261111_importacao_siape.sql` também foi atualizado com a mesma solução, substituindo a versão antiga que exigia unicidade em todos os contratos. Se a execução anterior foi interrompida por duplicidades, basta executar o novo arquivo; nenhum cadastro precisa ser alterado.

A proteção mantém a contagem dos SIAPEs existentes em uma tabela privada, com chave única, e um gatilho transacional que bloqueia novas duplicidades, inclusive em gravações simultâneas. Cadastros antigos continuam identificados por seus IDs internos. Uma edição que mantém a matrícula é permitida mesmo quando ela está repetida no legado; mudar a matrícula para outra já usada é bloqueado. A contagem é liberada quando o último cadastro de uma matrícula é removido por uma exclusão individual autorizada.

A importação usa a função `import_new_contracts`, acessível somente ao servidor com `service_role`. Ela insere apenas matrículas ausentes e ignora aquelas gravadas por uma importação concorrente, sem atualizar, mesclar ou apagar contratos existentes. A API falha sem importar o lote se a função ou o gatilho ainda não estiver instalado. O cadastro individual também passa a rejeitar novas matrículas repetidas depois da migração. Registros antigos sem SIAPE permanecem intactos.

O leitor SheetJS 0.20.3 é carregado sob demanda pelo CDN oficial, com verificação de integridade do arquivo. O arquivo é processado no navegador; somente as linhas selecionadas para conferência e importação são enviadas à API autenticada do aplicativo. Se o leitor estiver indisponível, a tela mostra um erro e permite tentar novamente.

#### Verificação local

```powershell
node scripts/test-import.mjs
node scripts/test-api.mjs
node scripts/test-business-rules.mjs
```

Os testes de importação usam dados fictícios e respostas simuladas do Supabase; verificam preservação de cadastros antigos repetidos, edição individual de um deles sem alterar o outro, repetição de arquivo, concorrência simulada, validação de SIAPE/datas/cabeçalhos, campos adicionais não autorizados, autenticação e falha segura quando a migração está ausente. Não executam o PostgreSQL nem gravam na base real.

## Acesso e implantação

1. No Supabase, desative o cadastro aberto em **Authentication > Sign In / Providers**. Em **Authentication > Users**, convide a equipe e copie os IDs dos usuários autorizados. Em **Authentication > URL Configuration**, confirme a URL do aplicativo antes de enviar convites.
2. Configure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` e `SACOPS_ALLOWED_USER_IDS` em **Vercel > Settings > Environment Variables**. A lista contém os IDs do Supabase Auth separados por vírgula. Sem a lista, a área interna fica fechada. Preencha as variáveis com os valores do projeto Supabase de homologação.
3. Caso existam integrações no ambiente de teste, confirme quais consultam a tabela diretamente com os papéis `anon` ou `authenticated`. Valide a migração `supabase/migrations/20261217_restringir_acesso_contratos.sql` em homologação. Ela remove o acesso desses papéis à tabela de contratos. As funções da Vercel continuam a consultar a tabela com `service_role`. Aplique a migração no ambiente de revisão para testar os fluxos da API.
4. Confira em homologação o login, a renovação da sessão, o painel público, a edição e a importação. Use uma conta autorizada e outra fora da lista. Confira o **Security Advisor** do Supabase e o MFA das contas administradoras. Registre os resultados para a revisão.
5. Após publicar, confirme que o painel público carrega, que a área interna pede login e que os arquivos de continuidade, SQL e planilhas estão fora do deploy. Para retirar o acesso de um membro, remova o ID da lista e publique com a nova configuração.

O painel público publica contagens por categoria. Antes de divulgar novos recortes ou dimensões, a equipe responsável deve verificar se grupos pequenos permitem identificar pessoas. O acesso ao GitHub é concedido separadamente do acesso ao SACOPS, à Vercel e ao Supabase.

## Painel para a página da PROGEP

Após publicar a versão atualizada, a URL `https://sacops-homologacao.example/painel-publico` mostra apenas contagens consolidadas. Ela pode ser incorporada ao editor da página da PROGEP com:

```html
<iframe src="https://sacops-homologacao.example/painel-publico" title="Painel de contratos de professores" width="100%" height="850" loading="lazy" style="border:0"></iframe>
```

O domínio da PROGEP deve estar sob `ufma.br`; o cabeçalho da página permite incorporação nesse domínio. No exemplo, substitua o domínio pelo endereço da sua instalação de homologação.

O endpoint `/api/contracts?health=1` informa se a função tem a configuração básica. Confira a disponibilidade dos dados no painel público e no login de uma conta de teste autorizada.

## Enviar o CSV para o Supabase

1. Rode o SQL de `supabase/schema.sql` no SQL Editor do Supabase.
2. Copie `.env.example` para `.env.local`.
3. Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `CSV_PATH` em `.env.local`. Mantenha o CSV de origem em armazenamento institucional de acesso restrito, fora do repositório.
4. Teste a conversão sem enviar dados:

```powershell
node scripts/import-csv-to-supabase.mjs --dry-run
```

5. Envie os registros:

```powershell
node scripts/import-csv-to-supabase.mjs
```

Use a `service_role key` apenas em ambiente local seguro e nas variáveis privadas do Vercel. Ela não deve ir para GitHub nem para código do navegador.
