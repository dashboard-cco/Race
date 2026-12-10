// Testes das regras do Race. Rodar: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/logic.js');

const { C } = L;
const STEP = 1 / 60;

function drive(s, seconds, inputFn) {
  const events = [];
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps && !s.over; i++) events.push(...L.step(s, inputFn(s), STEP));
  return events;
}

const count = (events, type) => events.filter((e) => e.type === type).length;
const noInput = () => ({ steer: 0, brake: false });

// Keeps the middle lane (cancels the curve) but never dodges anything.
function laneKeeper(s) {
  const pct = s.speed / C.BASE_MAX_SPEED;
  const hold = pct * s.track.get(L.segmentIndex(L.playerZ(s))).curve * C.CENTRIFUGAL;
  return { steer: Math.max(-1, Math.min(1, hold - s.playerX * 5)), brake: false };
}

test('rng: same seed gives the same sequence', () => {
  const a = L.createRng(42);
  const b = L.createRng(42);
  const c = L.createRng(43);
  const seqA = Array.from({ length: 5 }, a);
  assert.deepEqual(seqA, Array.from({ length: 5 }, b));
  assert.notDeepEqual(seqA, Array.from({ length: 5 }, c));
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
});

test('track: contiguous segments, bounded curves, both directions and straights', () => {
  const track = L.createTrack(L.createRng(7));
  track.ensure(20000, 1);
  let left = 0;
  let right = 0;
  let straight = 0;
  for (let i = 0; i <= 20000; i++) {
    const seg = track.get(i);
    assert.equal(seg.index, i);
    assert.ok(Math.abs(seg.curve) <= 5, `curve ${seg.curve} at ${i}`);
    if (seg.curve > 1) right++;
    else if (seg.curve < -1) left++;
    else if (seg.curve === 0) straight++;
  }
  assert.ok(left > 1000 && right > 1000 && straight > 1000, `left ${left} right ${right} straight ${straight}`);
  for (let i = 0; i < 40; i++) assert.equal(track.get(i).curve, 0, 'starts on a straight');
});

test('track: no hard curves at the start, they appear with difficulty', () => {
  const easy = L.createTrack(L.createRng(3));
  easy.ensure(5000, 0);
  const maxEasy = Math.max(...Array.from({ length: 5001 }, (_, i) => Math.abs(easy.get(i).curve)));
  assert.ok(maxEasy <= 3.5, `easy max ${maxEasy}`);
  const hard = L.createTrack(L.createRng(3));
  hard.ensure(5000, 1);
  const maxHard = Math.max(...Array.from({ length: 5001 }, (_, i) => Math.abs(hard.get(i).curve)));
  assert.equal(maxHard, 5);
});

test('track: memory stays bounded on a long drive (endless road)', () => {
  const s = L.createGame({ seed: 11 });
  drive(s, 120, L.autopilot);
  assert.ok(s.distance > 3000, `distance ${s.distance}`);
  assert.ok(s.track.size < 450, `track size ${s.track.size}`);
  assert.ok(s.cars.length < 40, `cars ${s.cars.length}`);
});

test('speed: accelerates by itself up to the top speed', () => {
  const s = L.createGame({ seed: 1 });
  assert.equal(s.speed, 0);
  drive(s, 1, laneKeeper);
  assert.ok(s.speed > 0 && s.speed < C.BASE_MAX_SPEED);
  drive(s, 5, laneKeeper);
  assert.ok(Math.abs(s.speed - s.maxSpeed) < 1, `speed ${s.speed} max ${s.maxSpeed}`);
  assert.ok(s.position > 0);
});

test('brake: holding it slows the car down to zero, never below', () => {
  const s = L.createGame({ seed: 1 });
  drive(s, 5, noInput);
  const fast = s.speed;
  drive(s, 0.5, () => ({ steer: 0, brake: true }));
  assert.ok(s.speed < fast * 0.8, `${s.speed} vs ${fast}`);
  drive(s, 3, () => ({ steer: 0, brake: true }));
  assert.equal(s.speed, 0);
});

