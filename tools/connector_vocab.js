// Writes supabase/functions/_shared/vocab.mjs: the words the app uses that the Claude connector needs to log a session
// the way the Log does (methods and their kinds and units, the taste sliders, the flavor wheel's notes, tea types).
// Read straight from the app's own files, so the connector never drifts from the app. `node tools/connector_vocab.js`
// writes it; `--check` only says whether it's up to date (the checks workflow runs that).
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const code = ['src/js/00-constants.js', 'src/js/06-tea.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n;\n');
const box = { console, Set, Map };
vm.createContext(box);
vm.runInContext(code + `\n;this.__out = { METHOD_PROFILES, METHOD_KINDS, NOTE_WHEEL, TASTE_META, TEA_METHODS, COFFEE_METHODS, TEA_TYPES, PHIN_PRESSES,
  TEA_TASTE_META: typeof TEA_TASTE_META !== 'undefined' ? TEA_TASTE_META : null };`, box);
const o = box.__out;
const notes = [];
o.NOTE_WHEEL.forEach(f => f.groups.forEach(([g, list]) => list.forEach(n => notes.push([n, f.fam, g]))));
const methods = {};
Object.entries(o.METHOD_PROFILES).forEach(([m, p]) => {
  methods[m] = { kind: o.TEA_METHODS.includes(m) ? 'tea' : 'coffee', dose: p.dose, yield: p.yld, time: p.time, extras: p.extras || [],
    unit: p.hours ? 'h' : p.minutes ? 'm' : 's', noGrind: !!p.noGrind, noTime: !!p.noTime, noNumbers: !!p.noNumbers, noRoastDate: !!p.noRoastDate, kinds: o.METHOD_KINDS[m] || [] };
});
const vocab = {
  note: 'Generated from src/js/00-constants.js and src/js/06-tea.js by tools/connector_vocab.js. Do not edit by hand.',
  coffeeMethods: o.COFFEE_METHODS, teaMethods: o.TEA_METHODS, methods,
  taste: o.TASTE_META.map(([k, label, words]) => ({ key: k, label, words })),
  teaTaste: o.TEA_TASTE_META ? o.TEA_TASTE_META.map(([k, label, words]) => ({ key: k, label, words })) : null,
  notes, teaTypes: o.TEA_TYPES, phinPresses: o.PHIN_PRESSES
};
const out = '// Made by tools/connector_vocab.js from the app\'s own lists (src/js/00-constants.js, 06-tea.js). Don\'t edit by hand.\nexport default ' + JSON.stringify(vocab, null, 1) + ';\n';
const file = path.join(root, 'supabase/functions/_shared/vocab.mjs');
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (cur !== out) { console.log('supabase/functions/_shared/vocab.mjs is out of date: run node tools/connector_vocab.js'); process.exit(1); }
  console.log('connector vocabulary up to date'); process.exit(0);
}
fs.writeFileSync(file, out);
console.log(`wrote ${path.relative(root, file)}: ${Object.keys(methods).length} methods, ${notes.length} notes`);
