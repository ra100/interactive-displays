import { type BaseThemeRenderers, defineRenderers } from "../contract.ts";
import { BaseAlertBanner } from "./BaseAlertBanner.tsx";
import { BaseBarGraph, BaseDataCascade, BaseSparkline, BaseStatusMatrix } from "./BaseAmbient.tsx";
import { BaseButton } from "./BaseButton.tsx";
import { BaseButtonGroup, BaseSlider, BaseToggle } from "./BaseControls.tsx";
import { BaseClock, BaseCountdown, BaseDataGrid, BaseGauge, BaseReadout, BaseStatusLight } from "./BaseData.tsx";
import { BaseFrame } from "./BaseFrame.tsx";
import { BaseImage } from "./BaseImage.tsx";
import { BaseHeading, BaseReactor, BaseSpeedLadder, BaseStarChart } from "./BaseNavigation.tsx";
import { BaseBodyScan, BaseDnaHelix, BaseVitalSigns } from "./BaseMedical.tsx";
import { BasePlaceholder } from "./BasePlaceholder.tsx";
import { BaseDivider, BaseReadoutList } from "./BaseReadouts.tsx";
import { BaseGlobe, BaseScanProgress, BaseSpectrum, BaseWaveform } from "./BaseScans.tsx";
import { BaseFieldMap, BaseMolecule, BaseSensorSweep, BaseSpectrogram, BaseStarSystem } from "./BaseScience.tsx";
import { BaseDeckPlan, BaseMessageLog, BasePowerFlow, BaseTransporter } from "./BaseStations.tsx";
import { BaseShieldStatus, BaseTargetLock, BaseWeapons } from "./BaseTactical.tsx";
import { BaseShipSchematic } from "./BaseShip.tsx";
import { BaseTacticalMap } from "./BaseTacticalMap.tsx";
import { BaseWarpCore } from "./BaseWarpCore.tsx";
import { BaseText } from "./BaseText.tsx";
import { BaseTitle } from "./BaseTitle.tsx";
import { BaseVideo } from "./BaseVideo.tsx";
import "./base.css";
import "./science.css";
import "./stations.css";
import "./strategy.css";

export const baseRenderers: BaseThemeRenderers = defineRenderers({
  id: "base",
  widgets: {
    title: BaseTitle,
    text: BaseText,
    divider: BaseDivider,
    button: BaseButton,
    "button-group": BaseButtonGroup,
    toggle: BaseToggle,
    slider: BaseSlider,
    readout: BaseReadout,
    gauge: BaseGauge,
    "bar-graph": BaseBarGraph,
    sparkline: BaseSparkline,
    "status-light": BaseStatusLight,
    "status-matrix": BaseStatusMatrix,
    "data-cascade": BaseDataCascade,
    "data-grid": BaseDataGrid,
    "readout-list": BaseReadoutList,
    reactor: BaseReactor,
    waveform: BaseWaveform,
    spectrum: BaseSpectrum,
    globe: BaseGlobe,
    "scan-progress": BaseScanProgress,
    spectrogram: BaseSpectrogram,
    "field-map": BaseFieldMap,
    "star-system": BaseStarSystem,
    "sensor-sweep": BaseSensorSweep,
    molecule: BaseMolecule,
    "vital-signs": BaseVitalSigns,
    "body-scan": BaseBodyScan,
    "dna-helix": BaseDnaHelix,
    "shield-status": BaseShieldStatus,
    weapons: BaseWeapons,
    "target-lock": BaseTargetLock,
    "ship-schematic": BaseShipSchematic,
    heading: BaseHeading,
    "speed-ladder": BaseSpeedLadder,
    "star-chart": BaseStarChart,
    transporter: BaseTransporter,
    "power-flow": BasePowerFlow,
    "deck-plan": BaseDeckPlan,
    "message-log": BaseMessageLog,
    "tactical-map": BaseTacticalMap,
    "warp-core": BaseWarpCore,
    clock: BaseClock,
    countdown: BaseCountdown,
    "alert-banner": BaseAlertBanner,
    image: BaseImage,
    video: BaseVideo,
    placeholder: BasePlaceholder,
  },
  frames: {
    sidebar: BaseFrame,
    "header-main": BaseFrame,
    dashboard: BaseFrame,
    split: BaseFrame,
    console: BaseFrame,
    "s-curve": BaseFrame,
    panel: BaseFrame,
  },
  decor: {},
});
