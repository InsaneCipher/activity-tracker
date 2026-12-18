// Routes tab: in the "By continent" view, clicking a continent's row zooms the
// world map into it; in the "By country" view, clicking a country's row does
// the same for its continent. In either view, clicking one of your yellow
// countries on the map zooms to its continent. Countries in view that belong
// to another continent are greyed out. Uses the map from js/rides.js (renderWorldMap, worldShapes) and its
// route table (renderRouteHistory, routeGroup, CONTINENT_OF).
//
// The background picture can't be zoomed sharply, so while zoomed in, the
// countries in view are drawn on top as outlines, which stay crisp at any size.

(function () {
  // What each continent zooms to, as a box on the map (x, y, width, height in
  // the map's own 960 x 500 units). Worked out from latitude/longitude boxes
  // with the map's projection, so each frames the land rather than outlying
  // islands; Asia includes the Middle East.
  const FRAMES = {
    'Europe':        [391.1, 35.9, 220.1, 114.6],
    'Asia':          [494.5, 72.5, 420.7, 219.1],
    'North America': [11.1, 29.9, 396.3, 206.4],
    'South America': [116.4, 202.1, 433.3, 225.7],
    'Africa':        [290.5, 125, 468.3, 243.9],
    'Oceania':       [693.2, 244.2, 303, 157.8],
  };
  // Which continent each country on the map is in, by its two-letter code.
  // Countries that span two continents (Russia, Turkey, the Caucasus,
  // Kazakhstan, Cyprus) count as both Europe and Asia, so they aren't greyed in either.
  const CODES = {
    'Europe': 'ad al at ax ba be bg by ch cz de dk ee es fi fo fr gb gg gr hr hu ie im is it je li lt lu lv mc md me mk mt nl no pl pt ro rs ru se si sk sm ua va xk tr kz ge az am cy',
    'Asia': 'ae af am az bd bh bn bt cn cy ge hk id il in io iq ir jo jp kg kh kp kr kw kz la lb lk mm mn mo mv my np om ph pk ps qa sa sg sy th tj tl tm tr tw uz vn ye ru',
    'North America': 'ag ai aw bb bl bm bs bz ca cr cu cw dm do gd gl gt hn ht jm kn ky lc mf ms mx ni pa pm pr sv sx tc tt us vc vg vi',
    'South America': 'ar bo br cl co ec fk gs gy pe py sr uy ve',
    'Africa': 'ao bf bi bj bw cd cf cg ci cm cv dj dz eg eh er et ga gh gm gn gq gw ke km lr ls ly ma mg ml mr mu mw mz na ne ng rw sc sd sh sl sn so ss st sz td tf tg tn tz ug za zm zw',
    'Oceania': 'as au ck fj fm gu ki mh mp nc nf nr nu nz pf pg pn pw sb to vu wf ws',
  };
  const IN_CONTINENT = {};   // continent -> Set of codes
  Object.entries(CODES).forEach(([c, list]) => { IN_CONTINENT[c] = new Set(list.split(' ')); });
  const isOff = (cc, continent) => !IN_CONTINENT[continent]?.has(cc);

  const WORLD = [0, 0, 960, 500];
  const DOT_R = 2.6;          // radius of the dots for tiny countries, at world size
  const ZOOM_MS = 550;

  let zoomedTo = null;        // continent name, or null for the whole world
  let pickedCountry = null;   // in the country view, the country whose row was clicked
  let viewBox = WORLD.slice();
  let anim = null;
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const box = () => document.getElementById('world-map');
  const overlay = () => box()?.querySelector('.world-overlay');

  // ---- Drawing the zoomed view ----
  // Bounding box of each country shape, from its outline's numbers, so we only
  // draw the countries in view (Europe is ~50 shapes, not 240).
  const bboxCache = new WeakMap();
  function bboxOf(el) {
    if (bboxCache.has(el)) return bboxCache.get(el);
    let b;
    if (el.tagName.toLowerCase() === 'circle') {
      const x = +el.getAttribute('cx'), y = +el.getAttribute('cy');
      b = [x - 3, y - 3, x + 3, y + 3];
    } else {
      const n = (el.getAttribute('d') || '').match(/-?\d*\.?\d+/g) || [];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i + 1 < n.length; i += 2) {
        const x = +n[i], y = +n[i + 1];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      b = [x0, y0, x1, y1];
    }
    bboxCache.set(el, b);
    return b;
  }

  function drawLand(frame) {
    const svg = overlay();
    if (!svg || typeof worldShapes === 'undefined' || !worldShapes) return;
    svg.querySelector('.zoom-land')?.remove();
    const [fx, fy, fw, fh] = frame;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'zoom-land');
    Object.values(worldShapes).flat().forEach(src => {
      const [x0, y0, x1, y1] = bboxOf(src);
      if (x1 < fx || x0 > fx + fw || y1 < fy || y0 > fy + fh) return;   // out of view
      const el = document.importNode(src, true);
      if (isOff(src.dataset.cc, zoomedTo)) el.classList.add('off');   // another continent: greyed out
      el.removeAttribute('data-cc');   // not hoverable: only your countries show details
      g.appendChild(el);
    });
    svg.insertBefore(g, svg.firstChild);   // under your yellow countries
  }

  // Grey out your yellow countries that are outside the zoomed continent.
  function markRidden() {
    overlay()?.querySelectorAll('.ridden').forEach(el =>
      el.classList.toggle('off', !!zoomedTo && isOff(el.dataset.cc, zoomedTo)));
  }

  // ---- Moving the view ----
  function apply(vb) {
    viewBox = vb;
    const svg = overlay(), img = box()?.querySelector('.world-base');
    if (!svg || !img) return;
    svg.setAttribute('viewBox', vb.map(v => v.toFixed(2)).join(' '));
    const s = WORLD[2] / vb[2];
    img.style.transform = `scale(${s}) translate(${(-vb[0] / WORLD[2]) * 100}%, ${(-vb[1] / WORLD[3]) * 100}%)`;
    // Keep the tiny-country dots the same size on screen at any zoom.
    svg.querySelectorAll('circle').forEach(c => c.setAttribute('r', (DOT_R / s).toFixed(2)));
  }

  function animateTo(target, done) {
    cancelAnimationFrame(anim);
    const from = viewBox.slice();
    if (reduceMotion) { apply(target); done && done(); return; }
    const t0 = performance.now();
    const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = now => {
      const t = Math.min((now - t0) / ZOOM_MS, 1), k = ease(t);
      apply(from.map((v, i) => v + (target[i] - v) * k));
      if (t < 1) anim = requestAnimationFrame(step); else done && done();
    };
    anim = requestAnimationFrame(step);
  }

  function zoomTo(continent) {
    const frame = continent && FRAMES[continent];
    const card = box()?.parentElement;
    if (!card) return;
    // While moving, the background picture is shown (it's quick to move);
    // once zoomed in, the sharp outlines take over and the picture fades out.
    box().classList.remove('crisp');
    if (!frame) {   // back to the whole world
      zoomedTo = null;
      pickedCountry = null;
      card.classList.remove('zoomed');
      overlay()?.querySelector('.zoom-land')?.remove();
      animateTo(WORLD);
    } else {
      zoomedTo = continent;
      drawLand(frame);
      card.classList.add('zoomed');
      card.querySelector('.map-zoom-name').textContent = continent;
      animateTo(frame, () => {
        overlay()?.querySelector('.zoom-land')?.classList.add('shown');
        box().classList.add('crisp');
      });
    }
    markRidden();
    markRows();
  }

  // ---- Table rows ----
  // The continent a row zooms to: the row itself in the continent view, the
  // country's continent in the country view.
  const continentOfName = name => routeGroup === 'continent' ? name : CONTINENT_OF[name.toLowerCase()];
  const zoomView = () => typeof routeGroup !== 'undefined' && (routeGroup === 'continent' || routeGroup === 'country');
  // The row that is "on": the continent, or the country that was clicked.
  const activeName = () => routeGroup === 'continent' ? zoomedTo : pickedCountry;

  function markRows() {
    const on = zoomView();
    document.querySelectorAll('#route-body tr').forEach(tr => {
      const name = tr.querySelector('td.name')?.textContent.trim() || '';
      const continent = on && continentOfName(name);
      const can = !!(continent && FRAMES[continent]);
      const active = can && zoomedTo && name === activeName();
      tr.classList.toggle('zoomable', can);
      tr.classList.toggle('zoom-active', !!active);
      if (can) tr.title = active ? 'Click to show the whole world' : `Click to zoom the map to ${continent}`;
      else tr.removeAttribute('title');
    });
  }

  // ---- Hooks into js/rides.js ----
  const originalRoutes = renderRouteHistory;
  renderRouteHistory = function (rides) {
    originalRoutes(rides);
    if (zoomedTo && !zoomView()) zoomTo(null);   // the route view always shows the whole world
    else if (zoomedTo && routeGroup !== 'country') pickedCountry = null;
    markRows();
  };

  const originalMap = renderWorldMap;
  renderWorldMap = async function (rides) {
    await originalMap(rides);
    // The map redraws your countries from scratch; put the zoomed view back.
    if (zoomedTo) { drawLand(FRAMES[zoomedTo]); overlay()?.querySelector('.zoom-land')?.classList.add('shown'); box().classList.add('crisp'); }
    markRidden();
    apply(viewBox);
  };

  document.getElementById('route-body')?.addEventListener('click', e => {
    const tr = e.target.closest('tr.zoomable');
    if (!tr) return;
    const name = tr.querySelector('td.name').textContent.trim();
    if (zoomedTo && name === activeName()) { zoomTo(null); return; }   // clicked the row that's on: zoom out
    pickedCountry = routeGroup === 'country' ? name : null;
    const continent = continentOfName(name);
    if (continent === zoomedTo) markRows();   // same continent, another country: just move the highlight
    else zoomTo(continent);
    if (zoomedTo) box().scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
  });

  // Clicking one of your countries on the map (in the continent or country
  // view) zooms to its continent; in the country view its row lights up too.
  document.getElementById('world-map')?.addEventListener('click', e => {
    if (!zoomView()) return;
    const el = e.target.closest('.ridden');
    if (!el) return;
    const continent = CONTINENT_OF[(el.dataset.label || '').toLowerCase()];
    if (!continent || !FRAMES[continent]) return;
    if (routeGroup === 'country') pickedCountry = el.dataset.label;
    if (continent !== zoomedTo) zoomTo(continent); else markRows();
  });

  document.getElementById('map-back')?.addEventListener('click', () => zoomTo(null));
})();
