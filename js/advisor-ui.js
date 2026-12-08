const byId = id => document.getElementById(id);
const escape = value => String(value ?? '—').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const metrics = entries => entries.map(([label, value]) =>
  '<div><dt>' + escape(label) + '</dt><dd>' + escape(value) + '</dd></div>').join('');
const list = entries => entries.map(value => '<li>' + escape(value) + '</li>').join('');
const applicationPoints = text => (text || '')
  .replace(/\b(?:typical applications|applications and examples of usage|applications)\s+(?:include|are)\s*:?\s*/gi, '')
  .split(/\s*[•;]\s*|,(?![^()]*\))\s*|(?<=[.!?])\s+(?=[A-Z0-9])/)
  .map(item => item.trim().replace(/^[-–:\s]+/u, ''))
  .filter(Boolean)
  .map(item => item.charAt(0).toUpperCase() + item.slice(1));

const comparisonRows = [
  ['Chromium', grade => compositionRange(grade.chem.Cr)],
  ['Nickel', grade => compositionRange(grade.chem.Ni)],
  ['Molybdenum', grade => compositionRange(grade.chem.Mo)],
  ['Minimum yield (MPa)', grade => grade.ys],
  ['Minimum tensile (MPa)', grade => grade.uts],
  ['Minimum elongation (%)', grade => grade.el],
  ['Minimum PREN', grade => minimumPREN(grade)],
  ['Draw ratio', grade => grade.ldr]
];

function renderSelection(result) {
  const {candidates, conditions} = result;
  const grade = candidates[0]?.g;
  byId('recGradeTitle').textContent = grade?.name || (result.hasCriteria ? 'No grade matched' : 'Enter your requirements');
  byId('recSeriesBadge').textContent = grade ? grade.series + ' series · ' + grade.family : '';
  byId('recSeriesBadge').hidden = !grade;
  byId('recDatasheet').innerHTML = grade ? datasheetButton(grade) : '';
  byId('recMetrics').hidden = !grade;
  byId('recMetrics').innerHTML = grade ? metrics([
    ['Minimum PREN', minimumPREN(grade)], ['Minimum yield', withUnit(grade.ys, ' MPa')],
    ['Minimum tensile', withUnit(grade.uts, ' MPa')], ['Minimum elongation', withUnit(grade.el, '%')]
  ]) : '';
  renderSelectionReasons(result);
  renderRequirementChecks(result);
  const applications = applicationPoints(grade?.apps);
  byId('recApps').innerHTML = list(applications);
  byId('recApps').parentElement.hidden = !applications.length;
  byId('selectionNotes').hidden = !conditions.length;
  byId('selectionNotesText').innerHTML = list(conditions);
  renderComparisonMatrix(candidates.map(row => row.g));
  setTradeoffGrades(candidates);
}

function renderSelectionReasons(result, points = []) {
  const top = result.candidates[0];
  const reasons = points.length ? points : top ? selectionEvidence(top) : [];
  byId('recWhyText').innerHTML = list(top
    ? reasons
    : [result.hasCriteria ? 'No grade cleared the requested screen.' : 'Choose an application, service condition, or engineering limit to see grade matches.']);
}

function renderRequirementChecks(result) {
  const top = result.candidates[0];
  const status = byId('recFitStatus');
  status.hidden = !top;
  status.dataset.review = String(!result.qualified);
  status.textContent = result.qualified ? 'Meets the available checks' : 'Preliminary match · verification needed';
  byId('recFitLink').hidden = !top;
  const checks = top ? requirementChecks(top) : [];
  byId('recFitChecks').hidden = !checks.length;
  byId('recFitRows').innerHTML = checks.map(({label, detail, review}) =>
    '<div class="fit-check"><dt>' + escape(label) + '</dt><dd><span class="fit-chip" data-review="' +
    review + '">' + (review ? 'Verify' : 'Supported') + '</span><span>' + escape(detail) + '</span></dd></div>').join('');
}

function renderComparisonMatrix(grades) {
  byId('comparison').hidden = !grades.length;
  const headers = grades.map((grade, index) => '<th scope="col">' + tradeoffLabels[index] +
    '<br>' + escape(grade.name) + '</th>').join('');
  const rows = comparisonRows.map(([label, value]) =>
    '<tr><th scope="row">' + escape(label) + '</th>' +
    grades.map(grade => '<td>' + escape(value(grade)) + '</td>').join('') + '</tr>').join('');
  const alternatives = grades.slice(1);
  byId('comparisonTable').innerHTML = '<thead><tr><th scope="col">Property</th>' + headers +
    '</tr></thead><tbody>' + rows + '</tbody>' + (alternatives.length ?
      '<tfoot class="no-print"><tr class="datasheet-actions"><th scope="row" colspan="2">Alternative datasheets</th>' +
      alternatives.map(grade => '<td>' + datasheetButton(grade) + '</td>').join('') + '</tr></tfoot>' : '');
}

