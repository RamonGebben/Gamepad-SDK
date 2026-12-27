export interface GamepadButtonEventDetail {
  gamepad: Gamepad;
  button: GamepadButton;
  buttonIndex: number;
}

export interface GamepadAxisEventDetail {
  gamepad: Gamepad;
  axisValue: number;
  axisIndex: number;
}

export interface GamepadConnectionEventDetail {
  gamepad: Gamepad;
}

export interface GamepadEventMap {
  buttonpress: GamepadButtonEventDetail;
  buttonrelease: GamepadButtonEventDetail;
  axischange: GamepadAxisEventDetail;
  connect: GamepadConnectionEventDetail;
  disconnect: GamepadConnectionEventDetail;
}

export type GamepadEventType = keyof GamepadEventMap;

export type GamepadEventListener<K extends GamepadEventType> = (
  detail: GamepadEventMap[K],
) => void;

/**
 * Loose detail shape covering every event type.
 * @deprecated Use the per-event types from {@link GamepadEventMap} instead.
 */
export interface GamepadEventDetail {
  gamepad: Gamepad;
  button?: GamepadButton;
  buttonIndex?: number;
  axisValue?: number;
  axisIndex?: number;
}

export interface GamepadSDKOptions {
  /**
   * Minimum change in an axis value, relative to the last reported value,
   * before an `axischange` event fires. Use it to filter out stick drift.
   * Defaults to `0` (every change is reported).
   */
  axisThreshold?: number;
}

interface GamepadSnapshot {
  pressed: Array<boolean>;
  axes: Array<number>;
}

type ListenerRegistry = {
  [K in GamepadEventType]: Set<GamepadEventListener<K>>;
};

export class GamepadSDK {
  private readonly axisThreshold: number;
  private readonly snapshots = new Map<number, GamepadSnapshot>();
  private readonly listeners: ListenerRegistry = {
    buttonpress: new Set(),
    buttonrelease: new Set(),
    axischange: new Set(),
    connect: new Set(),
    disconnect: new Set(),
  };
  private frameId: number | null = null;
  private destroyed = false;

  constructor(options: GamepadSDKOptions = {}) {
    this.axisThreshold = Math.max(0, options.axisThreshold ?? 0);

    // Allow importing and constructing in non-browser environments (SSR, tests) without crashing.
    if (typeof window === 'undefined') return;

    window.addEventListener('gamepadconnected', this.onGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.onGamepadDisconnected);
    // Let callers subscribe before reporting buttons that are already held.
    this.frameId = requestAnimationFrame(this.poll);
  }

  /**
   * Registers a listener. Returns a function that removes it again.
   */
  public addEventListener<K extends GamepadEventType>(
    event: K,
    callback: GamepadEventListener<K>,
  ): () => void {
    this.listeners[event]?.add(callback);
    return () => this.removeEventListener(event, callback);
  }

  public removeEventListener<K extends GamepadEventType>(
    event: K,
    callback: GamepadEventListener<K>,
  ): void {
    this.listeners[event]?.delete(callback);
  }

  /**
   * Stops polling and removes every listener. The instance cannot be reused afterwards.
   */
  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = null;

    if (typeof window !== 'undefined') {
      window.removeEventListener('gamepadconnected', this.onGamepadConnected);
      window.removeEventListener(
        'gamepaddisconnected',
        this.onGamepadDisconnected,
      );
    }

    for (const set of Object.values(this.listeners)) set.clear();
    this.snapshots.clear();
  }

  private readonly onGamepadConnected = (event: GamepadEvent): void => {
    this.snapshots.set(event.gamepad.index, createSnapshot(event.gamepad));
    this.emit('connect', { gamepad: event.gamepad });
  };

  private readonly onGamepadDisconnected = (event: GamepadEvent): void => {
    this.emit('disconnect', { gamepad: event.gamepad });
    this.snapshots.delete(event.gamepad.index);
  };

  private readonly poll = (): void => {
    if (this.destroyed) return;

    // Schedule first, so nothing below can stop the loop.
    this.frameId = requestAnimationFrame(this.poll);

    const gamepads =
      typeof navigator !== 'undefined' && navigator.getGamepads
        ? navigator.getGamepads()
        : [];

    for (const gamepad of gamepads) {
      if (!gamepad) continue;

      let snapshot = this.snapshots.get(gamepad.index);
      if (!snapshot) {
        // Pad was connected before the SDK started: adopt its current axes silently,
        // but still report buttons that are already held.
        snapshot = createSnapshot(gamepad);
        this.snapshots.set(gamepad.index, snapshot);
      }

      this.diffButtons(gamepad, snapshot);
      this.diffAxes(gamepad, snapshot);
    }
  };

  private diffButtons(gamepad: Gamepad, snapshot: GamepadSnapshot): void {
    gamepad.buttons.forEach((button, buttonIndex) => {
      const wasPressed = snapshot.pressed[buttonIndex] ?? false;
      if (button.pressed === wasPressed) return;

      snapshot.pressed[buttonIndex] = button.pressed;
      this.emit(button.pressed ? 'buttonpress' : 'buttonrelease', {
        gamepad,
        button,
        buttonIndex,
      });
    });
  }

  private diffAxes(gamepad: Gamepad, snapshot: GamepadSnapshot): void {
    gamepad.axes.forEach((axisValue, axisIndex) => {
      const previous = snapshot.axes[axisIndex];
      if (previous === undefined) {
        snapshot.axes[axisIndex] = axisValue;
        return;
      }
      if (
        axisValue === previous ||
        Math.abs(axisValue - previous) < this.axisThreshold
      )
        return;

      snapshot.axes[axisIndex] = axisValue;
      this.emit('axischange', { gamepad, axisValue, axisIndex });
    });
  }

  private emit<K extends GamepadEventType>(
    event: K,
    detail: GamepadEventMap[K],
  ): void {
    for (const callback of this.listeners[event] as Set<
      GamepadEventListener<K>
    >) {
      try {
        callback(detail);
      } catch (error) {
        // One faulty listener must not break the others or the polling loop.
        console.error(`[gamepad-sdk] Error in "${event}" listener:`, error);
      }
    }
  }
}

const createSnapshot = (gamepad: Gamepad): GamepadSnapshot => ({
  pressed: gamepad.buttons.map(() => false),
  axes: gamepad.axes.slice(),
});

export default GamepadSDK;
