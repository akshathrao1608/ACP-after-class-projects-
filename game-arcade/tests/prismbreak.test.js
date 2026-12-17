// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../games/prismbreak/logic.js');

const walls = () => [
  { x: -100, y: -100, w: 100, h: P.FH + 200 }, { x: P.FW, y: -100, w: 100, h: P.FH + 200 }, { x: -100, y: -100, w: P.FW + 200, h: 100 },
];

test('40 levels in 4 worlds, boss every tenth, every row 13 wide, portals paired', () => {
  assert.equal(P.LEVELS.length, 40);
  P.LEVELS.forEach((lv, i) => {
    assert.equal(!!lv.boss, (i + 1) % 10 === 0, `level ${i + 1}`);
    if (lv.boss) return;
    assert.ok(lv.rows.length <= P.ROWS, `level ${i + 1} too tall`);
    lv.rows.forEach((r, k) => assert.equal(r.length, P.COLS, `level ${i + 1} "${lv.name}" row ${k + 1}: "${r}"`));
    const bricks = P.parseLevel(lv.rows);
    assert.ok(bricks.some(P.breakable), `level ${i + 1} has nothing to break`);
    const portals = lv.rows.join('').split('P').length - 1;
    assert.equal(portals % 2, 0, `level ${i + 1} has an unpaired portal`);
    for (const b of bricks) if (b.kind === 'P') assert.ok(b.pair !== undefined);
  });
});

test('a ball fast enough to cross a brick in one frame still hits it (no tunnelling)', () => {
  const brick = { x: 200, y: 300, w: 40, h: 20 };
  for (let k = 0; k < 500; k++) {
    const ang = (-80 + (160 * k) / 499) * Math.PI / 180;    // aiming upward across a fan of angles
    const speed = 4000 + k * 20;                             // 4000-14000 px/s: 60-230 px per frame
    const ball = { x: 220 + Math.sin(ang) * -150, y: 460, vx: Math.sin(ang) * speed, vy: -Math.cos(ang) * speed, r: 7 };
    // only test paths that geometrically cross the brick
    const tx = ball.x + (ball.vx / -ball.vy) * (ball.y - 310);
    if (tx < 190 || tx > 250) continue;
    let hit = false;
    for (let f = 0; f < 30 && !hit; f++) {
      const hits = P.moveBall(ball, 1 / 60, [brick, ...walls()]);
      if (hits.some(h => h.solid === brick)) hit = true;
      assert.ok(!(ball.y < 300 && ball.x > 200 && ball.x < 240 && !hit), 'ball passed through');
    }
    assert.ok(hit, `missed at angle ${k}`);
  }
});

test('a fast ball between two bricks one gap apart never ends up inside either', () => {
  const bricks = [{ x: 100, y: 200, w: 40, h: 20 }, { x: 100, y: 240, w: 40, h: 20 }];
  for (let k = 0; k < 200; k++) {
    const ball = { x: 50, y: 230, vx: 3000 + k * 30, vy: (k % 2 ? 1 : -1) * 900, r: 7 };
    for (let f = 0; f < 60; f++) {
      P.moveBall(ball, 1 / 60, [...bricks, ...walls(), { x: -100, y: P.FH, w: P.FW + 200, h: 100 }]);
      for (const b of bricks) {
        const inside = ball.x > b.x && ball.x < b.x + b.w && ball.y > b.y && ball.y < b.y + b.h;
        assert.equal(inside, false);
      }
    }
  }
});

test('paddle bounce angle follows the hit point and stays inside limits', () => {
  const ball = { x: 260, y: P.PADDLE_Y, vx: 0, vy: 400, r: 7 };
  P.paddleBounce(ball, 260, 100, 400);
  assert.ok(Math.abs(ball.vx) < 1e-9 && ball.vy < 0);           // centre: straight up
  ball.x = 300; P.paddleBounce(ball, 260, 100, 400);
  assert.ok(ball.vx > 0);                                       // right side: goes right
  const right = Math.atan2(ball.vx, -ball.vy);
  ball.x = 285; P.paddleBounce(ball, 260, 100, 400);
  assert.ok(Math.atan2(ball.vx, -ball.vy) < right);              // nearer centre: steeper
  ball.x = 999; P.paddleBounce(ball, 260, 100, 400);
  assert.ok(Math.atan2(ball.vx, -ball.vy) <= 62 * Math.PI / 180 + 1e-9);
  assert.ok(Math.abs(Math.hypot(ball.vx, ball.vy) - 400) < 1e-6);
});

test('the ball never travels flatter than the minimum vertical angle', () => {
  for (let k = 0; k < 360; k++) {
    const a = k * Math.PI / 180, ball = { vx: Math.cos(a) * 500, vy: Math.sin(a) * 500 };
    P.enforceVertical(ball);
    assert.ok(Math.abs(ball.vy) / 500 >= P.MIN_VERTICAL - 1e-9, `angle ${k}`);
    assert.ok(Math.abs(Math.hypot(ball.vx, ball.vy) - 500) < 1e-6);
  }
});

test('a long rally between walls and bricks keeps the speed and never sticks sideways', () => {
  const bricks = P.parseLevel(P.LEVELS[18].rows).map(b => ({ ...b }));
  const ball = { x: 260, y: 500, vx: 300, vy: -420, r: 7 };
  const floor = { x: -100, y: P.PADDLE_Y, w: P.FW + 200, h: 100, onHit: (bl) => { P.paddleBounce(bl, bl.x, 100, 515); return null; } };
  for (let f = 0; f < 20000; f++) {
    P.moveBall(ball, 1 / 60, [...bricks, ...walls(), floor]);
    P.enforceVertical(ball);
    assert.ok(ball.x > 0 && ball.x < P.FW && ball.y > 0 && ball.y < P.FH, `escaped at frame ${f}`);
  }
  assert.ok(Math.abs(Math.hypot(ball.vx, ball.vy) - 515) < 1);
});

test('portals pair in reading order; explosions reach the eight neighbours', () => {
  const b = P.parseLevel(['P.....P......', '.............', '.111.........', '.1X1.........', '.111.........']);
  const ps = b.filter(x => x.kind === 'P');
  assert.equal(ps[0].pair, ps[1].id); assert.equal(ps[1].pair, ps[0].id);
  const x = b.find(k => k.kind === 'X');
  assert.equal(P.blastArea(b, x).length, 8);
});

test('heat raises score and speed, capped', () => {
  assert.equal(P.heatMult(0), 1); assert.equal(P.heatMult(30), 4); assert.equal(P.heatMult(99), 4);
  assert.ok(P.heatSpeed(30) - 1.25 < 1e-9);
});

test('level codes round-trip and reject junk', () => {
  const rows = ['5555555555555', '..X.......X..', 'P...........P'];
  const code = P.encodeLevel(rows, 'My Level');
  const back = P.decodeLevel(code);
  assert.equal(back.name, 'My Level');
  assert.deepEqual(back.rows.slice(0, 3), rows);
  assert.equal(back.rows.length, P.ROWS);
  assert.throws(() => P.decodeLevel('hello'));
  assert.throws(() => P.decodeLevel(P.encodeLevel(['#############'])));
});
