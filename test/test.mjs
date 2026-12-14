// node test/test.mjs: runs the validator against fixtures in a sandbox. Exit 1 on failure.
import { readFileSync } from 'node:fs'; import vm from 'node:vm'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const A = p => join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', p);
const el = () => ({ addEventListener() {}, classList: { add() {} }, value: '', innerHTML: '', children: [], querySelectorAll: () => [], content: { firstElementChild: null } });
function load(file, ids) {
  const els = Object.fromEntries(ids.map(i => [i, el()]));
  const ctx = { document: { getElementById: id => els[id] || null }, window: {}, fetch: () => new Promise(() => {}), navigator: {}, console, URL, setTimeout };
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(readFileSync(A(file), 'utf8'), ctx); return ctx;
}
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const rules = JSON.parse(readFileSync(A('schema-rules.json'), 'utf8'));
const sv = load('schema-validator.js', ['sv', 'sv-input', 'sv-url', 'sv-out', 'sv-run', 'sv-clear', 'sv-example']);
const T = (o, url) => sv.__svTest(typeof o === 'string' ? o : JSON.stringify(o), url, rules);
const sev = (r, s) => r.nodes.flatMap(n => n.issues).filter(i => i[0] === s);
const good = { '@context': 'https://schema.org', '@type': 'Plumber', '@id': 'https://x.com/#b', name: 'X Plumbing', url: 'https://x.com/', image: 'https://x.com/a.jpg', telephone: '+13525550100', priceRange: '$$',
  address: { '@type': 'PostalAddress', streetAddress: '1 Main St', addressLocality: 'Leesburg', addressRegion: 'FL', postalCode: '34748', addressCountry: 'US' }, geo: { latitude: 28.8, longitude: -81.9 },
  openingHoursSpecification: [{ dayOfWeek: ['Monday'], opens: '08:00', closes: '17:00' }], sameAs: ['https://www.facebook.com/x'], areaServed: 'Leesburg' };
let r = T(good, 'https://x.com/'); ok(sev(r, 'error').length === 0 && sev(r, 'warning').length === 0, 'correct Plumber: no errors or warnings');
r = T({ ...good, address: undefined }); ok(sev(r, 'error').some(i => /address/.test(i[1])), 'Plumber without address: error');
r = T({ ...good, '@type': 'PestControl' }); ok(sev(r, 'error').some(i => /PestControl is not a schema.org type/.test(i[1])), 'PestControl type flagged');
r = T({ ...good, aggregateRating: { ratingValue: 5, reviewCount: 9 } }); ok(sev(r, 'warning').some(i => /Self-serving/.test(i[1])), 'self-serving aggregateRating warned');
r = T({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: 'Q?', acceptedAnswer: { text: 'A <script>x</script>' } }] }); ok(sev(r, 'warning').some(i => /script/.test(i[1])), 'FAQ answer with <script> warned');
r = T({ '@context': 'https://schema.org', '@type': 'Dataset', name: 'D', description: 'A dataset description that is comfortably longer than fifty characters.', distribution: [{ encodingFormat: 'text/csv' }] }); ok(sev(r, 'error').some(i => /contentUrl/.test(i[1])), 'Dataset distribution without contentUrl: error');
r = T('{ "@context": "https://schema.org", "@type": "Plumber", "name": "X", }'); ok(r.parseErrors.length === 1 && /JSON syntax error/.test(r.parseErrors[0]), 'broken JSON reported with position');
r = T({ '@context': 'https://schema.org', '@graph': [good, { ...good, '@type': 'Organization', telephone: '+13525550199' }] }); ok(r.nodes.length === 2 && r.cross.some(i => /Different telephone/.test(i[1])) && r.cross.some(i => /Duplicate @id/.test(i[1])), '@graph expanded; duplicate @id and different phones caught');
r = T({ ...good, '@context': 'http://schema.org' }); ok(sev(r, 'warning').some(i => /http/.test(i[1])), 'http @context warned');

const kb = f => Math.round(readFileSync(A(f)).length / 1024);
ok(kb('schema-validator.js') < 40, 'schema-validator.js under 40 KB (' + kb('schema-validator.js') + ' KB)');
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
