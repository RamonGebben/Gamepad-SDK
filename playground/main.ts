import GamepadSDK, {
  type GamepadEventMap,
  type GamepadEventType,
} from '../src/index';
import docsHtml from 'virtual:readme';
import {
  createControllerView,
  standardAxisNames,
  standardButtonNames,
  type ControllerView,
} from './controller';
import { createVirtualGamepad, virtualKeyMap } from './virtual-gamepad';

const MAX_LOG_ENTRIES = 150;
const eventTypes: ReadonlyArray<GamepadEventType> = [
  'connect',
  'disconnect',
  'buttonpress',
  'buttonrelease',
  'axischange',
];

const byId = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Playground markup is missing #${id}`);
  return el as T;
};

const create = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
};

// ---------- Pad cards ----------

interface AxisRow {
  fill: HTMLElement;
  value: HTMLElement;
}

interface PadCard {
  root: HTMLElement;
  controller: ControllerView | null;
  chips: Array<HTMLElement>;
  axes: Array<AxisRow>;
}

const padsEl = byId('pads');
const emptyEl = byId('empty');
const padTemplate = byId<HTMLTemplateElement>('pad-template');
const cards = new Map<number, PadCard>();

const buttonName = (gamepad: Gamepad, index: number): string =>
  gamepad.mapping === 'standard'
    ? (standardButtonNames[index] ?? `Button ${index}`)
    : `Button ${index}`;

const axisName = (gamepad: Gamepad, index: number): string =>
  gamepad.mapping === 'standard'
    ? (standardAxisNames[index] ?? `Axis ${index}`)
    : `Axis ${index}`;

const formatAxis = (value: number): string =>
  (value >= 0 ? '+' : '−') + Math.abs(value).toFixed(3);

const setAxisRow = (row: AxisRow, value: number): void => {
  const clamped = Math.max(-1, Math.min(1, value));
  row.fill.style.left = `${50 + Math.min(0, clamped) * 50}%`;
  row.fill.style.width = `${Math.abs(clamped) * 50}%`;
  row.value.textContent = formatAxis(value);
};