test('offroad: grass limits the speed', () => {
  const s = L.createGame({ seed: 1 });
  s.playerX = C.PLAYER_X_LIMIT;
  drive(s, 2, () => ({ steer: 1, brake: false }));
  assert.ok(Math.abs(s.playerX) > 1);
  assert.ok(s.speed > 0 && s.speed <= C.OFFROAD_LIMIT + 1e-6, `speed ${s.speed}`);
});

test('steering: tilting right moves right, never past the shoulder', () => {
  const s = L.createGame({ seed: 1 });
  drive(s, 3, noInput);
  const x0 = s.playerX;
  drive(s, 0.2, () => ({ steer: 1, brake: false }));
  assert.ok(s.playerX > x0);
  drive(s, 3, () => ({ steer: -1, brake: false }));
  assert.ok(s.playerX >= -C.PLAYER_X_LIMIT);
});

test('curves: a right-hand curve pushes the car to the left', () => {
  const s = L.createGame({ seed: 5 });
  s.track.ensure(4000, 1);
  let idx = -1;
  for (let i = 100; i < 4000; i++) {
    if (s.track.get(i).curve > 1) {
      idx = i;
      break;
    }
  }
  assert.ok(idx > 0, 'found a right curve');
  s.position = idx * C.SEG_LEN - C.PLAYER_DIST + 1;
  s.speed = C.BASE_MAX_SPEED;
  s.cars = [];
  s.lastRow = { z: 1e12, free: [0, 1, 2] }; // no traffic for this test
  L.step(s, { steer: 0, brake: false }, STEP);
  assert.ok(s.playerX < 0, `playerX ${s.playerX}`);
});

test('traffic rows: never three cars, never a two-lane jump between rows', () => {
  for (const chance of [0.2, 0.6, 1]) {
    const rng = L.createRng(99);
    let prev = null;
    for (let i = 0; i < 20000; i++) {
      const lanes = L.pickRowLanes(rng, prev, chance);
      assert.ok(lanes.length >= 1 && lanes.length <= 2);
      const free = L.freeLanes(lanes);
      // From ANY lane the player used in the previous row, a free lane is at most one lane away.
      if (prev) assert.ok(prev.every((a) => free.some((b) => Math.abs(a - b) <= 1)), `prev ${prev} free ${free}`);
      prev = free;
    }
  }
});

test('traffic on the road: no wall of three cars anywhere', () => {
  const s = L.createGame({ seed: 21 });
  const steps = Math.round(240 / STEP);
  for (let i = 0; i < steps && !s.over; i++) {
    L.step(s, L.autopilot(s), STEP);
    if (i % 30 !== 0) continue;
    for (const a of s.cars) {
      const near = s.cars.filter((b) => Math.abs(b.z - a.z) < C.CAR_LEN * 2);
      assert.ok(new Set(near.map((b) => b.lane)).size < 3, `wall at z=${a.z}`);
    }
  }
});

test('collides: same lane hits, the next lane is safe', () => {
  const car = { x: C.LANE_X[1], z: 5000, lane: 1 };
  assert.equal(L.collides(C.LANE_X[1], 5000, car), true);
  assert.equal(L.collides(C.LANE_X[1] + 0.3, 5000 - 800, car), true);
  assert.equal(L.collides(C.LANE_X[0], 5000, car), false);
  assert.equal(L.collides(C.LANE_X[2], 5000, car), false);
  assert.equal(L.collides(C.LANE_X[1], 5000 + C.CAR_LEN + 1, car), false);
});

