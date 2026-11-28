/**
 * A keyboard-driven gamepad in the standard mapping. It patches
 * `navigator.getGamepads()` and dispatches the same window events a real pad
 * does, so the SDK under test can't tell the difference.
 */

const BUTTON_COUNT = 17;
const AXIS_COUNT = 4;

export const virtualKeyMap: ReadonlyArray<{ keys: string; control: string }> = [
  { keys: 'I J K L', control: 'Face buttons 3 / 2 / 0 / 1' },
  { keys: 'Arrows', control: 'D-pad 12–15' },
  { keys: 'W A S D', control: 'Left stick (axes 0, 1)' },
  { keys: 'Q / E', control: 'Bumpers 4 / 5' },
  { keys: '1 / 3', control: 'Triggers 6 / 7' },
  { keys: 'F', control: 'Left stick press 10' },
  { keys: 'Shift / Enter', control: 'Select 8 / Start 9' },
  { keys: 'H', control: 'Home 16' },
];

const buttonForKey: Readonly<Record<string, number>> = {
  KeyK: 0,
  KeyL: 1,
  KeyJ: 2,
  KeyI: 3,
  KeyQ: 4,
  KeyE: 5,
  Digit1: 6,
  Digit3: 7,
  ShiftLeft: 8,
  ShiftRight: 8,
  Enter: 9,
  KeyF: 10,
  ArrowUp: 12,
  ArrowDown: 13,
  ArrowLeft: 14,
  ArrowRight: 15,
  KeyH: 16,
};

const stickKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);

export interface VirtualGamepad {
  enable: () => void;
  disable: () => void;
  readonly enabled: boolean;
}

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export const createVirtualGamepad = (index = 7): VirtualGamepad => {
  const held = new Set<string>();
  const nativeGetGamepads = navigator.getGamepads?.bind(navigator);
  const startedAt = performance.now();
  let enabled = false;

  const snapshot = (connected: boolean): Gamepad => {
    const buttons = Array.from({ length: BUTTON_COUNT }, (_, i) => {
      const pressed =
        connected &&
        Object.entries(buttonForKey).some(
          ([key, b]) => b === i && held.has(key),
        );
      return { pressed, touched: pressed, value: pressed ? 1 : 0 };
    });
    const axis = (negative: string, positive: string): number =>
      connected ? Number(held.has(positive)) - Number(held.has(negative)) : 0;
    const axes = Array.from({ length: AXIS_COUNT }, () => 0);
    axes[0] = axis('KeyA', 'KeyD');
    axes[1] = axis('KeyW', 'KeyS');

    return {
      id: 'Virtual keyboard gamepad (playground)',
      index,
      connected,
      mapping: 'standard',
      timestamp: performance.now() - startedAt,
      axes,
      buttons,
      hapticActuators: [],
      vibrationActuator: null,
    } as unknown as Gamepad;
  };

  const dispatch = (
    type: 'gamepadconnected' | 'gamepaddisconnected',
    connected: boolean,
  ): void => {
    // `new GamepadEvent()` only accepts a real Gamepad, so attach ours to a plain event.
    const event = new Event(type);
    Object.defineProperty(event, 'gamepad', { value: snapshot(connected) });
    window.dispatchEvent(event);
  };

  const getGamepads = (): Array<Gamepad | null> => {
    const pads: Array<Gamepad | null> = [...(nativeGetGamepads?.() ?? [])];
    while (pads.length < index) pads.push(null);
    pads[index] = snapshot(true);
    return pads;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (
      isTyping(event.target) ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    )
      return;
    if (!(event.code in buttonForKey) && !stickKeys.has(event.code)) return;
    event.preventDefault();
    held.add(event.code);
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    held.delete(event.code);
  };

  const releaseAll = (): void => held.clear();

  return {
    get enabled() {
      return enabled;
    },
    enable: () => {
      if (enabled) return;
      enabled = true;
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: getGamepads,
      });
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', releaseAll);
      dispatch('gamepadconnected', true);
    },
    disable: () => {
      if (!enabled) return;
      enabled = false;
      releaseAll();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAll);
      // Drop the own property so the prototype's real getGamepads shows through again.
      Reflect.deleteProperty(navigator, 'getGamepads');
      dispatch('gamepaddisconnected', false);
    },
  };
};
