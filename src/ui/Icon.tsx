const ICONS = {
  select: 'M5 3l13 8-6 1.5L9 19z',
  tube: 'M3 18h7V5h9',
  wire: 'M3 11h4M15 11h4M7 11a4 4 0 0 1 8 0',
  text: 'M4 5h14M11 5v14',
  rect: 'M4 4h14v14H4z',
  ellipse: 'M19 11a8 8 0 1 1-16 0a8 8 0 1 1 16 0',
  image: 'M3 4h16v14H3zM3 15l5-5 4 4 2-2 5 4M14.5 8h.01',
  rotate: 'M17 7a7 7 0 1 0 1 6M18 3v5h-5',
  mirror: 'M11 3v16M8 6L3 16h5zM14 6l5 10h-5z',
  copy: 'M8 8h10v10H8zM5 14H4V4h10v1',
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
  play: 'M6 3l13 8-13 8z',
  library: 'M3 3h16v16H3zM13 3v16',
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
