/*
 * Race: regras do jogo (pista, faixas, transito, batidas).
 * Sem desenho e sem DOM: roda no navegador (window.RaceLogic) e no Node (testes).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RaceLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SEG_LEN = 200;
  const DRAW_DIST = 200;
  const BASE_MAX_SPEED = 16000;

  // World units: the road is 2 * ROAD_W wide (3 lanes of 3.5 m), so 381 units = 1 m.
  const C = Object.freeze({
    SEG_LEN,
    DRAW_DIST,
    ROAD_W: 2000,
    LANES: 3,
    LANE_X: Object.freeze([-2 / 3, 0, 2 / 3]), // lane centres, in half-road units
    CAR_W: 0.46, // drawn car width, in half-road units
    HIT_W: 0.42, // crash when centres are closer than this (a bit forgiving)
    CAR_LEN: 900, // crash window along the road
    PLAYER_DIST: 1000, // camera -> player car
    UNITS_PER_METER: 381,
    BASE_MAX_SPEED,
    MAX_SPEED_GAIN: 0.45, // top speed grows up to +45% with difficulty
    ACCEL: BASE_MAX_SPEED / 4, // 0 -> top in ~4 s
    BRAKE: BASE_MAX_SPEED / 1.3, // top -> 0 in ~1.3 s
    OFFROAD_LIMIT: BASE_MAX_SPEED * 0.3,
    OFFROAD_DECEL: BASE_MAX_SPEED / 1.5,
    STEER_RATE: 2.4, // half-road units per second at full lock and top speed
    STEER_SPEED_CAP: 1.2,
    CENTRIFUGAL: 0.12, // hard curves at top speed: moving inward is slow, braking helps
    PLAYER_X_LIMIT: 1.3, // grass shoulder; scenery starts further out
    TRAFFIC_SPEED: BASE_MAX_SPEED * 0.38, // one speed for all: rows never merge into a wall
    CAR_MODELS: 8,
    LIVES: 3,
    INVULN_TIME: 2,
    CRASH_SPEED: BASE_MAX_SPEED * 0.15, // slower than traffic, so the hit car pulls away
    START_CLEAR: 14000,
    ROW_TIME_START: 1.5, // seconds between rows at closing speed
    ROW_TIME_END: 0.65,
    TWO_CAR_START: 0.2,
    TWO_CAR_END: 0.6,
    ROW_JITTER: 250,
    DIFFICULTY_METERS: 9000,
    HARD_CURVES_AT: 0.25,
    CURVES: Object.freeze([2, 3.5, 5]),
    TILT_DEAD_DEG: 2,
    TILT_FULL_DEG: 22,
  });

  const SCENERY = Object.freeze(['pine', 'tree', 'bush', 'pine', 'tree', 'lamp', 'rock']);

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeIn = (a, b, p) => a + (b - a) * p * p;
  const easeInOut = (a, b, p) => a + (b - a) * (0.5 - Math.cos(p * Math.PI) / 2);

  /** mulberry32: small seeded RNG, so a seed always gives the same road and traffic. */
  function createRng(seed) {
    let a = seed >>> 0;
    return function rng() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));

  /** Endless road: generated ahead on demand, dropped behind the camera. */
  function createTrack(rng) {
    let segs = [];
    let first = 0;

    function scenery() {
      const list = [];
      for (const side of [-1, 1]) {
        if (rng() < 0.32) {
          list.push({ kind: SCENERY[Math.floor(rng() * SCENERY.length)], x: side * (1.7 + rng() * 1.8) });
        }
      }
      return list;
    }

    function push(curve, sprites) {
      segs.push({ index: first + segs.length, curve, sprites });
    }

    function addStraight(n) {
      for (let i = 0; i < n; i++) push(0, scenery());
    }

    function addCurve(enter, hold, leave, curve) {
      const outside = curve > 0 ? -1 : 1; // warning signs go on the outer edge
      const kind = curve > 0 ? 'chevronR' : 'chevronL';
      const total = enter + hold + leave;
      for (let i = 0; i < total; i++) {
        let c;
        if (i < enter) c = easeIn(0, curve, i / enter);
        else if (i < enter + hold) c = curve;
        else c = easeInOut(curve, 0, (i - enter - hold) / leave);
        const sprites = scenery();
        if (i < enter + hold / 2 && i % 6 === 0) sprites.push({ kind, x: outside * 1.55 });
        push(c, sprites);
      }
    }

    function addSection(d) {
      if (rng() < 0.3) {
        addStraight(randInt(rng, 15, 50));
        return;
      }
      const maxLevel = d < C.HARD_CURVES_AT ? 1 : 2;
      const strength = C.CURVES[randInt(rng, 0, maxLevel)];
      const dir = rng() < 0.5 ? -1 : 1;
      addCurve(randInt(rng, 15, 30), randInt(rng, 20, 70), randInt(rng, 15, 30), strength * dir);
    }

    addStraight(40);

    return {
      get(index) {
        const seg = segs[index - first];
        if (!seg) {
          throw new RangeError(`segment ${index} not generated (have ${first}..${first + segs.length - 1})`);
        }
        return seg;
      },
      ensure(lastIndex, d) {
        while (first + segs.length <= lastIndex) addSection(d);
      },
      trim(beforeIndex) {
        const drop = beforeIndex - first;
        if (drop >= 64) {
          segs = segs.slice(drop);
          first = beforeIndex;
        }
      },
      get first() {
        return first;
      },
      get size() {
        return segs.length;
      },
    };
  }

  function difficulty(distanceMeters) {
    return clamp(distanceMeters / C.DIFFICULTY_METERS, 0, 1);
  }

  const segmentIndex = (z) => Math.floor(z / C.SEG_LEN);
  const playerZ = (s) => s.position + C.PLAYER_DIST;
  const speedKmh = (speed) => (speed / C.UNITS_PER_METER) * 3.6;

  function nearestLane(x) {
    let best = 0;
    for (let l = 1; l < C.LANES; l++) if (Math.abs(C.LANE_X[l] - x) < Math.abs(C.LANE_X[best] - x)) best = l;
    return best;
  }

  function freeLanes(lanes) {
    return [0, 1, 2].filter((l) => !lanes.includes(l));
  }

  /**
   * Lanes taken by one row of traffic. Never all three; a two-car row only when its
   * free lane is at most one lane away from EVERY free lane of the previous row
   * (the player may have passed the previous row through any of them).
   */
  function pickRowLanes(rng, prevFree, twoCarChance) {
    if (rng() < twoCarChance) {
      const free = randInt(rng, 0, 2);
      if (!prevFree || prevFree.every((l) => Math.abs(l - free) <= 1)) {
        return [0, 1, 2].filter((l) => l !== free);
      }
    }
    return [randInt(rng, 0, 2)];
  }

  function collides(px, pz, car) {
    return Math.abs(car.z - pz) < C.CAR_LEN && Math.abs(car.x - px) < C.HIT_W;
  }

  function createGame(options) {
    const seed = ((options && options.seed) || 1) >>> 0;
    const s = {
      seed,
      rng: createRng(seed),
      track: createTrack(createRng(seed ^ 0x9e3779b9)),
      position: 0,
      playerX: 0,
      speed: 0,
      maxSpeed: C.BASE_MAX_SPEED,
      lives: C.LIVES,
      invuln: 0,
      cars: [],
      lastRow: null,
      distance: 0,
      overtakes: 0,
      over: false,
      time: 0,
    };
    ensureTrack(s);
    return s;
  }

  function ensureTrack(s) {
    const base = segmentIndex(s.position);
    s.track.ensure(base + C.DRAW_DIST + 2, difficulty(s.distance));
    s.track.trim(base - 4);
  }

  function updateSpeed(s, brake, dt) {
    s.speed += (brake ? -C.BRAKE : C.ACCEL) * dt;
    if (Math.abs(s.playerX) > 1 && s.speed > C.OFFROAD_LIMIT) {
      s.speed = Math.max(C.OFFROAD_LIMIT, s.speed - C.OFFROAD_DECEL * dt);
    }
    s.speed = clamp(s.speed, 0, s.maxSpeed);
  }

  function updateLateral(s, steer, dt) {
    const pct = s.speed / C.BASE_MAX_SPEED;
    const reach = dt * C.STEER_RATE * Math.min(pct, C.STEER_SPEED_CAP);
    const curve = s.track.get(segmentIndex(playerZ(s))).curve;
    s.playerX += steer * reach - reach * pct * curve * C.CENTRIFUGAL;
    s.playerX = clamp(s.playerX, -C.PLAYER_X_LIMIT, C.PLAYER_X_LIMIT);
  }

  function rowGap(s, d) {
    return lerp(C.ROW_TIME_START, C.ROW_TIME_END, d) * (s.maxSpeed - C.TRAFFIC_SPEED);
  }

  function spawnTraffic(s, d) {
    const horizon = playerZ(s) + C.DRAW_DIST * C.SEG_LEN;
    for (;;) {
      const z = s.lastRow ? s.lastRow.z + rowGap(s, d) : playerZ(s) + C.START_CLEAR;
      if (z > horizon) return;
      const lanes = pickRowLanes(s.rng, s.lastRow && s.lastRow.free, lerp(C.TWO_CAR_START, C.TWO_CAR_END, d));
      for (const lane of lanes) {
        s.cars.push({
          lane,
          x: C.LANE_X[lane],
          z: z + (s.rng() * 2 - 1) * C.ROW_JITTER,
          speed: C.TRAFFIC_SPEED,
          model: Math.floor(s.rng() * C.CAR_MODELS),
        });
      }
      s.lastRow = { z, free: freeLanes(lanes) };
    }
  }

  function moveTraffic(s, dt) {
    for (const car of s.cars) car.z += car.speed * dt;
    if (s.lastRow) s.lastRow.z += C.TRAFFIC_SPEED * dt;
  }

  function checkCollisions(s, events, dt) {
    if (s.invuln > 0) {
      s.invuln = Math.max(0, s.invuln - dt);
      return;
    }
    const pz = playerZ(s);
    const hit = s.cars.find((car) => collides(s.playerX, pz, car));
    if (!hit) return;
    s.lives -= 1;
    s.invuln = C.INVULN_TIME;
    s.speed = Math.min(s.speed, C.CRASH_SPEED);
    events.push({ type: 'crash', lives: s.lives, side: Math.sign(hit.x - s.playerX) });
    if (s.lives <= 0) {
      s.over = true;
      events.push({ type: 'gameover', distance: s.distance, overtakes: s.overtakes });
    }
  }

  function removePassed(s, events) {
    const pz = playerZ(s);
    const kept = [];
    for (const car of s.cars) {
      if (car.z < pz - C.CAR_LEN) {
        s.overtakes += 1;
        events.push({ type: 'overtake' });
      } else {
        kept.push(car);
      }
    }
    s.cars = kept;
  }

  /**
   * Advance the game by dt seconds.
   * input: { steer: -1..1 (negative = left), brake: boolean }
   * Returns events: crash, gameover, overtake.
   */
  function step(s, input, dt) {
    const events = [];
    if (s.over || !(dt > 0)) return events;
    const steer = clamp(Number(input && input.steer) || 0, -1, 1);
    const brake = Boolean(input && input.brake);
    const d = difficulty(s.distance);
    s.time += dt;
    s.maxSpeed = C.BASE_MAX_SPEED * (1 + C.MAX_SPEED_GAIN * d);
    updateSpeed(s, brake, dt);
    updateLateral(s, steer, dt);
    s.position += s.speed * dt;
    s.distance = s.position / C.UNITS_PER_METER;
    ensureTrack(s);
    moveTraffic(s, dt);
    spawnTraffic(s, d);
    checkCollisions(s, events, dt);
    removePassed(s, events);
    return events;
  }

  /** Simple driver: used behind the menu and as the fairness oracle in the tests. */
  function autopilot(s) {
    const pz = playerZ(s);
    const pct = s.speed / C.BASE_MAX_SPEED;
    const look = C.DRAW_DIST * C.SEG_LEN * 0.6;
    const clearance = [Infinity, Infinity, Infinity];
    for (const car of s.cars) {
      const dz = car.z - pz;
      if (dz > -C.CAR_LEN && dz < look) clearance[car.lane] = Math.min(clearance[car.lane], dz);
    }
    const closing = Math.max(0, s.speed - C.TRAFFIC_SPEED);
    const laneTime = (C.LANE_X[1] - C.LANE_X[0]) / (C.STEER_RATE * clamp(pct, 0.3, C.STEER_SPEED_CAP));
    const current = nearestLane(s.playerX);
    let best = current;
    let bestScore = -Infinity;
    for (let lane = 0; lane < C.LANES; lane++) {
      const moves = Math.abs(lane - current);
      const crossSafe = closing * laneTime * moves + C.CAR_LEN * 1.5;
      let blocked = false;
      for (let l = Math.min(lane, current) + 1; l < Math.max(lane, current); l++) {
        if (clearance[l] < crossSafe) blocked = true;
      }
      if (blocked) continue;
      const score = Math.min(clearance[lane], look) - moves * 1500;
      if (score > bestScore) {
        bestScore = score;
        best = lane;
      }
    }
    const target = C.LANE_X[best];
    const hold = pct * s.track.get(segmentIndex(pz)).curve * C.CENTRIFUGAL;
    const steer = clamp(hold + (target - s.playerX) * 5, -1, 1);
    // Brake while a close car still overlaps our line: slower closing = time to get out.
    const reachZ = closing * 0.7 + C.CAR_LEN * 1.6;
    const danger = s.cars.some((car) => {
      const dz = car.z - pz;
      return dz > -C.CAR_LEN && dz < reachZ && Math.abs(car.x - s.playerX) < C.HIT_W + 0.06;
    });
    return { steer, brake: Math.abs(hold) > 0.9 || danger };
  }

  /** Left/right tilt in degrees for the current screen orientation (0, 90, 180, 270). */
  function tiltDegrees(orientationAngle, beta, gamma) {
    const a = (((Math.round(orientationAngle) || 0) % 360) + 360) % 360;
    if (a === 90) return beta;
    if (a === 270) return -beta;
    if (a === 180) return -gamma;
    return gamma;
  }

  /** Tilt (degrees) relative to the calibrated centre -> steering -1..1. */
  function steerFromTilt(deg, neutralDeg) {
    const rel = ((((deg - neutralDeg + 180) % 360) + 360) % 360) - 180;
    const mag = Math.abs(rel);
    if (mag <= C.TILT_DEAD_DEG) return 0;
    return Math.sign(rel) * Math.min(1, (mag - C.TILT_DEAD_DEG) / (C.TILT_FULL_DEG - C.TILT_DEAD_DEG));
  }

  return {
    C,
    createRng,
    createTrack,
    createGame,
    step,
    autopilot,
    difficulty,
    pickRowLanes,
    freeLanes,
    collides,
    nearestLane,
    tiltDegrees,
    steerFromTilt,
    segmentIndex,
    playerZ,
    speedKmh,
  };
});
