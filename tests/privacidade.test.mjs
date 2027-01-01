import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${path}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

// Texto visível, sem marcação nem entidades HTML — deixa as asserções de conteúdo livres de
// espaços, quebras de linha ou `&amp;` que a formatação do JSX ou a serialização do HTML mudem.
function visibleText(fragment) {
  return fragment
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

const CONTACT_EMAIL = "tempodocente@gmail.com";
const CLOUDFLARE_PRIVACY_URL = "https://www.cloudflare.com/privacypolicy/";
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const response = await render("/privacidade");
const html = await response.text();
const text = visibleText(html);

test("/privacidade renders with status 200", () => {
  assert.equal(response.status, 200);
});

// ---- Título, description e canonical ----

test("metadata: title, description and canonical are correct", () => {
  assert.match(html, /<title>Privacidade \| Tempo Docente<\/title>/);
  assert.match(html, /<meta name="description" content="Como o Tempo Docente utiliza métricas agregadas da Cloudflare/);
  assert.match(html, /<link rel="canonical" href="https:\/\/tempodocente\.com\.br\/privacidade"/);
});

test("metadata describes metric use in the present tense, without a blanket no-personal-data promise", () => {
  const metaDescriptions = [...html.matchAll(/<meta (?:name="description"|property="og:description") content="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(metaDescriptions.length >= 2, "expected both a description and an og:description");
  for (const description of metaDescriptions) {
    assert.match(description, /utiliza métricas agregadas da Cloudflare/i, `metadata should describe metric use in the present: ${description}`);
    assert.doesNotMatch(description, /sem coleta de dados pessoais/i, `metadata should not make a blanket no-personal-data promise: ${description}`);
  }
});

// ---- Heading principal ----

test("the main heading is exactly 'Privacidade'", () => {
  assert.match(html, /<h1>Privacidade<\/h1>/);
});

// ---- Estrutura: as quatro seções do texto aprovado ----

test("has the four approved section headings, in order", () => {
  const headings = [...html.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(headings, [
    "Buscas, filtros e o endereço da página",
    "Medição de uso (Cloudflare Web Analytics)",
    "Cookies e o que o Tempo Docente não faz",
    "Dúvidas",
  ]);
});

// ---- Ferramentas citadas e acesso sem cadastro/login ----

test("names BNCC, BNCC Computação, SAEB and SARESP, and states there is no signup/login", () => {
  for (const tool of ["BNCC", "BNCC Computação", "SAEB", "SARESP"]) {
    assert.ok(text.includes(tool), `expected the page to mention ${tool}`);
  }
  assert.match(text, /Não exige cadastro nem login/i);
  assert.match(text, /sem exigir cadastro ou login/i);
});

// ---- Termos de busca e filtros na URL, com a distinção do SAEB ----

test("discloses that BNCC/BNCC Computação search terms and SARESP filters stay in the page address", () => {
  assert.match(text, /\/bncc\?q=frações/);
  assert.match(text, /\/saresp\?busca=\.\.\.&escola=\.\.\./);
  assert.match(text, /histórico do seu navegador/i);
  assert.match(text, /acompanha o link se você copiá-lo/i);
});

test("distinguishes SAEB: municipality/school choice does not appear in the page address", () => {
  assert.match(text, /No SAEB, a escolha de município e escola não aparece no endereço da página/i);
});

test("names the official sources behind the displayed content (MEC, Inep, SEDUC-SP)", () => {
  assert.match(text, /MEC para a BNCC e a BNCC Computação/i);
  assert.match(text, /Inep para o SAEB/i);
  assert.match(text, /Secretaria da Educação do Estado de São Paulo para o SARESP/i);
});

// ---- Distinção: processamento do endereço pela hospedagem x medições do Web Analytics ----

test("distinguishes hosting's processing of the full address from what Web Analytics measures", () => {
  assert.match(text, /a infraestrutura que hospeda o site \(a Cloudflare\) processa o endereço completo da página para atender ao seu pedido/i);
  assert.match(text, /o Web Analytics não registra os parâmetros do endereço/i);
  assert.match(text, /separado do processamento técnico do endereço completo pela hospedagem/i);
});

test("explains Web Analytics in plain terms: browser sends measurements, Cloudflare shows stats on a panel", () => {
  assert.match(text, /o navegador envia ao Cloudflare medições de visita à página e de desempenho/i);
  assert.match(text, /a Cloudflare apresenta essas medições como estatísticas num painel/i);
});

test("states the project does not yet have its own usage measurement", () => {
  assert.match(text, /O Tempo Docente ainda não tem uma medição própria/i);
});

// ---- Cookies: práticas atuais, sem promessa genérica de "nenhum cookie" ----

test("describes current cookie/tracking practice without a blanket no-cookie promise", () => {
  assert.match(text, /não grava cookies de publicidade ou de rastreamento/i);
  assert.match(text, /não cria perfis individuais de visitantes/i);
  assert.match(text, /identificação indireta pelo navegador ou aparelho \(fingerprinting\)/i);
  assert.match(text, /não vende nem compartilha dados de uso com terceiros/i);
  // Must not claim the site (or its infrastructure) uses no cookies at all.
  assert.doesNotMatch(text, /não usa (nenhum|qualquer) cookie/i);
});

test("flags what was not confirmed about the hosting infrastructure's own cookies, without inventing a retention period", () => {
  assert.match(text, /o que a infraestrutura de hospedagem \(Cloudflare\) possa usar por conta própria, como\s*cookies técnicos de segurança/i);
  assert.match(text, /não confirmamos esse ponto/i);
  assert.doesNotMatch(text, /retid[oa]s? por \d+|retenção de \d+\s*(dias|meses|anos)/i);
});

// ---- Links: Cloudflare e contato ----

test("links to the Cloudflare Privacy Policy over HTTPS, opening in a new tab", () => {
  const hrefPattern = new RegExp(`href="${escapeRegex(CLOUDFLARE_PRIVACY_URL)}"`);
  assert.match(html, hrefPattern);
  assert.match(html, /href="https:\/\/www\.cloudflare\.com\/privacypolicy\/"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>\s*Política de Privacidade da Cloudflare/);
});

test("has a clickable mailto link to the current contact address", () => {
  const mailtoPattern = new RegExp(`href="mailto:${escapeRegex(CONTACT_EMAIL)}"`);
  assert.match(html, mailtoPattern);
});

// ---- Marcador de data: presente nesta revisão local, não uma data concreta ----

test("keeps the unfilled publication-date placeholder in this local revision, not a hardcoded date", () => {
  assert.match(text, /Última atualização: \[preencher com a data de publicação\]\./);
  // No concrete calendar date should appear where the placeholder is expected to be substituted
  // on publish day (this is a local, unpublished revision).
  assert.doesNotMatch(text, /Última atualização: \d{1,2} de \w+ de \d{4}/i);
});

// ---- Cuidados de redação preservados ----

test("makes no categorical legal claims and cites no LGPD legal basis", () => {
  assert.doesNotMatch(html, /base legal|fundamento legal|art(igo)?\.?\s*\d+.{0,20}(LGPD|lei)/i);
  assert.doesNotMatch(html, /garantimos legalmente|em conformidade com a LGPD/i);
});

test("makes no blanket 'no personal data is collected' promise anywhere on the page", () => {
  assert.doesNotMatch(text, /sem coleta de dados pessoais/i);
  assert.doesNotMatch(text, /não coletamos nenhum dado pessoal/i);
  assert.doesNotMatch(text, /nenhum dado pessoal é coletado/i);
});

test("never mentions GA4, Google Analytics, Google Tag Manager, Zaraz or Plausible", () => {
  assert.doesNotMatch(html, /\bGA4\b|Google Analytics|Google Tag Manager|\bZaraz\b|\bPlausible\b/i);
});

test("never claims an Analytics Engine or already-active product-level events", () => {
  assert.doesNotMatch(html, /Analytics Engine/i);
  assert.doesNotMatch(html, /já (coletamos|medimos|registramos) (eventos|interações)/i);
});

// ---- Ausência de scripts/beacons de analytics inseridos manualmente pelo projeto ----

// IMPORTANT — what this test does and does NOT assert.
//
// It asserts only that THE PROJECT does not embed any analytics script, token or beacon
// attribute of its own into the HTML it produces. That is the part the codebase controls.
//
// It deliberately does NOT assert that no beacon reaches the visitor's browser in production.
// On tempodocente.com.br the Cloudflare Web Analytics beacon IS active: Cloudflare injects it
// automatically at the edge of its zone, as the HTML response passes through, and the browser
// then POSTs to /cdn-cgi/rum. That injection happens after this HTML leaves the Worker, so it
// is invisible both to this render and to the workers.dev preview, which sits outside the zone.
// Asserting "no beacon in production" here would therefore be false — see the page copy, which
// documents the active beacon explicitly.
test("the project itself embeds no analytics script, token or beacon attribute in the HTML it produces", () => {
  assert.doesNotMatch(html, /cloudflareinsights\.com/i, "the project must not hardcode the Cloudflare beacon script");
  assert.doesNotMatch(html, /gtag\(|googletagmanager\.com|google-analytics\.com/i);
  assert.doesNotMatch(html, /data-cf-beacon|data-token/i, "the project must not hardcode a beacon token/attribute");
  assert.doesNotMatch(html, /\bZaraz\b|\bPlausible\b/i);
});

test("the repository contains no manual analytics implementation anywhere in app/ or worker/", () => {
  // Complements the render-level check above: guards the source itself, so a beacon can never be
  // added by hand without this test failing. Edge injection by Cloudflare is out of scope here.
  const offenders = [];
  for (const root of ["app", "worker"]) {
    const rootDir = fileURLToPath(new URL(`../${root}`, import.meta.url));
    for (const entry of readdirSync(rootDir, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.(tsx?|jsx?|mjs|css)$/.test(entry.name)) continue;
      const full = join(entry.parentPath ?? entry.path, entry.name);
      if (/cloudflareinsights\.com|data-cf-beacon|googletagmanager|google-analytics\.com|gtag\(/i.test(readFileSync(full, "utf-8"))) {
        offenders.push(full);
      }
    }
  }
  assert.deepEqual(offenders, [], `unexpected analytics implementation found in: ${offenders.join(", ")}`);
});

// ---- Link no Footer ----

test("the Footer links to /privacidade with the label 'Privacidade'", () => {
  const footerBlock = html.match(/<footer class="footer">[^]*?<\/footer>/)?.[0] ?? "";
  assert.ok(footerBlock, "footer not found");
  assert.match(footerBlock, /href="\/privacidade">Privacidade</);
});

// ---- Regressão: Header, Footer e demais páginas continuam funcionando ----

test("homepage, /bncc, /saresp and /sobre still render correctly alongside the new /privacidade page", async () => {
  for (const path of ["/", "/bncc", "/saresp", "/sobre"]) {
    const resp = await render(path);
    assert.equal(resp.status, 200, `${path} should still render 200`);
  }
});
