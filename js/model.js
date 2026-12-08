const has = Number.isFinite;
const gradeKey = name => name.trim().toLowerCase();
const pren = grade => grade.pren_reported?.type === 'reported minimum'
  ? grade.pren_reported.value : grade.pren.min;
const duties = {mild:'mild', outdoor:'outdoor', marine:'marine_atmosphere'};
function compare(g, c) {
  const checks = [];
  const signals = [];
  let score = 0;
  const match = (ok, points, reason) => {
    if (ok) {score += points; signals.push(reason);}
  };
  const add = (label, state, reason) => checks.push({label,state,reason});
  const minimum = (key, label, value, units) => {
    if (!has(c[key])) return;
    const suffix = units ? ' ' + units : '';
    add(label, !has(value) ? 'Review' : value >= c[key] ? 'Met' : 'Below limit',
      !has(value) ? 'No comparable brochure minimum.' : value + suffix + ' documented · ' + c[key] + suffix + ' required.');
  };
  const price = c.quotes.get(gradeKey(g.name));
  minimum('ys','Minimum yield',g.ys,'MPa');
  minimum('uts','Minimum tensile',g.uts,'MPa');
  minimum('el','Minimum elongation',g.el,'%');
  minimum('pren','Minimum PREN',pren(g),'');
  if (has(c.budget)) add('Maximum quoted price', !has(price) ? 'Review' : price <= c.budget ? 'Met' : 'Over limit',
    has(price) ? price + ' ' + c.currency + '/kg quoted · ' + c.budget + ' ' + c.currency + '/kg maximum.' : 'No supplier quote entered.');
  if (c.product) {
    const listed = g.product_forms.includes(c.product);
    add('Product form',listed ? 'Met' : 'Review',listed ? 'Listed product form: ' + c.product + '.' : 'Requested form is not confirmed in the brochure.');
  }
  if (c.app) match(g.application_tags.includes(c.app),4,'The brochure lists an application in the selected category.');
  if (c.env) {
    const documented = !!g.environment_evidence[duties[c.env]];
    add('Service environment',documented ? 'Met' : 'Review',documented ? 'The brochure supports this broad exposure category.' : 'Confirm suitability for the specific service conditions.');
    match(documented,3,'The brochure supports this broad exposure category.');
  }
  if (c.fab) {
    const documented = !!g.fabrication_evidence[c.fab];
    add('Fabrication',documented ? 'Met' : 'Review',documented ? 'Positive brochure evidence for this operation.' : 'Confirm the fabrication procedure and product condition.');
    match(documented,2,'The brochure describes the selected fabrication operation.');
  }
  return {g,checks,signals,score,price,state:checks.some(x=>x.state.endsWith('limit')) ? 'Excluded' :
    checks.some(x=>x.state==='Review') ? 'Review required' : 'Screened candidate'};
}
function rank(grades,c) {
  const rows = grades.map(g=>compare(g,c));
  const selected = {strength:x=>x.g.ys, corrosion:x=>pren(x.g), cost:x=>x.price}[c.priority];
  if (selected) {
    const values = rows.filter(x=>x.state!=='Excluded').map(selected).filter(has);
    const low = Math.min(...values), high = Math.max(...values);
    for (const row of rows.filter(x=>x.state!=='Excluded')) {
      const value = selected(row);
      if (!has(value)) continue;
      const share = high === low ? 1 : (value-low)/(high-low);
      row.score += 4 * (c.priority==='cost' && high!==low ? 1-share : share);
      row.signals.push({strength:'Yield strength contributes to the ranking.',corrosion:'Minimum PREN contributes to the ranking.',cost:'The entered supplier quote contributes to the ranking.'}[c.priority]);
    }
  }
  return rows.sort((a,b)=>b.score-a.score || a.g.name.localeCompare(b.g.name));
}
