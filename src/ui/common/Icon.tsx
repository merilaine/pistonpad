const ICONS = {
  select: 'M5 3l13 8-6 1.5L9 19z',
  tube: 'M3 18h7V5h9',
  wire: 'M3 11h4M15 11h4M7 11a4 4 0 0 1 8 0',
  link: 'M2 11h5M7 6h6l6 5-6 5H7z',
  text: 'M4 5h14M11 5v14',
  rect: 'M4 4h14v14H4z',
  ellipse: 'M19 11a8 8 0 1 1-16 0a8 8 0 1 1 16 0',
  image: 'M3 4h16v14H3zM3 15l5-5 4 4 2-2 5 4M14.5 8h.01',
  rotate: 'M17 7a7 7 0 1 0 1 6M18 3v5h-5',
  mirror: 'M11 3v16M8 6L3 16h5zM14 6l5 10h-5z',
  copy: 'M8 8h10v10H8zM5 14H4V4h10v1',
  download: 'M11 4v10M7 10.5l4 4 4-4M4 15.5V18h14v-2.5',
  delete: 'M4 6h14M8 6V3h6v3M6 6l1 13h8l1-13',
  undo: 'M8 4L4 8l4 4M4 8h9a5 5 0 0 1 0 10H9',
  redo: 'M14 4l4 4-4 4M18 8H9a5 5 0 0 0 0 10h4',
  pdf: 'M6 2h7l4 4v14H6zM13 2v4h4M11.5 9v6M9 13l2.5 2.5L14 13',
  print: 'M6 8V3h10v5M6 16H3V8h16v8h-3M6 13h10v6H6z',
  pen: 'M3 19l1-4L15 4l3 3L7 18z',
  eye: 'M2 11s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM13.5 11a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0',
  folder: 'M3 5h6l2 2h8v11H3z',
  sliders: 'M3 7h9M16 7h3M3 15h3M10 15h9M14 5v4M8 13v4',
  close: 'M5 5l12 12M17 5L5 17',
  check: 'M4 11l5 5L18 6',
  arrow: 'M3 11h16M13 5l6 6-6 6',
  outside: 'M6 16L16 6M8 6h8v8',
  play: 'M6 3l13 8-13 8z',
  stop: 'M5 5h12v12H5z',
  pause: 'M7 4v14M15 4v14',
  star: 'M11 2.8l2.5 5.3 5.7.8-4.1 4 1 5.8-5.1-2.8-5.1 2.8 1-5.8-4.1-4 5.7-.8z',
  step: 'M5 4l9 7-9 7zM17 4v14',
  diagram: 'M3 3v16h16M5 15l5-8 4 4 5-7',
  down: 'M5 8l6 6 6-6',
  up: 'M11 18V4M5.5 9.5L11 4l5.5 5.5',
  downArrow: 'M11 4v14M5.5 12.5L11 18l5.5-5.5',
  stepAdd: 'M4 3h10v10H4zM9 13v6M17 13v6M14 16h6',
  chart: 'M7 3h8v6H7zM7 13h8v6H7zM11 9v4M8.5 11h5',
  mark: 'M2 11h18M7.5 17l7-12',
  logic: 'M7 4h8v14H7zM2 8h5M2 14h5M15 11h5',
  library: 'M3 3h16v16H3zM13 3v16',
  window: 'M9 4H4v14h14v-5M13 3h6v6M19 3l-8.5 8.5',
  windowBack: 'M9 4H4v14h14v-5M11 5v6h6M11 11l8-8',
  person: 'M14.5 7a3.5 3.5 0 1 1-7 0a3.5 3.5 0 1 1 7 0M4 18.5a7 7 0 0 1 14 0',
  lock: 'M5 10h12v8.5H5zM7.5 10V7a3.5 3.5 0 0 1 7 0v3M11 13.5v2',
  cloud: 'M6.5 17a4 4 0 0 1-.4-8A5.4 5.4 0 0 1 16.6 8.6 4.2 4.2 0 0 1 16.3 17z',
  cloudOff: 'M6.5 17h9.8M4 9.8A4 4 0 0 0 6.5 17M8.3 5.6A5.4 5.4 0 0 1 16.6 8.6a4.2 4.2 0 0 1 2.7 6.6M3 3l16 16',
  cloudUp: 'M6 16.5a4 4 0 0 1 0-8A5.4 5.4 0 0 1 16.6 8a4.2 4.2 0 0 1 .2 8.3M11 19v-8M8 13.5l3-3 3 3',
  computer: 'M3 4h16v11H3zM8 18.5h6M11 15v3.5',
  globe:
    'M20 11a9 9 0 1 1-18 0a9 9 0 1 1 18 0M2 11h18M11 2c2.6 2.5 3.8 5.5 3.8 9S13.6 17.5 11 20C8.4 17.5 7.2 14.5 7.2 11S8.4 4.5 11 2',
  again: 'M18 11a7 7 0 1 1-2.1-5M18 2.5V7h-4.5',
  plus: 'M11 4v14M4 11h14',
  minus: 'M4 11h14',
  search: 'M15 9.5a5.5 5.5 0 1 1-11 0a5.5 5.5 0 1 1 11 0M13.5 13.5L19 19',
  dots: 'M5 11h.01M11 11h.01M17 11h.01',
  back: 'M18 11H4M10 5l-6 6l6 6',
  toLeft: 'M3 3v16M19 11H8M12 6.5L7.5 11l4.5 4.5',
  toRight: 'M19 3v16M3 11h11M10 6.5l4.5 4.5-4.5 4.5',
} as const;

export type IconName = keyof typeof ICONS;

export const Icon = ({
  name,
  size = 22,
  solid = false,
}: {
  readonly name: IconName;
  readonly size?: number;
  readonly solid?: boolean;
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 22 22"
    fill={solid ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={ICONS[name]} />
  </svg>
);
