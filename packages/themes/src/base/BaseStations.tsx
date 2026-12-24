import type { WidgetPropsOf } from "@interactive-displays/core";
import { type CSSProperties, useMemo } from "react";
import type { WidgetRendererProps } from "../contract.ts";
import { useNow } from "../runtime.ts";
import { beamSpecks, deckContacts, drawOf, feedsOf, integrityOf, logLines, padsOf, patternsOf, roomsOf } from "../stations.ts";

// Ship stations: the transporter, the power grid, a deck from above and the running log. Beams and energy move in
// CSS; figures and positions follow the shared ticker.

const FIGURE_MS = 500;
const WALK_MS = 250;

// Someone standing on a pad, feet at the origin, 58 high.
const FIGURE =
  "M0 -58c3.2 0 5 2.4 5 5.6s-1.8 6.4-5 6.4s-5-3.2-5-6.4s1.8-5.6 5-5.6ZM-3 -44.6h6l6.4 2.6l2.6 21.4l-3 .6l-3.4-15.4l-.6 15l1.4 20.4h-5.6l-1.8-18.4l-1.8 18.4h-5.6l1.4-20.4l-.6-15l-3.4 15.4l-3-.6l2.6-21.4Z";

const Label = ({ text }: { text: string | undefined }) => (text ? <span className="base-station__label">{text}</span> : null);

