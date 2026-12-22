interface BulbSpec {
  cx: number;
  socketY: number;
  body: string;
  highlight: string;
  shadow: string;
  animClass: string;
}

const TILE_COUNT = 16;

const WIRE_BASE_SEGMENTS: [x: number, y: number, w: number][] = [
  [0, 0, 5],
  [91, 0, 5],
  [4, 1, 8],
  [84, 1, 8],
  [11, 2, 11],
  [74, 2, 11],
  [21, 3, 15],
  [60, 3, 15],
  [35, 4, 26],
];

const WIRE_HIGHLIGHT_SEGMENTS: [x: number, y: number, w: number][] = [
  [1, 0, 2],
  [92, 0, 2],
  [6, 1, 3],
  [86, 1, 3],
  [15, 2, 3],
  [78, 2, 3],
  [26, 3, 4],
  [66, 3, 4],
  [44, 4, 8],
];

const BULB_PALETTE = [
  {
    body: "#ff3b3b",
    highlight: "#ffa8a8",
    shadow: "#a31616",
    animClass: "xmas-bulb xmas-bulb-1",
  },
  {
    body: "#80ff00",
    highlight: "#d8ffad",
    shadow: "#3a7a00",
    animClass: "xmas-bulb xmas-bulb-2",
  },
  {
    body: "#ffd036",
    highlight: "#fff3ba",
    shadow: "#a86800",
    animClass: "xmas-bulb xmas-bulb-3",
  },
  {
    body: "#38bdf8",
    highlight: "#bae6fd",
    shadow: "#0369a1",
    animClass: "xmas-bulb xmas-bulb-4",
  },
] as const;

const BULBS: BulbSpec[] = [
  { cx: 14, socketY: 3, ...BULB_PALETTE[0] },
  { cx: 36, socketY: 5, ...BULB_PALETTE[1] },
  { cx: 59, socketY: 5, ...BULB_PALETTE[2] },
  { cx: 81, socketY: 3, ...BULB_PALETTE[3] },
];

export function HeaderChristmasLights() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-full z-10 w-full overflow-hidden select-none"
    >
      <div className="flex flex-nowrap">
        {Array.from({ length: TILE_COUNT }, (_, idx) => (
          <svg
            key={idx}
            width="192"
            height="22"
            viewBox="0 0 96 11"
            shapeRendering="crispEdges"
            className="shrink-0 block"
          >
            {WIRE_BASE_SEGMENTS.map(([x, y, w], i) => (
              <rect key={`wb-${i}`} x={x} y={y} width={w} height={1} fill="#1c2e1b" />
            ))}
            {WIRE_HIGHLIGHT_SEGMENTS.map(([x, y, w], i) => (
              <rect key={`wh-${i}`} x={x} y={y} width={w} height={1} fill="#2b4228" />
            ))}
            {BULBS.map((bulb, i) => {
              const bulbIndex = idx * BULBS.length + i;
              const duration = +(2.1 + ((bulbIndex * 37 + 13) % 27) * 0.1).toFixed(1);
              const delay = -(((bulbIndex * 53 + 19) % 47) * 0.1).toFixed(1);
              return (
                <g key={`b-${i}`}>
                  <rect
                    x={bulb.cx}
                    y={bulb.socketY}
                    width={2}
                    height={1}
                    fill="#263825"
                  />
                  <g
                    className={bulb.animClass}
                    style={{
                      animationDuration: `${duration}s`,
                      animationDelay: `${delay}s`,
                    }}
                  >
                    <rect
                      x={bulb.cx - 1}
                      y={bulb.socketY + 1}
                      width={3}
                      height={3}
                      fill={bulb.body}
                    />
                    <rect
                      x={bulb.cx}
                      y={bulb.socketY + 4}
                      width={1}
                      height={1}
                      fill={bulb.body}
                    />
                    <rect
                      x={bulb.cx - 1}
                      y={bulb.socketY + 1}
                      width={1}
                      height={1}
                      fill={bulb.highlight}
                    />
                    <rect
                      x={bulb.cx + 1}
                      y={bulb.socketY + 2}
                      width={1}
                      height={2}
                      fill={bulb.shadow}
                    />
                  </g>
                </g>
              );
            })}
          </svg>
        ))}
      </div>
    </div>
  );
}