const tradeoffChoices = Array.from(document.querySelectorAll('[data-tradeoff-index]'));
const tradeoffLabels = ['Recommended', 'Alternative 1', 'Alternative 2'];
let tradeoffRows = [];
let activeTradeoff = 0;

function renderTradeoffs() {
  byId('tradeoffDetails').hidden = !tradeoffRows.length;
  tradeoffChoices.forEach((button, index) => {
    button.hidden = !tradeoffRows[index];
    button.textContent = tradeoffRows[index] ? tradeoffLabels[index] + ' · ' + tradeoffRows[index].g.name : '';
    button.setAttribute('aria-pressed', String(index === activeTradeoff));
  });
  const row = tradeoffRows[activeTradeoff];
  if (!row) {
    byId('tradeoffGrade').textContent = 'Enter your requirements in the form or Grade chat to compare grade trade-offs.';
    return;
  }
  byId('tradeoffGrade').textContent = 'Showing trade-offs for ' + row.g.name;
  byId('tradeoffsPros').innerHTML = list(selectionAdvantages(row));
  byId('tradeoffsCons').innerHTML = list(selectionReview(row, tradeoffRows));
}

function setTradeoffGrades(rows) {
  tradeoffRows = rows;
  if (activeTradeoff >= rows.length) activeTradeoff = 0;
  renderTradeoffs();
}

tradeoffChoices.forEach((button, index) => {
  button.addEventListener('click', () => {
    activeTradeoff = index;
    renderTradeoffs();
  });
});

let brochureGrades = [];
let byBrochureId = new Map();

function setBrochureData(grades) {
  brochureGrades = grades;
  byBrochureId = new Map(brochureGrades.map(grade => [String(grade.id), grade]));
  renderCatalog();
}

async function loadBrochureData() {
  const inline = byId('brochure-data')?.textContent.trim();
  if (inline) return JSON.parse(inline);
  const response = await fetch('./data/grade-data.json');
  if (!response.ok) throw new Error('Failed to load grade dataset');
  return response.json();
}
const minimumPREN = grade => pren(grade);
function datasheetButton(grade) {
  return '<button type="button" data-grade="' + escape(grade.id) + '" aria-label="' +
    escape('View ' + grade.name + ' datasheet') + '">View datasheet</button>';
}
const withUnit = (value, unit) => value == null ? '—' : value + unit;
function compositionRange({min, max} = {}) {
  if (min != null && max != null) return min === max ? min + '%' : min + '–' + max + '%';
  if (min != null) return 'min. ' + min + '%';
  if (max != null) return 'max. ' + max + '%';
  return '—';
}
const catalog = byId('catalogTableBody');
function renderCatalog() {
  const term = byId('catalogSearch').value.trim().toLowerCase();
  const series = byId('catalogFilterSeries').value;
  const matches = brochureGrades.filter(grade =>
    (series === 'all' || grade.series === series) &&
    [grade.name, grade.apps, ...Object.values(grade.designations)].join(' ').toLowerCase().includes(term));
  byId('catalogCount').textContent = matches.length + (matches.length === 1 ? ' grade' : ' grades');
  catalog.innerHTML = matches.map(grade => {
    const composition = ['Cr', 'Ni', 'Mo'].filter(element => grade.chem[element])
      .map(element => element + ' ' + compositionRange(grade.chem[element])).join(' · ');
    const strength = withUnit(grade.ys, '') + ' / ' + withUnit(grade.uts, '');
    return '<tr><th scope="row">' + escape(grade.name) + '</th>' +
      '<td><span class="badge">' + escape(grade.series) + '</span></td>' +
      '<td>' + escape(composition || '—') + '</td><td>' + escape(minimumPREN(grade)) + '</td>' +
      '<td>' + escape(strength) + '</td><td><button type="button" data-grade="' +
      escape(grade.id) + '" aria-label="' + escape('View ' + grade.name + ' datasheet') +
      '">View datasheet</button></td></tr>';
  }).join('') || '<tr><td colspan="6">No grades match your filters.</td></tr>';
}

