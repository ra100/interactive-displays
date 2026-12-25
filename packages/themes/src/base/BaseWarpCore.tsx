import { seedOf, wander, type WidgetPropsOf } from "@interactive-displays/core";
import { type CSSProperties, useMemo } from "react";
import type { WidgetRendererProps } from "../contract.ts";
import { clamp } from "../instruments.ts";
import { useNow } from "../runtime.ts";
import { type Box, type Callout, coreLayout } from "../strategy.ts";
import { useBox } from "./useBox.ts";

// A warp core close up. Pulses and plasma run in CSS at a pace set by the level; the readings called out follow the
// level and the shared ticker.

const FIGURE_MS = 500;
const PULSE_SECONDS = { slowest: 4, fastest: 0.8 };
const FAILING_BELOW = 50;

const CALLOUTS: Record<Callout["id"], { name: string; unit: string; read: (level: number, containment: number, swing: number) => string }> = {
  matter: { name: "Matter injector", unit: "%", read: (level, _, swing) => Math.min(100, level * 0.96 + swing * 3).toFixed(1) },
  deuterium: { name: "Deuterium flow", unit: "kg/s", read: (level, _, swing) => (level * 0.42 + swing).toFixed(2) },
  upper: { name: "Upper constrictors", unit: "MG", read: (level, containment, swing) => (containment * 3.1 + level + swing * 4).toFixed(0) },
  crystal: { name: "Dilithium matrix", unit: "MK", read: (level, _, swing) => (level * 0.028 + 0.2 + swing * 0.05).toFixed(2) },
  lower: { name: "Lower constrictors", unit: "MG", read: (level, containment, swing) => (containment * 3.1 + level + swing * 4).toFixed(0) },
  conduit: { name: "Plasma conduits", unit: "TW", read: (level, _, swing) => (level * 17.5 + swing * 20).toFixed(0) },
  antimatter: { name: "Antimatter injector", unit: "%", read: (level, _, swing) => Math.min(100, level * 0.96 + swing * 3).toFixed(1) },
  field: { name: "Containment field", unit: "%", read: (_, containment) => containment.toFixed(1) },
};

type CoreProps = WidgetRendererProps<WidgetPropsOf<"warp-core">>;

export const BaseWarpCore = ({ props, nodeId, ...rest }: CoreProps) => {
  const [ref, box] = useBox();
  const failing = props.containment < FAILING_BELOW;
  return (
    <div className="base-station base-core" data-tone={props.tone} data-failing={failing} style={{ "--glow": (0.3 + (clamp(props.level) / 100) * 0.7).toFixed(2) } as CSSProperties}>
      {props.label ? <span className="base-station__label">{props.label}</span> : null}
      <div ref={ref} className="base-map__view">
        {box ? <Core {...rest} props={props} nodeId={nodeId} box={box} /> : null}
      </div>
    </div>
  );
};

