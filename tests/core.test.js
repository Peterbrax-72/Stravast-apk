const assert = require('assert');
const TB = require('../ui/core.js');

// 1 degree of latitude is ~111.19 km
const d = TB.haversine({ lat: 0, lon: 0 }, { lat: 1, lon: 0 });
assert(Math.abs(d - 111195) < 200, 'haversine ' + d);

// Simulated walk: 3 km north at 1.4 m/s, a fix every 2 s
function track(speed, meters, stepS, extra) {
  const pts = []; const t0 = Date.UTC(2026, 11, 1, 7, 0, 0);
  const degPerM = 1 / 111195;
  for (let i = 0; i * speed * stepS <= meters; i++) {
    pts.push(Object.assign({ lat: i * speed * stepS * degPerM, lon: 36.0, t: t0 + i * stepS * 1000, acc: 5, alt: 100 + i * 0.05 }, extra && extra(i)));
  }
  return pts;
}
let w = track(1.4, 3000, 2);
let st = TB.computeStats(w, 'walk');
assert(Math.abs(st.distance - 3000) < 40, 'walk distance ' + st.distance);
assert.strictEqual(st.splits.length, 2, 'two full km splits');
assert(Math.abs(st.splits[0].sec - 1000 / 1.4) < 5, 'split time');
assert(st.gain > 0, 'elevation gain');

// Cycling 20 km at 7 m/s, driving 50 km at 20 m/s
st = TB.computeStats(track(7, 20000, 3), 'cycle');
assert(Math.abs(st.distance - 20000) < 250, 'cycle distance ' + st.distance);
assert(Math.abs(st.avgSpeed - 7) < 0.2);
st = TB.computeStats(track(20, 50000, 3), 'drive');
assert(Math.abs(st.distance - 50000) < 600, 'drive distance ' + st.distance);

// Pause gap must not add distance
let p = track(1.4, 500, 2); const last = p[p.length - 1];
let q = track(1.4, 500, 2).map((x, i) => Object.assign({}, x, { lat: x.lat + 0.05, t: x.t + 3600000, brk: i === 0 }));
st = TB.computeStats(p.concat(q), 'walk');
assert(st.distance < 1100, 'pause gap ignored ' + st.distance);

// Fix filtering
const a = { lat: 0, lon: 0, t: 0, acc: 5 };
assert(!TB.acceptFix(a, { lat: 0.01, lon: 0, t: 2000, acc: 5 }, 'walk').ok, 'GPS jump rejected');
assert(!TB.acceptFix(a, { lat: 0.0001, lon: 0, t: 2000, acc: 80 }, 'walk').ok, 'bad accuracy rejected');
assert(TB.acceptFix(a, { lat: 0.00005, lon: 0, t: 4000, acc: 5 }, 'walk').ok, 'normal step accepted');
assert(!TB.acceptFix(a, { lat: 0.0000001, lon: 0, t: 2000, acc: 5 }, 'walk').ok, 'jitter rejected');
assert(TB.acceptFix(a, { lat: 0.0045, lon: 0, t: 21000, acc: 10 }, 'drive').ok, 'drive speed ok (500 m in 21 s)');

// Formatting
assert.strictEqual(TB.fmtDuration(3725), '1:02:05');
assert.strictEqual(TB.fmtPace(1000 / 330, 'km'), '5:30');
assert.strictEqual(TB.fmtDist(5000, 'km'), '5.00 km');
assert.strictEqual(TB.fmtSpeed(10, 'km'), '36.0');

// GPX round trip
const act = { name: 'Test <run>', type: 'run', start: w[0].t, points: w.slice(0, 20) };
const back = TB.parseGPX(TB.toGPX(act));
assert.strictEqual(back.length, 20);
assert(Math.abs(back[5].lat - act.points[5].lat) < 1e-5);

// Awards and streaks
const day = 86400000, base = Date.UTC(2026, 11, 1, 12);
const acts = [0, 1, 2].map(i => ({ id: 'a' + i, type: 'walk', start: base + i * day, distance: 5200, gain: 0 }))
  .concat([{ id: 'r', type: 'run', start: base, distance: 10500, gain: 300 }, { id: 'd', type: 'drive', start: base, distance: 120000, gain: 0 }]);
const got = TB.earnedAwards(acts, 20);
assert(got.first && got.five, 'first/five');
assert(got.total10 && got.walk5 && got.run5 && got.run10 && got.drive100 && got.streak3 && got.allround && got.goal, JSON.stringify(got));
assert(!got.half && !got.streak7 && !got.drive500);
assert.strictEqual(TB.longestStreak(acts), 3);
// driving does not count toward the human distance clubs
const onlyDrive = TB.earnedAwards([{ id: 'x', type: 'drive', start: base, distance: 900000, gain: 0 }], 0);
assert(!onlyDrive.total10 && onlyDrive.drive500);

// Records
const hist = [{ id: 'h', type: 'walk', distance: 4000, avgSpeed: 1.2, gain: 10 }];
assert(TB.recordsFor({ id: 'n', type: 'walk', distance: 5000, avgSpeed: 1.5, gain: 50 }, hist).length === 3);

// Fuel
assert.strictEqual(TB.fuelCost(120000, 12, 180).toFixed(0), '1800');

console.log('All core tests passed');