const HAT_PALETTE: Record<string, string> = {
  K: "#160c14",
  R: "#d92626",
  L: "#f44336",
  S: "#99161b",
  D: "#6b0f14",
  W: "#f4f7f3",
  C: "#cbd5cf",
  G: "#8f9d95",
};

// Post-flip 64x64 Surtr coordinates (origin x=21, y=0). Do not mirror with -scale-x-100.
const HAT_ORIGIN_X = 21;
const HAT_ORIGIN_Y = 0;
const HAT_ROWS = [
  "......KKKKK........",
  "....KKLLRRRKK......",
  "...KLLRRRRRRSKK....",
  "...KLRRRRRRRRSSK...",
  "..KLLRRRRRRSDRSSK..",
  "..KLRRRRRRSSKKRSSK.",
  "..KLRRRRRRSK..KSSK.",
  "..KRRRRRRSSK..KWWK.",
  ".KKRRRRRSSSK.KWWWCK",
  "KWWWWWWWWWWWKKWWCCK",
  "KWWCWWWCWWWCK.KCCK.",
  ".KGGCGGCGGGK...KK..",
];

interface PixelRun {
  x: number;
  y: number;
  w: number;
  fill: string;
}

function compilePixelRuns(
  rows: string[],
  palette: Record<string, string>,
  originX = 0,
  originY = 0
): PixelRun[] {
  return rows.flatMap((row, rowIdx) => {
    const runs: PixelRun[] = [];
    let col = 0;
    while (col < row.length) {
      const ch = row[col];
      const fill = palette[ch];
      if (!fill) {
        col += 1;
        continue;
      }
      let end = col + 1;
      while (end < row.length && row[end] === ch) {
        end += 1;
      }
      runs.push({
        x: originX + col,
        y: originY + rowIdx,
        w: end - col,
        fill,
      });
      col = end;
    }
    return runs;
  });
}

const HAT_RECTS: PixelRun[] = compilePixelRuns(
  HAT_ROWS,
  HAT_PALETTE,
  HAT_ORIGIN_X,
  HAT_ORIGIN_Y
);

export function SurtrSantaHat({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`overflow-visible ${className ?? ""}`}
    >
      {HAT_RECTS.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  );
}

const GROUND_SNOW_BACK_PALETTE: Record<string, string> = {
  W: "#e8f0ee",
  I: "#c2d6d8",
  B: "#809aa3",
  D: "#495f69",
};

const GROUND_SNOW_FRONT_PALETTE: Record<string, string> = {
  W: "#f4f7f3",
  I: "#dce9e8",
  B: "#9eb5ba",
  D: "#5b737d",
  K: "#25363d",
};

// Post-flip 64x64 Surtr coordinates. Do not mirror with -scale-x-100.
const GROUND_SNOW_BACK_RECTS = compilePixelRuns(
  [
    "..........................................WWWW......",
    "....WWWW..............WWWWWW............WWWWWWWW....",
    "..WWWWWWWW..........WWWWWWWWWW........WWWWWWWWWWWW..",
    ".WWIIIIIIWWWWWW..WWWWWIIIIIIWWWWWWWWWWWWIIIIIIWWWW..",
    ".BBIIIIIIBBBBBBBBBBBBIIIIIIIIBBBBBBBBBBBIIIIIIIBBB..",
    "..DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD...",
  ],
  GROUND_SNOW_BACK_PALETTE,
  4,
  54
);

const GROUND_SNOW_FRONT_RECTS = compilePixelRuns(
  [
    "......WWWW....................WWWW......WWWWW...........",
    "....WWWWWWKK........KKWWWWWWWWWWWWKKKKKKKKWWWWWW...WW...",
    "..WWWWIIIIIIKKKKKKKKWWWWWWIIIIIIWWWWWWIIIIIIWWWW..WWWW..",
    ".WWIIIIIIBBBBBBBBIIIIIIIIIIBBBBBBIIIIIIIBBBBBBB....BB...",
    "..BBBBDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDB..........",
    "........DDDDDD..............DDDDDDDD....................",
  ],
  GROUND_SNOW_FRONT_PALETTE,
  2,
  57
);

