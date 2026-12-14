/* ARC Affiliates JSON-LD schema validator. Runs entirely in the browser: nothing is fetched except this site's own
   rules file (/assets/tools/schema-rules.json), nothing is sent or stored. ES2019, no dependencies.
   Fixtures (checked by build/tools/test-tools.mjs): a correct Plumber; a Plumber missing address; PestControl type;
   self-serving aggregateRating; FAQPage with a <script> tag in an answer; Dataset without distribution; broken JSON. */
(function () {
  'use strict';
  var d = document, root = d.getElementById('sv');
  if (!root) return;
  var input = d.getElementById('sv-input'), pageUrl = d.getElementById('sv-url'), out = d.getElementById('sv-out');
  var RULES = null;
  var EXAMPLE = '<script type="application/ld+json">\n' + JSON.stringify({
    '@context': 'https://schema.org', '@type': 'Plumber', '@id': 'https://example-plumbing.com/#business',
    name: 'Example Plumbing Co.', url: 'https://example-plumbing.com/', image: 'https://example-plumbing.com/van.jpg',
    telephone: '+13525550100', priceRange: '$$',
    address: { '@type': 'PostalAddress', streetAddress: '100 Main St', addressLocality: 'Leesburg', addressRegion: 'FL', postalCode: '34748', addressCountry: 'US' },
    geo: { '@type': 'GeoCoordinates', latitude: 28.8108, longitude: -81.8779 },
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '08:00', closes: '17:00' }],
    areaServed: ['Leesburg', 'Tavares', 'The Villages'],
    sameAs: ['https://www.facebook.com/exampleplumbing', 'https://www.yelp.com/biz/example-plumbing-leesburg']
  }, null, 2) + '\n</scr' + 'ipt>';

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function types(n) { var t = n && n['@type']; return Array.isArray(t) ? t.map(String) : (t ? [String(t)] : []); }
  function has(n, k) { var v = n[k]; return !(v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)); }
  function isUrl(s) { return typeof s === 'string' && /^https?:\/\/[^\s/]+\.[^\s]+/.test(s); }
  function arr(v) { return v === undefined || v === null ? [] : (Array.isArray(v) ? v : [v]); }
  function iso(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(s); }

  /* ---------- extraction ---------- */
  function lineCol(text, pos) { var pre = text.slice(0, pos).split('\n'); return { line: pre.length, col: pre[pre.length - 1].length + 1 }; }
  function parseJson(text, label) {
    try { return { ok: true, value: JSON.parse(text) }; } catch (e) {
      var m = /position (\d+)/.exec(e.message), where = '';
      if (m) { var lc = lineCol(text, +m[1]); where = ' (line ' + lc.line + ', column ' + lc.col + ')'; }
      else { var m2 = /line (\d+) column (\d+)/.exec(e.message); if (m2) where = ' (line ' + m2[1] + ', column ' + m2[2] + ')'; }
      return { ok: false, error: label + ': JSON syntax error' + where + '. ' + e.message };
    }
  }
  function splitTopLevel(text) {
    var parts = [], depth = 0, start = -1, inStr = false, escp = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inStr) { if (escp) escp = false; else if (c === '\\') escp = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') { inStr = true; continue; }
      if (c === '{' || c === '[') { if (depth === 0) start = i; depth++; }
      else if (c === '}' || c === ']') { depth--; if (depth === 0 && start >= 0) { parts.push(text.slice(start, i + 1)); start = -1; } }
    }
    return parts;
  }
  function extract(raw) {
    var text = raw.trim(), blocks = [], errors = [];
    if (!text) return { blocks: blocks, errors: ['Paste a page\'s HTML or a JSON-LD block first.'] };
    if (/^https?:\/\/\S+$/.test(text)) return { blocks: blocks, errors: ['Paste the page\'s HTML (View source, select all, copy). This tool does not fetch pages.'] };
    if (/^</.test(text) || /<script[^>]*application\/ld\+json/i.test(text)) {
      var doc = new DOMParser().parseFromString(text, 'text/html');
      var sc = doc.querySelectorAll('script[type="application/ld+json"], script[type="application/ld+json;charset=utf-8"]');
      if (!sc.length) errors.push('No <script type="application/ld+json"> blocks found in the pasted HTML.');
      sc.forEach(function (s, i) { var r = parseJson(s.textContent.trim(), 'Block ' + (i + 1)); if (r.ok) blocks.push(r.value); else errors.push(r.error); });
      return { blocks: blocks, errors: errors };
    }
    var whole = parseJson(text, 'Input');
    if (whole.ok) return { blocks: [whole.value], errors: errors };
    var parts = splitTopLevel(text);
    if (parts.length > 1) { parts.forEach(function (p, i) { var r = parseJson(p, 'Block ' + (i + 1)); if (r.ok) blocks.push(r.value); else errors.push(r.error); }); return { blocks: blocks, errors: errors }; }
    errors.push(whole.error); return { blocks: blocks, errors: errors };
  }
  function nodesOf(blocks) {
    var nodes = [];
    function add(v, ctx) {
      if (Array.isArray(v)) { v.forEach(function (x) { add(x, ctx); }); return; }
      if (!v || typeof v !== 'object') return;
      var c = v['@context'] || ctx;
      if (v['@graph']) { add(v['@graph'], c); var rest = Object.keys(v).filter(function (k) { return k !== '@graph' && k !== '@context'; }); if (!rest.length) return; }
      nodes.push({ node: v, context: c });
    }
    blocks.forEach(function (b) { add(b, null); });
    return nodes;
  }

  /* ---------- rules ---------- */
  function ruleFor(t) {
    if (RULES.localbusiness_subtypes.indexOf(t) >= 0) return { key: 'LocalBusiness', r: RULES.types.LocalBusiness };
    var r = RULES.types[t]; if (!r) return null;
    if (r.same_as) return { key: r.same_as, r: RULES.types[r.same_as] };
    return { key: t, r: r };
  }
  function checkPhone(v, issues) {
    if (typeof v !== 'string') return;
    if (/[a-z]/i.test(v.replace(/ext\.?|x(?=\s*\d)/gi, ''))) issues.push(['warning', 'telephone contains letters: "' + v + '".']);
    else if (!/^\+\d{8,15}$/.test(v.replace(/[\s().-]/g, ''))) issues.push(['warning', 'telephone is not in international (E.164) form, e.g. +13525550100: "' + v + '".']);
  }
  function checkNode(n, ctx, all, url) {
    var issues = [], ts = types(n);
    if (!ts.length) issues.push(['error', 'No @type.']);
    var c = n['@context'] || ctx;
    if (!c) issues.push(['warning', 'No @context. Use "https://schema.org".']);
    else if (typeof c === 'string') {
      if (/^http:\/\/schema\.org\/?$/.test(c)) issues.push(['warning', '@context uses http; use "https://schema.org".']);
      else if (/^schema\.org\/?$/.test(c)) issues.push(['warning', '@context has no protocol; use "https://schema.org".']);
      else if (!/^https:\/\/schema\.org\/?$/.test(c)) issues.push(['warning', '@context is "' + c + '"; expected "https://schema.org".']);
    }
    var known = false;
    ts.forEach(function (t) {
      if (RULES.not_types[t]) issues.push(['error', RULES.not_types[t]]);
      var rf = ruleFor(t); if (!rf) return; known = true;
      rf.r.required.forEach(function (k) { if (!has(n, k)) issues.push(['error', t + ': missing required "' + k + '".']); });
      rf.r.recommended.forEach(function (k) { if (!has(n, k)) issues.push(['warning', t + ': recommended "' + k + '" is missing.']); });
      if (rf.key === 'LocalBusiness') checkLocal(n, issues, url);
      if (rf.key === 'Service') checkService(n, issues);
      if (t === 'FAQPage') checkFaq(n, issues);
      if (rf.key === 'Article') checkArticle(n, issues);
      if (t === 'Dataset') checkDataset(n, issues);
      if (t === 'BreadcrumbList') checkCrumbs(n, issues);
    });
    if (ts.length && !known && !ts.some(function (t) { return RULES.not_types[t]; })) issues.push(['note', 'This tool has no rules for ' + ts.join(', ') + '; only general checks were run.']);
    checkDates(n, issues);
    if (url && typeof n.url === 'string' && isUrl(n.url) && isUrl(url)) {
      try { if (new URL(n.url).host.replace(/^www\./, '') !== new URL(url).host.replace(/^www\./, '')) issues.push(['warning', 'url (' + n.url + ') is on a different host from the page URL you entered.']); } catch (e) {}
    }
    return issues;
  }
  function checkLocal(n, issues, url) {
    var a = n.address;
    if (a && typeof a === 'object' && !Array.isArray(a)) {
      RULES.address_fields.forEach(function (k) { if (!has(a, k)) issues.push(['error', 'address: missing "' + k + '".']); });
    } else if (typeof a === 'string') issues.push(['error', 'address is plain text; use a PostalAddress with streetAddress, addressLocality, addressRegion, postalCode and addressCountry.']);
    if (has(n, 'telephone')) checkPhone(n.telephone, issues);
    if (n.geo) {
      var la = Number(n.geo.latitude), lo = Number(n.geo.longitude);
      if (isNaN(la) || isNaN(lo)) issues.push(['error', 'geo: latitude and longitude must be numbers.']);
      else if (Math.abs(la) > 90 || Math.abs(lo) > 180) issues.push(['error', 'geo: latitude or longitude out of range.']);
      if (typeof n.geo.latitude === 'string') issues.push(['note', 'geo: latitude is a string; a number is cleaner.']);
    }
    arr(n.openingHoursSpecification).forEach(function (o, i) {
      arr(o.dayOfWeek).forEach(function (dy) { var name = String(dy).replace(/^https?:\/\/schema\.org\//, ''); if (RULES.days.indexOf(name) < 0) issues.push(['error', 'openingHoursSpecification[' + i + ']: "' + dy + '" is not a valid dayOfWeek.']); });
      ['opens', 'closes'].forEach(function (k) { if (o[k] !== undefined && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(o[k])) issues.push(['error', 'openingHoursSpecification[' + i + '].' + k + ' must be 24-hour HH:MM: "' + o[k] + '".']); });
    });
    if (n.sameAs !== undefined) {
      if (!Array.isArray(n.sameAs)) issues.push(['note', 'sameAs works best as an array of profile URLs.']);
      arr(n.sameAs).forEach(function (s) {
        if (!isUrl(s)) issues.push(['error', 'sameAs: "' + s + '" is not an absolute URL.']);
        else if (RULES.search_url_patterns.some(function (p) { return s.indexOf(p) >= 0; })) issues.push(['warning', 'sameAs: "' + s + '" looks like a search page, not a profile.']);
      });
    }
    if (n.aggregateRating || n.review) issues.push(['warning', 'Self-serving review markup: Google does not show stars for reviews a business publishes about itself. Keep aggregateRating or review only if the reviews are collected and shown on this page.']);
    if (n.image && typeof n.image === 'string' && !isUrl(n.image)) issues.push(['warning', 'image should be an absolute URL.']);
  }
  function checkService(n, issues) {
    arr(n.offers).forEach(function (o) { if (o && o.price !== undefined && !o.priceCurrency) issues.push(['warning', 'Service offers: price without priceCurrency.']); });
  }
  function checkFaq(n, issues) {
    var q = arr(n.mainEntity);
    if (!q.length) return;
    q.forEach(function (x, i) {
      if (types(x).indexOf('Question') < 0) issues.push(['error', 'FAQPage mainEntity[' + i + '] is not a Question.']);
      if (!has(x, 'name')) issues.push(['error', 'FAQPage Question ' + (i + 1) + ': missing "name" (the question).']);
      var ans = x.acceptedAnswer;
      if (!ans || !has(ans, 'text')) issues.push(['error', 'FAQPage Question ' + (i + 1) + ': missing acceptedAnswer.text.']);
      else {
        var tags = (String(ans.text).match(/<\s*([a-z0-9]+)/gi) || []).map(function (t) { return t.replace(/[<\s]/g, '').toLowerCase(); });
        var bad = tags.filter(function (t) { return RULES.faq_allowed_tags.indexOf(t) < 0; });
        if (bad.length) issues.push(['warning', 'FAQPage Question ' + (i + 1) + ': answer contains HTML tags Google ignores or strips: ' + bad.join(', ') + '.']);
      }
    });
    issues.push(['note', 'FAQ rich results have been limited to well-known government and health sites since 2023. The markup is still valid structured data, but a local business will not get the FAQ rich result.']);
  }
  function checkArticle(n, issues) {
    if (typeof n.headline === 'string' && n.headline.length > 110) issues.push(['warning', 'headline is ' + n.headline.length + ' characters; keep it under 110.']);
    if (has(n, 'datePublished') && !iso(n.datePublished)) issues.push(['error', 'datePublished is not ISO 8601: "' + n.datePublished + '".']);
    arr(n.author).forEach(function (a) { if (a && typeof a === 'object' && !a.name && !a['@id']) issues.push(['warning', 'author has no name.']); if (typeof a === 'string') issues.push(['warning', 'author is a plain string; use a Person or Organization with a name.']); });
    if (n.publisher && typeof n.publisher === 'object' && !n.publisher.logo && !n.publisher['@id']) issues.push(['warning', 'publisher has no logo.']);
  }
  function checkDataset(n, issues) {
    if (typeof n.description === 'string' && n.description.length < 50) issues.push(['error', 'Dataset description must be at least 50 characters.']);
    if (has(n, 'license') && !isUrl(typeof n.license === 'string' ? n.license : (n.license.url || ''))) issues.push(['warning', 'Dataset license should be a URL.']);
    arr(n.distribution).forEach(function (x, i) {
      if (!x || !x.contentUrl) issues.push(['error', 'Dataset distribution[' + i + ']: missing contentUrl.']);
      if (!x || !x.encodingFormat) issues.push(['warning', 'Dataset distribution[' + i + ']: missing encodingFormat.']);
    });
  }
  function checkCrumbs(n, issues) {
    arr(n.itemListElement).forEach(function (li, i) {
      if (li.position === undefined) issues.push(['error', 'BreadcrumbList item ' + (i + 1) + ': missing position.']);
      if (!li.name && !(li.item && li.item.name)) issues.push(['error', 'BreadcrumbList item ' + (i + 1) + ': missing name.']);
      if (!li.item && i < arr(n.itemListElement).length - 1) issues.push(['warning', 'BreadcrumbList item ' + (i + 1) + ': missing item (URL).']);
    });
  }
  function checkDates(n, issues) {
    var now = Date.now() + 86400000;
    ['datePublished', 'dateModified', 'dateCreated', 'uploadDate'].forEach(function (k) {
      if (typeof n[k] === 'string' && iso(n[k]) && Date.parse(n[k]) > now) issues.push(['warning', k + ' is in the future: ' + n[k] + '.']);
    });
  }
  function crossChecks(nodes) {
    var issues = [], ids = {}, addrs = [], phones = [];
    nodes.forEach(function (x) {
      var n = x.node, id = n['@id'];
      if (id) { if (ids[id]) issues.push(['error', 'Duplicate @id "' + id + '" on more than one object.']); ids[id] = 1; }
      if (types(n).some(function (t) { return RULES.localbusiness_subtypes.indexOf(t) >= 0; }) && n.address && typeof n.address === 'object')
        addrs.push([n.name || '?', [n.address.streetAddress, n.address.addressLocality, n.address.postalCode].join('|').toLowerCase()]);
      if (typeof n.telephone === 'string') phones.push(n.telephone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''));
    });
    var a = addrs.map(function (x) { return x[1]; }).filter(function (v, i, s) { return s.indexOf(v) === i; });
    if (a.length > 1) issues.push(['warning', 'The page has ' + a.length + ' LocalBusiness objects with different addresses. If they are separate locations that is fine; if not, fix the address.']);
    var p = phones.filter(function (v, i, s) { return v && s.indexOf(v) === i; });
    if (p.length > 1) issues.push(['warning', 'Different telephone numbers in the same page\'s markup: ' + p.join(', ') + '. Keep one number for the business everywhere.']);
    return issues;
  }

  /* ---------- output ---------- */
  var LABEL = { error: 'Error', warning: 'Warning', note: 'Note' }, ICON = { error: '✕', warning: '!', note: 'i' };
  function tree(v, depth) {
    if (v === null || typeof v !== 'object') return '<span class="sv-v">' + esc(JSON.stringify(v)) + '</span>';
    var keys = Array.isArray(v) ? v.map(function (_, i) { return i; }) : Object.keys(v);
    if (depth > 6) return '<span class="sv-v">…</span>';
    return '<ul class="sv-tree">' + keys.map(function (k) { return '<li><span class="sv-k">' + esc(k) + '</span>: ' + tree(v[k], depth + 1) + '</li>'; }).join('') + '</ul>';
  }
  function skeleton(n, issues) {
    var s = JSON.parse(JSON.stringify(n)), todo = [];
    types(n).forEach(function (t) {
      var rf = ruleFor(t); if (!rf) return;
      rf.r.required.forEach(function (k) { if (!has(s, k)) { s[k] = k === 'address' ? { '@type': 'PostalAddress', streetAddress: '', addressLocality: '', addressRegion: '', postalCode: '', addressCountry: 'US' } : ''; todo.push(k); } });
      if (rf.key === 'LocalBusiness' && s.address && typeof s.address === 'object') RULES.address_fields.forEach(function (k) { if (!has(s.address, k)) { s.address[k] = ''; todo.push('address.' + k); } });
    });
    if (todo.length) s._todo = 'Fill in, then delete this line: ' + todo.join(', ');
    return JSON.stringify(s, null, 2);
  }
  function band(errors, warnings) { return errors ? 'errors' : (warnings ? 'warnings' : 'clean'); }
  function run() {
    if (!RULES) { out.innerHTML = '<p>Loading the rules…</p>'; return; }
    var ex = extract(input.value), nodes = nodesOf(ex.blocks), url = (pageUrl && pageUrl.value || '').trim();
    var html = '', E = 0, W = 0;
    ex.errors.forEach(function (e) { E++; html += '<p class="sv-msg error"><b aria-hidden="true">' + ICON.error + '</b> <strong>Error</strong> ' + esc(e) + '</p>'; });
    var cards = nodes.map(function (x, i) {
      var iss = checkNode(x.node, x.context, nodes, url);
      iss.forEach(function (it) { if (it[0] === 'error') E++; if (it[0] === 'warning') W++; });
      var t = types(x.node).join(', ') || 'no @type';
      var list = iss.length ? '<ul class="sv-issues">' + iss.map(function (it) { return '<li class="' + it[0] + '"><b aria-hidden="true">' + ICON[it[0]] + '</b> <strong>' + LABEL[it[0]] + '</strong> ' + esc(it[1]) + '</li>'; }).join('') + '</ul>' : '<p class="sv-ok"><b aria-hidden="true">✓</b> <strong>No problems found</strong> for the checks this tool runs.</p>';
      return '<article class="sv-card"><h3>' + (i + 1) + '. ' + esc(t) + (x.node.name ? ' <span class="sv-name">' + esc(x.node.name) + '</span>' : '') + '</h3>' + list +
        '<details><summary>Properties</summary>' + tree(x.node, 0) + '</details>' +
        '<button type="button" class="btn btn-ghost btn-sm sv-skel" data-i="' + i + '">Copy a fixed skeleton</button></article>';
    });
    var cross = nodes.length ? crossChecks(nodes) : [];
    cross.forEach(function (it) { if (it[0] === 'error') E++; if (it[0] === 'warning') W++; });
    var names = nodes.map(function (x) { return types(x.node).join('/') || '?'; });
    var head = nodes.length ? '<p class="sv-sum"><strong>' + nodes.length + ' object' + (nodes.length > 1 ? 's' : '') + ' found:</strong> ' + esc(names.join(', ')) + '. ' + E + ' error' + (E === 1 ? '' : 's') + ', ' + W + ' warning' + (W === 1 ? '' : 's') + '.</p>' : '';
    var crossHtml = cross.length ? '<ul class="sv-issues sv-cross">' + cross.map(function (it) { return '<li class="' + it[0] + '"><b aria-hidden="true">' + ICON[it[0]] + '</b> <strong>' + LABEL[it[0]] + '</strong> ' + esc(it[1]) + '</li>'; }).join('') + '</ul>' : '';
    out.innerHTML = head + html + crossHtml + cards.join('');
    out.querySelectorAll('.sv-skel').forEach(function (b) {
      b.addEventListener('click', function () {
        var x = nodes[+b.getAttribute('data-i')], txt = skeleton(x.node, []);
        var done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy a fixed skeleton'; }, 1800); };
        if (navigator.clipboard) navigator.clipboard.writeText(txt).then(done, function () { fallback(txt); }); else fallback(txt);
        function fallback(t) { var ta = d.createElement('textarea'); ta.value = t; d.body.appendChild(ta); ta.select(); try { d.execCommand('copy'); done(); } catch (e) {} ta.remove(); }
      });
    });
    if (typeof window.gtag === 'function') { try { window.gtag('event', 'tool_run', { tool: 'schema-validator', result_band: band(E, W) }); } catch (e) {} }
  }
  d.getElementById('sv-run').addEventListener('click', run);
  d.getElementById('sv-clear').addEventListener('click', function () { input.value = ''; if (pageUrl) pageUrl.value = ''; out.innerHTML = ''; input.focus(); });
  d.getElementById('sv-example').addEventListener('click', function () { input.value = EXAMPLE; if (pageUrl) pageUrl.value = 'https://example-plumbing.com/'; run(); });
  root.classList.add('js-on');
  fetch('schema-rules.json').then(function (r) { return r.json(); }).then(function (j) { RULES = j; }).catch(function () { out.innerHTML = '<p class="sv-msg error"><strong>Error</strong> The rules file did not load. Reload the page.</p>'; });
  window.__svTest = function (text, url, rules) { RULES = rules || RULES; var ex = extract(text), nodes = nodesOf(ex.blocks); return { parseErrors: ex.errors, nodes: nodes.map(function (x) { return { types: types(x.node), issues: checkNode(x.node, x.context, nodes, url || '') }; }), cross: nodes.length ? crossChecks(nodes) : [] }; };
})();
