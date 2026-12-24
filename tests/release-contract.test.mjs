import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const sha256 = (path) => createHash("sha256").update(readFileSync(new URL(`../${path}`, import.meta.url))).digest("hex");

const CANONICAL = "5e9a8438ee652c9be5b44fb781a2ba94db9dafffddcc720c254bc291aab2d72b";

test("canonical dataset remains exactly 114 packaged resources", () => {
  assert.equal(sha256("prisma/verified-resources.csv"), CANONICAL);
  const data = JSON.parse(read("prisma/verified-resources.json"));
  assert.equal(data.resources.length, 114);
  assert.equal(new Set(data.resources.map((row) => row.id)).size, 114);
  assert.equal(data.resources.every((row) => row.published === true), true);
});

test("dual-view router keeps ResourceCite and QR Resets in one app", () => {
  const switcher = read("src/components/shared/site-switcher.tsx");
  const router = read("src/components/shared/site-router.tsx");
  assert.match(switcher, /label: "ResourceCite™"/);
  assert.match(switcher, /label: "QR Resets™"/);
  assert.match(switcher, /<BrandName name=\{info\.short\b/);
  assert.match(router, /<Directory \/>/);
  assert.match(router, /<QrSite \/>/);
});

test("both hero halos are circular and use equal dimensions", () => {
  const directoryHero = read("src/components/bndr/hero.tsx");
  const qrSite = read("src/components/qr/qr-site.tsx");
  const css = read("src/app/globals.css");
  assert.match(directoryHero, /h-\[70vmin\] w-\[70vmin\]/);
  assert.match(qrSite, /h-\[70vmin\] w-\[70vmin\]/);
  assert.doesNotMatch(directoryHero, /h-\[60vmin\] w-\[90vmin\]/);
  assert.match(css, /radial-gradient\(\s*circle at center/);
});

test("global day/night palette preserves bone, exact magenta, and existing dark blue", () => {
  const css = read("src/app/globals.css");
  assert.match(css, /--theme-light-background: #F3EDE6;/);
  assert.match(css, /--theme-light-foreground: #111111;/);
  assert.match(css, /--theme-light-primary: #FF355E;/);
  assert.match(css, /--theme-dark-primary: oklch\(0\.68 0\.16 235\);/);
  assert.match(css, /--brand-accent: var\(--theme-light-primary\);/);
  assert.match(css, /\.dark\s*\{[\s\S]*--brand-accent: var\(--theme-dark-primary\);/);
  assert.match(css, /\.bndr-glass-panel/);
});

test("production runtime packages and preflights the bundled Python verifier", () => {
  const pkg = JSON.parse(read("package.json"));
  const start = read("scripts/start-production.mjs");
  const runtimeCheck = read("scripts/verify-verifier-runtime.mjs");
  assert.match(pkg.scripts["build:next"], /cp -R verifier \.next\/standalone\/verifier/);
  assert.equal(pkg.scripts["verify:verifier-runtime"], "node scripts/verify-verifier-runtime.mjs verifier/resource_verifier_core.py");
  assert.match(start, /assertVerifierRuntime\(verifierScript\)/);
  assert.match(start, /BNDR_VERIFIER_READY/);
  assert.match(start, /cwd: standaloneRoot/);
  assert.match(runtimeCheck, /EXPECTED_VERIFIER_VERSION = "4\.0\.0"/);
});

test("Railway initializes durable local storage at service start and uses real health path", () => {
  const railway = read("railway.toml");
  const pkg = JSON.parse(read("package.json"));
  assert.match(railway, /builder = "DOCKERFILE"/);
  // With the Dockerfile builder the production gate lives in the image build.
  assert.match(read("Dockerfile"), /^RUN npm run build$/m);
  assert.doesNotMatch(railway, /preDeployCommand/);
  assert.match(railway, /healthcheckPath = "\/api\/health"/);
  assert.equal(pkg.scripts.start, "node scripts/start-production.mjs");
  assert.equal(pkg.scripts["db:prepare"], "node scripts/prepare-database.mjs");
  assert.match(read("scripts/start-production.mjs"), /Railway SQLite mode requires an attached persistent volume/);
  assert.match(read("scripts/start-production.mjs"), /\["db", "push"/);
});

test("deployment seed bootstraps once and health does not overwrite mutable live resource state", () => {
  const seed = read("scripts/seed-verified-resources.mjs");
  const health = read("src/app/api/health/route.ts");
  assert.doesNotMatch(seed, /\.deleteMany\s*\(/);
  assert.match(seed, /tx\.resource\.upsert/);
  assert.match(seed, /tx\.datasetImport\.upsert/);
  assert.match(seed, /if \(prior\)/);
  assert.doesNotMatch(seed, /matchingRows === payload\.resources\.length/);
  assert.match(health, /db\.datasetImport\.findUnique/);
  assert.doesNotMatch(health, /sourceDatasetHash: EXPECTED_DATASET_SHA256/);
  assert.match(health, /status: ready \? 200 : 503/);
});

test("Railway config uses deterministic Docker builder and start-time volume initialization", () => {
  const railway = read("railway.toml");
  assert.match(railway, /builder\s*=\s*"DOCKERFILE"/);
  assert.match(railway, /dockerfilePath\s*=\s*"Dockerfile"/);
  assert.doesNotMatch(railway, /buildCommand/);
  assert.doesNotMatch(railway, /preDeployCommand/);
  assert.match(railway, /startCommand\s*=\s*"npm run start"/);
  assert.match(railway, /healthcheckPath\s*=\s*"\/api\/health"/);
});

test("build is self-contained from Google font network fetches", () => {
  assert.doesNotMatch(read("src/app/layout.tsx"), /next\/font\/google/);
});

test("browser mutations are same-origin gated", () => {
  const guard = read("src/lib/request-origin.ts");
  assert.match(guard, /NEXTAUTH_URL/);
  assert.match(guard, /ORIGIN_REQUIRED/);
  assert.match(guard, /ORIGIN_FORBIDDEN/);
  assert.match(read("src/lib/require-admin.ts"), /requireSameOriginMutation\(req\)/);
  assert.match(read("src/app/api/qr/requests/route.ts"), /requireSameOriginMutation\(req\)/);
});

test("public pending register exposes only name and reason", () => {
  const source = read("src/app/api/pending/route.ts");
  assert.match(source, /select:\s*\{\s*name:\s*true,\s*reason:\s*true\s*\}/);
  assert.doesNotMatch(source, /select:\s*\{[^}]*phone/i);
  assert.doesNotMatch(source, /select:\s*\{[^}]*website/i);
  assert.doesNotMatch(source, /select:\s*\{[^}]*sourceNote/i);
});

test("public ResourceCite copy removes the obsolete priority-resource presentation", () => {
  const source = read("src/components/bndr/directory.tsx");
  const hero = read("src/components/bndr/hero.tsx");
  const stats = read("src/components/bndr/stats-strip.tsx");
  assert.doesNotMatch(source + hero + stats, /Strongest five for your stated need|Priority resources|Priority matches|operator-marked/i);
  assert.match(hero, /Browse all/);
});


test("Railway-local SQLite is default while PostgreSQL/Supabase remains opt-in", () => {
  const backend = read("scripts/storage-backend.mjs");
  const sqliteSchema = read("prisma/sqlite/schema.prisma");
  const postgresSchema = read("prisma/postgres/schema.prisma");
  assert.match(backend, /STORAGE_BACKEND \|\| "sqlite"/);
  assert.match(backend, /RAILWAY_VOLUME_MOUNT_PATH/);
  assert.match(sqliteSchema, /provider = "sqlite"/);
  assert.match(postgresSchema, /provider = "postgresql"/);
});

test("browser-side advocate state remains localStorage-backed", () => {
  for (const file of [
    "src/components/bndr/use-saved-resources.ts",
    "src/components/bndr/use-resource-notes.ts",
    "src/components/bndr/use-contact-log.ts",
    "src/components/bndr/use-collections.ts",
  ]) {
    assert.match(read(file), /localStorage/);
  }
});

test("Railway health gates real data readiness without making admin setup a deploy prerequisite", () => {
  const health = read("src/app/api/health/route.ts");
  assert.match(health, /persistenceReady\(\)/);
  assert.match(health, /adminConfigured\(\)/);
  assert.match(health, /const ready = dbReady && datasetReady && persistence && verifier;/);
  assert.doesNotMatch(health, /dbReady && datasetReady && persistence && verifier && admin/);
});

test("release verifier requires production start plus HTTP 200 health before runtime pass", () => {
  const source = read("scripts/release-verify.mjs");
  assert.match(source, /production-start-health/);
  assert.match(source, /npm", \["run", "start"\]/);
  assert.match(source, /\/api\/health/);
  assert.match(source, /response\?\.status === 200/);
  assert.match(source, /productionRuntimeVerified = true/);
});


test("category and resource presentation is neutral by default", () => {
  const grid = read("src/components/bndr/category-grid.tsx");
  const pills = read("src/components/bndr/category-pills.tsx");
  const directory = read("src/components/bndr/directory.tsx");
  const card = read("src/components/bndr/resource-card.tsx");
  const search = read("src/lib/search.ts");
  assert.match(grid, /CATEGORIES\.filter\(\(cat\) => \(counts\[cat\.slug\] \?\? 0\) > 0\)/);
  assert.doesNotMatch(grid, /slice\(0,\s*6\)|sort\([^)]*count|top 6/i);
  assert.match(pills, /bndr-filter-pill/);
  assert.doesNotMatch(pills, /rounded-r-none|border-l-0/);
  assert.doesNotMatch(directory, /FeaturedSpotlight/);
  assert.match(directory, /useInfiniteQuery/);
  assert.match(directory, /fetchNextPage/);
  assert.doesNotMatch(directory, /limit:\s*500/);
  assert.doesNotMatch(card, /md:col-span-2|lg:col-span-3/);
  assert.doesNotMatch(card, /tags\.slice\(0,\s*isPriority/);
  assert.match(search, /a\.name\.localeCompare\(b\.name\)/);
});

test("emoji glyphs are removed and custom BNDR SVG icons are present", () => {
  const files = [
    "src/components/bndr/category-grid.tsx",
    "src/components/bndr/advocate-dashboard.tsx",
    "src/components/bndr/saved-resources-panel.tsx",
    "src/components/bndr/use-goal-celebration.ts",
    "src/components/qr/qr-site.tsx",
  ];
  const emoji = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  for (const file of files) assert.doesNotMatch(read(file), emoji);
  const icons = read("src/components/shared/bndr-icons.tsx");
  assert.match(icons, /function IconFrame/);
  assert.match(icons, /export function CategoryGlyph/);
  assert.match(icons, /export function BndrCheckIcon/);
});

test("source normalizer and canonical data remain fixed while ingestion uses the shared pipeline", () => {
  assert.equal(sha256("src/lib/pii.ts"), "092ea94d6772f7f6d1ab6eed68ddfe7f52cb946babc6625b7de385fdaed8d72e");
  assert.equal(sha256("prisma/verified-resources.csv"), CANONICAL);
  const importRoute = read("src/app/api/admin/resources/import/route.ts");
  const bulkUi = read("src/components/bndr/admin-bulk-import.tsx");
  assert.match(importRoute, /prepareResourceBatch/);
  assert.match(importRoute, /prepareResourceDocument/);
  assert.match(importRoute, /db\.\$transaction/);
  assert.doesNotMatch(importRoute, /openai|anthropic|gemini|llm/i);
  assert.match(bulkUi, /\.txt,\.md,\.markdown,\.json,\.xml/);
  assert.match(bulkUi, /value="markdown"/);
  assert.match(bulkUi, /value="json"/);
  assert.match(bulkUi, /value="xml"/);
});

test("admin login uses persistent single-admin credentials with Railway bootstrap and server gates", () => {
  const auth = read("src/lib/auth-options.ts");
  const credentials = read("src/lib/admin-credentials.ts");
  const core = read("src/lib/admin-credential-core.ts");
  const adminRoute = read("src/app/api/admin/resources/route.ts");
  const adminPage = read("src/app/admin/page.tsx");
  assert.match(credentials, /process\.env\.ADMIN_EMAIL/);
  assert.match(credentials, /process\.env\.ADMIN_PASSWORD_HASH/);
  assert.match(credentials, /process\.env\.ADMIN_PASSWORD/);
  assert.match(credentials, /process\.env\.ADMIN_RECOVERY_KEY/);
  assert.match(core, /existing = await deps\.store\.get\(\)/);
  assert.match(core, /bootstrapIfMissing/);
  assert.match(auth, /authenticateAdminCredential\(email, password\)/);
  assert.match(auth, /isAdminCredentialVersionCurrent\(token\)/);
  assert.match(adminPage, /getServerSession\(authOptions\)/);
  assert.match(adminRoute, /requireAdminRateLimited\(req, RATE_LIMITS\.resourceMutation\)/);
  assert.match(adminRoute, /createResourceRecord\(\{ \.\.\.parsed\.data, verified: false \}, actor\)/);
});

test("category contact coverage remains available internally but is not exposed by public category presentation", () => {
  const statsRoute = read("src/app/api/stats/route.ts");
  const adminStatsRoute = read("src/app/api/admin/stats/route.ts");
  const directory = read("src/components/bndr/directory.tsx");
  const grid = read("src/components/bndr/category-grid.tsx");
  const types = read("src/lib/types.ts");
  assert.match(statsRoute, /categoryContactCoverage/);
  assert.match(statsRoute, /db\.resource\.groupBy/);
  assert.match(statsRoute, /pubFilter = PUBLIC_RESOURCE_WHERE/);
  assert.match(read("src/lib/public-visibility.ts"), /published:\s*true/);
  assert.doesNotMatch(directory, /stats\?\.categoryContactCoverage/);
  assert.doesNotMatch(grid, /categoryContactCoverage|phonePercent|emailPercent|webPercent|Source-backed category/);
  assert.match(types, /categoryContactCoverage:/);
  assert.match(adminStatsRoute, /categoryContactCoverage/);
  assert.match(adminStatsRoute, /phoneNormalized:\s*\{\s*not:\s*null\s*\}/);
  assert.match(adminStatsRoute, /email:\s*\{\s*not:\s*null\s*\}/);
  assert.match(adminStatsRoute, /website:\s*\{\s*not:\s*null\s*\}/);
});

test("forgot-password recovery is explicit, short-lived, same-origin, and version-invalidating", () => {
  const login = read("src/components/bndr/admin-login-form.tsx");
  const flow = read("src/components/bndr/admin-forgot-password-form.tsx");
  const proof = read("src/app/api/admin-recovery/verify/route.ts");
  const reset = read("src/app/api/admin-recovery/password/route.ts");
  const ticket = read("src/lib/admin-recovery-ticket-core.ts");
  assert.match(login, /Forgot password\?/);
  assert.match(flow, /performAdminRecoveryProof/);
  assert.match(flow, /performAdminPasswordReset/);
  assert.match(proof, /createAdminRecoveryTicket/);
  assert.match(reset, /resetAdminPasswordWithRecoveryGrant/);
  assert.match(ticket, /ADMIN_RECOVERY_TICKET_TTL_MS = 10 \* 60 \* 1000/);
  assert.match(ticket, /timingSafeEqual/);
  assert.match(reset, /RECOVERY_EXPIRED/);
});

test("forgot-admin-email recovery requires proof and does not disclose identity before success", () => {
  const login = read("src/components/bndr/admin-login-form.tsx");
  const flow = read("src/components/bndr/admin-forgot-email-form.tsx");
  const route = read("src/app/api/admin-recovery/email/route.ts");
  assert.match(login, /Forgot email \/ username\?/);
  assert.match(flow, /performAdminEmailRecovery/);
  assert.match(flow, /Your username is the admin email used to sign in\./);
  assert.match(route, /verifyAdminRecoveryCredential/);
  assert.match(route, /requireSameOriginMutation\(req\)/);
  assert.match(route, /RATE_LIMITS\.adminRecoveryProof/);
  assert.match(route, /\{ ok: true, email: recovery\.admin\.email \}/);
  assert.doesNotMatch(route, /console\.(?:log|error)\([^\n]*(?:recovery\.admin\.email|parsed\.data|recoveryKey)/);
});

test("shared Dialog and Sheet glass surfaces retain fixed positioning and dark category rail is opaque", () => {
  const globals = read("src/app/globals.css");
  const light = read("src/app/light-mode-surfaces.css");

  assert.match(
    globals,
    /\.bndr-glass-panel\[data-slot="dialog-content"\],[\s\S]*\.bndr-glass-panel\[data-slot="sheet-content"\][\s\S]*position:\s*fixed;/,
  );
  assert.match(
    globals,
    /\.bndr-glass-panel\[data-slot="dialog-content"\] > \[data-slot="dialog-close"\],[\s\S]*\.bndr-glass-panel\[data-slot="sheet-content"\] > \[data-slot="sheet-close"\][\s\S]*position:\s*absolute;/,
  );
  assert.match(
    globals,
    /\.dark \.bndr-category-filter-bar \{[\s\S]*background:\s*color-mix\(in oklch,[\s\S]*backdrop-filter:\s*none;/,
  );
  assert.match(
    light,
    /:root:not\(\.dark\) \.bndr-category-filter-bar \{[\s\S]*backdrop-filter:\s*none;/,
  );
});