const datasheet = byId('datasheet');
const datasheetVariant = byId('datasheetVariant');
const elementNames = {
  Al:'Aluminum', B:'Boron', C:'Carbon', Co:'Cobalt', Cr:'Chromium', Cu:'Copper',
  Fe:'Iron', Mn:'Manganese', Mo:'Molybdenum', N:'Nitrogen', Nb:'Niobium',
  Ni:'Nickel', P:'Phosphorus', S:'Sulfur', Si:'Silicon', Ti:'Titanium', V:'Vanadium', W:'Tungsten'
};
function renderDatasheet(grade) {
  const composition = Object.entries(grade.chem).map(([element, {min, max}]) =>
    '<tr><th scope="row">' + escape(elementNames[element] ? elementNames[element] + ' (' + element + ')' : element) +
    '</th><td>' + escape(min) + '</td><td>' + escape(max) + '</td></tr>').join('');
  const properties = [
    ['Yield strength · min.', withUnit(grade.ys, ' MPa')],
    ['Tensile strength · min.', withUnit(grade.uts, ' MPa')],
    ['Elongation · min.', withUnit(grade.el, '%')],
    ['PREN · min.', minimumPREN(grade)]
  ];
  const otherProperties = [];
  if (grade.ldr != null) otherProperties.push(['Draw ratio', grade.ldr]);
  if (grade.hardness) otherProperties.push(['Hardness', grade.hardness]);
  if (grade.pren_reported && grade.pren_reported.type !== 'reported minimum') {
    otherProperties.push(['Brochure PREN (' + grade.pren_reported.type + ')', grade.pren_reported.value]);
  }
  const designations = Object.entries(grade.designations)
    .filter(([key, value]) => key !== 'additional_source' && value)
    .map(([key, value]) => '<div><dt>' + escape(key.replaceAll('_', ' ')) + '</dt><dd>' + escape(value) + '</dd></div>').join('');
  byId('datasheetContent').innerHTML = '<div class="sheet-title-row"><h2 id="datasheetTitle">' + escape(grade.name) +
    '</h2><span class="badge">' + escape(grade.series + ' series') + '</span><span class="muted">' + escape(grade.family) + '</span></div>' +
    (designations ? '<dl class="sheet-designations">' + designations + '</dl>' : '') +
    '<section class="sheet-section"><h3>Key properties</h3><dl class="metrics sheet-properties">' + metrics(properties) + '</dl>' +
    (otherProperties.length ? '<dl class="sheet-designations">' + metrics(otherProperties) + '</dl>' : '') +
    '<p class="muted sheet-legend">PREN = pitting resistance equivalent number. A dash indicates an unavailable value.</p></section>' +
    '<div class="sheet-section sheet-support"><section><h3>Typical applications</h3><ul class="scan-list">' +
    list(applicationPoints(grade.apps || 'See brochure.')) +
    '</ul></section><section><h3>Product forms</h3><p>' + escape(grade.product || 'See brochure.') + '</p></section></div>' +
    (grade.description ? '<details class="sheet-details"><summary>Grade overview</summary><ul class="sheet-intro">' +
      list(grade.description.trim().split(/(?<=[.!?])\s+(?=[A-Z0-9])/)) + '</ul></details>' : '') +
    '<section class="sheet-section"><h3>Chemical composition</h3><p class="muted sheet-legend">Brochure limits in weight percent (wt. %).</p>' +
    '<table class="sheet-table" aria-label="Chemical composition in weight percent"><thead><tr><th scope="col">Element</th>' +
    '<th scope="col">Minimum</th><th scope="col">Maximum</th></tr></thead><tbody>' + composition + '</tbody></table></section>';
  datasheet.scrollTop = 0;
}

function openDatasheet(ids) {
  const grades = ids.split(',').map(id => byBrochureId.get(id)).filter(Boolean);
  if (!grades.length) return;
  byId('datasheetVariantField').hidden = grades.length < 2;
  datasheetVariant.innerHTML = grades.map(grade =>
    '<option value="' + escape(grade.id) + '">' + escape(grade.name) + '</option>').join('');
  renderDatasheet(grades[0]);
  datasheet.showModal();
}

datasheetVariant.addEventListener('change', () => {
  renderDatasheet(byBrochureId.get(datasheetVariant.value));
});

byId('catalogSearch').addEventListener('input', renderCatalog);
byId('catalogFilterSeries').addEventListener('change', renderCatalog);
document.addEventListener('click', event => {
  const button = event.target.closest('button[data-grade]');
  if (button) openDatasheet(button.dataset.grade);
});
datasheet.addEventListener('click', event => {
  if (event.target === datasheet) {
    const bounds = datasheet.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) datasheet.close();
  }
});
byId('printReportBtn').addEventListener('click', () => window.print());
byId('themeToggle').addEventListener('click', event => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  event.currentTarget.textContent = dark ? 'Light mode' : 'Dark mode';
  event.currentTarget.setAttribute('aria-pressed', String(dark));
});
const headerSettings = byId('headerSettings');
if (headerSettings) {
  document.addEventListener('click', event => {
    if (headerSettings.open && !headerSettings.contains(event.target)) {
      headerSettings.open = false;
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && headerSettings.open) headerSettings.open = false;
  });
}
