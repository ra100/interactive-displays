import type { BodySite, VitalChannel, WidgetPropsOf } from "@interactive-displays/core";
import type { WidgetRendererProps } from "../contract.ts";
import { noiseFor } from "../format.ts";
import { wavePath, type WaveShape } from "../instruments.ts";
import { useNow } from "../runtime.ts";
import { driftText, helixRungs, helixStrands } from "../science.ts";

// Medical instruments: a patient monitor, a body under the scanner and a genome.

const CHANNELS: Record<VitalChannel, { name: string; unit: string; shape: WaveShape; tone: string; precision: number; seconds: number }> = {
  heart: { name: "HEART", unit: "BPM", shape: "heartbeat", tone: "success", precision: 0, seconds: 5 },
  pressure: { name: "PRESSURE", unit: "MMHG", shape: "sine", tone: "primary", precision: 0, seconds: 6 },
  oxygen: { name: "O2 SAT", unit: "%", shape: "sine", tone: "info", precision: 0, seconds: 7 },
  respiration: { name: "RESP", unit: "/MIN", shape: "sine", tone: "secondary", precision: 0, seconds: 12 },
  neural: { name: "NEURAL", unit: "%", shape: "noise", tone: "accent", precision: 0, seconds: 6 },
  temperature: { name: "TEMP", unit: "C", shape: "noise", tone: "warning", precision: 1, seconds: 14 },
};

// Seconds the trace takes to pass at the rate a channel is usually read at.
const RESTING_HEART = 72;