export function SurtrGroundSnowBack({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      {GROUND_SNOW_BACK_RECTS.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  );
}

export function SurtrGroundSnowFront({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      {GROUND_SNOW_FRONT_RECTS.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  );
}

const SNOW_PALETTE: Record<string, string> = {
  W: "#f4f7f3",
  I: "#dce9e8",
  B: "#9eb5ba",
};

function compileSnowDrift(
  heights: string,
  drips: string,
  baseY: number,
  gridHeight: number
): PixelRun[] {
  const rows: string[] = Array.from({ length: gridHeight }, () => "");
  for (let col = 0; col < heights.length; col++) {
    const hChar = heights[col];
    const h = hChar === "." ? 0 : Number(hChar);
    const hasDrip = drips[col] === "1";
    for (let y = 0; y < gridHeight; y++) {
      let ch = ".";
      if (h > 0) {
        if (h === 1 && y === baseY - 1) {
          ch = "W";
        } else if (y >= baseY - h && y <= baseY - 2) {
          ch = "W";
        } else if (h >= 2 && y === baseY - 1) {
          ch = "I";
        } else if (y === baseY) {
          ch = hasDrip ? "I" : "B";
        } else if (hasDrip && y === baseY + 1) {
          ch = "B";
        }
      }
      rows[y] += ch;
    }
  }
  return compilePixelRuns(rows, SNOW_PALETTE);
}

const SNOW_VARIANTS = {
  "button-sm": {
    width: 52,
    height: 10,
    viewBox: "0 0 26 5",
    rects: compileSnowDrift(
      "..12333211..12232211......",
      ".....11........11.........",
      3,
      5
    ),
    baseClass: "pointer-events-none select-none absolute -top-[7px] z-10",
    defaultAlign: "left-1.5",
  },
  wide: {
    width: 272,
    height: 12,
    viewBox: "0 0 136 6",
    rects: compileSnowDrift(
      "..11223333222111112233444443332211" +
        "1111122233332221111112223333221111" +
        "1122334444332221111222333222111112" +
        "233322211112222111122111111.......",
      "......111.............111........." +
        ".........11.............111......." +
        ".......111.............11........." +
        "..11.......11.....................",
      4,
      6
    ),
    baseClass: "pointer-events-none select-none absolute -top-[9px] z-20",
    defaultAlign: "left-4",
  },
  medium: {
    width: 168,
    height: 12,
    viewBox: "0 0 84 6",
    rects: compileSnowDrift(
      "..12344443322111111122333221" +
        "1111111112223333332221111112" +
        "2333322211112221111.........",
      ".....111..............11...." +
        ".............111............" +
        "..111........11.............",
      4,
      6
    ),
    baseClass: "pointer-events-none select-none absolute -top-[9px] z-20",
    defaultAlign: "left-[18%]",
  },
  short: {
    width: 88,
    height: 10,
    viewBox: "0 0 44 5",
    rects: compileSnowDrift(
      "..11222111112233333221" + "111223332221111.......",
      ".....11........111...." + "......11..............",
      3,
      5
    ),
    baseClass: "pointer-events-none select-none absolute -top-[7px] z-20",
    defaultAlign: "right-4",
  },
  "ledge-right": {
    width: 216,
    height: 12,
    viewBox: "0 0 108 6",
    rects: compileSnowDrift(
      "..1112223333332221111122334444433221" +
        "111122233344433322211111122333322211" +
        "112233444433322211112222111111......",
      ".......111..............111........." +
        ".........111..............11........" +
        "......111...........11..............",
      4,
      6
    ),
    baseClass: "pointer-events-none select-none absolute -top-[9px] z-20",
    defaultAlign: "right-5",
  },
  "corner-left": {
    width: 112,
    height: 10,
    viewBox: "0 0 56 5",
    rects: compileSnowDrift(
      "..12233333322211112222211111" + "111112221111111.............",
      ".....111...........11......." + "......11....................",
      3,
      5
    ),
    baseClass: "pointer-events-none select-none absolute -top-[7px] z-20",
    defaultAlign: "left-5",
  },
} as const;

export function PixelSnowCap({
  variant = "short",
  alignClass,
  className,
}: {
  variant?: keyof typeof SNOW_VARIANTS;
  alignClass?: string;
  className?: string;
}) {
  const spec = SNOW_VARIANTS[variant];
  return (
    <svg
      width={spec.width}
      height={spec.height}
      viewBox={spec.viewBox}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`${spec.baseClass} ${alignClass ?? spec.defaultAlign} ${className ?? ""}`}
    >
      {spec.rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  );
}
