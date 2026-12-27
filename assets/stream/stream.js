'use strict';
const byId = (id) => document.getElementById(id);
const bridge = window.streamLibrary;
let games = [],
  selected = 0,
  busy = false;
function picture(id, data) {
  const img = byId(id);
  img.hidden = !data;
  if (data) img.src = 'data:image/jpeg;base64,' + data;
  else img.removeAttribute('src');
}
function duration(seconds) {
  if (seconds < 60) return seconds + ' s';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + ' min' + (seconds % 60 ? ' ' + (seconds % 60) + ' s' : '');
  return Math.floor(minutes / 60) + ' godz. ' + (minutes % 60) + ' min';
}
function update(message = '') {
  const game = games[selected];
  byId('counter').textContent =
    games.length > 1 ? 'BIBLIOTEKA PC   ·   ' + (selected + 1) + ' / ' + games.length : 'BIBLIOTEKA PC';
  document.querySelector('h1').textContent = game?.title || 'Brak udostępnionych gier';
  picture('hero', game?.hero);
  picture('poster', game?.cover);
  byId('duration').textContent = game
    ? 'Czas gry   ·   ' + duration(game.seconds)
    : 'W WineRift na PC otwórz grę i wybierz „Udostępnij”.';
  byId('actions').hidden = !game;
  document.querySelector('footer').hidden = !game;
  for (const key of ['prev', 'next', 'choose']) byId(key).hidden = games.length < 2;
  for (const button of document.querySelectorAll('button')) button.disabled = busy;
  byId('status').textContent = message;
}
function choose(offset) {
  if (busy || games.length < 2) return;
  selected = (selected + offset + games.length) % games.length;
  update();
}
function play() {
  if (!busy && games[selected]) bridge.play(games[selected].key);
}
bridge.listen(
  ({ games: items, active }) => {
    const key = active || games[selected]?.key;
    games = items;
    selected = Math.max(
      0,
      games.findIndex((g) => g.key === key)
    );
    busy = Boolean(active);
    update(busy ? 'Gra jest uruchomiona.' : '');
  },
  (key) => {
    selected = Math.max(
      0,
      games.findIndex((g) => g.key === key)
    );
    busy = true;
    update('Uruchamiam grę na PC…');
  },
  (message) => {
    busy = false;
    update(message);
  }
);
byId('prev').onclick = () => choose(-1);
byId('next').onclick = () => choose(1);
byId('play').onclick = play;
addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (event.key === 'ArrowRight') choose(1);
  if (event.key === 'ArrowLeft') choose(-1);
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    play();
  }
});
let previous;
function poll() {
  const pads = [...navigator.getGamepads()].filter(Boolean);
  const pressed = (i) => pads.some((pad) => pad.buttons[i]?.pressed);
  const action = pressed(0)
    ? 1
    : pressed(14) || pressed(4) || pads.some((pad) => pad.axes[0] < -0.65)
      ? 2
      : pressed(15) || pressed(5) || pads.some((pad) => pad.axes[0] > 0.65)
        ? 3
        : 0;
  if (previous === 0 && document.hasFocus()) {
    if (action === 1) play();
    if (action > 1) choose(action === 2 ? -1 : 1);
  }
  previous = action;
  requestAnimationFrame(poll);
}
poll();