export const BaseVitalSigns = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"vital-signs">>) => {
  const flat = props.heart <= 0;
  return (
    <div className="base-vitals" data-tone={props.tone}>
      {props.label ? <span className="base-vitals__label">{props.label}</span> : null}
      <div className="base-vitals__lanes">
        {props.channels.map((channel) => {
          const { name, unit, shape, tone, precision, seconds } = CHANNELS[channel];
          // Heart rate changes speed in steps, so a drifting number does not restart the animation all the time.
          const pace = channel === "heart" ? seconds / Math.max(0.5, Math.round((props.heart / RESTING_HEART) * 4) / 4) : seconds;
          return (
            <div key={channel} className="base-vitals__lane" data-tone={flat ? "danger" : tone}>
              <span className="base-vitals__name">{name}</span>
              <span className="base-vitals__scope" aria-hidden="true">
                <span className="base-vitals__trace" style={{ animationDuration: `${pace}s` }}>
                  <svg viewBox="0 0 200 100" preserveAspectRatio="none">
                    <path d={flat ? "M0 50H200" : wavePath(shape, `${nodeId}/${channel}`, channel === "temperature" ? 0.3 : 0.9)} vectorEffect="non-scaling-stroke" />
                  </svg>
                </span>
              </span>
              <span className="base-vitals__value">{props[channel].toFixed(precision)}</span>
              <span className="base-vitals__unit">{unit}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// The figure stands in the middle of a 200 by 200 box, facing the viewer; sites are called out to either side.
const FIGURE =
  "M100 8C107 8 111 13 111 21C111 27 108 32 105 35L105 41C108 45 118 46 125 49C131 52 133 58 134 66L138 92L142 114C143 119 138 121 136 116L129 94L123 72L121 92C121 102 124 110 123 122L118 154L116 184C116 189 122 191 121 194L109 194C107 190 108 186 107 180L105 152L101 124L99 124L95 152L93 180C92 186 93 190 91 194L79 194C78 191 84 189 84 184L82 154L77 122C76 110 79 102 79 92L77 72L71 94L64 116C62 121 57 119 58 114L62 92L66 66C67 58 69 52 75 49C82 46 92 45 95 41L95 35C92 32 89 27 89 21C89 13 93 8 100 8Z";
const VESSELS = [
  "M100 34V62M100 62C92 56 80 52 76 60L68 92L62 112M100 62C108 56 120 52 124 60L132 92L138 112",
  "M101 62C104 80 103 96 101 112M101 112C108 122 112 138 111 156L112 186M101 112C92 122 88 138 89 156L88 186",
];
const ORGANS = {
  brain: "M92 20C92 12 108 12 108 20C108 26 92 26 92 20Z",
  lungs: "M97 58C88 54 83 64 84 78C89 80 96 78 97 74ZM103 58C112 54 117 64 116 78C111 80 104 78 103 74Z",
  heart: "M101 66C105 62 110 66 107 71L102 77L98 71C96 67 99 63 101 66Z",
  liver: "M88 84C96 81 106 83 108 87C104 94 92 95 87 91Z",
  kidneys: "M91 98C88 99 88 106 91 107C94 105 94 100 91 98ZM109 98C112 99 112 106 109 107C106 105 106 100 109 98Z",
};
const RIBS = [56, 62, 68, 74, 80];

const SITES: Record<BodySite, { x: number; y: number; name: string; unit: string; value: string }> = {
  cranial: { x: 100, y: 19, name: "CRANIAL", unit: "%", value: "97" },
  cervical: { x: 100, y: 40, name: "CERVICAL", unit: "%", value: "99" },
  cardiac: { x: 103, y: 69, name: "CARDIAC", unit: "BPM", value: "72" },
  pulmonary: { x: 90, y: 68, name: "PULMONARY", unit: "L", value: "5.8" },
  hepatic: { x: 94, y: 88, name: "HEPATIC", unit: "U/L", value: "31" },
  renal: { x: 109, y: 102, name: "RENAL", unit: "ML/M", value: "104" },
  spinal: { x: 100, y: 112, name: "SPINAL", unit: "%", value: "98" },
  radial: { x: 132, y: 94, name: "RADIAL", unit: "%", value: "96" },
  femoral: { x: 88, y: 140, name: "FEMORAL", unit: "%", value: "99" },
  tibial: { x: 112, y: 168, name: "TIBIAL", unit: "%", value: "97" },
};

export const BaseBodyScan = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"body-scan">>) => {
  const now = useNow(1000);
  const shown = [...new Set([...props.sites, ...props.injured])].sort((a, b) => SITES[a].y - SITES[b].y);
  // Sites take turns left and right, so callouts never run into each other.
  const sides = [shown.filter((_, index) => index % 2 === 0), shown.filter((_, index) => index % 2 === 1)];
  return (
    <div className="base-body" data-tone={props.tone}>
      {props.label ? <span className="base-body__label">{props.label}</span> : null}
      <svg className="base-body__figure" viewBox="0 0 200 200" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        {[20, 60, 100, 140, 180].map((y) => (
          <path key={y} className="base-body__grid" d={`M50 ${y}H150`} />
        ))}
        <path className="base-body__outline" d={FIGURE} />
        <path className="base-body__bone" d="M100 36V116M84 50H116M88 118H112" />
        {RIBS.map((y, index) => (
          <path key={y} className="base-body__bone" d={`M100 ${y}C${92 - index} ${y - 3} ${85 - index * 0.4} ${y + 1} ${86 + index} ${y + 7}M100 ${y}C${108 + index} ${y - 3} ${115 + index * 0.4} ${y + 1} ${114 - index} ${y + 7}`} />
        ))}
        {VESSELS.map((path) => (
          <path key={path} className="base-body__vessel" d={path} />
        ))}
        {Object.entries(ORGANS).map(([organ, path]) => (
          <path key={organ} className="base-body__organ" data-organ={organ} d={path} />
        ))}
        {props.scan ? <path className="base-body__scan" d="M52 0H148" /> : null}
        {sides.flatMap((sites, side) =>
          sites.map((site, index) => {
            const { x, y, name, unit, value } = SITES[site];
            const row = ((index + 0.5) / sites.length) * 176 + 8;
            const left = side === 0;
            const edge = left ? 52 : 148;
            const injured = props.injured.includes(site);
            return (
              <g key={site} className="base-body__site" data-injured={injured} data-tone={injured ? "danger" : undefined}>
                <path className="base-body__leader" d={`M${edge} ${row}H${left ? 60 : 140}L${x} ${y}`} />
                <circle className="base-body__mark" cx={x} cy={y} r={injured ? 4 : 2.4} />
                <text className="base-body__name" x={edge - (left ? 2 : -2)} y={row - 1.5} textAnchor={left ? "end" : "start"}>
                  {name}
                </text>
                <text className="base-body__reading" x={edge - (left ? 2 : -2)} y={row + 8} textAnchor={left ? "end" : "start"}>
                  {`${driftText(value, `${nodeId}/${site}`, now, injured ? 0.2 : 0.02)} ${unit}`}
                </text>
              </g>
            );
          }),
        )}
      </svg>
    </div>
  );
};

const HELIX_SECONDS = { slow: 40, normal: 24, fast: 12 } as const;

export const BaseDnaHelix = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"dna-helix">>) => {
  const rungs = helixRungs(nodeId, props.pairs, props.markers);
  const strands = { a: helixStrands("a"), b: helixStrands("b") };
  const next = noiseFor(nodeId);
  const style = { animationDuration: `${HELIX_SECONDS[props.speed]}s` };
  return (
    <div className="base-helix" data-tone={props.tone}>
      {props.label ? <span className="base-helix__label">{props.label}</span> : null}
      <div className="base-helix__view" aria-hidden="true">
        <div className="base-helix__run" style={style}>
          <svg viewBox="0 0 200 100" preserveAspectRatio="none">
            <path className="base-helix__strand" data-layer="back" d={strands.a.back} vectorEffect="non-scaling-stroke" />
            <path className="base-helix__strand" data-layer="back" data-strand="b" d={strands.b.back} vectorEffect="non-scaling-stroke" />
            {[0, 100].flatMap((offset) =>
              rungs.map((rung, index) => {
                const x = rung.x + offset;
                return (
                  <g key={`${offset}-${index}`} className="base-helix__rung" data-base={rung.base} data-marked={rung.marked} opacity={0.45 + 0.55 * Math.abs(rung.near)}>
                    <path d={`M${x} ${rung.a}V50`} vectorEffect="non-scaling-stroke" />
                    <path data-partner="true" d={`M${x} 50V${rung.b}`} vectorEffect="non-scaling-stroke" />
                    {/* A line with no length and a round cap is a dot that stays round however the box is stretched. */}
                    <path className="base-helix__node" d={`M${x} ${rung.a}h0M${x} ${rung.b}h0`} vectorEffect="non-scaling-stroke" />
                  </g>
                );
              }),
            )}
            <path className="base-helix__strand" d={strands.a.front} vectorEffect="non-scaling-stroke" />
            <path className="base-helix__strand" data-strand="b" d={strands.b.front} vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      </div>
      {props.sequence ? (
        <div className="base-helix__sequence" aria-hidden="true">
          <div className="base-helix__run" style={style}>
            {[...rungs, ...rungs].map((rung, index) => (
              <span key={index} className="base-helix__pair" data-marked={rung.marked} data-dim={next(index % rungs.length) > 0.7}>
                <span>{rung.base}</span>
                <span>{rung.partner}</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};
