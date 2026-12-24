import { noiseFor } from "./format.ts";
import { rowCode } from "./science.ts";
import "./navListing.css";

const LINES = 48;

/*
 * Navigation rarely fills its column. Themes without a solid column of colour to put below the buttons run a faint
 * listing of codes and figures there; the CSS shows it only under a column of buttons.
 */
export const NavListing = ({ nodeId }: { nodeId: string }) => {
  const next = noiseFor(`${nodeId}/listing`);
  return (
    <div className="nav-listing" aria-hidden="true">
      {Array.from({ length: LINES }, (_, index) => {
        const roll = next(index * 3);
        return (
          <span key={index} className="nav-listing__line" data-mode={roll < 0.08 ? "blink" : roll < 0.25 ? "bright" : "faint"}>
            <span>{rowCode(`${nodeId}/${index}`)}</span>
            <span className="nav-listing__bar" style={{ width: `${Math.round(next(index * 3 + 1) * 100)}%` }} />
            <span>{String(Math.floor(next(index * 3 + 2) * 1000)).padStart(3, "0")}</span>
          </span>
        );
      })}
    </div>
  );
};
