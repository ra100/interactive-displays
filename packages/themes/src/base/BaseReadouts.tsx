import type { WidgetPropsOf } from "@interactive-displays/core";
import type { CSSProperties } from "react";
import type { WidgetRendererProps } from "../contract.ts";
import { DRIFT, dividerBlocks, driftLevel, driftText, flaggedRows, rowCode } from "../science.ts";
import { useNow } from "../runtime.ts";

// Dense readouts and the lines between sections.

const DRIFT_MS = 500;

export const BaseReadoutList = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"readout-list">>) => {
  const drift = DRIFT[props.activity];
  const now = useNow(drift === 0 ? null : DRIFT_MS);
  const flagged = flaggedRows(nodeId, props.rows.length, props.flagged);
  const lines = Math.ceil(props.rows.length / props.columns);
  return (
    <div className="base-list" data-columns={props.columns} data-tone={props.tone} data-bars={props.bars} data-length={lines >= 7 ? "long" : lines >= 4 ? "medium" : "short"}>
      {props.label ? <span className="base-list__label">{props.label}</span> : null}
      <div className="base-list__rows" style={{ "--lines": lines, "--half-lines": Math.ceil(lines / 2), "--columns": props.columns } as CSSProperties}>
        {props.rows.map(([name = "", value = "", unit = "", level], index) => {
          const key = `${nodeId}/${index}`;
          // A row with a level of its own (one that follows a live value) says exactly what it is given.
          const own = level === undefined ? drift : 0;
          const fill = level ? Math.min(1, Math.max(0, Number(level) / 100 || 0)) : driftLevel(key, now, own);
          return (
            <div key={index} className="base-list__row" {...(flagged.has(index) ? { "data-tone": "danger", "data-flagged": true } : {})}>
              <span className="base-list__cells">
                <span className="base-list__code" aria-hidden="true">
                  {rowCode(key)}
                </span>
                <span className="base-list__name">{name}</span>
                {props.bars ? (
                  <span className="base-list__bar" aria-hidden="true">
                    <span className="base-list__fill" style={{ transform: `scaleX(${(flagged.has(index) && !level ? 1 : fill).toFixed(3)})` }} />
                  </span>
                ) : null}
                <span className="base-list__value">{driftText(value, key, now, own, unit === "%" ? 100 : undefined)}</span>
                <span className="base-list__unit">{unit}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const PILLS = 14;

/*
 * A divider is drawn lying down, in logical directions only; in a box taller than it is wide the CSS turns its
 * writing mode, which stands the whole drawing up. An s-curve is a lead bar on one edge, a step and a tail bar on
 * the other edge.
 */
export const BaseDivider = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"divider">>) => {
  const style = { "--at": `${props.at}%` } as CSSProperties;
  const label = props.label ? <span className="base-divider__label">{props.label}</span> : null;
  const code = props.code ? <span className="base-divider__code">{props.code}</span> : null;
  return (
    <div className="base-divider" data-shape={props.shape} data-flip={props.flip} data-tone={props.tone} style={style} role="separator">
      {props.shape === "blocks" ? (
        <>
          {label}
          {dividerBlocks(nodeId).map((block, index) => (
            <span key={index} className="base-divider__block" data-thin={block.thin} data-tone={index % 3 === 1 ? props.toneEnd : undefined} style={{ flexGrow: block.span }} />
          ))}
          {code}
        </>
      ) : props.shape === "pills" ? (
        <>
          {label}
          <span className="base-divider__lead" />
          {Array.from({ length: PILLS }, (_, index) => (
            <span key={index} className="base-divider__pill" data-tone={index % 4 === 3 ? props.toneEnd : undefined} />
          ))}
          {code}
        </>
      ) : (
        <>
          <span className="base-divider__lead" />
          <span className="base-divider__step" aria-hidden="true">
            <span className="base-divider__down" />
            <span className="base-divider__up" />
          </span>
          <span className="base-divider__tail" data-tone={props.toneEnd} />
          {label}
          {code}
        </>
      )}
    </div>
  );
};
