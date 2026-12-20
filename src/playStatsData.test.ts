import test from 'node:test';
import assert from 'node:assert/strict';
import { playStats } from './playStatsData.ts';

test('periods use local start days, including a session crossing midnight', () => {
  const now = new Date(2026, 11, 13, 12);
  const games = [
    {
      id: 'a',
      name: 'A',
      playtimeSeconds: 5000,
      playSessions: [
        { startedAt: new Date(2026, 11, 6, 23, 59).getTime(), seconds: 180 },
        { startedAt: new Date(2026, 11, 7).getTime(), seconds: 120 },
        { startedAt: new Date(2026, 11, 12, 23, 59).getTime(), seconds: 240 },
      ],
    },
    { id: 'b', name: 'B', playtimeSeconds: 7000 },
  ];
  const week = playStats(games, 7, now);
  assert.deepEqual(
    week.days.map((d) => d.seconds),
    [120, 0, 0, 0, 0, 240, 0]
  );
  assert.equal(week.total, 360);
  assert.equal(week.average, 180);
  assert.equal(week.longest, 240);
  assert.deepEqual(
    week.rows.map((s) => s.seconds),
    [240, 120]
  );
  assert.equal(playStats(games, 30, now).total, 540);
  const all = playStats(games, 'all', now);
  assert.equal(all.total, 12000);
  assert.equal(all.measured, 540);
  assert.equal(all.ranking[0].id, 'b');
  assert.equal(all.rows.length, 3);
});
test('legacy time and edits never manufacture session records', () => {
  const stats = playStats([{ id: 'a', name: 'A', playtimeSeconds: 600 }], 'all');
  assert.equal(stats.total, 600);
  assert.equal(stats.rows.length, 0);
  assert.equal(stats.average, 0);
});
