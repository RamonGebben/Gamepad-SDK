import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GamepadSDK, { GamepadSDK as NamedGamepadSDK } from './index';

interface FakePad {
  index: number;
  id: string;
  connected: boolean;
  buttons: Array<{ pressed: boolean; touched: boolean; value: number }>;
  axes: Array<number>;
}

const createPad = (index = 0, buttonCount = 4, axisCount = 2): FakePad => ({
  index,
  id: `Fake pad ${index}`,
  connected: true,
  buttons: Array.from({ length: buttonCount }, () => ({
    pressed: false,
    touched: false,
    value: 0,
  })),
  axes: Array.from({ length: axisCount }, () => 0),
});

let pads: Array<FakePad | null>;
let frameCallbacks: Map<number, FrameRequestCallback>;
let nextFrameId: number;
let sdk: GamepadSDK | undefined;

/** Runs every queued animation frame once. */
const tick = (frames = 1): void => {
  for (let i = 0; i < frames; i++) {
    const callbacks = [...frameCallbacks.values()];
    frameCallbacks.clear();
    for (const cb of callbacks) cb(performance.now());
  }
};

const fireConnection = (
  type: 'gamepadconnected' | 'gamepaddisconnected',
  pad: FakePad,
): void => {
  const event = new Event(type);
  Object.defineProperty(event, 'gamepad', { value: pad });
  window.dispatchEvent(event);
};

const connect = (pad: FakePad): void => {
  pads[pad.index] = pad;
  fireConnection('gamepadconnected', pad);
};

const disconnect = (pad: FakePad): void => {
  pads[pad.index] = null;
  fireConnection('gamepaddisconnected', { ...pad, connected: false });
};

const press = (pad: FakePad, i: number, pressed = true): void => {
  pad.buttons[i] = { pressed, touched: pressed, value: pressed ? 1 : 0 };
};

beforeEach(() => {
  pads = [];
  frameCallbacks = new Map();
  nextFrameId = 1;

  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextFrameId++;
    frameCallbacks.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) =>
    frameCallbacks.delete(id),
  );
  // The SDK only needs window's event target and navigator.getGamepads, so plain Node stands in for a browser.
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', { getGamepads: () => pads });
});

