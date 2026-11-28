/** Names for the W3C "standard" gamepad mapping: https://w3c.github.io/gamepad/#remapping */
export const standardButtonNames: ReadonlyArray<string> = [
  'Face bottom',
  'Face right',
  'Face left',
  'Face top',
  'Left bumper',
  'Right bumper',
  'Left trigger',
  'Right trigger',
  'Select / back',
  'Start / forward',
  'Left stick press',
  'Right stick press',
  'D-pad up',
  'D-pad down',
  'D-pad left',
  'D-pad right',
  'Home',
];

export const standardAxisNames: ReadonlyArray<string> = [
  'Left stick X',
  'Left stick Y',
  'Right stick X',
  'Right stick Y',
];

export interface ControllerView {
  element: SVGSVGElement;
  setButton: (index: number, pressed: boolean) => void;
  setAxis: (index: number, value: number) => void;
}

const STICK_TRAVEL = 11;

const button = (index: number, shape: string): string =>
  `<g class="pad-button" data-button="${index}"><title>${index}: ${standardButtonNames[index]}</title>${shape}</g>`;

const label = (x: number, y: number, text: string | number): string =>
  `<text x="${x}" y="${y}" class="pad-label">${text}</text>`;

const faceButton = (index: number, x: number, y: number): string =>
  button(index, `<circle cx="${x}" cy="${y}" r="11" />${label(x, y, index)}`);

const roundedRect = (
  index: number,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): string =>
  button(
    index,
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" />${label(x + w / 2, y + h / 2, index)}`,
  );

const stick = (
  pressIndex: number,
  cx: number,
  cy: number,
  side: 'left' | 'right',
): string => `
  <circle class="pad-well" cx="${cx}" cy="${cy}" r="25" />
  <g class="pad-button pad-stick" data-button="${pressIndex}" data-stick="${side}">
    <title>${pressIndex}: ${standardButtonNames[pressIndex]}</title>
    <circle cx="${cx}" cy="${cy}" r="14" />
    ${label(cx, cy, pressIndex)}
  </g>`;

const markup = `
<svg viewBox="0 0 400 250" role="img" aria-label="Controller in the standard gamepad layout">
  ${roundedRect(6, 82, 4, 56, 18, 8)}
  ${roundedRect(7, 262, 4, 56, 18, 8)}
  ${roundedRect(4, 70, 26, 80, 16, 8)}
  ${roundedRect(5, 250, 26, 80, 16, 8)}
  <path class="pad-body" d="M120 40 H280 C340 40 372 72 386 132 C398 188 388 236 352 240 C322 243 304 214 284 190 H116 C96 214 78 243 48 240 C12 236 2 188 14 132 C28 72 60 40 120 40 Z" />
  ${stick(10, 112, 100, 'left')}
  ${stick(11, 250, 156, 'right')}
  ${roundedRect(12, 140, 120, 20, 22, 3)}
  ${roundedRect(13, 140, 162, 20, 22, 3)}
  ${roundedRect(14, 118, 142, 22, 20, 3)}
  ${roundedRect(15, 160, 142, 22, 20, 3)}
  ${faceButton(3, 288, 76)}
  ${faceButton(1, 312, 100)}
  ${faceButton(0, 288, 124)}
  ${faceButton(2, 264, 100)}
  ${roundedRect(8, 166, 90, 24, 13, 6.5)}
  ${roundedRect(9, 210, 90, 24, 13, 6.5)}
  ${button(16, `<circle cx="200" cy="128" r="12" />${label(200, 128, 16)}`)}
</svg>`;

export const createControllerView = (): ControllerView => {
  const template = document.createElement('template');
  template.innerHTML = markup.trim();
  const element = template.content.firstElementChild as SVGSVGElement;

  const buttons = new Map<number, Element>(
    [...element.querySelectorAll('[data-button]')].map(el => [
      Number(el.getAttribute('data-button')),
      el,
    ]),
  );
  const sticks = {
    left: element.querySelector<SVGGElement>('[data-stick="left"]'),
    right: element.querySelector<SVGGElement>('[data-stick="right"]'),
  };
  const axes = [0, 0, 0, 0];

  const moveStick = (side: 'left' | 'right', x: number, y: number): void => {
    sticks[side]?.setAttribute(
      'transform',
      `translate(${x * STICK_TRAVEL} ${y * STICK_TRAVEL})`,
    );
  };

  return {
    element,
    setButton: (index, pressed) =>
      buttons.get(index)?.classList.toggle('is-on', pressed),
    setAxis: (index, value) => {
      if (index > 3) return;
      axes[index] = value;
      if (index < 2) moveStick('left', axes[0], axes[1]);
      else moveStick('right', axes[2], axes[3]);
    },
  };
};