const Core = ({ props, nodeId, box }: CoreProps & { box: Box }) => {
  const now = useNow(FIGURE_MS);
  const core = useMemo(() => coreLayout(box, props.coils, props.callouts), [box, props.coils, props.callouts]);
  const { middle, chamber, injector, tube, conduit, font } = core;
  // The beat keeps its pace while the level drifts by a point or two, or the pulses would jump.
  const drive = clamp(props.level) / 100;
  const pace = Math.round(drive * 10) / 10;
  const period = PULSE_SECONDS.slowest - (PULSE_SECONDS.slowest - PULSE_SECONDS.fastest) * pace;
  const failing = props.containment < FAILING_BELOW;
  const beat = (delay: number): CSSProperties => ({ animationDuration: `${period.toFixed(2)}s`, animationDelay: `${delay.toFixed(2)}s` });
  const { width: cw, height: ch } = chamber;
  const block = (y: number) => (
    <g key={y} transform={`translate(${middle.x} ${y})`}>
      <rect className="base-core__casing" x={-injector.width} y={-injector.height / 2} width={injector.width * 2} height={injector.height} rx={injector.height * 0.2} />
      {[-0.55, 0, 0.55].map((share) => (
        <rect key={share} className="base-core__light" style={beat(-period)} x={injector.width * share - injector.width * 0.18} y={-injector.height * 0.22} width={injector.width * 0.36} height={injector.height * 0.44} rx={injector.height * 0.1} />
      ))}
    </g>
  );
  return (
    <svg viewBox={`0 0 ${box.width} ${box.height}`} style={{ "--font": `${font.toFixed(1)}px` } as CSSProperties} aria-hidden="true">
      {[-1, 1].map((side) => {
        const y = middle.y + side * conduit.offset;
        return (
          <g key={side} data-tone="accent">
            <path className="base-core__pipe" strokeWidth={conduit.thickness} d={`M0 ${y}H${box.width}`} />
            <path className="base-core__plasma" strokeWidth={conduit.thickness * 0.4} strokeDasharray={`${font * 1.4} ${font * 1.1}`} style={{ "--run": `${-font * 2.5}px`, animationDuration: `${(period * 0.5).toFixed(2)}s` } as CSSProperties} d={`M${middle.x} ${y}H0M${middle.x} ${y}H${box.width}`} />
          </g>
        );
      })}
      <rect className="base-core__tube" x={middle.x - tube} y={injector.height / 2} width={tube * 2} height={box.height - injector.height} />
      {core.coils.map((coil) => (
        <g key={`${coil.upper}/${coil.reach}`} transform={`translate(${middle.x} ${coil.y.toFixed(1)})`}>
          <rect className="base-core__casing" x={-coil.width} y={-coil.height / 2} width={coil.width * 2} height={coil.height} rx={coil.height * 0.3} />
          <rect className="base-core__light" style={beat((coil.reach - 1) * period)} x={-coil.width * 0.72} y={-coil.height * 0.24} width={coil.width * 1.44} height={coil.height * 0.48} rx={coil.height * 0.24} />
        </g>
      ))}
      {block(injector.height / 2 + 1)}
      {block(box.height - injector.height / 2 - 1)}
      <g transform={`translate(${middle.x} ${middle.y})`}>
        <path className="base-core__chamber" d={`M${-cw * 0.62} ${-ch}H${cw * 0.62}L${cw} ${-ch * 0.45}V${ch * 0.45}L${cw * 0.62} ${ch}H${-cw * 0.62}L${-cw} ${ch * 0.45}V${-ch * 0.45}Z`} />
        <circle className="base-core__field" {...(failing ? { "data-tone": "danger" } : {})} r={Math.min(cw, ch) * 0.86} />
        <circle className="base-core__glow" style={beat(0)} r={Math.min(cw, ch) * 0.7} />
        <path className="base-core__crystal" d={CRYSTAL} transform={`scale(${Math.min(cw, ch) * 0.52})`} vectorEffect="non-scaling-stroke" />
        <path className="base-core__facets" d={FACETS} transform={`scale(${Math.min(cw, ch) * 0.52})`} vectorEffect="non-scaling-stroke" />
      </g>
      {core.callouts.map(({ id, side, at, turn, y }, index) => {
        const { name, unit, read } = CALLOUTS[id];
        const edge = side < 0 ? 0 : box.width;
        const text = { x: edge, textAnchor: side < 0 ? ("start" as const) : ("end" as const) };
        const swing = (wander(seedOf(`${nodeId}/${id}`), now / 2400) - 0.5) * 2;
        return (
          <g key={id} className="base-core__callout" data-tone={failing && (id === "field" || id === "upper" || id === "lower") ? "danger" : index % 4 < 2 ? props.tone : "secondary"}>
            <path className="base-core__leader" d={`M${at.x} ${at.y}L${turn} ${y}H${edge}`} />
            <circle className="base-core__pin" cx={at.x} cy={at.y} r={font * 0.2} />
            <text {...text} className="base-core__name" y={y - font * 0.45}>
              {name}
            </text>
            <text {...text} className="base-core__reading" y={y + font * 1.5}>
              {read(props.level, props.containment, swing)}
              <tspan className="base-core__unit" dx={font * 0.3}>
                {unit}
              </tspan>
            </text>
          </g>
        );
      })}
    </svg>
  );
};

// A cut crystal, one unit from the middle to its points, and the edges between its facets.
const CRYSTAL = "M0 -1L.62 -.35V.35L0 1L-.62 .35V-.35Z";
const FACETS = "M0 -1L.19 -.2L.62 -.35M0 -1L-.25 -.1L-.62 -.35M.19 -.2L-.25 -.1L-.12 .4L.25 .3ZM0 1L-.12 .4L-.62 .35M0 1L.25 .3L.62 .35";
