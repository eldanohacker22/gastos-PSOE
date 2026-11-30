(function () {
  'use strict';

  // ---------- Formatting ----------
  var eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  var intf = new Intl.NumberFormat('es-ES');
  var dayFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  var monthFmt = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  var shortFmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  function compact(n) {
    var a = Math.abs(n);
    if (a >= 1e9) return (n / 1e9).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' mil M€';
    if (a >= 1e6) return (n / 1e6).toLocaleString('es-ES', { maximumFractionDigits: a >= 1e8 ? 0 : 1 }) + ' M€';
    if (a >= 1e3) return (n / 1e3).toLocaleString('es-ES', { maximumFractionDigits: 0 }) + ' mil €';
    return eur.format(n);
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function parseDate(s) { var p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function dateLabel(it) {
    if (!it.fecha) return 'Fecha de aprobación sin confirmar';
    var d = new Date(parseDate(it.fecha));
    return it.fecha_aprox ? '≈ ' + cap(monthFmt.format(d)) + ' (día sin confirmar)' : cap(dayFmt.format(d));
  }
  function shortDate(it) {
    if (!it.fecha) return 'Fecha sin confirmar';
    var d = new Date(parseDate(it.fecha));
    return it.fecha_aprox ? '≈ ' + monthFmt.format(d) : shortFmt.format(d);
  }
  function yearOf(it) { return it.fecha ? it.fecha.slice(0, 4) : 'Sin fecha'; }
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'fuente'; } }

  // ---------- Theme ----------
  var root = document.documentElement;
  try { var saved = localStorage.getItem('theme'); if (saved) root.setAttribute('data-theme', saved); } catch (e) {}
  document.getElementById('themeToggle').addEventListener('click', function () {
    var cur = root.getAttribute('data-theme') ||
      (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    var next = cur === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) {}
    render();
  });

  // ---------- State ----------
  var ALL = [];
  var META = {};
  var state = { q: '', year: '', cat: '', region: '', inst: '', vox: false, comp: false, order: 'desc', tab: 'dia' };
  var $ = function (id) { return document.getElementById(id); };

  // ---------- Tooltip ----------
  var tip = $('tip');
  function showTip(html, x, y) {
    tip.innerHTML = html; tip.hidden = false;
    var r = tip.getBoundingClientRect();
    var left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x + 14));
    var top = y - r.height - 12; if (top < 8) top = y + 16;
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  }
  function hideTip() { tip.hidden = true; }

  // ---------- Filtering ----------
  function filtered() {
    var q = norm(state.q).trim();
    return ALL.filter(function (it) {
      if (state.year && yearOf(it) !== state.year) return false;
      if (state.cat && it.categoria !== state.cat) return false;
      if (state.region && it.region !== state.region) return false;
      if (state.inst && it.instrumento !== state.inst) return false;
      if (state.vox && !it.citado_por_vox) return false;
      if (!state.comp && it.tipo === 'compromiso') return false;
      if (q && it._search.indexOf(q) === -1) return false;
      return true;
    });
  }
  function sum(list) { return list.reduce(function (a, it) { return a + it.importe; }, 0); }

  // ---------- Pieces ----------
  function metaLine(it) {
    var parts = [];
    parts.push('<span>' + esc(it.pais) + '</span>');
    if (it.beneficiario && it.beneficiario !== '?') parts.push('<span>· ' + esc(it.beneficiario) + '</span>');
    parts.push('<span class="chip">' + esc(it.categoria) + '</span>');
    parts.push('<span class="chip">' + esc(it.instrumento) + '</span>');
    if (it.citado_por_vox) parts.push('<span class="chip vox">Citado por Vox</span>');
    if (it.tipo === 'compromiso') parts.push('<span class="chip comp">Anuncio / compromiso, no aprobado</span>');
    if (it.fuente) parts.push('<a href="' + esc(it.fuente) + '" target="_blank" rel="noopener">' + esc(host(it.fuente)) + ' ↗</a>');
    if (it.fuente2) parts.push('<a href="' + esc(it.fuente2) + '" target="_blank" rel="noopener">' + esc(host(it.fuente2) === host(it.fuente) ? host(it.fuente2) + ' (2)' : host(it.fuente2)) + ' ↗</a>');
    return parts.join('');
  }

  function renderKpis(list) {
    var total = sum(list);
    $('kpiTotal').textContent = eur.format(total);
    $('kpiTotal').title = eur.format(total);
    var compTotal = sum(ALL.filter(function (it) { return it.tipo === 'compromiso'; }));
    var noFilters = !state.q && !state.year && !state.cat && !state.region && !state.inst && !state.vox;
    var sub = noFilters ? '≈ ' + compact(total) + ' en partidas aprobadas y documentadas' : 'con los filtros actuales (≈ ' + compact(total) + ')';
    if (!state.comp && compTotal) sub += ' · no incluye ' + compact(compTotal) + ' en anuncios y compromisos';
    else if (state.comp) sub += ' · incluye anuncios y compromisos';
    $('kpiTotalSub').textContent = sub;
    $('kpiCount').textContent = intf.format(list.length);
    var countries = {}; var days = {};
    list.forEach(function (it) { countries[it.pais] = 1; if (it.fecha) days[it.fecha] = 1; });
    $('kpiCountries').textContent = intf.format(Object.keys(countries).length);
    $('kpiDays').textContent = intf.format(Object.keys(days).length);
  }

  function renderVox() {
    var vox = ALL.filter(function (it) { return it.citado_por_vox; })
      .sort(function (a, b) { return b.importe - a.importe; });
    var box = $('vozCards');
    if (!vox.length) { box.innerHTML = '<div class="empty">Sin datos.</div>'; return; }
    box.innerHTML = vox.map(function (it) {
      return '<article class="card">' +
        '<div class="amount">' + esc(eur.format(it.importe)) + '</div>' +
        '<div class="concept">' + esc(it.concepto) + '</div>' +
        '<div class="meta">' + esc(it.pais) + ' · ' + esc(shortDate(it)) + '</div>' +
        (it.cita ? '<blockquote>«' + esc(it.cita) + '»</blockquote>' : '') +
        (it.fuente ? '<a href="' + esc(it.fuente) + '" target="_blank" rel="noopener">Fuente: ' + esc(host(it.fuente)) + ' ↗</a>' : '') +
        '</article>';
    }).join('');
  }

  function renderDays(list) {
    var groups = {};
    list.forEach(function (it) { var k = it.fecha || 'sin-fecha'; (groups[k] = groups[k] || []).push(it); });
    var keys = Object.keys(groups).filter(function (k) { return k !== 'sin-fecha'; }).sort();
    if (state.order === 'desc') keys.reverse();
    if (groups['sin-fecha']) keys.push('sin-fecha');
    $('diaInfo').textContent = intf.format(list.length) + ' partidas repartidas en ' + intf.format(keys.length) + ' días';
    if (!keys.length) { $('diaList').innerHTML = '<div class="empty">Ninguna partida coincide con los filtros.</div>'; return; }
    $('diaList').innerHTML = keys.map(function (k) {
      var items = groups[k].sort(function (a, b) { return b.importe - a.importe; });
      var tot = sum(items);
      return '<article class="day">' +
        '<header class="day-head"><span class="day-date">' + esc(dateLabel(items[0])) + '</span>' +
        '<span class="day-total"><small>' + items.length + (items.length === 1 ? ' partida' : ' partidas') + '</small>' + esc(eur.format(tot)) + '</span></header>' +
        items.map(function (it) {
          return '<div class="item">' +
            '<div class="item-title">' + esc(it.concepto) + '</div>' +
            '<div class="item-amount">' + esc(eur.format(it.importe)) + '</div>' +
            '<div class="item-meta">' + metaLine(it) + '</div>' +
            (it.nota ? '<p class="item-note">' + esc(it.nota) + '</p>' : '') +
            '</div>';
        }).join('') + '</article>';
    }).join('');
  }

  function renderRank(list) {
    var sorted = list.slice().sort(function (a, b) { return b.importe - a.importe; });
    var max = sorted.length ? sorted[0].importe : 1;
    $('impInfo').textContent = 'De mayor a menor importe · total ' + eur.format(sum(sorted));
    if (!sorted.length) { $('impList').innerHTML = '<li class="empty">Ninguna partida coincide con los filtros.</li>'; return; }
    $('impList').innerHTML = sorted.map(function (it) {
      var w = Math.max(0.4, it.importe / max * 100);
      return '<li>' +
        '<div class="r-title">' + esc(it.concepto) + '</div>' +
        '<div class="r-amount">' + esc(eur.format(it.importe)) + '</div>' +
        '<div class="r-bar" aria-hidden="true"><span style="width:' + w.toFixed(2) + '%"></span></div>' +
        '<div class="r-meta"><span>' + esc(shortDate(it)) + '</span>' + metaLine(it) + '</div>' +
        '</li>';
    }).join('');
  }

  // ---------- Charts ----------
  function niceMax(v) {
    if (v <= 0) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(v)));
    var m = v / p;
    var n = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10;
    return n * p;
  }

  function renderLine(all) {
    var el = $('lineChart');
    var list = all.filter(function (it) { return it.fecha; });
    var undated = all.length - list.length;
    $('lineNote').textContent = undated ? 'No incluye ' + undated + (undated === 1 ? ' partida' : ' partidas') + ' sin fecha confirmada (' + eur.format(sum(all) - sum(list)) + ').' : '';
    if (!list.length) { el.innerHTML = '<div class="empty">Sin datos.</div>'; return; }
    var byDay = {};
    list.forEach(function (it) { byDay[it.fecha] = (byDay[it.fecha] || 0) + it.importe; });
    var days = Object.keys(byDay).sort();
    var cum = 0;
    var pts = days.map(function (d) { cum += byDay[d]; return { t: parseDate(d), d: d, v: cum, day: byDay[d] }; });
    var W = Math.max(320, el.clientWidth || 800), H = W < 560 ? 260 : 320;
    var m = { l: 64, r: W < 560 ? 16 : 96, t: 16, b: 32 };
    var t0 = Math.min(parseDate('2022-12-01'), pts[0].t), t1 = Math.max(parseDate('2026-11-30'), pts[pts.length - 1].t);
    var ymax = niceMax(cum);
    var x = function (t) { return m.l + (t - t0) / (t1 - t0) * (W - m.l - m.r); };
    var y = function (v) { return H - m.b - v / ymax * (H - m.t - m.b); };

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gasto acumulado: ' + esc(eur.format(cum)) + ' a ' + esc(shortFmt.format(new Date(pts[pts.length - 1].t))) + '">';
    // grid + y axis
    svg += '<g class="axis">';
    for (var i = 0; i <= 4; i++) {
      var v = ymax * i / 4, yy = y(v);
      svg += '<line class="' + (i === 0 ? 'baseline' : 'gridline') + '" x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + yy + '" y2="' + yy + '"/>';
      svg += '<text x="' + (m.l - 8) + '" y="' + (yy + 4) + '" text-anchor="end">' + esc(i === 0 ? '0' : compact(v)) + '</text>';
    }
    // x ticks: years
    for (var yr = 2023; yr <= 2026; yr++) {
      var tx = x(Date.UTC(yr, 0, 1));
      svg += '<line class="gridline" x1="' + tx + '" x2="' + tx + '" y1="' + m.t + '" y2="' + (H - m.b) + '"/>';
      svg += '<text x="' + tx + '" y="' + (H - m.b + 18) + '" text-anchor="middle">' + yr + '</text>';
    }
    svg += '</g>';
    // step path
    var d = 'M' + x(t0) + ',' + y(0);
    pts.forEach(function (p) { d += 'H' + x(p.t) + 'V' + y(p.v); });
    d += 'H' + x(t1);
    var area = d + 'V' + y(0) + 'Z';
    svg += '<path class="area" d="' + area + '"/>';
    svg += '<path class="series" d="' + d + '"/>';
    var last = pts[pts.length - 1];
    if (W >= 560) svg += '<text class="endlabel" x="' + (x(t1) + 6) + '" y="' + (y(last.v) + 4) + '">' + esc(compact(last.v)) + '</text>';
    svg += '<line class="cross" id="lcCross" x1="0" x2="0" y1="' + m.t + '" y2="' + (H - m.b) + '" visibility="hidden"/>';
    svg += '<circle class="dot" id="lcDot" r="5" cx="0" cy="0" visibility="hidden"/>';
    svg += '<rect id="lcHit" x="' + m.l + '" y="0" width="' + (W - m.l - m.r) + '" height="' + H + '" fill="transparent"/>';
    svg += '</svg>';
    el.innerHTML = svg;

    var s = el.querySelector('svg'), cross = el.querySelector('#lcCross'), dot = el.querySelector('#lcDot');
    function move(ev) {
      var r = s.getBoundingClientRect();
      var px = (ev.clientX - r.left) * (W / r.width);
      var t = t0 + (px - m.l) / (W - m.l - m.r) * (t1 - t0);
      var p = null;
      for (var j = 0; j < pts.length; j++) { if (pts[j].t <= t) p = pts[j]; else break; }
      if (!p) { hide(); return; }
      cross.setAttribute('x1', x(p.t)); cross.setAttribute('x2', x(p.t)); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', x(p.t)); dot.setAttribute('cy', y(p.v)); dot.setAttribute('visibility', 'visible');
      showTip('<span>' + esc(shortFmt.format(new Date(p.t))) + '</span><strong>' + esc(eur.format(p.v)) + '</strong><span class="muted">acumulado · ese día +' + esc(eur.format(p.day)) + '</span>', ev.clientX, ev.clientY);
    }
    function hide() { cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); hideTip(); }
    var hit = el.querySelector('#lcHit');
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', hide);
  }

  function renderBars(elId, rows, opts) {
    opts = opts || {};
    var el = $(elId);
    if (!rows.length) { el.innerHTML = '<div class="empty">Sin datos.</div>'; return; }
    var max = Math.max.apply(null, rows.map(function (r) { return r.v; }).concat([1]));
    el.innerHTML = rows.map(function (r, i) {
      var w = Math.max(0.5, r.v / max * 72);
      var active = opts.isActive && opts.isActive(r.k) ? ' active' : '';
      return '<button type="button" class="bar-row' + active + '" data-i="' + i + '" aria-label="' + esc(r.k + ': ' + eur.format(r.v)) + '">' +
        '<span class="bar-label">' + esc(r.k) + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + w.toFixed(2) + '%"></span><span class="bar-val">' + esc(compact(r.v)) + '</span></span>' +
        '</button>';
    }).join('');
    Array.prototype.forEach.call(el.querySelectorAll('.bar-row'), function (row) {
      var r = rows[+row.getAttribute('data-i')];
      row.addEventListener('pointermove', function (ev) {
        showTip('<span>' + esc(r.k) + '</span><strong>' + esc(eur.format(r.v)) + '</strong><span class="muted">' + r.n + (r.n === 1 ? ' partida' : ' partidas') + '</span>', ev.clientX, ev.clientY);
      });
      row.addEventListener('pointerleave', hideTip);
      row.addEventListener('click', function () { hideTip(); opts.onClick(r.k); syncControls(); render(); });
    });
  }

  function groupSum(list, keyFn) {
    var g = {};
    list.forEach(function (it) { var k = keyFn(it); g[k] = g[k] || { k: k, v: 0, n: 0 }; g[k].v += it.importe; g[k].n++; });
    return Object.keys(g).map(function (k) { return g[k]; });
  }
  function toggler(field) {
    return {
      isActive: function (k) { return state[field] === k; },
      onClick: function (k) { state[field] = state[field] === k ? '' : k; }
    };
  }
  function byValue(a, b) { return b.v - a.v; }

  function renderTotals(list) {
    renderLine(list);
    renderBars('barYear', groupSum(list, yearOf).sort(function (a, b) { return a.k < b.k ? -1 : 1; }), toggler('year'));
    renderBars('barCat', groupSum(list, function (it) { return it.categoria; }).sort(byValue), toggler('cat'));
    renderBars('barCountry', groupSum(list, function (it) { return it.pais; }).sort(byValue).slice(0, 12), toggler('q'));
    renderBars('barInst', groupSum(list, function (it) { return it.instrumento; }).sort(byValue), toggler('inst'));
  }

  // ---------- CSV ----------
  function downloadCsv() {
    var cols = ['fecha', 'fecha_aprox', 'tipo', 'concepto', 'pais', 'region', 'beneficiario', 'importe', 'instrumento', 'organo', 'categoria', 'citado_por_vox', 'fuente', 'fuente2', 'nota'];
    var rows = filtered().sort(function (a, b) { return b.importe - a.importe; });
    var csv = cols.join(';') + '\n' + rows.map(function (it) {
      return cols.map(function (c) { var v = it[c]; v = v == null ? '' : String(v); return '"' + v.replace(/"/g, '""') + '"'; }).join(';');
    }).join('\n');
    var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'gastos-exterior.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- Controls ----------
  function fillSelect(id, values) {
    var sel = $(id);
    values.forEach(function (v) { var o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o); });
  }
  function uniq(fn) { var s = {}; ALL.forEach(function (it) { s[fn(it)] = 1; }); return Object.keys(s).sort(function (a, b) { return a.localeCompare(b, 'es'); }); }
  function syncControls() {
    $('q').value = state.q; $('fYear').value = state.year; $('fCat').value = state.cat;
    $('fRegion').value = state.region; $('fInst').value = state.inst; $('fVox').checked = state.vox; $('fComp').checked = state.comp;
  }
  function setTab(t) {
    state.tab = t;
    ['dia', 'importe', 'total'].forEach(function (k) {
      $('tab-' + k).setAttribute('aria-selected', String(k === t));
      $('view-' + k).hidden = k !== t;
    });
    try { history.replaceState(null, '', '#' + t); } catch (e) {}
    render();
  }

  function render() {
    var list = filtered();
    renderKpis(list);
    if (state.tab === 'dia') renderDays(list);
    else if (state.tab === 'importe') renderRank(list);
    else renderTotals(list);
  }

  function bind() {
    var deb;
    $('q').addEventListener('input', function (e) { clearTimeout(deb); deb = setTimeout(function () { state.q = e.target.value; render(); }, 120); });
    $('fYear').addEventListener('change', function (e) { state.year = e.target.value; render(); });
    $('fCat').addEventListener('change', function (e) { state.cat = e.target.value; render(); });
    $('fRegion').addEventListener('change', function (e) { state.region = e.target.value; render(); });
    $('fInst').addEventListener('change', function (e) { state.inst = e.target.value; render(); });
    $('fVox').addEventListener('change', function (e) { state.vox = e.target.checked; render(); });
    $('fComp').addEventListener('change', function (e) { state.comp = e.target.checked; render(); });
    $('reset').addEventListener('click', function () { state.q = state.year = state.cat = state.region = state.inst = ''; state.vox = false; state.comp = false; syncControls(); render(); });
    $('csv').addEventListener('click', downloadCsv);
    ['dia', 'importe', 'total'].forEach(function (k) { $('tab-' + k).addEventListener('click', function () { setTab(k); }); });
    Array.prototype.forEach.call(document.querySelectorAll('.seg button'), function (b) {
      b.addEventListener('click', function () {
        state.order = b.getAttribute('data-order');
        Array.prototype.forEach.call(document.querySelectorAll('.seg button'), function (x) { x.classList.toggle('on', x === b); });
        render();
      });
    });
    var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { if (state.tab === 'total') render(); }, 150); });
    window.addEventListener('scroll', hideTip, { passive: true });
  }

  fetch('data/gastos.json', { cache: 'no-cache' })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      META = data.meta || {};
      ALL = (data.items || []).filter(function (it) { return it && typeof it.importe === 'number' && it.importe > 0; });
      ALL.forEach(function (it, i) {
        it._id = i;
        it._search = norm([it.concepto, it.pais, it.beneficiario, it.categoria, it.instrumento, it.organo, it.nota, it.region].join(' '));
      });
      fillSelect('fYear', uniq(yearOf));
      fillSelect('fCat', uniq(function (it) { return it.categoria; }));
      fillSelect('fRegion', uniq(function (it) { return it.region; }));
      fillSelect('fInst', uniq(function (it) { return it.instrumento; }));
      if (META.actualizado) $('updated').textContent = 'Última actualización de los datos: ' + META.actualizado + '. ' + (META.nota || '');
      renderVox();
      bind();
      var h = (location.hash || '').replace('#', '');
      setTab(['dia', 'importe', 'total'].indexOf(h) >= 0 ? h : 'dia');
    })
    .catch(function (err) {
      $('diaList').innerHTML = '<div class="empty">No se pudieron cargar los datos (' + esc(err.message) + ').</div>';
    });
})();
