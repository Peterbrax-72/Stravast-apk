/* Stravast app - UI + recording. Data stays on device (localStorage). */
(function () {
  'use strict';
  var A = TB.ACTIVITIES;
  var $ = function (id) { return document.getElementById(id); };
  var KEY = 'tb_data_v1', RECKEY = 'tb_rec_v1';

  var DEF = { unit: 'km', goal: 20, name: '', kmL: 12, price: 180, cur: 'KES', keepAwake: true, voice: false, lastType: 'walk' };
  var data = load();
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY));
      if (d && d.activities) { d.settings = Object.assign({}, DEF, d.settings); return d; }
    } catch (e) {}
    return { activities: [], settings: Object.assign({}, DEF), awards: {} };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch (e) { toast('Storage is full. Back up and delete old activities.'); }
  }
  var S = function () { return data.settings; };

  /* ---------- helpers ---------- */
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.add('hidden'); }, 2600);
  }
  function esc(s) { return String(s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function distNum(m) { return S().unit === 'mi' ? (m / 1609.344) : (m / 1000); }
  function distUnit() { return S().unit === 'mi' ? 'mi' : 'km'; }
  function dateStr(ms) { return new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); }

  /* ---------- tabs ---------- */
  var mainMap = null;
  document.querySelectorAll('#tabs button').forEach(function (b) {
    b.onclick = function () { showTab(b.dataset.tab); };
  });
  function showTab(name) {
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.remove('active'); });
    $('tab-' + name).classList.add('active');
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === name); });
    if (name === 'record' && mainMap) setTimeout(function () { mainMap.invalidateSize(); }, 50);
    if (name === 'feed') renderFeed();
    if (name === 'stats') renderStats();
    if (name === 'awards') renderAwards();
    if (name === 'settings') loadSettings();
  }

  /* ---------- map ---------- */
  function makeMap(el, center) {
    var m = L.map(el, { zoomControl: false, attributionControl: true }).setView(center || [0, 20], center ? 16 : 2);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    return m;
  }
  mainMap = makeMap('map');
  var routeLine = L.polyline([], { color: '#fc4c02', weight: 5 }).addTo(mainMap);
  var meMarker = null;

  /* ---------- type bar ---------- */
  var curType = A[S().lastType] ? S().lastType : 'walk';
  function renderTypeBar() {
    var bar = $('typeBar'); bar.innerHTML = '';
    Object.keys(A).forEach(function (k) {
      var b = document.createElement('button');
      b.className = k === curType ? 'sel' : '';
      b.innerHTML = '<span>' + A[k].icon + '</span>' + A[k].label;
      b.onclick = function () { curType = k; S().lastType = k; save(); renderTypeBar(); applyTypeUI(); };
      bar.appendChild(b);
    });
    bar.classList.toggle('locked', rec.state !== 'idle');
  }
  function applyTypeUI() {
    var isDrive = curType === 'drive';
    document.body.classList.toggle('drive-mode', isDrive);
    $('driveExtra').classList.toggle('hidden', !isDrive);
    $('sPaceL').textContent = A[curType].pace ? 'Pace /' + distUnit() : 'Speed ' + (S().unit === 'mi' ? 'mph' : 'km/h');
    $('sDistU').textContent = distUnit();
    $('sFuelL').textContent = 'Fuel ' + S().cur;
  }

  /* ---------- recording ---------- */
  var rec = { state: 'idle', type: 'walk', start: 0, points: [], watchId: null, nextBrk: false, lastKm: 0, wake: null, stats: null };

  function persistRec() {
    try {
      localStorage.setItem(RECKEY, JSON.stringify({ state: rec.state, type: rec.type, start: rec.start, points: rec.points, nextBrk: rec.nextBrk, lastKm: rec.lastKm }));
    } catch (e) {}
  }
  function clearRec() { try { localStorage.removeItem(RECKEY); } catch (e) {} }

  function setGps(text, cls) { var g = $('gpsStatus'); g.textContent = 'GPS: ' + text; g.className = 'gps ' + (cls || ''); }

  function startWatch() {
    if (!('geolocation' in navigator)) { setGps('not available on this device', 'bad'); return; }
    if (rec.watchId != null) return;
    rec.watchId = navigator.geolocation.watchPosition(onFix, onGeoErr, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  }
  function stopWatch() {
    if (rec.watchId != null) { navigator.geolocation.clearWatch(rec.watchId); rec.watchId = null; }
  }
  function onGeoErr(e) {
    var msg = e.code === 1 ? 'permission denied. Allow location for Stravast in phone settings' : e.code === 2 ? 'position unavailable' : 'timed out, retrying';
    setGps(msg, 'bad');
  }
  var NATIVE = typeof window.TBNative !== 'undefined';
  var pollTimer = null;

  function showFix(fix) {
    var acc = fix.acc == null ? 99 : fix.acc;
    var q = acc <= 12 ? 'good' : acc <= 30 ? '' : 'bad';
    setGps('±' + Math.round(acc) + ' m ' + (acc <= 12 ? '(strong)' : acc <= 30 ? '(ok)' : '(weak)') + (NATIVE && rec.state !== 'idle' ? ' · background tracking on' : ''), q);
    var ll = [fix.lat, fix.lon];
    if (!meMarker) meMarker = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(mainMap);
    else meMarker.setLatLng(ll);
    return ll;
  }

  function onFix(pos) {
    var c = pos.coords;
    var fix = { lat: c.latitude, lon: c.longitude, alt: c.altitude, acc: c.accuracy, t: pos.timestamp || Date.now() };
    var ll = showFix(fix);
    if (rec.state === 'idle') { mainMap.setView(ll, Math.max(mainMap.getZoom(), 16)); return; }
    if (NATIVE) return; // the native service supplies fixes while recording
    if (rec.state !== 'running') { mainMap.panTo(ll); return; }
    handleFix(fix, false);
  }

  /* Process one fix. quiet=true skips the heavy stats/UI refresh (used when catching up on a batch). */
  function handleFix(fix, quiet) {
    var prev = rec.nextBrk ? null : rec.points[rec.points.length - 1];
    var r = TB.acceptFix(prev, fix, rec.type);
    if (!r.ok) return false;
    var pt = { lat: +fix.lat.toFixed(6), lon: +fix.lon.toFixed(6), t: fix.t, acc: Math.round(fix.acc == null ? 10 : fix.acc) };
    if (fix.alt != null && isFinite(fix.alt)) pt.alt = Math.round(fix.alt * 10) / 10;
    if (rec.nextBrk && rec.points.length) pt.brk = true;
    rec.nextBrk = false;
    rec.points.push(pt);
    routeLine.addLatLng([fix.lat, fix.lon]);
    if (!quiet) refreshAfterFixes();
    return true;
  }
  function refreshAfterFixes() {
    var last = rec.points[rec.points.length - 1];
    if (last) mainMap.panTo([last.lat, last.lon]);
    rec.stats = TB.computeStats(rec.points, rec.type);
    renderLive();
    announceKm();
    var now = Date.now();
    if (!refreshAfterFixes.last || now - refreshAfterFixes.last > 10000) { refreshAfterFixes.last = now; persistRec(); }
  }

  /* ---- native background tracking (Android foreground service) ---- */
  function nativeStart() {
    if (!NATIVE) return;
    try { if (!TBNative.running()) TBNative.start(); } catch (e) { toast('Background tracking could not start'); }
    if (!pollTimer) pollTimer = setInterval(pollNative, 1000);
  }
  function nativeStop() {
    if (!NATIVE) return;
    try { TBNative.stop(); } catch (e) {}
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }
  function pollNative() {
    if (!NATIVE || rec.state === 'idle') return;
    var arr = [];
    try { arr = JSON.parse(TBNative.drain()); } catch (e) { return; }
    if (!arr.length) return;
    var added = 0;
    arr.forEach(function (f) { if (rec.state === 'running' && handleFix(f, true)) added++; });
    showFix(arr[arr.length - 1]);
    if (added) refreshAfterFixes();
  }

  function announceKm() {
    if (!S().voice || !('speechSynthesis' in window)) return;
    var unitM = S().unit === 'mi' ? 1609.344 : 1000;
    var k = Math.floor(rec.stats.distance / unitM);
    if (k > rec.lastKm) {
      rec.lastKm = k;
      var u = new SpeechSynthesisUtterance(k + ' ' + (S().unit === 'mi' ? 'miles' : 'kilometres') + '. Time ' + TB.fmtDuration(rec.stats.moving));
      try { speechSynthesis.speak(u); } catch (e) {}
    }
  }

  function renderLive() {
    var st = rec.stats || { distance: 0, moving: 0, gain: 0, avgSpeed: 0, maxSpeed: 0 };
    $('sDist').textContent = distNum(st.distance).toFixed(2);
    $('sTime').textContent = TB.fmtDuration(st.moving);
    $('sElev').textContent = Math.round(st.gain);
    var last = rec.points[rec.points.length - 1], prev = rec.points[rec.points.length - 2];
    var instant = 0;
    if (last && prev && !last.brk) {
      var dt = (last.t - prev.t) / 1000;
      if (dt > 0) instant = TB.haversine(prev, last) / dt;
    }
    var v = rec.type === 'drive' || rec.type === 'cycle' ? instant : st.avgSpeed;
    $('sPace').textContent = A[rec.type].pace ? TB.fmtPace(st.avgSpeed, S().unit) : TB.fmtSpeed(instant, S().unit);
    if (rec.type === 'drive') {
      $('sMax').textContent = TB.fmtSpeed(st.maxSpeed, S().unit);
      $('sAvg').textContent = TB.fmtSpeed(st.avgSpeed, S().unit);
      $('sFuel').textContent = TB.fuelCost(st.distance, +S().kmL, +S().price).toFixed(2);
    }
  }

  function setButtons() {
    $('btnStart').classList.toggle('hidden', rec.state !== 'idle');
    $('btnPause').classList.toggle('hidden', rec.state === 'idle');
    $('btnFinish').classList.toggle('hidden', rec.state === 'idle');
    $('btnPause').textContent = rec.state === 'paused' ? 'RESUME' : 'PAUSE';
    $('typeBar').classList.toggle('locked', rec.state !== 'idle');
  }

  async function wakeOn() {
    if (!S().keepAwake || !('wakeLock' in navigator)) return;
    try { rec.wake = await navigator.wakeLock.request('screen'); } catch (e) {}
  }
  function wakeOff() { try { if (rec.wake) rec.wake.release(); } catch (e) {} rec.wake = null; }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && rec.state === 'running') { wakeOn(); pollNative(); }
  });

  $('btnStart').onclick = function () {
    rec.state = 'running'; rec.type = curType; rec.start = Date.now(); rec.points = []; rec.nextBrk = false; rec.lastKm = 0; rec.stats = null;
    routeLine.setLatLngs([]);
    renderLive(); setButtons(); startWatch(); nativeStart(); wakeOn(); persistRec();
    toast(A[curType].label + ' started');
  };
  $('btnPause').onclick = function () {
    if (rec.state === 'running') { rec.state = 'paused'; toast('Paused'); }
    else { rec.state = 'running'; rec.nextBrk = true; nativeStart(); toast('Resumed'); }
    setButtons(); persistRec();
  };
  $('btnFinish').onclick = function () {
    if (rec.points.length < 2 || !rec.stats || rec.stats.distance < 20) {
      if (!confirm('This activity is very short and will be discarded. Discard it?')) return;
      resetRec(); return;
    }
    finishActivity();
  };

  function resetRec() {
    stopWatch(); nativeStop(); wakeOff();
    rec.state = 'idle'; rec.points = []; rec.stats = null; rec.nextBrk = false;
    routeLine.setLatLngs([]); clearRec(); renderLive(); setButtons(); startWatch();
  }

  function finishActivity() {
    var st = TB.computeStats(rec.points, rec.type);
    var act = {
      id: uid(), type: rec.type, name: TB.autoName(rec.type, rec.start), start: rec.start,
      end: rec.points[rec.points.length - 1].t, distance: st.distance, moving: st.moving, elapsed: st.elapsed,
      gain: st.gain, avgSpeed: st.avgSpeed, maxSpeed: st.maxSpeed, splits: st.splits, points: rec.points
    };
    var before = TB.earnedAwards(data.activities, S().goal);
    var recs = TB.recordsFor(act, data.activities);
    data.activities.unshift(act);
    var after = TB.earnedAwards(data.activities, S().goal);
    var fresh = TB.AWARDS.filter(function (a) { return after[a.id] && !before[a.id]; });
    data.awards = after;
    save();
    resetRec();
    celebrate(act, fresh, recs);
  }

  /* resume an unfinished recording after the app was closed */
  (function restore() {
    try {
      var r = JSON.parse(localStorage.getItem(RECKEY));
      if (r && r.state !== 'idle' && r.points && r.points.length) {
        rec.state = 'paused'; rec.type = r.type; rec.start = r.start; rec.points = r.points; rec.lastKm = r.lastKm || 0; rec.nextBrk = true;
        curType = rec.type; rec.stats = TB.computeStats(rec.points, rec.type);
        routeLine.setLatLngs(rec.points.map(function (p) { return [p.lat, p.lon]; }));
        toast('Recovered unfinished ' + A[rec.type].label.toLowerCase() + '. Tap RESUME or FINISH.');
      }
    } catch (e) {}
  })();

  /* ---------- celebration ---------- */
  function celebrate(act, awards, recs) {
    var items = [];
    var ms = milestoneFor(act);
    ms.forEach(function (m) { items.push('<div class="cele-item"><span>' + m[0] + '</span>' + esc(m[1]) + '</div>'); });
    recs.forEach(function (r) { items.push('<div class="cele-item"><span>⭐</span>' + esc(r) + '</div>'); });
    awards.forEach(function (a) { items.push('<div class="cele-item"><span>' + a.icon + '</span>Award: ' + esc(a.title) + '</div>'); });
    var big = items.length > 0;
    $('celeTitle').textContent = big ? 'Congratulations!' : 'Activity saved';
    $('celeList').innerHTML = '<p class="muted">' + esc(act.name) + ' · ' + TB.fmtDist(act.distance, S().unit) + ' · ' + TB.fmtDuration(act.moving) + '</p>' + items.join('');
    $('celebrate').classList.remove('hidden');
    $('celebrate').dataset.open = act.id;
    if (big) { confetti(); try { navigator.vibrate && navigator.vibrate([120, 60, 120, 60, 240]); } catch (e) {} }
  }
  function milestoneFor(act) {
    var out = [], d = act.distance / 1000, label = A[act.type].label.toLowerCase();
    var steps = act.type === 'drive' ? [50, 100, 200, 500] : act.type === 'cycle' ? [10, 25, 50, 100] : [3, 5, 10, 21.1, 42.2];
    var hit = null; steps.forEach(function (s) { if (d >= s) hit = s; });
    if (hit) out.push(['🎯', hit + ' km ' + label + ' completed']);
    var total = data.activities.filter(function (a) { return a.type !== 'drive'; }).reduce(function (s, a) { return s + a.distance / 1000; }, 0);
    var prevTotal = total - (act.type !== 'drive' ? d : 0);
    [10, 25, 50, 100, 250, 500, 1000, 2000, 5000].forEach(function (m) {
      if (act.type !== 'drive' && prevTotal < m && total >= m) out.push(['🏁', 'You passed ' + m + ' km in total']);
    });
    if (act.gain >= 100) out.push(['⛰️', 'Climbed ' + Math.round(act.gain) + ' m']);
    return out;
  }
  $('celeClose').onclick = function () { $('celebrate').classList.add('hidden'); stopConfetti(); var id = $('celebrate').dataset.open; showTab('feed'); if (id) openDetail(id); };

  var cf = { raf: 0 };
  function confetti() {
    var c = $('confetti'), ctx = c.getContext('2d');
    c.width = innerWidth; c.height = innerHeight;
    var cols = ['#fc4c02', '#fbbf24', '#4ade80', '#38bdf8', '#c084fc', '#f472b6'];
    var ps = []; for (var i = 0; i < 140; i++) ps.push({ x: Math.random() * c.width, y: -Math.random() * c.height * 0.6, vx: (Math.random() - .5) * 3, vy: 2 + Math.random() * 4, s: 5 + Math.random() * 7, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: cols[i % cols.length] });
    var end = Date.now() + 4500;
    cancelAnimationFrame(cf.raf);
    (function frame() {
      ctx.clearRect(0, 0, c.width, c.height);
      ps.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
      });
      if (Date.now() < end) cf.raf = requestAnimationFrame(frame); else ctx.clearRect(0, 0, c.width, c.height);
    })();
  }
  function stopConfetti() { cancelAnimationFrame(cf.raf); var c = $('confetti'); c.getContext('2d').clearRect(0, 0, c.width, c.height); }

  /* ---------- feed ---------- */
  function renderFeed() {
    var wk = TB.weekStart(Date.now()), km = 0;
    data.activities.forEach(function (a) { if (a.type !== 'drive' && a.start >= wk) km += a.distance / 1000; });
    var goal = +S().goal || 0, pct = goal ? Math.min(100, km / goal * 100) : 0;
    $('weekCard').innerHTML = '<h3>This week</h3><b style="font-size:26px">' + (S().unit === 'mi' ? (km / 1.609344).toFixed(1) + ' mi' : km.toFixed(1) + ' km') + '</b>' +
      (goal ? '<span class="muted"> of ' + (S().unit === 'mi' ? (goal / 1.609344).toFixed(0) + ' mi' : goal + ' km') + ' goal</span><div class="bar"><i style="width:' + pct + '%"></i></div>' : '');
    var f = $('feed');
    if (!data.activities.length) { f.innerHTML = '<div class="empty">No activities yet.<br>Go to Record and tap START.</div>'; return; }
    f.innerHTML = data.activities.map(function (a) {
      var meta = a.type === 'drive' || a.type === 'cycle' ? TB.fmtSpeed(a.avgSpeed, S().unit) + (S().unit === 'mi' ? ' mph' : ' km/h') : TB.fmtPace(a.avgSpeed, S().unit) + ' /' + distUnit();
      return '<div class="act" data-id="' + a.id + '"><div class="ic">' + A[a.type].icon + '</div><div><div class="nm">' + esc(a.name) + '</div><div class="meta">' + dateStr(a.start) + '<br>' + TB.fmtDuration(a.moving) + ' · ' + meta + '</div></div><div class="dist">' + TB.fmtDist(a.distance, S().unit) + '</div></div>';
    }).join('');
    f.querySelectorAll('.act').forEach(function (el) { el.onclick = function () { openDetail(el.dataset.id); }; });
  }

  /* ---------- detail ---------- */
  var detailMap = null, detailAct = null;
  function openDetail(id) {
    var a = data.activities.filter(function (x) { return x.id === id; })[0];
    if (!a) return;
    detailAct = a;
    $('detail').classList.remove('hidden');
    $('detailName').value = a.name;
    var cells = [
      [TB.fmtDist(a.distance, S().unit), 'Distance'], [TB.fmtDuration(a.moving), 'Moving time'],
      [TB.fmtDuration(a.elapsed), 'Elapsed time'], [Math.round(a.gain) + ' m', 'Elevation gain']
    ];
    if (A[a.type].pace) cells.push([TB.fmtPace(a.avgSpeed, S().unit) + ' /' + distUnit(), 'Avg pace']);
    cells.push([TB.fmtSpeed(a.avgSpeed, S().unit) + (S().unit === 'mi' ? ' mph' : ' km/h'), 'Avg speed'], [TB.fmtSpeed(a.maxSpeed, S().unit) + (S().unit === 'mi' ? ' mph' : ' km/h'), 'Max speed']);
    if (a.type === 'drive') cells.push([TB.fuelCost(a.distance, +S().kmL, +S().price).toFixed(2) + ' ' + S().cur, 'Est. fuel cost']);
    $('detailStats').innerHTML = cells.map(function (c) { return '<div><b>' + c[0] + '</b><small>' + c[1] + '</small></div>'; }).join('');
    var recs = TB.recordsFor(a, data.activities);
    $('detailRecs').innerHTML = recs.map(function (r) { return '<div class="rec">⭐ ' + esc(r) + '</div>'; }).join('');
    var sp = a.splits || [];
    $('detailSplits').innerHTML = sp.length ? '<h3>Splits</h3>' + sp.map(function (s) {
      return '<div class="line"><span>' + s.km + ' km</span><b>' + TB.fmtDuration(s.sec) + '</b></div>';
    }).join('') : '<h3>Splits</h3><div class="muted">Splits appear for activities over 1 km.</div>';
    setTimeout(function () {
      if (detailMap) { detailMap.remove(); detailMap = null; }
      detailMap = makeMap('detailMap');
      var ll = a.points.map(function (p) { return [p.lat, p.lon]; });
      if (ll.length) {
        var line = L.polyline(ll, { color: A[a.type].color, weight: 5 }).addTo(detailMap);
        L.circleMarker(ll[0], { radius: 7, color: '#fff', fillColor: '#22c55e', fillOpacity: 1 }).addTo(detailMap);
        L.circleMarker(ll[ll.length - 1], { radius: 7, color: '#fff', fillColor: '#ef4444', fillOpacity: 1 }).addTo(detailMap);
        detailMap.fitBounds(line.getBounds(), { padding: [20, 20] });
      }
    }, 60);
  }
  $('detailClose').onclick = function () { $('detail').classList.add('hidden'); renderFeed(); };
  $('detailName').onchange = function () { if (detailAct) { detailAct.name = this.value.trim() || detailAct.name; save(); } };
  $('btnDelete').onclick = function () {
    if (!detailAct || !confirm('Delete this activity?')) return;
    data.activities = data.activities.filter(function (x) { return x.id !== detailAct.id; });
    data.awards = TB.earnedAwards(data.activities, S().goal);
    save(); $('detail').classList.add('hidden'); renderFeed();
  };
  function shareText(a) {
    return (S().name ? S().name + ': ' : '') + a.name + ' - ' + TB.fmtDist(a.distance, S().unit) + ' in ' + TB.fmtDuration(a.moving) + ' with Stravast';
  }
  $('btnShare').onclick = function () {
    var t = shareText(detailAct);
    if (navigator.share) navigator.share({ title: detailAct.name, text: t }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Copied to clipboard'); });
    else toast(t);
  };
  function exportFile(name, text, mime) {
    try {
      var file = new File([text], name, { type: mime });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(function () {}); return; }
    } catch (e) {}
    try {
      var url = URL.createObjectURL(new Blob([text], { type: mime }));
      var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast('Export started: ' + name);
    } catch (e) { toast('Export is not supported on this device'); }
  }
  $('btnGpx').onclick = function () { exportFile(detailAct.name.replace(/[^\w\- ]+/g, '') + '.gpx', TB.toGPX(detailAct), 'application/gpx+xml'); };

  /* ---------- import GPX ---------- */
  $('btnImport').onclick = function () { $('gpxFile').click(); };
  $('gpxFile').onchange = function () {
    var f = this.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var pts = TB.parseGPX(String(rd.result));
      if (pts.length < 2) { toast('No track found in that GPX file'); return; }
      var type = curType === 'drive' ? 'drive' : curType;
      var st = TB.computeStats(pts, type);
      var act = { id: uid(), type: type, name: f.name.replace(/\.gpx$/i, ''), start: pts[0].t, end: pts[pts.length - 1].t, distance: st.distance, moving: st.moving, elapsed: st.elapsed, gain: st.gain, avgSpeed: st.avgSpeed, maxSpeed: st.maxSpeed, splits: st.splits, points: pts };
      data.activities.unshift(act); data.activities.sort(function (a, b) { return b.start - a.start; });
      data.awards = TB.earnedAwards(data.activities, S().goal); save(); renderFeed();
      toast('Imported as ' + A[type].label.toLowerCase() + ' (' + TB.fmtDist(act.distance, S().unit) + ')');
    };
    rd.readAsText(f); this.value = '';
  };

  /* ---------- stats ---------- */
  function renderStats() {
    var acts = data.activities, s = TB.summarize(acts, S().goal);
    var all = acts.reduce(function (t, a) { t.d += a.distance; t.m += a.moving; return t; }, { d: 0, m: 0 });
    var cells = [
      [acts.length, 'Activities'], [TB.fmtDist(all.d, S().unit), 'Total distance'],
      [Math.round(all.m / 3600 * 10) / 10 + ' h', 'Moving time'], [Math.round(s.gain) + ' m', 'Total climb'],
      [s.streak + ' days', 'Best streak'], [Object.keys(TB.earnedAwards(acts, S().goal)).length + '/' + TB.AWARDS.length, 'Awards']
    ];
    $('statTotals').innerHTML = cells.map(function (c) { return '<div><b>' + c[0] + '</b><small>' + c[1] + '</small></div>'; }).join('');

    var wk0 = TB.weekStart(Date.now()), weeks = [];
    for (var i = 7; i >= 0; i--) weeks.push({ t: wk0 - i * 7 * 86400000, km: 0 });
    acts.forEach(function (a) { var k = TB.weekStart(a.start); weeks.forEach(function (w) { if (w.t === k) w.km += a.distance / 1000; }); });
    var mx = Math.max.apply(null, weeks.map(function (w) { return w.km; }).concat([1]));
    $('weekChart').innerHTML = weeks.map(function (w) {
      var d = new Date(w.t);
      return '<div><span>' + (w.km ? w.km.toFixed(0) : '') + '</span><i style="height:' + Math.round(w.km / mx * 90) + 'px"></i>' + (d.getDate() + '/' + (d.getMonth() + 1)) + '</div>';
    }).join('');

    var by = {}; acts.forEach(function (a) { var b = by[a.type] || (by[a.type] = { n: 0, d: 0, m: 0 }); b.n++; b.d += a.distance; b.m += a.moving; });
    $('byType').innerHTML = Object.keys(A).map(function (k) {
      var b = by[k] || { n: 0, d: 0, m: 0 };
      return '<div class="line"><span>' + A[k].icon + ' ' + A[k].label + ' (' + b.n + ')</span><b>' + TB.fmtDist(b.d, S().unit) + '</b></div>';
    }).join('');

    $('bests').innerHTML = Object.keys(A).map(function (k) {
      var best = acts.filter(function (a) { return a.type === k; }).sort(function (a, b) { return b.distance - a.distance; })[0];
      return '<div class="line"><span>Longest ' + A[k].label.toLowerCase() + '</span><b>' + (best ? TB.fmtDist(best.distance, S().unit) : '-') + '</b></div>';
    }).join('');
  }

  /* ---------- awards ---------- */
  function renderAwards() {
    var got = TB.earnedAwards(data.activities, S().goal); data.awards = got;
    $('awardCount').textContent = Object.keys(got).length + ' of ' + TB.AWARDS.length + ' earned';
    $('awardGrid').innerHTML = TB.AWARDS.map(function (a) {
      return '<div class="award ' + (got[a.id] ? '' : 'locked') + '"><div class="ai">' + a.icon + '</div><b>' + esc(a.title) + '</b><small>' + esc(a.desc) + '</small></div>';
    }).join('');
  }

  /* ---------- settings ---------- */
  function loadSettings() {
    var s = S();
    $('setUnit').value = s.unit; $('setGoal').value = s.goal; $('setName').value = s.name;
    $('setKmL').value = s.kmL; $('setPrice').value = s.price; $('setCur').value = s.cur;
    $('setKeepAwake').checked = !!s.keepAwake; $('setVoice').checked = !!s.voice;
  }
  function bindSetting(id, key, num, chk) {
    $(id).onchange = function () {
      var v = chk ? this.checked : num ? parseFloat(this.value) || 0 : this.value;
      S()[key] = v; save(); applyTypeUI();
    };
  }
  bindSetting('setUnit', 'unit'); bindSetting('setGoal', 'goal', true); bindSetting('setName', 'name');
  bindSetting('setKmL', 'kmL', true); bindSetting('setPrice', 'price', true); bindSetting('setCur', 'cur');
  bindSetting('setKeepAwake', 'keepAwake', false, true); bindSetting('setVoice', 'voice', false, true);
  $('btnExportAll').onclick = function () { exportFile('stravast-backup.json', JSON.stringify(data), 'application/json'); };
  $('btnWipe').onclick = function () {
    if (!confirm('Delete ALL activities and awards? This cannot be undone.')) return;
    data.activities = []; data.awards = {}; save(); toast('All activities deleted');
  };

  /* ---------- boot ---------- */
  renderTypeBar(); applyTypeUI(); setButtons(); renderLive();
  startWatch();
})();