test('crash: costs one life, then a short grace period', () => {
  const s = L.createGame({ seed: 1 });
  drive(s, 3, laneKeeper);
  const pz = L.playerZ(s);
  s.cars = [{ lane: 1, x: s.playerX, z: pz + 100, speed: C.TRAFFIC_SPEED, model: 0 }];
  const events = L.step(s, noInput(), STEP);
  assert.equal(count(events, 'crash'), 1);
  assert.equal(s.lives, C.LIVES - 1);
  assert.ok(s.invuln > 0);
  assert.ok(s.speed <= C.CRASH_SPEED);
  const again = L.step(s, noInput(), STEP);
  assert.equal(count(again, 'crash'), 0, 'no double hit on the same car');
});

test('game over after the third crash; the game then stops', () => {
  const s = L.createGame({ seed: 1 });
  const all = [];
  for (let i = 0; i < 3; i++) {
    s.invuln = 0;
    s.cars = [{ lane: 1, x: s.playerX, z: L.playerZ(s) + 50, speed: C.TRAFFIC_SPEED, model: 0 }];
    all.push(...L.step(s, noInput(), STEP));
  }
  assert.equal(count(all, 'crash'), 3);
  assert.equal(count(all, 'gameover'), 1);
  assert.equal(s.over, true);
  assert.equal(s.lives, 0);
  const pos = s.position;
  assert.deepEqual(L.step(s, noInput(), STEP), []);
  assert.equal(s.position, pos);
});

test('a driver who never dodges ends the game by crashing 3 times', () => {
  const s = L.createGame({ seed: 8 });
  const events = drive(s, 600, laneKeeper);
  assert.equal(s.over, true);
  assert.equal(count(events, 'crash'), 3);
});

test('fair game: a careful driver survives 6 minutes (always a way through)', () => {
  for (const seed of [2, 3, 4]) {
    const s = L.createGame({ seed });
    const events = drive(s, 360, L.autopilot);
    assert.equal(s.over, false, `seed ${seed} ended at ${Math.round(s.distance)} m`);
    assert.ok(count(events, 'crash') <= 1, `seed ${seed}: ${count(events, 'crash')} crashes`);
    assert.ok(s.distance > 9000, `seed ${seed} distance ${Math.round(s.distance)}`);
    assert.ok(count(events, 'overtake') > 100, `seed ${seed} overtakes ${count(events, 'overtake')}`);
  }
});

test('difficulty: grows with distance, caps at 1, raises top speed', () => {
  assert.equal(L.difficulty(0), 0);
  assert.ok(L.difficulty(C.DIFFICULTY_METERS / 2) > 0.4);
  assert.equal(L.difficulty(C.DIFFICULTY_METERS * 5), 1);
  const s = L.createGame({ seed: 2 });
  drive(s, 300, L.autopilot);
  assert.ok(s.maxSpeed > C.BASE_MAX_SPEED * 1.4);
});

test('tilt: portrait uses gamma, landscape uses beta with the right sign', () => {
  assert.equal(L.tiltDegrees(0, 40, 15), 15);
  assert.equal(L.tiltDegrees(180, 40, 15), -15);
  assert.equal(L.tiltDegrees(90, 12, 50), 12);
  assert.equal(L.tiltDegrees(270, 12, 50), -12);
  assert.equal(L.tiltDegrees(-90, 12, 50), -12);
});

test('tilt -> steering: dead zone, proportional, full lock, wrap-around', () => {
  assert.equal(L.steerFromTilt(1, 0), 0);
  assert.equal(L.steerFromTilt(-2, 0), 0);
  assert.ok(Math.abs(L.steerFromTilt(12, 0) - 0.5) < 1e-9);
  assert.equal(L.steerFromTilt(30, 0), 1);
  assert.equal(L.steerFromTilt(-30, 0), -1);
  assert.equal(L.steerFromTilt(25, 20), L.steerFromTilt(5, 0), 'relative to the calibrated centre');
  assert.equal(L.steerFromTilt(-175, 175), L.steerFromTilt(10, 0), 'wraps around 180');
});

test('speedKmh: top speed reads like a fast car', () => {
  const kmh = L.speedKmh(C.BASE_MAX_SPEED);
  assert.ok(kmh > 120 && kmh < 200, `${kmh}`);
});
