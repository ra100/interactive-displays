import { alertBanner } from "./alertBanner.ts";
import { barGraph } from "./barGraph.ts";
import { bodyScan } from "./bodyScan.ts";
import { button } from "./button.ts";
import { buttonGroup } from "./buttonGroup.ts";
import { clock } from "./clock.ts";
import { countdown } from "./countdown.ts";
import { dataCascade } from "./dataCascade.ts";
import { dataGrid } from "./dataGrid.ts";
import { createCatalog, type WidgetProps } from "./defineWidget.ts";
import { divider } from "./divider.ts";
import { dnaHelix } from "./dnaHelix.ts";
import { fieldMap } from "./fieldMap.ts";
import { gauge } from "./gauge.ts";
import { globe } from "./globe.ts";
import { heading } from "./heading.ts";
import { image } from "./image.ts";
import { molecule } from "./molecule.ts";
import { placeholder } from "./placeholder.ts";
import { reactor } from "./reactor.ts";
import { readout } from "./readout.ts";
import { readoutList } from "./readoutList.ts";
import { scanProgress } from "./scanProgress.ts";
import { sensorSweep } from "./sensorSweep.ts";
import { shieldStatus } from "./shieldStatus.ts";
import { shipSchematic } from "./shipSchematic.ts";
import { slider } from "./slider.ts";
import { sparkline } from "./sparkline.ts";
import { spectrogram } from "./spectrogram.ts";
import { spectrum } from "./spectrum.ts";
import { speedLadder } from "./speedLadder.ts";
import { starChart } from "./starChart.ts";
import { starSystem } from "./starSystem.ts";
import { transporter } from "./transporter.ts";
import { powerFlow } from "./powerFlow.ts";
import { deckPlan } from "./deckPlan.ts";
import { messageLog } from "./messageLog.ts";
import { tacticalMap } from "./tacticalMap.ts";
import { warpCore } from "./warpCore.ts";
import { statusLight } from "./statusLight.ts";
import { statusMatrix } from "./statusMatrix.ts";
import { targetLock } from "./targetLock.ts";
import { text } from "./text.ts";
import { title } from "./title.ts";
import { toggle } from "./toggle.ts";
import { video } from "./video.ts";
import { vitalSigns } from "./vitalSigns.ts";
import { waveform } from "./waveform.ts";
import { weapons } from "./weapons.ts";

// Adding a widget: one definition file here, its test, and an entry in this object.
export const widgets = {
  title,
  text,
  divider,
  button,
  "button-group": buttonGroup,
  toggle,
  slider,
  readout,
  gauge,
  "bar-graph": barGraph,
  sparkline,
  "status-light": statusLight,
  "status-matrix": statusMatrix,
  "data-cascade": dataCascade,
  "data-grid": dataGrid,
  "readout-list": readoutList,
  reactor,
  waveform,
  spectrum,
  globe,
  "scan-progress": scanProgress,
  spectrogram,
  "field-map": fieldMap,
  "star-system": starSystem,
  "sensor-sweep": sensorSweep,
  molecule,
  "vital-signs": vitalSigns,
  "body-scan": bodyScan,
  "dna-helix": dnaHelix,
  "shield-status": shieldStatus,
  weapons,
  "target-lock": targetLock,
  "ship-schematic": shipSchematic,
  heading,
  "speed-ladder": speedLadder,
  "star-chart": starChart,
  transporter,
  "power-flow": powerFlow,
  "deck-plan": deckPlan,
  "message-log": messageLog,
  "tactical-map": tacticalMap,
  "warp-core": warpCore,
  clock,
  countdown,
  "alert-banner": alertBanner,
  image,
  video,
  placeholder,
} as const;

export { BODY_SITES, type BodySite } from "./bodyScan.ts";
export { DIVIDER_SHAPES, type DividerShape } from "./divider.ts";
export { VITAL_CHANNELS, type VitalChannel } from "./vitalSigns.ts";
export { SHIP_CLASSES, SHIP_SYSTEMS, ShipSystemSchema, type ShipSystem } from "./shipSchematic.ts";

export type WidgetKind = keyof typeof widgets;
export type WidgetPropsOf<Kind extends WidgetKind> = WidgetProps<(typeof widgets)[Kind]>;

export const catalog = createCatalog(Object.values(widgets));
