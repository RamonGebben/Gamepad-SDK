# Gamepad SDK

[![CI](https://github.com/RamonGebben/Gamepad-SDK/actions/workflows/ci.yml/badge.svg)](https://github.com/RamonGebben/Gamepad-SDK/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@pindakaasman/gamepad-sdk)](https://www.npmjs.com/package/@pindakaasman/gamepad-sdk)

A small, dependency-free SDK that turns the browser [Gamepad API](https://developer.mozilla.org/docs/Web/API/Gamepad_API) into simple events.

**[Try it in the playground](https://ramongebben.github.io/Gamepad-SDK/)**: connect a controller, or use the keyboard-driven virtual one, and watch the events come in.

- Button press and release events
- Axis (analog stick) change events, with an optional threshold to ignore stick drift
- Connect and disconnect events
- Multiple gamepads at once
- Fully typed, so each event gets its own detail type
- Safe to import during SSR

## Installation

```bash
npm install @pindakaasman/gamepad-sdk
```

## Usage

```ts
import GamepadSDK from '@pindakaasman/gamepad-sdk';

const gamepads = new GamepadSDK({ axisThreshold: 0.05 });

gamepads.addEventListener('connect', ({ gamepad }) => {
  console.log(`Connected: ${gamepad.id}`);
});

gamepads.addEventListener('buttonpress', ({ gamepad, buttonIndex }) => {
  console.log(`Button ${buttonIndex} pressed on ${gamepad.id}`);
});

const stop = gamepads.addEventListener(
  'axischange',
  ({ axisIndex, axisValue }) => {
    console.log(`Axis ${axisIndex} is now ${axisValue}`);
  },
);

// Later
stop(); // remove a single listener
gamepads.destroy(); // stop polling and remove everything
```

CommonJS works too:

```js
const { GamepadSDK } = require('@pindakaasman/gamepad-sdk');
```

## API

### `new GamepadSDK(options?)`

Starts listening for gamepad connections and polling input every animation frame.

| Option          | Type     | Default | Description                                                                                              |
| --------------- | -------- | ------- | -------------------------------------------------------------------------------------------------------- |
| `axisThreshold` | `number` | `0`     | Minimum change from the last reported value before `axischange` fires. Use it to filter out stick drift. |

### `addEventListener(event, callback): () => void`

Registers a listener and returns a function that removes it.

### `removeEventListener(event, callback): void`

Removes a previously registered listener.

### `destroy(): void`

Stops polling, detaches window listeners and clears all listeners.

## Events

| Event           | Detail                              | Fires when                                      |
| --------------- | ----------------------------------- | ----------------------------------------------- |
| `connect`       | `{ gamepad }`                       | A gamepad is connected                          |
| `disconnect`    | `{ gamepad }`                       | A gamepad is disconnected                       |
| `buttonpress`   | `{ gamepad, button, buttonIndex }`  | A button goes from released to pressed          |
| `buttonrelease` | `{ gamepad, button, buttonIndex }`  | A button goes from pressed to released          |
| `axischange`    | `{ gamepad, axisValue, axisIndex }` | An axis moves (`axisValue` is between -1 and 1) |

Button and axis indexes follow the [standard gamepad mapping](https://w3c.github.io/gamepad/#remapping) when `gamepad.mapping === 'standard'`.

If a listener throws, the error is logged with `console.error`. Other listeners still run and polling continues.

### Types

Every type is exported: `GamepadEventType`, `GamepadEventMap`, `GamepadEventListener`, `GamepadButtonEventDetail`, `GamepadAxisEventDetail`, `GamepadConnectionEventDetail` and `GamepadSDKOptions`.

## Browser support

The Gamepad API works in all current versions of Chrome, Edge, Firefox and Safari. Browsers only expose a gamepad after the user presses a button on it while the page is open, and most require a [secure context](https://developer.mozilla.org/docs/Web/Security/Secure_Contexts) (HTTPS or localhost).

## Development

Requires Node.js 20+ and [pnpm](https://pnpm.io/).

```bash
git clone git@github.com:RamonGebben/Gamepad-SDK.git
cd Gamepad-SDK
pnpm install
```

| Command             | Description                          |
| ------------------- | ------------------------------------ |
| `pnpm test`         | Run the unit tests (Vitest, in Node) |
| `pnpm test:watch`   | Run tests in watch mode              |
| `pnpm typecheck`    | Type-check sources and tests         |
| `pnpm lint`         | Lint with ESLint                     |
| `pnpm lint:fix`     | Apply ESLint fixes                   |
| `pnpm format`       | Check formatting with Prettier       |
| `pnpm format:write` | Apply Prettier formatting            |
| `pnpm build`        | Compile to `dist/`                   |
| `pnpm dev`          | Start the playground dev server      |
| `pnpm build:site`   | Build the playground and docs site   |
| `pnpm preview:site` | Serve the built site locally         |

Tests sit next to the code they cover (`src/index.test.ts`). A pre-commit hook (husky + lint-staged) formats and lints staged files, then runs the typecheck and the full test suite.

### Playground

`pnpm dev` opens a page that runs the SDK straight from `src/`, so changes show up live. It draws each connected pad and lists every event as it fires, and it has a slider for `axisThreshold`. The virtual gamepad maps the keyboard onto a standard-layout pad, for when no controller is around. The docs section below the playground is rendered from this README at build time.

The same site is deployed to [GitHub Pages](https://ramongebben.github.io/Gamepad-SDK/) after CI passes on `main`.

### Releasing

Bump the version and push to `main`:

```bash
npm version patch   # or minor / major
git push --follow-tags
```

When CI passes on `main`, the publish workflow releases the new version to npm and creates a GitHub release. Pushes that don't change the version are skipped.

## License

[ISC](./LICENSE)
