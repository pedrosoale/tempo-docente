# Tempo Docente

Plataforma de dados educacionais para professores da Educação Básica: consulta à
Base Nacional Comum Curricular (BNCC) com fonte oficial rastreável, relatório de
resultados do SARESP por escola, e (planejado) cruzamento com outras avaliações
externas como SAEB.

- **No ar em:** <https://tempodocente.com.br> (e também em
  <https://tempo-docente.pedrosoale.workers.dev>, o subdomínio `workers.dev` do
  Worker, que continua funcionando)
- **Repositório:** público, `main` é a branch de produção

## Estado atual

Módulo funcional: **BNCC — Ensino Fundamental**, com os 9 componentes curriculares
dos Anos Finais (6º ao 9º ano) completos, mais as 10 **Competências Gerais** da
Educação Básica — 1313 registros ao todo, todos extraídos do PDF oficial do MEC
com proveniência rastreada (fonte, URL, página, data de importação). **8 dos 9
componentes já cobrem o Ensino Fundamental inteiro, 1º ao 9º ano** (Matemática,
Língua Portuguesa, Arte, Educação Física, Ciências, Geografia, História, Ensino
Religioso). Só **Língua Inglesa** permanece 6º-9º, porque a própria BNCC não tem
Inglês nos Anos Iniciais — não é uma lacuna a preencher.

Módulo funcional: **BNCC — Ensino Médio**, Formação Geral Básica completa — as 4
áreas do conhecimento (Linguagens e suas Tecnologias, Matemática e suas
Tecnologias, Ciências da Natureza e suas Tecnologias, Ciências Humanas e Sociais
Aplicadas) e Língua Portuguesa (componente com peso próprio dentro de
Linguagens) — 204 registros (183 habilidades + 21 competências específicas).
Diferente do Fundamental, a BNCC do Médio não organiza por ano/série (a própria
lei que a instituiu prevê habilidades "sem indicação de seriação"), então a
navegação é por área/componente + competência específica; Língua Portuguesa é a
exceção, organizada por campo de atuação social. Os Itinerários Formativos não
entraram: o documento oficial não codifica habilidades pra eles (é orientação em
prosa pra redes/escolas montarem seus próprios percursos), então não há dado
estruturado pra extrair sem inventar o que a fonte não declara. Ver
[`data/bncc/README.md`](data/bncc/README.md) para o detalhamento por
componente/área e o pipeline de extração/importação de ambas as etapas.

Módulo funcional: **SARESP — relatório por escola**, em `/saresp`. Compara
proficiência 2024×2025 por escola sempre dentro do mesmo componente curricular e
série (nunca uma média cruzando Língua Portuguesa e Matemática), ao lado da
**média das escolas do recorte** (mesma série, componente, rede e demais filtros
aplicados — ver "Metodologia do benchmark" abaixo; não é a média oficial da
SEDUC-SP), com a diferença aritmética para essa média e um texto descritivo. O
Tempo Docente **não produz ranking nem classifica escolas ou resultados** — ver
"Apresentação responsável do SARESP". Cobre só Ensino Fundamental (2º, 5º e 9º ano) — o SARESP não avalia mais
o Ensino Médio desde 2023, isso passou a ser o Provão Paulista Seriado, publicado
separadamente e sem uma versão pré-agregada por escola equivalente à proficiência
usada aqui. Ver "Pipeline de dados do SARESP" abaixo.

