import test from 'node:test';
import assert from 'node:assert/strict';
import { bindMouseNavigation, type NavigationDirection } from './mouse-back.ts';

class FakeWindow extends EventTarget {}
function mouse(type: string, button: number) {
  const event = new Event(type, { cancelable: true }) as Event & { button: number };
  Object.defineProperty(event, 'button', { value: button });
  return event;
}

test('routes hardware Back and Forward clicks once across pointer, mouse, and aux events', () => {
  const target = new FakeWindow();
  const directions: NavigationDirection[] = [];
  bindMouseNavigation((direction) => directions.push(direction), target as unknown as Window);

  for (const [button, direction] of [
    [3, 'back'],
    [4, 'forward'],
  ] as const) {
    const down = mouse('pointerdown', button);
    const up = mouse('pointerup', button);
    const mouseUp = mouse('mouseup', button);
    const aux = mouse('auxclick', button);
    target.dispatchEvent(down);
    target.dispatchEvent(up);
    target.dispatchEvent(mouseUp);
    target.dispatchEvent(aux);
    assert.equal(down.defaultPrevented, true);
    assert.equal(up.defaultPrevented, true);
    assert.equal(aux.defaultPrevented, true);
    assert.deepEqual(directions, direction === 'back' ? ['back'] : ['back', 'forward']);
  }
});

test('deduplicates Electron commands with DOM events while allowing the other direction', () => {
  const target = new FakeWindow();
  const directions: NavigationDirection[] = [];
  let native!: (direction: NavigationDirection) => void;
  bindMouseNavigation(
    (direction) => directions.push(direction),
    target as unknown as Window,
    (callback) => {
      native = callback;
    }
  );

  native('back');
  target.dispatchEvent(mouse('mouseup', 3));
  native('forward');
  target.dispatchEvent(mouse('mouseup', 4));
  target.dispatchEvent(mouse('mouseup', 1));
  assert.deepEqual(directions, ['back', 'forward']);
});

test('removes DOM and Electron handlers on cleanup', () => {
  const target = new FakeWindow();
  const directions: NavigationDirection[] = [];
  let unsubscribed = false;
  const dispose = bindMouseNavigation(
    (direction) => directions.push(direction),
    target as unknown as Window,
    () => () => {
      unsubscribed = true;
    }
  );
  dispose();
  target.dispatchEvent(mouse('mouseup', 3));
  assert.deepEqual(directions, []);
  assert.equal(unsubscribed, true);
});
