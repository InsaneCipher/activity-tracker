// Homepage: one week of activity as a bar chart, Monday to Sunday, with the
// hours of riding (yellow) and walking (green) stacked for each day. The
// arrows step back and forward a week at a time. Called from js/index.js with
// every ride and walk (in its shared shape: kind, date, secs, name, type, km).

(function () {
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let items = [];
  let offset = 0;            // 0 = this week, -1 = last week, ...
  let earliest = 0;          // the furthest back you can go (your first activity's week)

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function mondayOf(d) {
    const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
    return m;
  }
  // 5400 -> "1h 30m", 1800 -> "30m"
  function dur(secs) {
    const mins = Math.round(secs / 60), h = Math.floor(mins / 60), m = mins % 60;
    return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
  }
  // A tidy top for the hours axis, and the step between gridlines.
  function scaleFor(maxHours) {
    const steps = [0.25, 0.5, 1, 2, 3, 4, 6];
    const step = steps.find(s => maxHours / s <= 4) || 6;
    return { top: Math.max(step * Math.ceil(maxHours / step), step), step };
  }
  const axisLabel = h => (h === 0 ? '0' : Number.isInteger(h) ? `${h}h` : dur(h * 3600));

  function render() {
    const box = document.getElementById('week-chart');
    if (!box) return;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const start = mondayOf(today); start.setDate(start.getDate() + offset * 7);
    const end = new Date(start); end.setDate(end.getDate() + 6);

    // Each day's riding and walking.
    const days = DAYS.map((label, i) => {
      const date = new Date(start); date.setDate(start.getDate() + i);
      return { label, date, key: dayKey(date), ride: 0, walk: 0, list: [] };
    });
    const byKey = new Map(days.map(d => [d.key, d]));
    items.forEach(a => {
      const d = byKey.get(a.date);
      if (!d) return;
      d[a.kind] += a.secs || 0;
      d.list.push(a);
    });

    // Header: which week, and its totals.
    document.getElementById('wk-title').textContent =
      offset === 0 ? 'This week' : offset === -1 ? 'Last week' : `${-offset} weeks ago`;
    document.getElementById('wk-range').textContent =
      `${start.getDate()} ${MON[start.getMonth()]} – ${end.getDate()} ${MON[end.getMonth()]}` +
      (end.getFullYear() !== today.getFullYear() ? ` ${end.getFullYear()}` : '');
    const rideSecs = days.reduce((t, d) => t + d.ride, 0), walkSecs = days.reduce((t, d) => t + d.walk, 0);
    const nRides = days.reduce((t, d) => t + d.list.filter(a => a.kind === 'ride').length, 0);
    const nWalks = days.reduce((t, d) => t + d.list.filter(a => a.kind === 'walk').length, 0);
    const parts = [];
    if (nRides) parts.push(`${nRides} ride${nRides === 1 ? '' : 's'} (${dur(rideSecs)})`);
    if (nWalks) parts.push(`${nWalks} walk${nWalks === 1 ? '' : 's'} (${dur(walkSecs)})`);
    document.getElementById('wk-sum').innerHTML = parts.length
      ? `<b>${dur(rideSecs + walkSecs)}</b> active · ${parts.join(' · ')}` : 'No activities this week';
    document.getElementById('wk-prev').disabled = offset <= earliest;
    document.getElementById('wk-next').disabled = offset >= 0;

    // The chart.
    const maxH = Math.max(...days.map(d => (d.ride + d.walk) / 3600), 0);
    const { top, step } = scaleFor(maxH || 1);
    const pct = secs => (secs / 3600 / top) * 100;
    let axis = '', grid = '';
    for (let h = 0; h <= top + 1e-9; h += step) {
      axis += `<span style="bottom:${(h / top) * 100}%">${axisLabel(h)}</span>`;
      if (h > 0) grid += `<div class="wk-grid" style="bottom:${(h / top) * 100}%"></div>`;
    }
    const cols = days.map((d, i) => {
      const total = d.ride + d.walk;
      const isToday = d.key === dayKey(today), future = d.date > today;
      // Bottom to top: ride, then walk.
      const segs = [['ride', d.ride], ['walk', d.walk]].filter(([, v]) => v > 0)
        .map(([k, v]) => `<i class="${k}" style="height:${pct(v)}%"></i>`).join('');
      return `<div class="wk-day${isToday ? ' today' : ''}${future ? ' future' : ''}" data-i="${i}">
        ${total ? `<div class="wk-bar" style="height:${pct(total)}%">${segs}<span class="wk-val">${dur(total)}</span></div>` : ''}
        <div class="wk-lab">${d.label}<small>${d.date.getDate()}</small></div></div>`;
    }).join('');
    box.innerHTML = `<div class="wk-axis">${axis}</div>
      <div class="wk-plot">${grid}${cols}${maxH ? '' : '<div class="wk-empty">No activities this week</div>'}</div>`;
    // The bars' segments are percentages of the bar, not the chart.
    box.querySelectorAll('.wk-bar').forEach(bar => {
      const segs = bar.querySelectorAll('i');
      const sum = [...segs].reduce((t, s) => t + parseFloat(s.style.height), 0);
      segs.forEach(s => { s.style.height = `${(parseFloat(s.style.height) / sum) * 100}%`; s.style.flex = 'none'; });
    });
    box._days = days;
  }

  // Hovering a day shows what you did.
  function wireTip() {
    const box = document.getElementById('week-chart'), tip = document.getElementById('wk-tip');
    const wrap = box.parentElement;
    box.addEventListener('pointermove', e => {
      const col = e.target.closest('.wk-day');
      const d = col && box._days[col.dataset.i];
      if (!d || !d.list.length) { tip.hidden = true; return; }
      tip.innerHTML = `<b>${d.date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}</b>` +
        d.list.map(a => `<div><i style="background:var(--${a.kind})"></i>${esc(a.name)} · ${dur(a.secs || 0)}` +
          `${a.km != null ? ` · ${(+a.km).toFixed(1)} km` : ''}</div>`).join('');
      tip.hidden = false;
      const r = wrap.getBoundingClientRect();
      const x = Math.min(Math.max(e.clientX - r.left + 14, 6), r.width - tip.offsetWidth - 6);
      tip.style.left = `${x}px`;
      tip.style.top = `${e.clientY - r.top + 16}px`;
    });
    box.addEventListener('pointerleave', () => { tip.hidden = true; });
  }

  function step(by) {
    offset = Math.min(0, Math.max(earliest, offset + by));
    document.getElementById('wk-tip').hidden = true;
    render();
  }

  window.renderWeekChart = function (all) {
    items = all;
    const firstDate = all.reduce((m, a) => (a.date && (!m || a.date < m) ? a.date : m), '');
    if (firstDate) {
      const weeks = Math.round((mondayOf(new Date()) - mondayOf(new Date(firstDate + 'T00:00'))) / (7 * 86400000));
      earliest = -weeks;
    }
    render();
  };

  document.getElementById('wk-prev')?.addEventListener('click', () => step(-1));
  document.getElementById('wk-next')?.addEventListener('click', () => step(1));
  if (document.getElementById('week-chart')) wireTip();
})();
