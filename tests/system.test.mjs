import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function createBrowserSandbox(papaImpl) {
  const windowObj = {
    supabase: {
      createClient: () => ({ from: () => ({}), auth: {}, rpc: async () => ({}) })
    },
    CURRENT_USER_CONTEXT: null
  };

  const storage = new Map();
  const sandbox = {
    window: windowObj,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    console: { log: () => {}, warn: () => {}, error: () => {} },
    crypto: globalThis.crypto,
    Papa: papaImpl || { parse: () => {} },
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    Promise,
    Error,
    RegExp,
    parseInt,
    isNaN
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  for (const file of ['public/shared.js', 'public/supabase-config.js', 'public/csv-parser.js']) {
    const code = fs.readFileSync(path.resolve(file), 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  }
  return sandbox;
}

test('calculateAgeFromDob handles local YYYY-MM-DD boundaries and invalid dates', () => {
  const sb = createBrowserSandbox();
  const ref = new Date(2026, 11, 2); // Dec 2, 2026 local

  assert.equal(sb.calculateAgeFromDob('2008-12-02', ref), 18);
  assert.equal(sb.calculateAgeFromDob('2008-12-03', ref), 17);
  assert.equal(sb.calculateAgeFromDob('2005-02-31', ref), null);
  assert.equal(sb.calculateAgeFromDob('', ref), null);
  assert.equal(sb.calculateAgeFromDob(null, ref), null);
});

test('getAgeBracketLabel classifies SK age brackets accurately', () => {
  const sb = createBrowserSandbox();
  assert.equal(sb.getAgeBracketLabel(14), 'Below 15');
  assert.equal(sb.getAgeBracketLabel(15), 'Youth (15–17)');
  assert.equal(sb.getAgeBracketLabel(18), 'Youth (18–24)');
  assert.equal(sb.getAgeBracketLabel(25), 'Youth (25–29)');
  assert.equal(sb.getAgeBracketLabel(30), '30+');
  assert.equal(sb.getAgeBracketLabel(null), 'Unknown');
});

test('escapeHtml neutralizes HTML and script injection', () => {
  const sb = createBrowserSandbox();
  assert.equal(
    sb.escapeHtml('<img src=x onerror="alert(1)"> & \'test\''),
    '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;test&#39;'
  );
  assert.equal(sb.escapeHtml(null), '');
});

test('formatDateTimeDisplay formats ISO timestamps and handles null/invalid inputs', () => {
  const sb = createBrowserSandbox();
  const iso = sb.formatDateTimeDisplay('2026-11-20T08:30:00.000Z');
  assert.notEqual(iso, '-');
  assert.ok(iso.includes('2026'));
  assert.equal(sb.formatDateTimeDisplay(null), '-');
  assert.equal(sb.formatDateTimeDisplay('not-a-date'), '-');
});

test('formatLocalDate formats local calendar date as YYYY-MM-DD', () => {
  const sb = createBrowserSandbox();
  assert.equal(sb.formatLocalDate(new Date(2026, 0, 5, 0, 30, 0)), '2026-01-05');
});

test('mapProfileToDb and mapDbToProfile round-trip survey fields cleanly', () => {
  const sb = createBrowserSandbox();
  const input = {
    uid: 'FORM_SK-Mal-23-26-00001',
    Barangay: 'Poblacion',
    'Full Name': 'Juan Dela Cruz',
    'FormNo.': 'SK-Mal-23-26-00001',
    Sex: 'Male',
    'Date of Birth': '2004-05-10',
    Age: 22,
    calculatedAge: 22,
    ageBracket: 'Youth (18–24)',
    Tribe: 'Blaan',
    '5-Year Goals': 'Finish college'
  };

  const dbRow = sb.mapProfileToDb(input);
  assert.equal(dbRow.uid, input.uid);
  assert.equal(dbRow.barangay, 'Poblacion');
  assert.equal(dbRow.calculated_age, 22);
  assert.equal(dbRow.survey_data['5-Year Goals'], 'Finish college');

  const restored = sb.mapDbToProfile(dbRow);
  assert.equal(restored['Full Name'], 'Juan Dela Cruz');
  assert.equal(restored['5-Year Goals'], 'Finish college');
  assert.equal(restored.Tribe, 'Blaan');
});

test('parseAndNormalizeCsvText aligns 42-col rows, expands shortcodes, and enforces barangay scope', async () => {
  const mockCsvRow42 = [
    '2026-11-20', 'SK-01', 'WrongBarangay', 'Maria Santos', 'Maring', 'F',
    '2006-06-15', '', 'Malungon', 'S', 'BLA', 'Filipino', 'Catholic',
    // col 13 missing (42-column legacy format: index 13 here is Complete Address)
    'Purok 1', '09171234567', 'maria@example.com', 'ISY', 'SH',
    'Malungon NHS', 'STEM', 'ST', 'STU', 'Coding', 'BLA;CEB', 'No',
    '', '', '', 'Educ;Digi', 'ISY;IND', '5', 'B1', 'Y', 'MD',
    'FBM;TXT', 'Graduate', 'SCH;SKL', 'VOL;LDR', 'Yes', '2026-11-20',
    'Enumerator 1', '2026-11-20'
  ];
  assert.equal(mockCsvRow42.length, 42);

  const sb = createBrowserSandbox({
    parse: (_text, opts) => {
      opts.complete({ data: [mockCsvRow42] });
    }
  });
  sb.window.CURRENT_USER_CONTEXT = { uid: 'u1', role: 'Barangay User', barangay: 'Poblacion', username: 'sk_pob' };

  const records = await sb.parseAndNormalizeCsvText('unused');
  assert.equal(records.length, 1);
  const rec = records[0];
  assert.equal(rec.Barangay, 'Poblacion');
  assert.equal(rec.Sex, 'Female');
  assert.equal(rec['Civil Status'], 'Single');
  assert.equal(rec.Tribe, 'Blaan');
  assert.equal(rec['Sitio/Purok'], '');
  assert.equal(rec['Complete Address'], 'Purok 1');
  assert.equal(rec['Educational Status'], 'In-School Youth');
  assert.equal(rec['Highest Educational Attainment'], 'Senior HS');
  assert.equal(rec['Employment Status'], 'Student');
  assert.equal(rec['Youth Sector'], 'In-School Youth; Indigenous Youth');
  assert.equal(rec['Desired Programs'], 'Scholarships; Skills Training');
});

test('getSupabaseConfig, saveSupabaseConfigOverride, and clearSupabaseConfigOverride manage local overrides safely', () => {
  const sb = createBrowserSandbox();
  const initial = sb.getSupabaseConfig();
  assert.equal(initial.source, 'BUILD ENVIRONMENT');
  assert.ok(initial.url.startsWith('https://'));

  assert.throws(
    () => sb.saveSupabaseConfigOverride('http://insecure.example.com', 'valid-key-1234567890'),
    /https:\/\//
  );

  const saved = sb.saveSupabaseConfigOverride('https://custom123.supabase.co/', 'sb_publishable_1234567890abcdef');
  assert.equal(saved.source, 'LOCAL OVERRIDE');
  assert.equal(saved.url, 'https://custom123.supabase.co');

  const reloaded = sb.getSupabaseConfig();
  assert.equal(reloaded.source, 'LOCAL OVERRIDE');
  assert.equal(reloaded.url, 'https://custom123.supabase.co');

  sb.clearSupabaseConfigOverride();
  assert.equal(sb.getSupabaseConfig().source, 'BUILD ENVIRONMENT');
});
