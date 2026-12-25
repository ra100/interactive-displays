import type { Tone, WidgetPropsOf } from "@interactive-displays/core";
import { type CSSProperties, useId, useMemo } from "react";
import type { WidgetRendererProps } from "../contract.ts";
import { aheadOf, curveAt, type Fleet, fleetProgress, mapPlan } from "../strategy.ts";
import { useBox } from "./useBox.ts";

// The strategic map: held space with its borders, the neutral zone, star systems and the war plan. Laid out once for
// its box; only the fleets under way move with the plan's progress.

const OTHERS: readonly Tone[] = ["secondary", "accent", "success", "primary", "info"];
const OPPONENT: Tone = "danger";

// Us in the widget's own tone, the opponent in danger, and the rest in tones neither of them has.
const tonesOf = (own: Tone, count: number): Tone[] => {
  const rest = OTHERS.filter((tone) => tone !== own);
  return Array.from({ length: count }, (_, index) => (index === 0 ? own : index === 1 ? OPPONENT : (rest[(index - 2) % rest.length] ?? "neutral")));
};

const LETTERS = "ABCDEFGH";
const SECTORS = 8;

const statusOf = (fleet: Fleet, done: number): string => (!fleet.move ? "On post" : done <= 0.02 ? "Holding" : done >= 0.98 ? "Engaged" : "Moving");

