import type { WidgetPropsOf } from "@interactive-displays/core";
import { useMemo } from "react";
import type { WidgetRendererProps } from "../contract.ts";
import { noiseFor } from "../format.ts";
import { bearingText, starField } from "../instruments.ts";
import { useNow } from "../runtime.ts";
import {
  compositionOf,
  contourPaths,
  driftText,
  fieldSources,
  moleculeModel,
  orbitsOf,
  planetAt,
  planetName,
  SWEEP_ARC,
  spectrogramPaths,
  surfaceGrid,
  sweepContacts,
  turnedAtoms,
} from "../science.ts";

// Science and space scans: compounds, fields, signals, star systems and what the sensors see ahead. Drawings
// that only depend on the node are worked out once; what moves runs on CSS or the shared ticker.

const FRAME_MS = 50;
const TURN_SECONDS = { slow: 36, normal: 20, fast: 9 } as const;

export const BaseMolecule = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"molecule">>) => {
  const now = useNow(FRAME_MS);
  const model = useMemo(() => moleculeModel(nodeId, props.atoms), [nodeId, props.atoms]);
  const seconds = TURN_SECONDS[props.speed];
  const atoms = turnedAtoms(model, (((now / 1000) % seconds) / seconds) * Math.PI * 2);
  const order = atoms.map((atom, index) => ({ ...atom, index })).sort((a, b) => a.depth - b.depth);
  const composition = compositionOf(model);
  return (
    <div className="base-molecule" data-tone={props.tone}>
      {props.label ? <span className="base-molecule__label">{props.label}</span> : null}
      <div className="base-molecule__body">
        <svg className="base-molecule__model" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          {model.bonds.map((bond, index) => {
            const from = atoms[bond.from];
            const to = atoms[bond.to];
            if (!from || !to) return null;
            return <path key={index} className="base-molecule__bond" data-double={bond.double} d={`M${from.x.toFixed(2)} ${from.y.toFixed(2)}L${to.x.toFixed(2)} ${to.y.toFixed(2)}`} opacity={0.55 + (from.depth + to.depth) * 0.2} />;
          })}
          {order.map((atom) => (
            <g key={atom.index} className="base-molecule__atom" data-element={atom.element} opacity={0.72 + atom.depth * 0.28}>
              <circle cx={atom.x} cy={atom.y} r={(atom.element === "H" ? 2.6 : 4.2) * (1 + atom.depth * 0.22)} />
              {atom.element === "H" ? null : (
                <text x={atom.x} y={atom.y + 1.7} textAnchor="middle">
                  {atom.element}
                </text>
              )}
            </g>
          ))}
        </svg>
        {props.composition ? (
          <div className="base-molecule__table">
            {composition.map(({ element, count, share }) => (
              <div key={element} className="base-molecule__row" data-element={element}>
                <span className="base-molecule__symbol">{element}</span>
                <span className="base-molecule__bar" aria-hidden="true">
                  <span style={{ transform: `scaleX(${share.toFixed(3)})` }} />
                </span>
                <span className="base-molecule__count">{count}</span>
                <span className="base-molecule__share">{(share * 100).toFixed(1)}%</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
};

export const BaseFieldMap = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"field-map">>) => {
  const now = useNow(1000);
  const { view, sources, detail } = props;
  const drawing = useMemo(
    () => (view === "contour" ? { contours: contourPaths(nodeId, sources, detail), peaks: fieldSources(nodeId, sources) } : { ...surfaceGrid(nodeId, sources) }),
    [nodeId, view, sources, detail],
  );
  const peaks = "peaks" in drawing ? drawing.peaks : drawing.wells;
  const next = noiseFor(`${nodeId}/peak`);
  return (
    <div className="base-field" data-tone={props.tone} data-view={view}>
      {props.label ? <span className="base-field__label">{props.label}</span> : null}
      <div className="base-field__map">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {"contours" in drawing
            ? drawing.contours.map((path, index) => (
                <path key={index} className="base-field__contour" data-high={index >= detail * 0.65} d={path} vectorEffect="non-scaling-stroke" style={{ animationDelay: `${(index / detail) * 3 - 3}s` }} />
              ))
            : drawing.lines.map((line, index) => <path key={index} className="base-field__line" d={line.path} vectorEffect="non-scaling-stroke" opacity={0.3 + line.near * 0.6} />)}
        </svg>
        {view === "contour" ? <span className="base-field__sweep" aria-hidden="true" /> : null}
        {peaks.map((peak, index) => (
          <span key={index} className="base-field__peak" style={{ left: `${peak.x.toFixed(1)}%`, top: `${peak.y.toFixed(1)}%` }} data-side={peak.x > 70 ? "left" : "right"}>
            <span className="base-field__reading">
              {driftText((12 + next(index) * 80).toFixed(1), `${nodeId}/${index}`, now, 0.05)}
              {props.unit ? ` ${props.unit}` : ""}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
};

const SCROLL_SECONDS = { slow: 60, normal: 32, fast: 14 } as const;

export const BaseSpectrogram = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"spectrogram">>) => {
  const { width, paths } = useMemo(() => spectrogramPaths(nodeId, props.bands), [nodeId, props.bands]);
  return (
    <div className="base-spectrogram" data-tone={props.tone}>
      {props.label ? <span className="base-spectrogram__label">{props.label}</span> : null}
      <div className="base-spectrogram__view" aria-hidden="true">
        <span className="base-spectrogram__scale">
          <span>{props.to ?? ""}</span>
          <span>{props.from ?? ""}</span>
        </span>
        <span className="base-spectrogram__cells">
          <span className="base-spectrogram__run" style={{ animationDuration: `${SCROLL_SECONDS[props.speed]}s` }}>
            <svg viewBox={`0 0 ${width * 2} ${props.bands}`} preserveAspectRatio="none">
              {paths.map((path, level) => (
                <path key={level} data-level={level} d={path} />
              ))}
            </svg>
          </span>
        </span>
      </div>
    </div>
  );
};

const BELT_ROCKS = 90;

export const BaseStarSystem = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"star-system">>) => {
  const now = useNow(FRAME_MS * 2);
  const orbits = useMemo(() => orbitsOf(nodeId, props.planets), [nodeId, props.planets]);
  const stars = useMemo(() => starField(nodeId, 70), [nodeId]);
  const next = noiseFor(`${nodeId}/belt`);
  const middle = orbits[Math.floor(props.planets / 2)];
  const inner = orbits[Math.max(0, Math.floor(props.planets / 2) - 1)];
  // The belt runs between the middle orbit and the one inside it; the habitable zone around the third planet.
  const belt = middle && inner ? { rx: (middle.rx + inner.rx) / 2, ry: (middle.ry + inner.ry) / 2 } : undefined;
  const zone = orbits[Math.min(2, orbits.length - 1)];
  return (
    <div className="base-system" data-tone={props.tone}>
      {props.label ? <span className="base-system__label">{props.label}</span> : null}
      <div className="base-system__view">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {stars.map((star, index) => (
            <path key={index} className="base-system__star" data-bright={star.bright} d={`M${star.x.toFixed(2)} ${star.y.toFixed(2)}h0`} vectorEffect="non-scaling-stroke" />
          ))}
          <path className="base-system__axis" d="M2 50H98M50 6V94" vectorEffect="non-scaling-stroke" />
          {props.habitable && zone ? <ellipse className="base-system__zone" cx="50" cy="50" rx={zone.rx} ry={zone.ry} vectorEffect="non-scaling-stroke" /> : null}
          {props.belt && belt
            ? Array.from({ length: BELT_ROCKS }, (_, index) => {
                const angle = (index / BELT_ROCKS) * Math.PI * 2 + next(index) * 0.06;
                const reach = 0.96 + next(index + 200) * 0.08;
                return <path key={index} className="base-system__rock" d={`M${(50 + Math.cos(angle) * belt.rx * reach).toFixed(2)} ${(50 + Math.sin(angle) * belt.ry * reach).toFixed(2)}h0`} vectorEffect="non-scaling-stroke" />;
              })
            : null}
          {orbits.map((orbit, index) => (
            <ellipse key={index} className="base-system__orbit" data-target={props.target === index + 1} cx="50" cy="50" rx={orbit.rx} ry={orbit.ry} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <span className="base-system__sun" aria-hidden="true" />
        {orbits.map((orbit, index) => {
          const { x, y, near } = planetAt(orbit, now);
          const target = props.target === index + 1;
          return (
            <span
              key={index}
              className="base-system__planet"
              data-target={target}
              data-side={x > 80 ? "left" : "right"}
              data-kind={index % 4}
              style={{ left: `${x.toFixed(2)}%`, top: `${y.toFixed(2)}%`, zIndex: near > 0 ? 3 : 1, fontSize: `calc(${orbit.size.toFixed(2)} * var(--u))` }}
            >
              <span className="base-system__tag">
                <span>{planetName(props.star, index)}</span>
                <span className="base-system__distance">{orbit.distance} AU</span>
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
};

const RINGS = [0.25, 0.5, 0.75, 1];
const SPOKES = [-72, -48, -24, 0, 24, 48, 72];
const SWEEP_SECONDS = 6;

const onFan = (degrees: number, share: number) => {
  const radians = (degrees * Math.PI) / 180;
  return `${(100 + Math.sin(radians) * share * 94).toFixed(2)} ${(100 - Math.cos(radians) * share * 94).toFixed(2)}`;
};

export const BaseSensorSweep = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"sensor-sweep">>) => {
  const contacts = sweepContacts(nodeId, props.contacts, props.hostile);
  const reach = (share: number) => String(Number((props.range * share).toPrecision(3)));
  return (
    <div className="base-sweep" data-tone={props.tone}>
      {props.label ? <span className="base-sweep__label">{props.label}</span> : null}
      <div className="base-sweep__body">
        <svg className="base-sweep__fan" viewBox="0 0 200 104" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <path className="base-sweep__field" d={`M100 100L${onFan(-SWEEP_ARC, 1)}A94 94 0 0 1 ${onFan(SWEEP_ARC, 1)}Z`} />
          {RINGS.map((ring) => (
            <g key={ring}>
              <path className="base-sweep__ring" d={`M${onFan(-SWEEP_ARC, ring)}A${94 * ring} ${94 * ring} 0 0 1 ${onFan(SWEEP_ARC, ring)}`} />
              <text className="base-sweep__range" x="101.5" y={100 - 94 * ring + 5}>
                {reach(ring)}
              </text>
            </g>
          ))}
          {SPOKES.map((spoke) => (
            <path key={spoke} className="base-sweep__spoke" d={`M${onFan(spoke, 0.08)}L${onFan(spoke, 1)}`} />
          ))}
          {props.sweep ? (
            <g className="base-sweep__arm" style={{ animationDuration: `${SWEEP_SECONDS}s` }}>
              <path className="base-sweep__wedge" d={`M100 100L${onFan(-9, 1)}A94 94 0 0 1 ${onFan(0, 1)}Z`} />
              <path className="base-sweep__line" d={`M100 100L${onFan(0, 1)}`} />
            </g>
          ) : null}
          {contacts.map((contact) => (
            <g key={contact.id} className="base-sweep__contact" data-tone={contact.hostile ? "danger" : undefined}>
              <path d={contact.hostile ? `M${contact.x} ${contact.y - 3}l3 5h-6Z` : `M${contact.x - 2} ${contact.y - 2}h4v4h-4Z`} style={{ animationDelay: `${contact.at * SWEEP_SECONDS - SWEEP_SECONDS * 2}s`, animationDuration: `${SWEEP_SECONDS}s` }} />
              <text x={contact.x + 4} y={contact.y + 1.6}>
                {contact.id}
              </text>
            </g>
          ))}
        </svg>
        {contacts.length > 0 ? (
          <div className="base-sweep__list">
            {contacts.map((contact) => (
              <div key={contact.id} className="base-sweep__row" data-tone={contact.hostile ? "danger" : undefined}>
                <span>{contact.id}</span>
                <span>{bearingText(contact.bearing)}</span>
                <span>
                  {reach(contact.distance)} {props.unit}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
};