afterEach(() => {
  sdk?.destroy();
  sdk = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('exports', () => {
  it('exposes the class as both default and named export', () => {
    expect(NamedGamepadSDK).toBe(GamepadSDK);
  });
});

describe('connection events', () => {
  it('emits connect and disconnect with the gamepad', () => {
    sdk = new GamepadSDK();
    const onConnect = vi.fn();
    const onDisconnect = vi.fn();
    sdk.addEventListener('connect', onConnect);
    sdk.addEventListener('disconnect', onDisconnect);

    const pad = createPad();
    connect(pad);
    expect(onConnect).toHaveBeenCalledWith({ gamepad: pad });

    disconnect(pad);
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(onDisconnect.mock.calls[0][0].gamepad.index).toBe(0);
  });

  it('does not log to the console', () => {
    const log = vi.spyOn(console, 'log');
    sdk = new GamepadSDK();
    connect(createPad());
    expect(log).not.toHaveBeenCalled();
  });
});

describe('buttons', () => {
  it('emits buttonpress once while held, then buttonrelease', () => {
    sdk = new GamepadSDK();
    const onPress = vi.fn();
    const onRelease = vi.fn();
    sdk.addEventListener('buttonpress', onPress);
    sdk.addEventListener('buttonrelease', onRelease);

    const pad = createPad();
    connect(pad);
    tick();

    press(pad, 2);
    tick(3);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledWith({
      gamepad: pad,
      button: pad.buttons[2],
      buttonIndex: 2,
    });
    expect(onRelease).not.toHaveBeenCalled();

    press(pad, 2, false);
    tick(3);
    expect(onRelease).toHaveBeenCalledTimes(1);
    expect(onRelease.mock.calls[0][0].buttonIndex).toBe(2);
  });

  it('reports a button held at connect time as a press', () => {
    sdk = new GamepadSDK();
    const onPress = vi.fn();
    sdk.addEventListener('buttonpress', onPress);

    const pad = createPad();
    press(pad, 0);
    connect(pad);
    tick();

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('reports a button already held when the SDK starts', () => {
    const pad = createPad();
    press(pad, 0);
    pads[0] = pad;

    sdk = new GamepadSDK();
    const events: Array<string> = [];
    sdk.addEventListener('buttonpress', () => events.push('press'));
    sdk.addEventListener('buttonrelease', () => events.push('release'));

    tick();
    expect(events).toEqual(['press']);
    tick(2);
    expect(events).toEqual(['press']);

    press(pad, 0, false);
    tick(2);
    expect(events).toEqual(['press', 'release']);
  });

  it('tracks multiple gamepads independently', () => {
    sdk = new GamepadSDK();
    const onPress = vi.fn();
    sdk.addEventListener('buttonpress', onPress);

    const a = createPad(0);
    const b = createPad(1);
    connect(a);
    connect(b);
    tick();

    press(b, 1);
    tick();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onPress.mock.calls[0][0].gamepad).toBe(b);
  });
});

describe('axes', () => {
  it('emits axischange when an axis moves, not when it stays still', () => {
    sdk = new GamepadSDK();
    const onAxis = vi.fn();
    sdk.addEventListener('axischange', onAxis);

    const pad = createPad();
    connect(pad);
    tick(2);
    expect(onAxis).not.toHaveBeenCalled();

    pad.axes[1] = -0.5;
    tick(2);
    expect(onAxis).toHaveBeenCalledTimes(1);
    expect(onAxis).toHaveBeenCalledWith({
      gamepad: pad,
      axisValue: -0.5,
      axisIndex: 1,
    });
  });

  it('ignores movement below axisThreshold but accumulates drift', () => {
    sdk = new GamepadSDK({ axisThreshold: 0.1 });
    const onAxis = vi.fn();
    sdk.addEventListener('axischange', onAxis);

    const pad = createPad();
    connect(pad);
    tick();

    pad.axes[0] = 0.05;
    tick();
    expect(onAxis).not.toHaveBeenCalled();

    pad.axes[0] = 0.12;
    tick();
    expect(onAxis).toHaveBeenCalledTimes(1);
    expect(onAxis.mock.calls[0][0].axisValue).toBe(0.12);
  });

  it('does not flood axischange for a pad that was connected before the SDK started', () => {
    const pad = createPad();
    pad.axes = [0.01, -0.02];
    pads[0] = pad;

    sdk = new GamepadSDK();
    const onAxis = vi.fn();
    sdk.addEventListener('axischange', onAxis);
    tick(2);

    expect(onAxis).not.toHaveBeenCalled();
  });
});

describe('listener management', () => {
  it('removes a listener via removeEventListener and via the returned unsubscribe', () => {
    sdk = new GamepadSDK();
    const a = vi.fn();
    const b = vi.fn();
    sdk.addEventListener('connect', a);
    const unsubscribe = sdk.addEventListener('connect', b);

    sdk.removeEventListener('connect', a);
    unsubscribe();
    connect(createPad());

    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
  });

  it('keeps polling and notifying other listeners when one throws', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    sdk = new GamepadSDK();
    const good = vi.fn();
    sdk.addEventListener('buttonpress', () => {
      throw new Error('boom');
    });
    sdk.addEventListener('buttonpress', good);

    const pad = createPad();
    connect(pad);
    press(pad, 0);
    tick();
    expect(good).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalled();

    press(pad, 1);
    tick();
    expect(good).toHaveBeenCalledTimes(2);
  });
});

describe('destroy', () => {
  it('stops polling and detaches window listeners', () => {
    sdk = new GamepadSDK();
    const onConnect = vi.fn();
    const onPress = vi.fn();
    sdk.addEventListener('connect', onConnect);
    sdk.addEventListener('buttonpress', onPress);

    sdk.destroy();
    expect(frameCallbacks.size).toBe(0);

    const pad = createPad();
    connect(pad);
    press(pad, 0);
    tick();

    expect(onConnect).not.toHaveBeenCalled();
    expect(onPress).not.toHaveBeenCalled();
  });

  it('is safe to call twice', () => {
    sdk = new GamepadSDK();
    sdk.destroy();
    expect(() => sdk?.destroy()).not.toThrow();
  });
});
