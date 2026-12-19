/* Trailblaze core logic - pure functions, no DOM. Works in browser (window.TB) and Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TB = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ACTIVITIES = {
    walk:  { label: 'Walk',  icon: '🚶', maxSpeed: 3.8,  minMove: 0.4, pace: true,  color: '#4ade80' },
    run:   { label: 'Run',   icon: '🏃', maxSpeed: 9,    minMove: 0.8, pace: true,  color: '#fb923c' },
    hike:  { label: 'Hike',  icon: '🥾', maxSpeed: 3.8,  minMove: 0.3, pace: true,  color: '#a3e635' },
    cycle: { label: 'Ride',  icon: '🚴', maxSpeed: 22,   minMove: 1.0, pace: false, color: '#38bdf8' },
    drive: { label: 'Drive', icon: '🚗', maxSpeed: 70,   minMove: 2.0, pace: false, color: '#c084fc' }
  };

  var R = 6371008.8;
  function rad(d) { return d * Math.PI / 180; }

  function haversine(a, b) {
    var dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  /* Decide whether a new GPS fix is accepted. Returns {ok, reason}. */
  function acceptFix(prev, fix, type) {
    var cfg = ACTIVITIES[type] || ACTIVITIES.walk;
    if (!isFinite(fix.lat) || !isFinite(fix.lon)) return { ok: false, reason: 'invalid' };
    var maxAcc = type === 'drive' ? 50 : type === 'cycle' ? 35 : 25;
    if (fix.acc != null && fix.acc > maxAcc) return { ok: false, reason: 'accuracy' };
    if (!prev) return { ok: true };
    var dt = (fix.t - prev.t) / 1000;
    if (dt <= 0) return { ok: false, reason: 'time' };
    var d = haversine(prev, fix);
    var minStep = Math.max(2, Math.min(fix.acc || 5, prev.acc || 5) * 0.5);
    if (d < minStep && dt < 20) return { ok: false, reason: 'jitter' };
    if (d / dt > cfg.maxSpeed * 1.6) return { ok: false, reason: 'jump' };
    return { ok: true };
  }

  /* Compute stats from accepted points [{lat,lon,t,alt,acc}] */
  function computeStats(points, type) {
    var cfg = ACTIVITIES[type] || ACTIVITIES.walk;
    var dist = 0, moving = 0, gain = 0, loss = 0, maxSpeed = 0;
    var elapsed = points.length > 1 ? (points[points.length - 1].t - points[0].t) / 1000 : 0;
    var lastAlt = null;
    var splits = [], nextSplit = 1000, splitStartT = points.length ? points[0].t : 0, splitStartD = 0;
    for (var i = 1; i < points.length; i++) {
      var a = points[i - 1], b = points[i];
      if (b.brk) continue; // first point after a pause: do not join across the gap
      var d = haversine(a, b), dt = (b.t - a.t) / 1000;
      if (dt <= 0) continue;
      var v = d / dt;
      if (v >= cfg.minMove) { moving += dt; }
      else { continue; }
      dist += d;
      if (v > maxSpeed && v <= cfg.maxSpeed * 1.3) maxSpeed = v;
      if (b.alt != null && isFinite(b.alt)) {
        if (lastAlt != null) {
          var dh = b.alt - lastAlt;
          if (Math.abs(dh) >= 3) { if (dh > 0) gain += dh; else loss -= dh; lastAlt = b.alt; }
        } else lastAlt = b.alt;
      }
      while (dist >= nextSplit) {
        var over = dist - nextSplit;
        var frac = d > 0 ? over / d : 0;
        var tAt = b.t - frac * (b.t - a.t);
        splits.push({ km: nextSplit / 1000, sec: (tAt - splitStartT) / 1000 });
        splitStartT = tAt; nextSplit += 1000;
      }
    }
    return {
      distance: dist, moving: moving, elapsed: elapsed, gain: gain, loss: loss,
      avgSpeed: moving > 0 ? dist / moving : 0, maxSpeed: maxSpeed, splits: splits
    };
  }

  function fmtDist(m, unit) {
    if (unit === 'mi') return (m / 1609.344).toFixed(2) + ' mi';
    return (m / 1000).toFixed(2) + ' km';
  }
  function fmtDuration(s) {
    s = Math.max(0, Math.round(s));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return h > 0 ? h + ':' + p(m) + ':' + p(x) : m + ':' + p(x);
  }
  function fmtPace(mps, unit) {
    if (!mps || mps < 0.05) return '--:--';
    var secPer = (unit === 'mi' ? 1609.344 : 1000) / mps;
    var m = Math.floor(secPer / 60), s = Math.round(secPer % 60);
    if (s === 60) { m++; s = 0; }
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function fmtSpeed(mps, unit) {
    var v = unit === 'mi' ? mps * 2.236936 : mps * 3.6;
    return v.toFixed(1);
  }

  /* ---- GPX ---- */
  function esc(s) { return String(s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); }
  function toGPX(act) {
    var out = ['<?xml version="1.0" encoding="UTF-8"?>',
      '<gpx version="1.1" creator="Trailblaze" xmlns="http://www.topografix.com/GPX/1/1">',
      '<metadata><name>' + esc(act.name) + '</name><time>' + new Date(act.start).toISOString() + '</time></metadata>',
      '<trk><name>' + esc(act.name) + '</name><type>' + esc(act.type) + '</type><trkseg>'];
    act.points.forEach(function (p, i) {
      if (p.brk && i > 0) out.push('</trkseg><trkseg>');
      out.push('<trkpt lat="' + p.lat.toFixed(6) + '" lon="' + p.lon.toFixed(6) + '">' +
        (p.alt != null ? '<ele>' + p.alt.toFixed(1) + '</ele>' : '') +
        '<time>' + new Date(p.t).toISOString() + '</time></trkpt>');
    });
    out.push('</trkseg></trk></gpx>');
    return out.join('\n');
  }
  function parseGPX(text) {
    var re = /<trkpt\s+lat="([-\d.]+)"\s+lon="([-\d.]+)"[^>]*>([\s\S]*?)<\/trkpt>/g, m, pts = [];
    while ((m = re.exec(text))) {
      var ele = /<ele>([-\d.]+)<\/ele>/.exec(m[3]);
      var tm = /<time>([^<]+)<\/time>/.exec(m[3]);
      if (!tm) continue;
      pts.push({ lat: parseFloat(m[1]), lon: parseFloat(m[2]), alt: ele ? parseFloat(ele[1]) : null, t: Date.parse(tm[1]), acc: 5 });
    }
    return pts;
  }

  /* ---- Awards ---- */
  var AWARDS = [
    { id: 'first', icon: '🎉', title: 'First Steps', desc: 'Finish your first activity', test: function (s) { return s.count >= 1; } },
    { id: 'five', icon: '🖐️', title: 'High Five', desc: 'Finish 5 activities', test: function (s) { return s.count >= 5; } },
    { id: 'twenty5', icon: '🔥', title: 'On Fire', desc: 'Finish 25 activities', test: function (s) { return s.count >= 25; } },
    { id: 'hundred', icon: '💯', title: 'Centurion', desc: 'Finish 100 activities', test: function (s) { return s.count >= 100; } },
    { id: 'total10', icon: '🥉', title: '10 km Club', desc: 'Cover 10 km in total (walk, run, hike, ride)', test: function (s) { return s.humanKm >= 10; } },
    { id: 'total50', icon: '🥈', title: '50 km Club', desc: 'Cover 50 km under your own power', test: function (s) { return s.humanKm >= 50; } },
    { id: 'total100', icon: '🥇', title: '100 km Club', desc: 'Cover 100 km under your own power', test: function (s) { return s.humanKm >= 100; } },
    { id: 'total500', icon: '🏆', title: '500 km Legend', desc: 'Cover 500 km under your own power', test: function (s) { return s.humanKm >= 500; } },
    { id: 'total1000', icon: '👑', title: '1000 km Royalty', desc: 'Cover 1,000 km under your own power', test: function (s) { return s.humanKm >= 1000; } },
    { id: 'walk5', icon: '🚶', title: 'Long Walker', desc: 'Walk 5 km in one go', test: function (s) { return s.best.walk >= 5000; } },
    { id: 'run5', icon: '🏃', title: '5K Runner', desc: 'Run 5 km in one go', test: function (s) { return s.best.run >= 5000; } },
    { id: 'run10', icon: '⚡', title: '10K Runner', desc: 'Run 10 km in one go', test: function (s) { return s.best.run >= 10000; } },
    { id: 'half', icon: '🏅', title: 'Half Marathon', desc: 'Run 21.1 km in one go', test: function (s) { return s.best.run >= 21097; } },
    { id: 'hike10', icon: '⛰️', title: 'Trail Master', desc: 'Hike 10 km in one go', test: function (s) { return s.best.hike >= 10000; } },
    { id: 'ride25', icon: '🚴', title: 'Century Starter', desc: 'Ride 25 km in one go', test: function (s) { return s.best.cycle >= 25000; } },
    { id: 'ride100', icon: '🚀', title: 'Century Rider', desc: 'Ride 100 km in one go', test: function (s) { return s.best.cycle >= 100000; } },
    { id: 'drive100', icon: '🛣️', title: 'Road Tripper', desc: 'Drive 100 km in one trip', test: function (s) { return s.best.drive >= 100000; } },
    { id: 'drive500', icon: '🌍', title: 'Long Haul', desc: 'Drive 500 km in one trip', test: function (s) { return s.best.drive >= 500000; } },
    { id: 'climb500', icon: '🧗', title: 'Climber', desc: 'Climb 500 m in total', test: function (s) { return s.gain >= 500; } },
    { id: 'climb1000', icon: '🏔️', title: 'Everest Rookie', desc: 'Climb 1,000 m in total', test: function (s) { return s.gain >= 1000; } },
    { id: 'streak3', icon: '📅', title: '3-Day Streak', desc: 'Be active 3 days in a row', test: function (s) { return s.streak >= 3; } },
    { id: 'streak7', icon: '🗓️', title: 'Week Warrior', desc: 'Be active 7 days in a row', test: function (s) { return s.streak >= 7; } },
    { id: 'streak30', icon: '🌟', title: 'Unstoppable', desc: 'Be active 30 days in a row', test: function (s) { return s.streak >= 30; } },
    { id: 'allround', icon: '🎯', title: 'All-Rounder', desc: 'Record 3 different activity types', test: function (s) { return s.types >= 3; } },
    { id: 'early', icon: '🌅', title: 'Early Bird', desc: 'Start an activity before 6 AM', test: function (s) { return s.early; } },
    { id: 'goal', icon: '✅', title: 'Goal Getter', desc: 'Hit your weekly distance goal', test: function (s) { return s.goalHit; } }
  ];

  function dayKey(ms) {
    var d = new Date(ms);
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }
  function weekStart(ms) {
    var d = new Date(ms); d.setHours(0, 0, 0, 0);
    var wd = (d.getDay() + 6) % 7; // Monday = 0
    d.setDate(d.getDate() - wd);
    return d.getTime();
  }
  function longestStreak(acts) {
    var days = {};
    acts.forEach(function (a) { days[dayKey(a.start)] = a.start; });
    var list = Object.keys(days).map(function (k) { var d = new Date(days[k]); d.setHours(12, 0, 0, 0); return d.getTime(); }).sort(function (a, b) { return a - b; });
    var best = 0, cur = 0, prev = null;
    list.forEach(function (t) {
      if (prev != null && Math.round((t - prev) / 86400000) === 1) cur++; else cur = 1;
      if (cur > best) best = cur; prev = t;
    });
    return best;
  }
  function summarize(acts, goalKm) {
    var s = { count: acts.length, humanKm: 0, gain: 0, best: { walk: 0, run: 0, hike: 0, cycle: 0, drive: 0 }, types: 0, early: false, goalHit: false, streak: 0 };
    var seen = {}, weekly = {};
    acts.forEach(function (a) {
      var human = a.type !== 'drive';
      if (human) { s.humanKm += a.distance / 1000; weekly[weekStart(a.start)] = (weekly[weekStart(a.start)] || 0) + a.distance / 1000; }
      s.gain += a.gain || 0;
      if (a.distance > (s.best[a.type] || 0)) s.best[a.type] = a.distance;
      seen[a.type] = 1;
      if (new Date(a.start).getHours() < 6) s.early = true;
    });
    s.types = Object.keys(seen).length;
    s.streak = longestStreak(acts);
    if (goalKm > 0) Object.keys(weekly).forEach(function (k) { if (weekly[k] >= goalKm) s.goalHit = true; });
    return s;
  }
  function earnedAwards(acts, goalKm) {
    var s = summarize(acts, goalKm), out = {};
    AWARDS.forEach(function (a) { if (a.test(s)) out[a.id] = true; });
    return out;
  }

  /* Personal records for an activity vs history: returns list of strings */
  function recordsFor(act, history) {
    var recs = [], same = history.filter(function (h) { return h.type === act.type && h.id !== act.id; });
    if (!same.length || act.distance < 200) return recs;
    var maxD = Math.max.apply(null, same.map(function (h) { return h.distance; }));
    if (act.distance > maxD) recs.push('Longest ' + ACTIVITIES[act.type].label.toLowerCase() + ' yet');
    var maxS = Math.max.apply(null, same.map(function (h) { return h.avgSpeed || 0; }));
    if (act.distance > 1000 && act.avgSpeed > maxS) recs.push('Fastest average speed');
    var maxG = Math.max.apply(null, same.map(function (h) { return h.gain || 0; }));
    if (act.gain > 20 && act.gain > maxG) recs.push('Biggest climb');
    return recs;
  }

  function autoName(type, ts) {
    var h = new Date(ts).getHours();
    var part = h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
    return part + ' ' + ACTIVITIES[type].label;
  }

  function fuelCost(distanceM, kmPerL, pricePerL) {
    if (!kmPerL || kmPerL <= 0) return 0;
    return (distanceM / 1000) / kmPerL * (pricePerL || 0);
  }

  return {
    ACTIVITIES: ACTIVITIES, AWARDS: AWARDS, haversine: haversine, acceptFix: acceptFix, computeStats: computeStats,
    fmtDist: fmtDist, fmtDuration: fmtDuration, fmtPace: fmtPace, fmtSpeed: fmtSpeed,
    toGPX: toGPX, parseGPX: parseGPX, summarize: summarize, earnedAwards: earnedAwards, recordsFor: recordsFor,
    autoName: autoName, fuelCost: fuelCost, weekStart: weekStart, dayKey: dayKey, longestStreak: longestStreak
  };
});