Módulo funcional: **BNCC — Educação Infantil**, em `/bncc/educacao-infantil`. Seis
**direitos de aprendizagem e desenvolvimento** (Conviver, Brincar, Participar,
Explorar, Expressar, Conhecer-se — sem código oficial, apresentados como âncoras
no hub) e 93 **objetivos de aprendizagem e desenvolvimento** (código `EI...`),
organizados pelos cinco **campos de experiências** oficiais (O eu, o outro e o
nós; Corpo, gestos e movimentos; Traços, sons, cores e formas; Escuta, fala,
pensamento e imaginação; Espaços, tempos, quantidades, relações e
transformações) e pelos três **grupos por faixa etária** (Bebês; Crianças bem
pequenas; Crianças pequenas) — 99 registros, elevando o total geral da BNCC
importada para **1616 registros**. Diferente do Fundamental e do Médio, a BNCC
nunca chama esses registros de "habilidade" — a terminologia oficial ("objetivo
de aprendizagem e desenvolvimento" / "direito de aprendizagem e
desenvolvimento") é preservada em toda a interface — e a etapa não é seriada: a
própria BNCC apresenta os objetivos sequencialmente dentro de cada campo e
faixa, sem recorte por ano, e destaca explicitamente que os três grupos "não
podem ser considerados de forma rígida". Extraído do mesmo PDF oficial usado
pelo Fundamental/Médio, por associação posicional entre as coordenadas
vetoriais de cada célula da tabela (layout de 3 colunas, uma por faixa etária,
inédito nos demais escopos) e o código embutido no próprio texto — nunca só a
ordem do texto corrido. A validação cruzada contra a ferramenta oficial
editável do MEC (`downloadbncc.mec.gov.br`) foi tentada e está registrada nos
metadados do dataset como indisponível (o backend `bnccapi.mec.gov.br` não
responde), não como divergência de dado. Ver
[`data/bncc/README.md`](data/bncc/README.md) para o detalhamento completo do
pipeline.

SAEB e qualquer funcionalidade de IA/planejamento de aula/login **não existem
ainda** — os cartões correspondentes na home aparecem como "Em breve".

## Stack

- **Framework:** [vinext](https://github.com/cloudflare/vinext) (compatível com a
  API do Next.js App Router, mas roda nativamente em Cloudflare Workers) — React 19,
  TypeScript, Tailwind CSS 4.
- **Hospedagem:** Cloudflare Workers (Workers com Static Assets). Não é Vercel, não
  é hospedagem tradicional (PHP/Node genérico) — o projeto foi construído
  especificamente para rodar como Worker.
- **Dados:** JSON estático versionado em `data/bncc/*.json`, sem banco de dados. O
  conteúdo da BNCC muda raramente, então não há necessidade de escrita em runtime;
  `db/schema.ts` (Drizzle + D1) existe no starter mas está vazio e não é usado.

## Como rodar localmente

```bash
npm install
npm run dev        # servidor de desenvolvimento (Vite + Wrangler local)
npm run build      # gera o build de produção em dist/
npm start          # roda o build de produção localmente
npm test           # build + suíte de testes (node --test)
npm run lint
npm run typecheck  # tsc --noEmit --incremental false
```

Requer Node `>=22.13.0`.

## Deploy (Cloudflare Workers)

```bash
npm run deploy
```

Isso executa `vinext build` (gera `dist/server/wrangler.json` já configurado com
nome, assets e compatibility date) e em seguida `wrangler deploy` apontando pra esse
arquivo. Não existe `wrangler.toml` no projeto — o vinext gera a config do Worker a
cada build a partir de `vite.config.ts`.

**Pré-requisito:** `wrangler` autenticado numa conta Cloudflare (`npx wrangler login`
— abre o navegador para autorizar). A conta usada hoje é a de
`profe.pedroso@gmail.com`, subdomínio `workers.dev` registrado como `pedrosoale`
(por isso a URL é `tempo-docente.pedrosoale.workers.dev`).

Se `wrangler deploy` reclamar de conflito entre `wrangler.json` e
`.wrangler/deploy/config.json`, rode com `--config dist/server/wrangler.json`
explicitamente a partir da raiz do projeto (é o comando que `npm run deploy` já
usa).

### Domínio (`tempodocente.com.br`)

Registrado no registro.br, DNS migrado para os nameservers da Cloudflare
(`jen.ns.cloudflare.com` e `miles.ns.cloudflare.com`), zona ativa. `tempodocente.com.br`
e `www.tempodocente.com.br` estão configurados como Custom Domains do Worker
`tempo-docente` (Workers & Pages → `tempo-docente` → Settings → Domains & Routes),
com certificado SSL provisionado automaticamente pela Cloudflare.

Os registros de e-mail existentes no domínio (`MX` vazio, `TXT` SPF `-all`, `TXT`
DMARC `p=reject`) são intencionais — dizem "este domínio não envia e-mail" e foram
mantidos como estavam na zona da Cloudflare. **Isso significa que um endereço no
próprio domínio (ex.: `contato@tempodocente.com.br`) não seria funcional hoje** —
não há nenhum serviço de e-mail configurado para o domínio. Por isso, os links
públicos de contato do site (rodapé e página `/sobre`) usam um endereço
provisório em outro provedor (`tempodocente@gmail.com`) até que o roteamento de
e-mail do domínio seja configurado. Se isso for configurado no futuro
(Cloudflare Email Routing para encaminhamento gratuito, ou Google Workspace/Zoho
Mail para caixas de e-mail completas), os registros acima precisam ser
substituídos pelos que o provedor escolhido exigir, e os links públicos podem
voltar a apontar para um endereço no domínio próprio.

## Estrutura do projeto

```text
app/                    rotas (App Router) e componentes de UI
  bncc/                 hub da BNCC, páginas por componente/ano, educacao-infantil/ (hub +
                          5 campos de experiências), página de detalhe [codigo]
  saresp/                relatório SARESP: layout.tsx, page.tsx, saresp.css, componentes em
                          components/ (Filters.tsx, SchoolCombobox.tsx — busca de escola
                          acessível —, etc.)
  components/           Header, Footer, Hero, busca, etc. (compartilhados)
lib/bncc/
  types.ts              union de tipos dos registros da BNCC (ver abaixo)
  data.ts               carrega os datasets JSON, expõe getAllRegistros/getRegistroByCode/etc.
  search.mjs            filtro de busca/ano/unidade/objeto usado pelo explorer e pela busca global
lib/saresp/
  types.ts               tipos dos registros/agregações/artefatos do SARESP
  labels.ts               nomenclatura do benchmark ("média das escolas do recorte"), fonte oficial
                           e orientação de leitura exibidas em /saresp
  analysis.ts             dedup de período, camada executiva, comparação com a média do recorte,
                           descrição em texto, identificação/busca de escola (índice, aliases,
                           formatSchoolLabel)
  report.ts               texto e documento do relatório impresso
data/bncc/               datasets finais (*.json) + relatórios de importação + README próprio
data/saresp/source/      CSVs brutos do SARESP (gitignored — ver "Pipeline de dados do SARESP")
public/data/saresp/      artefatos gerados servidos ao navegador — índice, camada executiva e
                          partições por escola (ver "Pipeline de dados do SARESP")
scripts/bncc/
  extract_*.py           extratores por componente (PyMuPDF, leem o PDF oficial do MEC)
  import.mjs              valida os snapshots extraídos e gera os datasets finais + relatórios
scripts/saresp/
  build-data.mjs          lê data/saresp/source/*.csv, gera os artefatos em public/data/saresp/
tests/                   node --test — importação, busca, HTML renderizado por rota, análise SARESP
worker/index.ts           entry point do Cloudflare Worker (roteamento de imagem + handler do vinext)
```

O modelo de dados (`lib/bncc/types.ts`) é um discriminated union por `tipo`
(`"habilidade" | "competencia_geral" | "competencia_especifica" |
"objetivo_aprendizagem" | "direito_aprendizagem"`). `HabilidadeMedio`/
`CompetenciaEspecificaMedio` (Ensino Médio) coexistem com `HabilidadeFundamental`
na mesma union — sem campo `ano`, já que a BNCC do Médio não é organizada por
série. `ObjetivoInfantil`/`DireitoAprendizagem` (Educação Infantil) seguem o
mesmo princípio: sem `ano`/`componente`/`unidade_tematica` (conceitos que não
existem nessa etapa), com `campo_experiencia`/`faixa_etaria` própria em vez
disso — nenhum campo do Fundamental ou do Médio foi tornado opcional para
acomodá-los. Cada registro carrega proveniência completa (`fonte`, `fonte_url`,
`documento_url`, `versao_fonte`, `pagina_fonte`, `data_importacao`).

## Bug conhecido: não usar `next/link` para navegação

Todos os links de navegação do app (`app/**`) usam `<a href="...">` puro, **não**
`import Link from "next/link"`. Isso não é estilo, é uma correção deliberada: o
`<Link>` do vinext (`node_modules/vinext/dist/shims/link.js`) lança
`TypeError: <x> is not a function` dentro do `React.startTransition` ao navegar, no
build de produção rodando como Worker — reproduzido tanto na `1.0.0-beta.2` quanto
na `1.0.0-beta.5` (versão atual). Como o `<Link>` chama `e.preventDefault()` antes
de quebrar, o clique fica sem nenhum efeito (sem navegação, sem erro visível pro
usuário — só no console). `<a href>` simples não passa por esse código e funciona
via navegação de página inteira normal (o SSR de cada rota já é rápido o
suficiente).

**Antes de reintroduzir `next/link`/`<Link>` em qualquer página nova:** confirme
primeiro, num deploy real (não só `npm run dev`), que uma versão mais nova do
`vinext` corrigiu isso. Testar clicando em qualquer link após `npm run deploy`, com
o DevTools console aberto.

## Pipeline de dados da BNCC

Ver [`data/bncc/README.md`](data/bncc/README.md) para o processo completo (extração
por componente/área, formato do snapshot, correções tipográficas controladas e
documentadas, pegadinhas reais encontradas no Ensino Médio, como rodar
`npm run bncc:import`). Mesmo PDF oficial serve Fundamental e Médio — o
Fundamental usa um extrator por componente (`extract_<componente>.py`), o Médio
usa um extrator genérico por área (`extract_ensino_medio_area.py`) mais dois
dedicados (`extract_matematica_unidade_tematica.py`,
`extract_lingua_portuguesa_medio.py`). Resumo rápido:

```bash
pip install -r scripts/bncc/requirements.txt
python scripts/bncc/extract_official.py          # ou outro extract_*.py do componente/área
npm run bncc:import                                # valida + gera datasets finais + relatórios
npm run bncc:validate                               # checagem + teste de importação
```

Nunca edite os arquivos em `data/bncc/*.json` manualmente — eles são gerados por
`import.mjs` a partir de `data/bncc/source/*.json`. Qualquer correção de texto
precisa ser uma correção controlada e documentada no próprio script de extração
(ver exemplos em `scripts/bncc/extract_official.py`), nunca uma edição direta do
dado importado.

## Pipeline de dados do SARESP

Diferente do BNCC, o CSV bruto do SARESP **não fica no git** (~15MB, só serve pra
regenerar o JSON — ver `.gitignore`). Fonte oficial: ["Proficiência do SARESP por
Escola"](https://dados.educacao.sp.gov.br/dataset/profici%C3%AAncia-do-sistema-de-avalia%C3%A7%C3%A3o-de-rendimento-escolar-do-estado-de-s%C3%A3o-paulo-saresp-60),
Dados Abertos da Educação (SP). Pra atualizar os dados (ex.: quando sair o SARESP de
2026): baixe `Proficiência do SARESP por escola de <ano>`, salve como
`data/saresp/source/saresp-<ano>.csv` (mesmas colunas: `DEPADM;DEPBOL;NOMEDEPBOL;
CODRMET;CODESC;NOMESC;SERIE_ANO;COD_PER;PERIODO;CO_COMP;DS_COMP;MEDPROF`) e rode:

```bash
npm run saresp:build-data    # lê os CSVs, gera os artefatos em public/data/saresp/
```

O arquivo das médias por período também pode ser refeito ou só conferido a partir dos
JSON já publicados, sem os CSVs:

```bash
node --experimental-strip-types scripts/saresp/build-data.mjs --benchmarks-only
```

```bash
node --experimental-strip-types scripts/saresp/build-data.mjs --check
```

`--check` não grava nada e termina com erro se o arquivo divergir; uma segunda geração
com o mesmo conteúdo não regrava o arquivo.

**Quais períodos entram:** os que aparecem nos dados publicados por escola
(`schools/<codesc>.json`), uma regra só para a geração completa, `--benchmarks-only` e
`--check` (`publishedExecutiveByPeriod`). Um período novo na fonte entra sem editar
nenhuma lista, com a própria média; um período ausente não cria linha. Quando a página
lê um arquivo executivo do período (geral, manhã, tarde, noite), a média sai dele; nos
demais, sai dos arquivos por escola. Um período novo ainda **não aparece no filtro
Período da página**, cuja lista é fixa em `SarespReport.tsx`; incluí-lo lá, com o
arquivo executivo dele, é um passo à parte.

Os artefatos gerados **são** commitados (diferente do CSV) porque são o que o app
de fato serve em produção — sem eles `/saresp` quebra, já que (igual ao BNCC) não
há hook `predev`/`prebuild` regenerando automaticamente, é manual e intencional.
Nunca edite esses arquivos à mão — para incluir/remover um campo, edite
`scripts/saresp/build-data.mjs` e rode `npm run saresp:build-data` de novo.

**Por que `public/data/saresp/*.json` e não `data/saresp/*.json` importado
estaticamente** (como o BNCC faz): se fossem importados estaticamente e passados
como prop pra um client component, esse payload seria serializado no HTML de
hidratação da página. Em vez disso, `app/saresp/components/SarespReport.tsx`
(`"use client"`) faz `fetch()` deles no mount — só o suficiente pra pintar a página
aparece no HTML inicial, o dado pesado chega depois, assíncrono, evitando a
duplicação payload-no-HTML-+-payload-no-fetch. Quais arquivos são buscados, quando
e por quê é o que a seção seguinte descreve.

### Artefatos em `public/data/saresp/` (índice + camada executiva + partições)

Até a rodada anterior o pipeline gerava só dois arquivos combinados
(`saresp-2024.json`/`saresp-2025.json`, ~27,11MB crus / ~1.360KB gzip somados), e o
navegador baixava os dois inteiros em toda visita a `/saresp`, mesmo pra consultar
uma única escola — limitação arquitetural documentada desde o commit `c97ca16` e
deliberadamente adiada até esta rodada. Foi substituído por um índice leve sempre
carregado + dados particionados sob demanda:

- **`schools-index.json`** (967.015 bytes / ~159KB gzip, 9.760 entradas) —
  identidade leve por escola (`codesc, nomesc, rede, codrmet`). Uma entrada por
  `codesc`, com o nome mais recente quando a escola foi renomeada entre 2024 e
  2025 (`buildSchoolIndex`, que reusa a mesma `latestIdentityByCode` já usada na
  identificação de escola — ver abaixo).
- **`schools-aliases.json`** (1.973 bytes / ~954 bytes gzip) — só as escolas que
  mudaram de nome entre 2024 e 2025 (43 das 9.760, medido por
  `buildSchoolAliases`): `codesc` → lista dos nomes antigos. Fica separado do
  índice porque embutir a busca-por-nome-antigo em toda entrada do índice saiu
  caro numa primeira versão testada (`searchKey` com todos os apelidos embutido
  nas 9.760 entradas: +140KB gzip pra um benefício que afeta só 43 escolas) —
  descartada em favor deste arquivo pequeno, mesclado ao índice no cliente
  (`withSearchKey`) só para montar a chave de busca.
- **`executive.json`** (6.292.308 bytes / ~514KB gzip) — a camada executiva (uma
  linha por `codesc × serieAno × componente`, prof2024/prof2025 já casados),
  gerada chamando a mesma `makeExecutiveComparison` de `analysis.ts` usada nos
  testes, na forma enxuta `ExecutiveRowSeed` (sem `diff`/`percent` — esses campos
  derivados são recomputados no cliente via `withVariation`, hoje exportada). É essa
  camada que alimenta os cartões-resumo, o comparativo Escola × Recorte, o gráfico
  de 2024 e 2025 e os resultados em texto — pra uma escola já resolvida, tudo isso
  pinta a partir do que já está em memória, sem fetch adicional.
- **`executive-manha.json`** (4.971.164 bytes / ~426KB gzip), **`executive-
  tarde.json`** (3.598.841 bytes / ~303KB gzip) e **`executive-noite.json`**
  (1.114 bytes / 311 bytes gzip) — variantes da camada executiva pré-filtradas
  por período, buscadas sob demanda só quando o filtro Período é MANHÃ/TARDE/
  NOITE. Existem porque o filtro de período é aplicado **antes** de
  `makeExecutiveComparison` rodar — sem essas variantes, escolher MANHÃ/TARDE
  pararia de afetar gráficos e a média do recorte assim que a página passasse a
  depender só do `executive.json` padrão (que colapsa por `GERAL`). Não é caso
  raro: medido nos dados reais, 79% dos grupos `codesc×serieAno×componente` têm
  linha MANHÃ e 57% têm TARDE, contra 100% com `GERAL` — por isso `GERAL` não
  precisa de variante própria, mas MANHÃ/TARDE precisam.
- **`period-benchmarks.json`** (11.394 bytes / ~1,8KB gzip, 58 linhas) — **cálculo do
  Tempo Docente, não é dado da fonte**: a média simples das escolas do recorte e o
  número de escolas com dados, por período × rede (`""` = todas) × série ×
  componente, para as duas edições. Só agregados, sem nenhuma escola identificada.
  É gerado por `buildPeriodBenchmarks` a partir das mesmas linhas executivas de cada
  período, pela mesma conta (`buildStateBenchmark`) das telas de um período só, e por
  isso dá o mesmo número. É buscado quando a tabela detalhada aparece sem período
  selecionado; sem ele, comparar cada linha com o próprio período exigiria baixar os
  três arquivos de turno (~8,6MB crus / ~722KB gzip, três requisições).
- **`schools/<codesc>.json`** (9.760 arquivos, mediana 1.641 bytes, média 1.585
  bytes, de 403 a 3.701 bytes) — as linhas cruas de uma escola (os dois anos,
  todos os períodos), na forma enxuta `{year, serieAno, periodo, componente,
  medprof}` (sem `codesc`/`rede`/`codrmet`/`nomesc` — recuperáveis do índice já
  carregado). Buscado sob demanda só pras escolas efetivamente resolvidas pela
  busca atual, e só alimenta a tabela detalhada por período (`ComparisonTable`) e
  a exportação CSV — o resto da página, como listado acima, não depende dessas
  partições.

**Cap de busca ambígua (`SCHOOL_MATCH_LIMIT = 30`, em `lib/saresp/analysis.ts`):**
um termo comum ("prof", por exemplo) bate em milhares de escolas (4.417 das
9.760, medido) — sem limite, resolver cada uma delas em paralelo dispararia
milhares de fetches de partição a partir de poucas teclas digitadas. Acima do
cap, a página só informa quantas escolas correspondem e pede pra refinar a
busca, sem buscar nenhuma partição; abaixo do cap — incluindo o caso comum de
uma escola só — busca em paralelo normalmente. O mesmo cap limita quantas
sugestões o combobox de busca (`SchoolCombobox.tsx`) renderiza de uma vez; ver
"Identificação de escolas" abaixo.

**Medido nesta rodada** (bytes crus / gzip): o baseline sempre carregado
(`schools-index.json` + `schools-aliases.json` + `executive.json`) caiu de
~27,11MB / ~1.360KB gzip (os dois arquivos antigos combinados) para ~6,92MB /
~653KB gzip — **74,5% de redução em bytes crus, 52,0% em gzip**. Gzip é a
métrica que importa de verdade: o Cloudflare já comprime `/data/*.json`
automaticamente em produção (confirmado via
`curl -I -H "Accept-Encoding: gzip, br"` mostrando `Content-Encoding: br`,
porque esses arquivos são servidos direto pelo pipeline de assets estáticos,
nunca passam por `worker/index.ts`), e os JSONs antigos já comprimiam bem,
porque cada escola repetia `nomesc`/`rede`/`codrmet` em 15-36 linhas cruas —
exatamente o que compressão por dicionário aproveita. Por isso a redução real
de tráfego é ~52%, não os ~75% que os bytes crus sozinhos sugerem — ainda uma
vitória real, só que com o número honesto. As variantes de período e as
partições por escola só entram quando de fato usadas: a maioria das visitas
que consulta uma escola específica nunca baixa mais que o baseline mais uma
partição de poucos KB.

A lógica de cálculo (dedup de período — prioriza o registro `GERAL` quando existe,
nunca soma Português+Matemática numa média só, diferença entre as edições e para a
média do recorte, descrição em texto, índice e aliases de escola) está em
`lib/saresp/analysis.ts`, tipada e sem I/O.
`scripts/saresp/build-data.mjs` importa `buildSchoolIndex`/`buildSchoolAliases`/
`makeExecutiveComparison` direto desse arquivo (extensão `.ts` explícita) em vez de
duplicar a lógica — só a metade de parsing de CSV (`splitCsvLine`, `decodeCsv`,
`cleanText`, `mojibakeFixes`) continua exclusiva do script. Isso funciona porque
`node --experimental-strip-types` (flag explícita no script `saresp:build-data` do
`package.json`, mesma defesa que o script `test` já usa) carrega `.ts` direto sem
bundler — o mesmo mecanismo que já permitia `tests/saresp-analysis.test.mjs`
importar `lib/saresp/analysis.ts`/`types.ts`, que por sua vez importam um do outro
com extensão `.ts` explícita (`allowImportingTsExtensions` no `tsconfig.json`).

O SARESP não cobre Ensino Médio: desde 2023 o EM é avaliado pelo Provão Paulista
Seriado, publicado junto com o SARESP só como microdados por aluno (~200MB/ano, sem
versão pré-agregada por escola). Agregar esse microdado por conta própria arriscaria
não bater com a proficiência oficial (que normalmente usa escala psicométrica/TRI,
não média simples) — por isso essa fonte não foi usada.

### Apresentação responsável do SARESP

- **Consulta individual:** a pessoa busca uma escola e vê os valores publicados de
  2024 e 2025, a comparação com a média das escolas do recorte, gráfico, texto
  descritivo, tabela por período e exportação em CSV.
- **Comparação por período:** na tabela detalhada, no CSV e no relatório para
  impressão, cada linha é comparada com a média das escolas do recorte **no mesmo
  período da linha** (Geral com Geral, Manhã com Manhã, Tarde com Tarde, Noite com
  Noite), na mesma série, componente e rede — com ou sem período selecionado, e com os
  mesmos números nos dois casos (`detailReference` em `lib/saresp/analysis.ts`). Um
  turno nunca é comparado com a média geral nem com a de outro turno. Sem período
  selecionado, os resumos e gráficos usam a média geral. Todo rótulo diz de qual média
  se trata (`lib/saresp/labels.ts`).
- **Quando não há comparação,** a célula diz o motivo: nenhuma escola com dados no
  período em 2025, filtro Ano em 2024, referência ainda carregando ou falha ao
  carregar. Nunca aparece zero, e a exportação e o relatório ficam desativados
  enquanto as referências carregam.
- **Sem agregado entre anos escolares:** os resultados são mostrados por ano/série.
  O site não calcula média única juntando 2º, 5º e 9º ano: não há base documental
  para esse número. (Isso não afirma que as escalas sejam incomparáveis; o sumário
  executivo de 2024 descreve itens numa mesma escala.)
- **Base de cada média:** toda média calculada pelo Tempo Docente mostra quantas
  escolas com dados a formam (a mesma contagem usada no cálculo). A cautela "Base
  reduzida; interprete esta média com cautela." aparece no caso confirmado do
  período noturno (9º ano de 2024, três escolas). Não há limite oficial nem
  critério geral definido; essa definição está pendente.
- **CSV:** separado por `;`, UTF-8 com BOM, vírgula decimal e uma casa, como na tela
  (a fonte publica a proficiência com no máximo uma casa). Uma linha por escola, série,
  componente e período. Sem coluna de classificação da escola. Ver "Colunas de
  referência no CSV" abaixo.
  Textos que uma planilha leria como fórmula recebem um apóstrofo à frente. Ver
  "Variação percentual no CSV" abaixo.
- **Impressão:** filtros, busca, botões e navegação não saem no papel; o recorte
  consultado aparece escrito. As legendas se distinguem por preenchimento (cheio ou
  listrado) e traço (contínuo ou tracejado), não só por cor.
- **Filtros no endereço:** os filtros ficam em `/saresp?busca=&escola=&serie=&componente=&periodo=&ano=&rede=`
  (só os preenchidos), para sobreviverem a recarregar, voltar e avançar. `escola` é o código
  da escola escolhida na lista, que é o que a identifica. A mudança substitui a entrada atual
  do histórico. Valor inválido ou repetido é ignorado, nunca trocado por outro, e "Limpar"
  volta a `/saresp`. O endereço canônico não leva consulta. Regras em `lib/saresp/url-state.ts`.
- **Período "Todos":** o texto diz que o resumo e os gráficos usam o resultado geral e que,
  na comparação detalhada, cada linha usa a média do próprio período.
- **Sem ranking e sem classificação própria:** o site não lista escolas por
  resultado, alta ou queda, e não atribui rótulos como situação ou prioridade. O
  gráfico e as tabelas não usam cores de julgamento. A ordem é sempre fixa (nome,
  componente, série), nunca pelo valor.
- **Descrever, não julgar:** diferenças aparecem com sinal; uma diferença que
  arredonda para zero aparece como `0,0`.
- **Orientação de leitura:** o bloco "Como ler estes resultados" é uma orientação do
  Tempo Docente (não é citação da SEDUC-SP). Redação aprovada sobre a variação:
  "A variação entre edições é um dado observável que deve ser interpretado no contexto da escola. Isoladamente, ela não explica as causas da mudança nem permite atribuir mérito ou responsabilidade."
- **Fonte oficial:** "Proficiência do SARESP por Escola", Dados Abertos da Educação
  (SEDUC-SP, Subsecretaria de Planejamento da Rede Escolar), com
  [dicionário de dados](https://dados.educacao.sp.gov.br/dicionario-de-dados-proficiencia-saresp).
- **Edições disponíveis no site:** 2024 e 2025; 2º, 5º e 9º ano do Ensino
  Fundamental; Língua Portuguesa e Matemática. O portal publica também anos
  anteriores, não usados aqui.
- **Situação da base:** em 30/11/2026, os arquivos de 2024 e 2025 publicados no
  portal eram idênticos, byte a byte, aos usados para gerar `public/data/saresp/`
  (o portal indicava atualização do conjunto em 15/06/2026). Não há atualização
  automática: repita a comparação antes de publicar uma mudança de dados.
- **Limitações conhecidas:** a base não informa número de estudantes avaliados nem
  níveis de proficiência (a SEDUC-SP os descreve nos boletins por escola, que o site
  não usa); as médias do recorte são simples, sem ponderação; há registros sem valor
  nos arquivos (ignorados); sem JavaScript os resultados não são carregados.

### Valores oficiais e cálculos do Tempo Docente

- **Vem da fonte:** a proficiência (`medprof`) de cada escola, por série, componente,
  período e edição, e a identificação da escola (código, nome, rede e região). Esses
  valores aparecem sem alteração, só formatados com uma casa decimal.
- **Calculado pelo Tempo Docente:** a diferença em pontos entre as edições
  (`2025 − 2024`); a variação percentual (só no CSV); a média simples das escolas do
  recorte (na tela, no CSV, no relatório e em `period-benchmarks.json`), a diferença
  entre a escola e essa média e a mudança nessa diferença; a contagem de escolas com
  dados e o número de registros no recorte.
- **Texto gerado:** o bloco "Resultados em texto" e o relatório para impressão
  descrevem, em frases, os mesmos valores acima.
- **Arredondamento:** o que o site mostra tem uma casa decimal. Cada conta usa os
  valores sem arredondar e só o resultado é arredondado, por isso uma diferença entre
  médias pode divergir em 0,1 da subtração feita com os números já arredondados.
- **Aviso na página:** "Diferenças em pontos e variações percentuais são calculadas pelo Tempo Docente com base nos valores oficiais das edições consultadas."
  Aparece uma vez por consulta, junto da primeira tela com diferenças, e no relatório
  que traz diferenças. A visão geral não mostra diferenças.
- **Leitura:** esses cálculos não são classificações oficiais da SEDUC-SP e não
  indicam causa, mérito ou responsabilidade.

### Variação percentual no CSV (cálculo do Tempo Docente)

A coluna `Variação calculada pelo Tempo Docente (%)` **não é publicada pela fonte**.

- **O que é oficial:** a proficiência (`medprof`) de cada escola, por série,
  componente, período e edição. Nas colunas `Prof 2024` e `Prof 2025` ela aparece como
  publicada.
- **O que é derivado:** a coluna `Diferença calculada pelo Tempo Docente (pontos)`
  (`Prof 2025 − Prof 2024`) e a variação percentual, ambas calculadas pelo site.
- **Fórmula:** `(medprof de 2025 − medprof de 2024) ÷ medprof de 2024 × 100`, com os
  dois valores da mesma escola, série, componente e período (`withVariation` em
  `lib/saresp/analysis.ts`).
- **Ausência:** se faltar um dos dois anos, a diferença e a variação ficam vazias
  (nunca zero).
- **Divisão por zero:** se o valor de 2024 for zero, a variação fica vazia. Não há
  zero na base atual.
- **Precisão e arredondamento:** uma casa decimal, com vírgula; a metade é
  arredondada para longe do zero (`-11,25` vira `-11,3`; `2,85` vira `2,9`),
  descontado o resíduo de ponto flutuante (`roundHalfAway`). O arredondamento só
  afeta o texto exportado, não os cálculos.
- **Zero negativo:** o que arredonda para zero sai como `0,0`.
- **Leitura:** a variação não é classificação e não indica causa, mérito ou
  responsabilidade.

**Colunas de referência no CSV** (todas do Tempo Docente, depois da variação):

| Coluna | Conteúdo |
| --- | --- |
| `Média do mesmo período no recorte 2025 calculada pelo Tempo Docente (não é a média oficial da SEDUC-SP)` | média simples das escolas do recorte no período da linha |
| `Período da referência` | o mesmo período da linha |
| `Escolas com dados na referência 2025` | quantas escolas formam a média |
| `Diferença escola − referência 2025 calculada pelo Tempo Docente (pontos)` | `Prof 2025 − média`, com a média sem arredondar |
| `Observação sobre a referência` | "Média calculada" ou o motivo de não haver comparação |

Sem referência, os números ficam vazios (nunca zero).

### Metodologia do benchmark ("média das escolas do recorte")

O número comparado contra cada escola em `/saresp` **não é a média oficial da rede
estadual** divulgada pela SEDUC-SP. É a média simples (não ponderada por matrícula)
da proficiência de todas as escolas que atendem aos filtros aplicados no momento —
mesma série/ano, componente curricular, rede e demais filtros ativos
(`buildStateBenchmark` em `lib/saresp/analysis.ts`, agrupada estritamente por
`serieAno|componente`, nunca misturando série ou componente diferentes). Sem filtro
de período, resumos e gráficos usam o resultado `GERAL` de cada escola; com um turno,
só os resultados dele; a tabela detalhada, o CSV e o relatório usam sempre a média do
período de cada linha. A UI chama esse valor de "média geral das escolas do recorte" ou "média das
escolas do recorte no período da manhã/tarde/noite" (não "média do Estado") e expõe
essa explicação diretamente na página — ver o texto centralizado em
`lib/saresp/labels.ts`, que é a única fonte da palavra usada em toda a interface e
nos resultados em texto, para o texto nunca divergir entre componentes.

Cada média exibida vem acompanhada do número de escolas com dados que entraram
nela (`schoolCount2024`/`schoolCount2025`): uma linha por escola na camada resumida,
só valores existentes, no mesmo ano, série, componente, período e rede do cálculo.

Por que não pesar por matrícula: o CSV oficial de proficiência por escola não traz
o número de alunos avaliados por registro — só a proficiência agregada. Ponderar
sem esse dado exigiria estimar/inventar um peso, o que é exatamente o tipo de dado
fabricado que este projeto evita. Se a SEDUC-SP publicar matrícula por registro no
futuro, uma média ponderada real passa a ser possível.

### Identificação de escolas

O CSV oficial tem escolas homônimas com `CODESC` (código escolar) diferente — ex.:
duas escolas chamadas "CASTRO ALVES" (códigos `875` e `33613`), 36 nomes duplicados
nas ~9.500 escolas do arquivo de 2024. `CODESC` é o único campo garantidamente
único por escola nessa base; nome, rede e `CODRMET` sozinhos não bastam (a maioria
dos nomes duplicados está na mesma rede, e alguns até compartilham o mesmo
`CODRMET`).

Por isso:

- O pipeline (`scripts/saresp/build-data.mjs` → `schools-index.json`) preserva
  `codrmet` ("Código da Região Metropolitana" segundo o [dicionário de dados
  oficial](https://dados.educacao.sp.gov.br/dicionario-de-dados-proficiencia-saresp),
  um agrupamento numérico opaco sem nome público nesta base) além de `codesc`,
  `nomesc` e `rede` — confirmado 100% invariante por `codesc` nos dados reais, por
  isso o filtro de rede é aplicado no cliente, sem variante pré-computada por rede.
- A busca de escola em `/saresp` (`SchoolCombobox.tsx`) é um combobox acessível
  (padrão WAI-ARIA APG — `role="combobox"` + `role="listbox"`,
  `aria-activedescendant`, navegação completa por teclado) que monta cada sugestão
  como `"Nome — Rede · Região N — Cód. CODESC"` (`formatSchoolLabel` em
  `lib/saresp/analysis.ts`), uma por `codesc` — nunca uma por `nomesc`. Isso
  substitui o antigo `<datalist>` nativo, que sempre renderiza um `<option>` por
  escola no DOM (as 9.760) independente do que foi digitado, porque o navegador só
  filtra visualmente; o combobox novo renderiza só os `SCHOOL_MATCH_LIMIT` (30)
  primeiros resultados (ver "Cap de busca ambígua" acima). Escolher uma sugestão
  passa o `codesc` direto pro estado — sem parsear sufixo de texto —, então duas
  escolas com nome igual continuam individualmente selecionáveis. Texto livre que
  bate em várias escolas dentro do cap mostra o comparativo combinado das escolas
  casadas, com a coluna "Código" (abaixo) pra distinguir cada linha; acima do cap,
  a página só informa quantas escolas correspondem e pede pra refinar a busca.
- Escolas renomeadas entre 2024 e 2025 (43 das 9.760 — ver `schools-aliases.json`
  acima) continuam buscáveis pelo nome antigo: o cliente mescla índice e aliases
  (`withSearchKey`) pra montar a chave de busca de cada escola, embora a sugestão
  exibida sempre mostre o nome atual.
- Com uma escola resolvida, a página mostra "Escola selecionada: Nome — Rede ·
  Região N — Cód. CODESC" acima dos indicadores, e a tabela detalhada ganhou uma
  coluna "Código", para confirmar visualmente qual escola física está em tela.

**Limitação conhecida:** o [dicionário de dados oficial da SEDUC-SP](https://dados.educacao.sp.gov.br/dicionario-de-dados-proficiencia-saresp)
lista campos de município (`codmun`/`mun`) e diretoria de ensino (`DE`, em texto)
que **não existem** nas colunas do CSV atualmente salvo em
`data/saresp/source/*.csv` (`DEPADM;DEPBOL;NOMEDEPBOL;CODRMET;CODESC;NOMESC;
SERIE_ANO;COD_PER;PERIODO;CO_COMP;DS_COMP;MEDPROF` — confirmado batendo com o
cabeçalho real do arquivo). Não foi inventado um nome para os 7 valores de
`codrmet` (1-7) nem uma diretoria/município fabricados: o rótulo mostra o código
numérico cru ("Região 5"), não um nome de região. Se um export mais novo do
dataset oficial vier com essas colunas, dá pra enriquecer o rótulo com
município/diretoria de verdade — até lá, `codesc` é o identificador confiável e
`codrmet` é só um desempate geográfico aproximado.

## Sobre os arquivos herdados do template

Este projeto começou a partir do starter oficial do vinext (`vinext-starter`), que
foi desenhado para rodar na hospedagem interna da OpenAI ("Sites"). `app/
chatgpt-auth.ts` (helpers de login via ChatGPT — nenhuma página do site importava
esse arquivo) era um resquício confirmado sem uso e foi removido.

`.openai/hosting.json` **não é resíduo removível**, apesar de declarar bindings D1/
R2 hoje `null`: `vite.config.ts` faz `import hostingConfig from "./.openai/
hosting.json"` e usa `{ d1, r2 }` pra montar a config local do Wrangler — removê-lo
quebra `npm run dev`/`npm run build`. Fica documentado aqui porque essa afirmação
("é resíduo do starter, sem uso") estava incorreta numa versão anterior deste
README.

`db/` (Drizzle + D1, ver "Stack" acima) e `examples/d1/` seguem sem uso confirmado,
mas não foram removidos nesta rodada — só a remoção de `app/chatgpt-auth.ts` foi
verificada (zero importadores em todo o repo) com segurança suficiente para agir
sem checar cada consumidor em profundidade. `db/` continua compilando corretamente
(ver `worker/cloudflare-env.d.ts`) como scaffold opcional, não como erro pendente.

## Pendências conhecidas

Itens identificados numa revisão de confiabilidade estatística, identificação de
escolas, TypeScript e testes do SARESP, mas deliberadamente **não** implementados
nesta rodada — cada um envolve uma mudança de escopo maior que merece sua própria
revisão:

- **Sitemap** (`app/sitemap.ts`) — **resolvido**: agora inclui `/saresp`,
  `/bncc/ensino-medio` e as 5 áreas do Ensino Médio, além das rotas que já existiam
  (home, `/bncc`, Competências Gerais, Ensino Fundamental, os 9 componentes e suas
  páginas por ano, e a página `/bncc/<código>` de cada registro com código). Coberto
  por `tests/sitemap.test.mjs` (11 testes): presença das rotas principais, do Ensino
  Médio e do SARESP; ausência de URLs duplicadas, com parâmetro/fragmento ou de
  funcionalidades "Em breve"; domínio canônico em toda URL; e uma contagem total
  exata, recalculada a partir dos datasets brutos da BNCC, que pega qualquer rota
  perdida ou adicionada por engano.
- **CI** — **resolvido**: `.github/workflows/ci.yml` roda `npm ci`, `npm run lint`,
  `npm run typecheck` e `npm test` (que inclui `npm run build`) a cada pull request e
  a cada push em `main`, com permissões mínimas (`contents: read`), timeout de 15
  minutos e cancelamento automático de execuções antigas da mesma branch. Não faz
  deploy nem usa segredos.
- **Avisos de imagem do ESLint** (`@next/next/no-img-element` em `Header.tsx`/
  `Footer.tsx`): trocar `<img>` por `next/image` não foi feito porque o próprio
  `<Link>` do vinext já quebra em produção como Worker (ver "Bug conhecido" acima)
  — antes de reintroduzir outro componente do `next/*` em produção real, vale
  confirmar num deploy de teste que `next/image` funciona nesse runtime, o que
  este trabalho não cobriu.