export const BaseTransporter = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"transporter">>) => {
  const now = useNow(FIGURE_MS);
  const pads = useMemo(() => padsOf(props.pads), [props.pads]);
  const patterns = useMemo(() => patternsOf(nodeId, props.pads, props.occupied, props.failing), [nodeId, props.pads, props.occupied, props.failing]);
  const specks = useMemo(() => pads.map((pad) => beamSpecks(nodeId, pad.index)), [nodeId, pads]);
  const there = props.progress / 100;
  return (
    <div className="base-station base-pads" data-tone={props.tone}>
      <Label text={props.label} />
      <div className="base-station__body">
        <svg className="base-station__drawing base-pads__platform" viewBox="0 0 200 130" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <ellipse className="base-pads__deck" cx={100} cy={102} rx={98} ry={26} />
          <ellipse className="base-pads__edge" cx={100} cy={98} rx={98} ry={26} />
          <ellipse className="base-pads__edge" cx={100} cy={98} rx={42} ry={9} />
          {pads.map((pad, order) => {
            const pattern = patterns.find((each) => each.pad === pad.index);
            const size = 0.88 + pad.depth * 0.24;
            return (
              <g key={pad.index} transform={`translate(${pad.x.toFixed(2)} ${pad.y.toFixed(2)})`} {...(pattern?.failing ? { "data-tone": "danger" } : {})}>
                <ellipse className="base-pads__pad" data-used={pattern !== undefined} rx={15 * size} ry={4.6 * size} />
                <ellipse className="base-pads__edge" rx={10 * size} ry={3 * size} />
                {pattern ? (
                  <g transform={`scale(${size.toFixed(3)})`}>
                    <path className="base-pads__figure" data-failing={pattern.failing} d={FIGURE} style={{ opacity: there * (pattern.failing ? 0.6 : 1) }} />
                    {props.beam ? (
                      <g className="base-pads__beam" style={{ opacity: 0.35 + (1 - there) * 0.65 }}>
                        <path className="base-pads__column" d="M-11 0V-70H11V0Z" />
                        {(specks[order] ?? []).map((speck, index) => (
                          <path
                            key={index}
                            className="base-pads__speck"
                            d={`M${speck.x.toFixed(1)} ${speck.y.toFixed(1)}v${(-speck.length).toFixed(1)}`}
                            style={{ animationDelay: `${(-speck.at * 1.6).toFixed(2)}s` }}
                          />
                        ))}
                      </g>
                    ) : null}
                  </g>
                ) : null}
              </g>
            );
          })}
        </svg>
        {patterns.length > 0 ? (
          <div className="base-station__list" style={{ "--rows": patterns.length + 1 } as CSSProperties}>
            <div className="base-station__row">
              <span>Buffer</span>
              <span className="base-station__bar">
                <span style={{ transform: `scaleX(${there.toFixed(3)})` }} />
              </span>
              <span>{Math.round(props.progress)}%</span>
            </div>
            {patterns.map((pattern, index) => {
              const integrity = integrityOf(nodeId, index, pattern.failing, now);
              return (
                <div key={pattern.pad} className="base-station__row" {...(pattern.failing ? { "data-tone": "danger" } : {})}>
                  <span>{pattern.code}</span>
                  <span className="base-station__bar">
                    <span style={{ transform: `scaleX(${(integrity / 100).toFixed(3)})` }} />
                  </span>
                  <span>{integrity.toFixed(1)}</span>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
};

export const BasePowerFlow = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"power-flow">>) => {
  const now = useNow(FIGURE_MS);
  const { sources, loads, level, failed } = props;
  // Lines keep their pace while the level drifts by a point or two, or their dashes would jump.
  const pace = Math.round(level / 10) * 10;
  const feeds = useMemo(() => feedsOf(nodeId, sources.length, loads.length, failed, pace), [nodeId, sources.length, loads.length, failed, pace]);
  return (
    <div className="base-station base-flow" data-tone={props.tone}>
      <Label text={props.label} />
      <div className="base-flow__body" style={{ "--rows": Math.max(sources.length, loads.length) } as CSSProperties}>
        <div className="base-flow__nodes">
          {sources.map((name, index) => (
            <span key={index} className="base-flow__source" data-feed={index}>
              <span className="base-flow__name">{name}</span>
              <span className="base-flow__figure">{Math.round(level)}%</span>
            </span>
          ))}
        </div>
        <svg className="base-flow__lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {feeds.map((feed) => (
            <g key={feed.load} data-feed={feed.source} {...(feed.failed ? { "data-tone": "danger" } : {})}>
              <path className="base-flow__line" d={feed.path} />
              {feed.failed ? null : <path className="base-flow__energy" d={feed.path} style={{ animationDuration: `${feed.seconds.toFixed(2)}s` }} />}
            </g>
          ))}
        </svg>
        <div className="base-flow__nodes">
          {loads.map((name, index) => {
            const feed = feeds[index];
            const draw = feed ? drawOf(nodeId, feed, level, now) : 0;
            return (
              <span key={index} className="base-flow__load" data-feed={feed?.source ?? 0} {...(feed?.failed ? { "data-tone": "danger" } : {})}>
                <span className="base-flow__name">{name}</span>
                <span className="base-station__bar">
                  <span style={{ transform: `scaleX(${(draw / 100).toFixed(2)})` }} />
                </span>
                <span className="base-flow__figure">{feed?.failed ? "OFF" : `${draw}%`}</span>
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const BaseDeckPlan = ({ props, nodeId }: WidgetRendererProps<WidgetPropsOf<"deck-plan">>) => {
  const now = useNow(WALK_MS);
  const rooms = useMemo(() => roomsOf(`${nodeId}/${props.deck}`, props.sealed), [nodeId, props.deck, props.sealed]);
  const contacts = deckContacts(`${nodeId}/${props.deck}`, props.contacts, props.intruders, now);
  return (
    <div className="base-station base-deck" data-tone={props.tone}>
      <Label text={props.label} />
      <div className="base-station__body">
        <svg className="base-station__drawing" viewBox="0 0 200 120" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          {rooms.map((room) => (
            <path key={room.id} className="base-deck__room" d={room.path} {...(room.sealed ? { "data-tone": "danger" } : {})} data-sealed={room.sealed} style={{ "--use": room.use } as CSSProperties} />
          ))}
          <text className="base-deck__number" x={100} y={64} textAnchor="middle">
            {props.deck}
          </text>
          {contacts.map((contact) => (
            <g key={contact.id} transform={`translate(${contact.x.toFixed(2)} ${contact.y.toFixed(2)})`} className="base-deck__contact" data-tone={contact.intruder ? "danger" : "warning"}>
              <path d={contact.intruder ? "M0 -3.4l3.4 5.8h-6.8Z" : "M-1.9 0a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0Z"} />
            </g>
          ))}
        </svg>
        {contacts.length > 0 ? (
          <div className="base-station__list" style={{ "--rows": contacts.length } as CSSProperties}>
            {contacts.map((contact) => (
              <div key={contact.id} className="base-station__row" {...(contact.intruder ? { "data-tone": "danger" } : {})}>
                <span>{contact.id}</span>
                <span>Sec {contact.section}</span>
                <span>{contact.intruder ? "Hostile" : "Crew"}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
};

export const BaseMessageLog = ({ props }: WidgetRendererProps<WidgetPropsOf<"message-log">>) => {
  const now = useNow(FIGURE_MS);
  const lines = logLines(props.messages, props.rows, props.every, now);
  return (
    <div className="base-station base-log" data-tone={props.tone}>
      <Label text={props.label} />
      <div className="base-log__rows" style={{ "--rows": props.rows } as CSSProperties}>
        {lines.map((line, index) => (
          <div key={line.key} className="base-log__row" data-fresh={index === 0} {...(index < props.urgent ? { "data-tone": "danger" } : {})}>
            <span className="base-log__time">{line.time}</span>
            {line.from ? <span className="base-log__from">{line.from}</span> : null}
            <span className="base-log__text">{line.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