export const BaseTacticalMap = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"tactical-map">>) => {
  const [ref, box] = useBox();
  const hatch = useId();
  const { factions, systems, plan, fleets, contested, neutralZone } = props;
  // Props are parsed anew on every live value, so the lists are compared by what they say.
  const names = JSON.stringify([factions, systems]);
  const map = useMemo(() => {
    if (!box) return undefined;
    const [powers, stars] = JSON.parse(names) as [string[], string[]];
    return mapPlan(nodeId, { factions: powers, systems: stars, plan, fleets, contested, neutralZone }, box);
  }, [nodeId, names, plan, fleets, contested, neutralZone, box]);
  if (!box || !map) {
    // The same boxes, still empty, so the drawing is measured at the size it will have.
    return (
      <div className="base-station base-map" data-tone={props.tone}>
        {props.label ? <span className="base-station__label">{props.label}</span> : null}
        <div className="base-station__body">
          <div ref={ref} className="base-map__view" />
          <div className="base-station__list" />
        </div>
      </div>
    );
  }
  const tones = tonesOf(props.tone, factions.length);
  const { font } = map;
  const progress = map.fleets.map((_, index) => fleetProgress(index % Math.max(1, fleets), fleets, props.progress));
  const listed = map.fleets.filter((fleet) => plan === "none" || fleet.move).slice(0, 8);
  return (
    <div className="base-station base-map" data-tone={props.tone}>
      {props.label ? <span className="base-station__label">{props.label}</span> : null}
      <div className="base-station__body">
        <div ref={ref} className="base-map__view">
          {/* A new box is a new drawing, or fleets would glide over from where the old one had them. */}
          <svg key={`${box.width}/${box.height}`} viewBox={`0 0 ${box.width} ${box.height}`} style={{ "--font": `${font.toFixed(1)}px` } as CSSProperties} aria-hidden="true">
            <defs>
              <pattern id={hatch} width={font * 0.6} height={font * 0.6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <path className="base-map__hatch" d={`M0 0V${font}`} />
              </pattern>
            </defs>
            <g className="base-map__grid">
              {Array.from({ length: SECTORS }, (_, index) => {
                const x = (index / SECTORS) * box.width;
                const y = (index / SECTORS) * box.height;
                return (
                  <g key={index}>
                    {index > 0 ? <path d={`M${x} 0V${box.height}M0 ${y}H${box.width}`} /> : null}
                    <text x={x + font * 0.3} y={box.height - font * 0.3}>
                      {index + 1}
                    </text>
                    {index < SECTORS - 1 ? (
                      <text x={font * 0.3} y={y + font * 0.9}>
                        {LETTERS[index]}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </g>
            {map.territories.map((territory) => (
              <path key={territory.faction} className="base-map__space" data-tone={tones[territory.faction]} data-side={territory.faction < 2} d={territory.path} />
            ))}
            {map.zone ? (
              <g data-tone="warning">
                <path className="base-map__zone" d={map.zone} fill={`url(#${hatch})`} />
              </g>
            ) : null}
            {map.systems.map((system) => (
              <g key={system.name} className="base-map__system" data-tone={system.contested ? "warning" : tones[system.faction]} data-contested={system.contested} transform={`translate(${system.x.toFixed(1)} ${system.y.toFixed(1)})`}>
                {system.contested ? <circle className="base-map__ring" r={font * 0.8} /> : null}
                <circle className="base-map__star" r={font * 0.26} />
                <text x={system.side * font * 0.7} y={font * 0.3} textAnchor={system.side < 0 ? "end" : "start"}>
                  {system.name}
                </text>
              </g>
            ))}
            {map.territories.map((territory) =>
              territory.share > 0 ? (
                <text key={territory.faction} className="base-map__power" data-tone={tones[territory.faction]} x={territory.label.x} y={territory.label.y + font * 0.33 * territory.label.scale} style={{ fontSize: font * territory.label.scale }} textAnchor="middle">
                  {factions[territory.faction]}
                </text>
              ) : null,
            )}
            {map.fleets.map((fleet, index) => {
              const { from, move } = fleet;
              const at = move ? curveAt(from, move.via, move.to, progress[index] ?? 0) : from;
              const heading = move ? Math.atan2(move.to.y - move.via.y, move.to.x - move.via.x) * (180 / Math.PI) : 0;
              const size = font * 0.62;
              // An objective is named ahead of its arrow and a fleet behind itself, so the two never meet.
              const ahead = aheadOf(fleet);
              return (
                <g key={`${fleet.side}/${fleet.name}/${index}`} data-tone={fleet.side === "ours" ? props.tone : OPPONENT}>
                  {move ? (
                    <>
                      <path className="base-map__order" d={`M${from.x} ${from.y}Q${move.via.x} ${move.via.y} ${move.to.x} ${move.to.y}`} />
                      <path className="base-map__head" transform={`translate(${move.to.x} ${move.to.y}) rotate(${heading})`} d={`M${size} 0L${-size} ${size * 0.9}L${-size * 0.5} 0L${-size} ${-size * 0.9}Z`} />
                      {map.named ? (
                        <text className="base-map__objective" x={move.to.x + ahead * font * 1.1} textAnchor={ahead < 0 ? "end" : "start"} y={move.to.y + font * 0.3}>
                          {move.objective}
                        </text>
                      ) : null}
                    </>
                  ) : null}
                  <g className="base-map__fleet" transform={`translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`}>
                    <path d={fleet.side === "ours" ? `M0 ${-size}L${size} ${size}L0 ${size * 0.45}L${-size} ${size}Z` : `M0 ${-size}L${size} 0L0 ${size}L${-size} 0Z`} />
                    {map.named ? (
                      <text x={-ahead * font} y={font * 0.3} textAnchor={ahead < 0 ? "start" : "end"}>
                        {fleet.name}
                      </text>
                    ) : null}
                  </g>
                </g>
              );
            })}
          </svg>
        </div>
        <div className="base-station__list" style={{ "--rows": factions.length + listed.length } as CSSProperties}>
          {map.territories.map((territory) => (
            <div key={territory.faction} className="base-station__row" data-tone={tones[territory.faction]}>
              <span>{factions[territory.faction]}</span>
              <span className="base-station__bar">
                <span style={{ transform: `scaleX(${(territory.share / 100).toFixed(3)})` }} />
              </span>
              <span>{Math.round(territory.share)}%</span>
            </div>
          ))}
          {listed.map((fleet) => {
            const done = progress[map.fleets.indexOf(fleet)] ?? 0;
            return (
              <div key={`${fleet.side}/${fleet.name}`} className="base-station__row" data-tone={fleet.side === "ours" ? props.tone : OPPONENT}>
                <span>{fleet.name}</span>
                <span>{fleet.move ? fleet.move.objective : "Border"}</span>
                <span>{statusOf(fleet, done)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