const createCard = (gamepad: Gamepad): PadCard => {
  const fragment = padTemplate.content.cloneNode(true) as DocumentFragment;
  const root = fragment.querySelector<HTMLElement>('.pad');
  if (!root) throw new Error('Pad template is missing .pad');

  const query = (selector: string): HTMLElement => {
    const el = root.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Pad template is missing ${selector}`);
    return el;
  };

  query('.pad-index').textContent = String(gamepad.index);
  query('.pad-id').textContent = gamepad.id;
  query('.pad-meta').textContent = [
    gamepad.mapping === 'standard'
      ? 'standard mapping'
      : 'non-standard mapping',
    `${gamepad.buttons.length} buttons`,
    `${gamepad.axes.length} axes`,
  ].join(' · ');

  const visual = query('.pad-visual');
  const controller =
    gamepad.mapping === 'standard' ? createControllerView() : null;
  if (controller) visual.append(controller.element);
  else
    visual.append(
      create(
        'p',
        'pad-note',
        'Non-standard mapping, so only the raw inputs are shown.',
      ),
    );

  const chips = gamepad.buttons.map((_, i) => {
    const chip = create('li', 'chip', String(i));
    chip.title = buttonName(gamepad, i);
    return chip;
  });
  query('.chips').append(...chips);

  const axisItems = gamepad.axes.map((value, i) => {
    const li = create('li', 'axis');
    const track = create('span', 'axis-track');
    const row: AxisRow = {
      fill: create('span', 'axis-fill'),
      value: create('span', 'axis-value'),
    };
    track.append(row.fill);
    li.append(
      create('span', 'axis-name', axisName(gamepad, i)),
      track,
      row.value,
    );
    setAxisRow(row, value);
    controller?.setAxis(i, value);
    return { li, row };
  });
  query('.axes').append(...axisItems.map(({ li }) => li));
  const axes = axisItems.map(({ row }) => row);

  return { root, controller, chips, axes };
};

const syncEmptyState = (): void => {
  emptyEl.hidden = cards.size > 0;
};

const ensureCard = (gamepad: Gamepad): PadCard => {
  const existing = cards.get(gamepad.index);
  if (existing) return existing;

  const card = createCard(gamepad);
  cards.set(gamepad.index, card);
  const after = [...cards.keys()]
    .filter(i => i > gamepad.index)
    .sort((a, b) => a - b)[0];
  padsEl.insertBefore(
    card.root,
    after === undefined ? null : (cards.get(after)?.root ?? null),
  );
  syncEmptyState();
  return card;
};

const removeCard = (index: number): void => {
  cards.get(index)?.root.remove();
  cards.delete(index);
  syncEmptyState();
};

// ---------- Event log ----------

const logEl = byId<HTMLOListElement>('log');
const countersEl = byId<HTMLUListElement>('counters');
const counts = new Map<GamepadEventType, number>(
  eventTypes.map(type => [type, 0]),
);
const counterEls = new Map(
  eventTypes.map(type => {
    const li = create('li', `counter counter-${type}`);
    const value = create('span', 'counter-value', '0');
    li.append(create('span', 'counter-name', type), value);
    countersEl.append(li);
    return [type, value] as const;
  }),
);

const timestamp = (): string => {
  const now = new Date();
  const pad = (n: number, width = 2): string => String(n).padStart(width, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
};

const describe = <K extends GamepadEventType>(
  type: K,
  detail: GamepadEventMap[K],
): string => {
  const { gamepad } = detail;
  if ('buttonIndex' in detail)
    return `button ${detail.buttonIndex} · ${buttonName(gamepad, detail.buttonIndex)}`;
  if ('axisIndex' in detail)
    return `axis ${detail.axisIndex} · ${axisName(gamepad, detail.axisIndex)}`;
  return type === 'connect' ? gamepad.id : 'gamepad removed';
};

interface AxisEntry {
  value: HTMLElement;
  repeat: HTMLElement;
  count: number;
}

// Axis events fire every frame while a stick moves, and a stick moves two axes
// at once. Within a run of axis events (until any other event) each pad/axis
// keeps a single row that updates in place.
const axisRun = new Map<string, AxisEntry>();

const log = <K extends GamepadEventType>(
  type: K,
  detail: GamepadEventMap[K],
): void => {
  const count = (counts.get(type) ?? 0) + 1;
  counts.set(type, count);
  const counter = counterEls.get(type);
  if (counter) counter.textContent = String(count);

  const axisKey =
    'axisIndex' in detail
      ? `${detail.gamepad.index}:${detail.axisIndex}`
      : null;
  if (axisKey === null) axisRun.clear();

  const existing = axisKey === null ? undefined : axisRun.get(axisKey);
  if (existing && 'axisValue' in detail) {
    existing.count += 1;
    existing.value.textContent = formatAxis(detail.axisValue);
    existing.repeat.textContent = `×${existing.count}`;
    return;
  }

  const li = create('li', `entry entry-${type}`);
  const value = create(
    'span',
    'entry-value',
    'axisValue' in detail ? formatAxis(detail.axisValue) : '',
  );
  const repeat = create('span', 'entry-repeat');
  const head = create('div', 'entry-row');
  head.append(
    create('time', 'entry-time', timestamp()),
    create('span', 'entry-type', type),
    create('span', 'entry-pad', `pad ${detail.gamepad.index}`),
  );
  const body = create('div', 'entry-row');
  body.append(
    create('span', 'entry-detail', describe(type, detail)),
    repeat,
    value,
  );
  li.append(head, body);
  logEl.prepend(li);
  while (logEl.children.length > MAX_LOG_ENTRIES)
    logEl.lastElementChild?.remove();

  if (axisKey !== null) axisRun.set(axisKey, { value, repeat, count: 1 });
};

byId('clear-log').addEventListener('click', () => {
  logEl.replaceChildren();
  axisRun.clear();
  eventTypes.forEach(type => counts.set(type, 0));
  counterEls.forEach(el => {
    el.textContent = '0';
  });
});

// ---------- SDK ----------

const setButton = (
  detail: GamepadEventMap['buttonpress'],
  pressed: boolean,
): void => {
  const card = ensureCard(detail.gamepad);
  card.chips[detail.buttonIndex]?.classList.toggle('is-on', pressed);
  card.controller?.setButton(detail.buttonIndex, pressed);
};

const startSdk = (axisThreshold: number): GamepadSDK => {
  const sdk = new GamepadSDK({ axisThreshold });

  sdk.addEventListener('connect', detail => {
    ensureCard(detail.gamepad);
    log('connect', detail);
  });
  sdk.addEventListener('disconnect', detail => {
    removeCard(detail.gamepad.index);
    log('disconnect', detail);
  });
  sdk.addEventListener('buttonpress', detail => {
    setButton(detail, true);
    log('buttonpress', detail);
  });
  sdk.addEventListener('buttonrelease', detail => {
    setButton(detail, false);
    log('buttonrelease', detail);
  });
  sdk.addEventListener('axischange', detail => {
    const card = ensureCard(detail.gamepad);
    const row = card.axes[detail.axisIndex];
    if (row) setAxisRow(row, detail.axisValue);
    card.controller?.setAxis(detail.axisIndex, detail.axisValue);
    log('axischange', detail);
  });

  return sdk;
};

const thresholdInput = byId<HTMLInputElement>('threshold');
const thresholdOutput = byId<HTMLOutputElement>('threshold-value');
let sdk = startSdk(Number(thresholdInput.value));

thresholdInput.addEventListener('input', () => {
  thresholdOutput.textContent = Number(thresholdInput.value).toFixed(2);
});
// Recreate on release rather than on every slider tick. Cards survive the swap.
thresholdInput.addEventListener('change', () => {
  sdk.destroy();
  sdk = startSdk(Number(thresholdInput.value));
});

// ---------- Virtual gamepad ----------

const virtualPad = createVirtualGamepad();
const virtualToggle = byId<HTMLButtonElement>('virtual-toggle');
const keymapEl = byId('keymap');

keymapEl.append(
  ...virtualKeyMap.map(({ keys, control }) => {
    const item = create('div', 'keymap-item');
    const dt = create('dt');
    dt.append(
      ...keys
        .split(' ')
        .map(key =>
          key === '/'
            ? document.createTextNode('/')
            : create('kbd', undefined, key),
        ),
    );
    item.append(dt, create('dd', undefined, control));
    return item;
  }),
);

virtualToggle.addEventListener('click', () => {
  if (virtualPad.enabled) virtualPad.disable();
  else virtualPad.enable();
  virtualToggle.setAttribute('aria-pressed', String(virtualPad.enabled));
  virtualToggle.textContent = virtualPad.enabled
    ? 'Disconnect virtual gamepad'
    : 'Connect virtual gamepad';
  keymapEl.hidden = !virtualPad.enabled;
});

// ---------- Page ----------

byId('version').textContent = `v${__SDK_VERSION__}`;
byId('unsupported').hidden = typeof navigator.getGamepads === 'function';
byId('docs-content').innerHTML = docsHtml; // Rendered at build time from the repo's own README.
syncEmptyState();
