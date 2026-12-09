import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  computeDerivedAnthropometry,
  DEFAULT_ANTHROPOMETRY,
} from './biomechanics/anthropometry.ts';
import {
  buildKneeCsv,
  buildShoulderCsv,
  buildSportCsv,
} from './biomechanics/csvExport.ts';
import {
  evaluateKneeBiomechanics,
  KNEE_ACTIVITY_PRESETS,
} from './biomechanics/knee.ts';
import {
  evaluateShoulderBiomechanics,
  SHOULDER_ACTIVITY_PRESETS,
} from './biomechanics/shoulder.ts';
import { evaluateSportFrame, sampleSportCycleCurve } from './biomechanics/sports.ts';
import type {
  Anthropometry,
  BodyLayerMode,
  CameraFocusTarget,
  JointId,
  JointSide,
  KneeStateInput,
  KneeStructureId,
  Lang,
  ShoulderStateInput,
  ShoulderStructureId,
  SportId,
  ViewMode,
} from './biomechanics/types.ts';
import { AnthropometryTab } from './components/AnthropometryTab.tsx';
import { ChartsTab } from './components/ChartsTab.tsx';
import { ControlPanel } from './components/ControlPanel.tsx';
import { DemoVideoModal } from './components/DemoVideoModal.tsx';
import { Header, type PanelTabId } from './components/Header.tsx';
import { InspectorPanel } from './components/InspectorPanel.tsx';
import {
  JointCalloutsOverlay,
  type JointCalloutsHandle,
} from './components/JointCalloutsOverlay.tsx';
import { KneeControlsTab } from './components/KneeControlsTab.tsx';
import { LiveJointsOverlay } from './components/LiveJointsOverlay.tsx';
import {
  CameraFocusBar,
  LoadLegend,
  SceneOverlays,
} from './components/SceneOverlays.tsx';
import { ShoulderControlsTab } from './components/ShoulderControlsTab.tsx';
import { SportsTab } from './components/SportsTab.tsx';
import { TelemetryHud } from './components/TelemetryHud.tsx';
import { getTranslations } from './i18n/translations.ts';
import {
  SceneController,
  type HudSyncPayload,
  type PickResult,
} from './scene/SceneController.ts';

export function App() {
  const [lang, setLang] = useState<Lang>('ru');
  const [mode, setMode] = useState<ViewMode>('whole-body');
  const [activeTab, setActiveTab] = useState<PanelTabId>('main');
  const [panelCollapsed, setPanelCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [mobileHudExpanded, setMobileHudExpanded] = useState(false);

  // Whole-Body Sport state
  const [bodyLayer, setBodyLayer] = useState<BodyLayerMode>('skin');
  const [cameraFocus, setCameraFocus] = useState<CameraFocusTarget>('body');
  const [showJointCallouts, setShowJointCallouts] = useState<boolean>(true);
  const [sportId, setSportId] = useState<SportId>('football');
  const [phase, setPhase] = useState<number>(0.45);
  const [intensityPct, setIntensityPct] = useState<number>(85);
  const [playing, setPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1);

  // Live Synchronized Knee + Shoulder 3D Panels inside Whole-Body Sport Mode
  const [showLiveJoints, setShowLiveJoints] = useState<boolean>(true);
  const [liveKneeXray, setLiveKneeXray] = useState<boolean>(false);
  const [liveShoulderDeep, setLiveShoulderDeep] = useState<boolean>(false);
  const [liveShoulderXray, setLiveShoulderXray] = useState<boolean>(false);

  // Anthropometry state
  const [anthropometry, setAnthropometry] =
    useState<Anthropometry>(DEFAULT_ANTHROPOMETRY);

  // Standalone Knee 3D state
  const [kneeInput, setKneeInput] = useState<KneeStateInput>(
    KNEE_ACTIVITY_PRESETS.squat
  );
  const [kneePlaying, setKneePlaying] = useState<boolean>(false);
  const [kneeSpeed, setKneeSpeed] = useState<number>(1);

  // Standalone Shoulder 3D state
  const [shoulderInput, setShoulderInput] = useState<ShoulderStateInput>(
    SHOULDER_ACTIVITY_PRESETS.abduction
  );
  const [shoulderPlaying, setShoulderPlaying] = useState<boolean>(false);
  const [shoulderSpeed, setShoulderSpeed] = useState<number>(1);
  const [isolateDeep, setIsolateDeep] = useState<boolean>(false);

  // Shared clinical visualization flags
  const [xray, setXray] = useState<boolean>(false);
  const [exploded, setExploded] = useState<boolean>(false);

  // Selection & Demo Modal
  const [selectedJoint, setSelectedJoint] = useState<{
    id: JointId;
    side: JointSide;
  } | null>(null);
  const [selectedKneeStructure, setSelectedKneeStructure] =
    useState<KneeStructureId | null>(null);
  const [selectedShoulderStructure, setSelectedShoulderStructure] =
    useState<ShoulderStructureId | null>(null);
  const [demoModalOpen, setDemoModalOpen] = useState<boolean>(false);

  const t = useMemo(() => getTranslations(lang), [lang]);
  const derivedAnthro = useMemo(
    () => computeDerivedAnthropometry(anthropometry),
    [anthropometry]
  );
  const sportMetrics = useMemo(
    () => evaluateSportFrame(sportId, phase, intensityPct, anthropometry),
    [sportId, phase, intensityPct, anthropometry]
  );
  const sportCycleCurve = useMemo(
    () => sampleSportCycleCurve(sportId, intensityPct, anthropometry, 61),
    [sportId, intensityPct, anthropometry]
  );

  // Live synchronized Knee & Shoulder biomechanics tied directly to current sport frame!
  const liveSportKneeBio = useMemo(
    () => evaluateKneeBiomechanics(sportMetrics.kneeTransfer, anthropometry),
    [sportMetrics.kneeTransfer, anthropometry]
  );
  const liveSportShoulderBio = useMemo(
    () =>
      evaluateShoulderBiomechanics(sportMetrics.shoulderTransfer, anthropometry),
    [sportMetrics.shoulderTransfer, anthropometry]
  );

  const kneeBio = useMemo(
    () => evaluateKneeBiomechanics(kneeInput, anthropometry),
    [kneeInput, anthropometry]
  );
  const shoulderBio = useMemo(
    () => evaluateShoulderBiomechanics(shoulderInput, anthropometry),
    [shoulderInput, anthropometry]
  );

  // Three.js SceneController lifecycle + Live Inset Cutout Refs
  const stageRef = useRef<HTMLDivElement | null>(null);
  const kneePipRef = useRef<HTMLDivElement | null>(null);
  const shoulderPipRef = useRef<HTMLDivElement | null>(null);
  const calloutOverlayRef = useRef<JointCalloutsHandle | null>(null);
  const controllerRef = useRef<SceneController | null>(null);
  const [sceneCtrlState, setSceneCtrlState] = useState<SceneController | null>(null);

  const handleScenePick = useCallback((pick: PickResult | null) => {
    if (!pick) {
      setSelectedJoint(null);
      setSelectedKneeStructure(null);
      setSelectedShoulderStructure(null);
      return;
    }
    if (pick.pickType === 'joint') {
      setSelectedJoint({ id: pick.jointId, side: pick.side });
      setSelectedKneeStructure(null);
      setSelectedShoulderStructure(null);
    } else if (pick.pickType === 'knee') {
      setSelectedKneeStructure(pick.structureId);
      setSelectedJoint(null);
      setSelectedShoulderStructure(null);
    } else {
      setSelectedShoulderStructure(pick.structureId);
      setSelectedJoint(null);
      setSelectedKneeStructure(null);
    }
  }, []);

  const handleHudSync = useCallback((payload: HudSyncPayload) => {
    if (payload.phase !== undefined) {
      setPhase(payload.phase);
    }
    if (payload.kneeInput !== undefined) {
      setKneeInput(payload.kneeInput);
    }
    if (payload.shoulderInput !== undefined) {
      setShoulderInput(payload.shoulderInput);
    }
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ctrl = new SceneController(el, handleScenePick, handleHudSync);
    controllerRef.current = ctrl;
    setSceneCtrlState(ctrl);
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
      setSceneCtrlState(null);
    };
  }, [handleScenePick, handleHudSync]);

  // Bind 60fps 3D-projected Shoulder & Knee callout handler (zero React state churn!)
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.setJointCalloutHandler((frame) => {
      calloutOverlayRef.current?.updateFrame(frame);
    });
    return () => {
      ctrl.setJointCalloutHandler(null);
    };
  }, [sceneCtrlState]);

  // Bind live Knee & Shoulder 3D scissor cutout DOM rects cleanly whenever layout changes!
  useLayoutEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    const active = mode === 'whole-body' && showLiveJoints && !demoModalOpen;
    ctrl.setLiveInsetElements(
      active ? kneePipRef.current : null,
      active ? shoulderPipRef.current : null
    );
    const raf = requestAnimationFrame(() => {
      ctrl.refreshInsetRects();
      ctrl.requestRender();
    });
    return () => cancelAnimationFrame(raf);
  }, [mode, showLiveJoints, panelCollapsed, demoModalOpen, sceneCtrlState]);

  const currentPlaying =
    mode === 'whole-body'
      ? playing
      : mode === 'knee'
        ? kneePlaying
        : shoulderPlaying;
  const currentSpeed =
    mode === 'whole-body'
      ? speed
      : mode === 'knee'
        ? kneeSpeed
        : shoulderSpeed;

  // Keep SceneController synced with React state (3D renders natively at 60-120fps without React RAF!)
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.setDemoModeActive(demoModalOpen);
    if (demoModalOpen) return;
    ctrl.updateState({
      mode,
      bodyLayer,
      cameraFocus,
      sportMetrics,
      anthropometry,
      derivedAnthro,
      kneeBio,
      shoulderBio,
      xray,
      exploded,
      isolateDeep,
      showLiveJoints,
      liveKneeXray,
      liveShoulderDeep,
      liveShoulderXray,
      selectedJoint,
      selectedKneeStructure,
      selectedShoulderStructure,
      panelCollapsed,
      isPlaying: currentPlaying,
      speed: currentSpeed,
    });
  }, [
    mode,
    bodyLayer,
    cameraFocus,
    sportMetrics,
    anthropometry,
    derivedAnthro,
    kneeBio,
    shoulderBio,
    xray,
    exploded,
    isolateDeep,
    showLiveJoints,
    liveKneeXray,
    liveShoulderDeep,
    liveShoulderXray,
    selectedJoint,
    selectedKneeStructure,
    selectedShoulderStructure,
    panelCollapsed,
    currentPlaying,
    currentSpeed,
    demoModalOpen,
  ]);

  // 1-Click Whole-Body -> Knee 3D Transition (captures exact live rendered frame, zero stale frame)
  const handleTransferToKnee = useCallback(() => {
    const liveSport =
      controllerRef.current?.getLastRenderedSportMetrics() ?? sportMetrics;
    const tr = liveSport.kneeTransfer;
    const nextKneeInput: KneeStateInput = {
      activity: tr.activity,
      flexionDeg: tr.flexionDeg,
      loadBw: tr.loadBw,
      impactFactor: tr.impactFactor,
      anteriorShearN: tr.anteriorShearN,
      varusValgusDeg: tr.varusValgusDeg,
      rotationDeg: tr.rotationDeg,
    };
    const nextKneeBio = evaluateKneeBiomechanics(nextKneeInput, anthropometry);
    const nextXray = liveKneeXray;

    setPhase(liveSport.phase01);
    setKneeInput(nextKneeInput);
    setKneePlaying(false);
    setXray(nextXray);
    setMode('knee');
    setActiveTab('main');
    setSelectedJoint(null);
    setSelectedShoulderStructure(null);

    controllerRef.current?.updateState(
      {
        mode: 'knee',
        sportMetrics: liveSport,
        anthropometry,
        derivedAnthro,
        kneeBio: nextKneeBio,
        shoulderBio,
        xray: nextXray,
        exploded,
        isolateDeep,
        showLiveJoints,
        liveKneeXray,
        liveShoulderDeep,
        liveShoulderXray,
        selectedJoint: null,
        selectedKneeStructure,
        selectedShoulderStructure: null,
        panelCollapsed,
        isPlaying: false,
        speed: kneeSpeed,
      },
      true
    );
  }, [
    sportMetrics,
    anthropometry,
    derivedAnthro,
    shoulderBio,
    exploded,
    isolateDeep,
    showLiveJoints,
    liveKneeXray,
    liveShoulderDeep,
    liveShoulderXray,
    selectedKneeStructure,
    panelCollapsed,
    kneeSpeed,
  ]);

  // 1-Click Whole-Body -> Shoulder 3D Transition (captures exact live rendered frame, zero stale frame)
  const handleTransferToShoulder = useCallback(() => {
    const liveSport =
      controllerRef.current?.getLastRenderedSportMetrics() ?? sportMetrics;
    const tr = liveSport.shoulderTransfer;
    const nextShoulderInput: ShoulderStateInput = {
      activity: tr.activity,
      elevationDeg: tr.elevationDeg,
      planeDeg: tr.planeDeg,
      axialRotationDeg: tr.axialRotationDeg,
      externalLoadKg: tr.externalLoadKg,
      angularVelocityFactor: tr.angularVelocityFactor,
    };
    const nextShoulderBio = evaluateShoulderBiomechanics(
      nextShoulderInput,
      anthropometry
    );
    const nextDeep = liveShoulderDeep;
    const nextXray = liveShoulderXray;

    setPhase(liveSport.phase01);
    setShoulderInput(nextShoulderInput);
    setShoulderPlaying(false);
    setIsolateDeep(nextDeep);
    setXray(nextXray);
    setMode('shoulder');
    setActiveTab('main');
    setSelectedJoint(null);
    setSelectedKneeStructure(null);

    controllerRef.current?.updateState(
      {
        mode: 'shoulder',
        sportMetrics: liveSport,
        anthropometry,
        derivedAnthro,
        kneeBio,
        shoulderBio: nextShoulderBio,
        xray: nextXray,
        exploded,
        isolateDeep: nextDeep,
        showLiveJoints,
        liveKneeXray,
        liveShoulderDeep,
        liveShoulderXray,
        selectedJoint: null,
        selectedKneeStructure: null,
        selectedShoulderStructure,
        panelCollapsed,
        isPlaying: false,
        speed: shoulderSpeed,
      },
      true
    );
  }, [
    sportMetrics,
    anthropometry,
    derivedAnthro,
    kneeBio,
    exploded,
    showLiveJoints,
    liveKneeXray,
    liveShoulderDeep,
    liveShoulderXray,
    selectedShoulderStructure,
    panelCollapsed,
    shoulderSpeed,
  ]);

  const handleModeChange = useCallback(
    (nextMode: ViewMode) => {
      if (nextMode === mode) return;
      if (nextMode === 'knee' && mode === 'whole-body') {
        handleTransferToKnee();
      } else if (nextMode === 'shoulder' && mode === 'whole-body') {
        handleTransferToShoulder();
      } else {
        setMode(nextMode);
        setActiveTab('main');
      }
    },
    [mode, handleTransferToKnee, handleTransferToShoulder]
  );

  // Zero-snapback Play/Pause: commit exact last live rendered frame before pausing!
  const handleTogglePlayForMode = useCallback(
    (targetMode: ViewMode) => {
      const ctrl = controllerRef.current;
      if (targetMode === 'whole-body') {
        setPlaying((p) => {
          if (p) {
            const live = ctrl?.getLastRenderedSportMetrics();
            if (live) setPhase(live.phase01);
          }
          return !p;
        });
      } else if (targetMode === 'knee') {
        setKneePlaying((p) => {
          if (p) {
            const liveK = ctrl?.getLastRenderedKneeInput();
            if (liveK) setKneeInput(liveK);
          }
          return !p;
        });
      } else {
        setShoulderPlaying((p) => {
          if (p) {
            const liveS = ctrl?.getLastRenderedShoulderInput();
            if (liveS) setShoulderInput(liveS);
          }
          return !p;
        });
      }
    },
    []
  );

  // Hotkeys: Space (Play/Pause), Left/Right (Step), H (Collapse/Expand panel)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (demoModalOpen) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlayForMode(mode);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        if (mode === 'whole-body') {
          setPlaying(false);
          setPhase((p) => {
            const next = (p - 0.02 + 1) % 1;
            controllerRef.current?.setExternalPhase(next);
            return next;
          });
        } else if (mode === 'knee') {
          setKneePlaying(false);
          setKneeInput((cur) => ({
            ...cur,
            flexionDeg: Math.max(0, Math.round(cur.flexionDeg) - 5),
          }));
        } else {
          setShoulderPlaying(false);
          setShoulderInput((cur) => ({
            ...cur,
            elevationDeg: Math.max(0, Math.round(cur.elevationDeg) - 5),
          }));
        }
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        if (mode === 'whole-body') {
          setPlaying(false);
          setPhase((p) => {
            const next = (p + 0.02) % 1;
            controllerRef.current?.setExternalPhase(next);
            return next;
          });
        } else if (mode === 'knee') {
          setKneePlaying(false);
          setKneeInput((cur) => ({
            ...cur,
            flexionDeg: Math.min(140, Math.round(cur.flexionDeg) + 5),
          }));
        } else {
          setShoulderPlaying(false);
          setShoulderInput((cur) => ({
            ...cur,
            elevationDeg: Math.min(175, Math.round(cur.elevationDeg) + 5),
          }));
        }
      } else if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
        setPanelCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, demoModalOpen, handleTogglePlayForMode]);

  const handleExportCsv = useCallback(() => {
    const csv =
      mode === 'whole-body'
        ? buildSportCsv(sportId, intensityPct, anthropometry, lang)
        : mode === 'knee'
          ? buildKneeCsv(kneeInput, anthropometry, lang)
          : buildShoulderCsv(shoulderInput, anthropometry, lang);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      mode === 'whole-body'
        ? `kinesis3d-${sportId}-${lang}.csv`
        : mode === 'knee'
          ? `kinesis3d-knee-${kneeInput.activity}-${lang}.csv`
          : `kinesis3d-shoulder-${shoulderInput.activity}-${lang}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [mode, sportId, intensityPct, anthropometry, lang, kneeInput, shoulderInput]);

  const handleResetCamera = useCallback(() => {
    setCameraFocus('body');
    controllerRef.current?.applyCameraFocus('body', true);
    controllerRef.current?.applyCameraPreset(mode);
  }, [mode]);

  const handleScrubSportPhase = useCallback((p: number) => {
    setPlaying(false);
    controllerRef.current?.setExternalPhase(p);
    setPhase(p);
  }, []);

  const restoreAfterDemo = useCallback(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.setDemoModeActive(false);
    ctrl.updateState(
      {
        mode,
        bodyLayer,
        sportMetrics,
        anthropometry,
        derivedAnthro,
        kneeBio,
        shoulderBio,
        xray,
        exploded,
        isolateDeep,
        showLiveJoints,
        liveKneeXray,
        liveShoulderDeep,
        liveShoulderXray,
        selectedJoint,
        selectedKneeStructure,
        selectedShoulderStructure,
        panelCollapsed,
        isPlaying: currentPlaying,
        speed: currentSpeed,
      },
      true
    );
    ctrl.applyCameraPreset(mode);
  }, [
    mode,
    bodyLayer,
    cameraFocus,
    sportMetrics,
    anthropometry,
    derivedAnthro,
    kneeBio,
    shoulderBio,
    xray,
    exploded,
    isolateDeep,
    showLiveJoints,
    liveKneeXray,
    liveShoulderDeep,
    liveShoulderXray,
    selectedJoint,
    selectedKneeStructure,
    selectedShoulderStructure,
    panelCollapsed,
    currentPlaying,
    currentSpeed,
  ]);

  const hasInspectorSelection =
    (mode === 'whole-body' &&
      (selectedJoint !== null ||
        selectedKneeStructure !== null ||
        selectedShoulderStructure !== null)) ||
    (mode === 'knee' && selectedKneeStructure !== null) ||
    (mode === 'shoulder' && selectedShoulderStructure !== null);

  return (
    <div className="w-screen h-dvh bg-[#0b0f17] text-slate-100 flex flex-col overflow-hidden">
      <Header
        t={t}
        mode={mode}
        activeTab={activeTab}
        onModeChange={handleModeChange}
        onTabSelect={(tab) => {
          setActiveTab(tab);
          setPanelCollapsed(false);
        }}
        onExportCsv={handleExportCsv}
        onOpenDemoModal={() => setDemoModalOpen(true)}
      />

      {/* Main 3D Stage */}
      <main className="relative flex-1 min-h-0 overflow-hidden">
        <div ref={stageRef} className="w-full h-full" />

        {/* 60fps 3D-Projected Shoulder & Knee Dynamic Load Callout Pins */}
        <JointCalloutsOverlay
          ref={calloutOverlayRef}
          t={t}
          lang={lang}
          visible={mode === 'whole-body' && showJointCallouts && !demoModalOpen}
          inspectorOpen={hasInspectorSelection}
          selectedJoint={selectedJoint}
          onSelectJoint={(jId, side) => {
            setSelectedJoint({ id: jId, side });
            setSelectedKneeStructure(null);
            setSelectedShoulderStructure(null);
          }}
        />

        {/* Top HUD Layer (Pointer-events none wrapper, interactive children) */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2 z-20">
          <div className="flex flex-col items-start gap-1.5 min-w-0 flex-1 md:flex-none">
            <TelemetryHud
              t={t}
              mode={mode}
              sportMetrics={sportMetrics}
              kneeBio={kneeBio}
              shoulderBio={shoulderBio}
              mobileExpanded={mobileHudExpanded}
              onToggleMobile={() => setMobileHudExpanded((v) => !v)}
            />
            <div className="hidden md:block">
              <LoadLegend t={t} />
            </div>
          </div>

          <SceneOverlays
            t={t}
            lang={lang}
            mode={mode}
            bodyLayer={bodyLayer}
            xray={xray}
            exploded={exploded}
            isolateDeep={isolateDeep}
            showLiveJoints={showLiveJoints}
            onLangChange={setLang}
            onBodyLayerChange={setBodyLayer}
            onResetCamera={handleResetCamera}
            onToggleXray={() => setXray((v) => !v)}
            onToggleExploded={() => setExploded((v) => !v)}
            onToggleIsolateDeep={() => setIsolateDeep((v) => !v)}
            onToggleLiveJoints={() => setShowLiveJoints((v) => !v)}
          />
        </div>

        {/* Synchronized Live Knee 3D + Shoulder 3D Clinical Insets (Real-Time with Selected Sport!) */}
        {mode === 'whole-body' && showLiveJoints && !demoModalOpen && (
          <LiveJointsOverlay
            t={t}
            lang={lang}
            panelCollapsed={panelCollapsed}
            phase={phase}
            cycleCurve={sportCycleCurve}
            kneeJointLoad={sportMetrics.joints.knee}
            shoulderJointLoad={sportMetrics.joints.shoulder}
            kneeBio={liveSportKneeBio}
            shoulderBio={liveSportShoulderBio}
            kneeViewportRef={kneePipRef}
            shoulderViewportRef={shoulderPipRef}
            liveKneeXray={liveKneeXray}
            liveShoulderDeep={liveShoulderDeep}
            liveShoulderXray={liveShoulderXray}
            onToggleLiveKneeXray={() => setLiveKneeXray((v) => !v)}
            onToggleLiveShoulderDeep={() => setLiveShoulderDeep((v) => !v)}
            onToggleLiveShoulderXray={() => setLiveShoulderXray((v) => !v)}
            onExpandKnee={handleTransferToKnee}
            onExpandShoulder={handleTransferToShoulder}
            onScrubPhase={handleScrubSportPhase}
            onSelectKneeStructure={(sId) => {
              setSelectedKneeStructure(sId);
              setSelectedJoint(null);
              setSelectedShoulderStructure(null);
            }}
            onSelectShoulderStructure={(sId) => {
              setSelectedShoulderStructure(sId);
              setSelectedJoint(null);
              setSelectedKneeStructure(null);
            }}
          />
        )}

        {/* Dynamic Camera Focus (Body / Shoulders / Knees) + 3D Callouts Toggle */}
        {mode === 'whole-body' && !demoModalOpen && (
          <CameraFocusBar
            t={t}
            cameraFocus={cameraFocus}
            showJointCallouts={showJointCallouts}
            showLiveJoints={showLiveJoints}
            panelCollapsed={panelCollapsed}
            inspectorOpen={hasInspectorSelection}
            onCameraFocusChange={setCameraFocus}
            onToggleJointCallouts={() => {
              setShowJointCallouts((v) => !v);
              requestAnimationFrame(() => controllerRef.current?.requestRender());
            }}
          />
        )}

        {/* Mobile Compact Always-Visible Load Legend (bottom-left of 3D stage) */}
        <div className="pointer-events-none md:hidden absolute left-2 bottom-1.5 z-10">
          <LoadLegend t={t} />
        </div>

        {/* Floating Joint / Tissue Inspector (auto-docked left strictly below HUD/Legend when right-side Live Joint Cards are active!) */}
        {hasInspectorSelection && (
          <div
            className={`pointer-events-none absolute z-30 max-w-[calc(100vw-24px)] overflow-y-auto clinical-scroll rounded-xl ${
              mode === 'whole-body' && showLiveJoints
                ? 'left-3 bottom-2 max-h-[calc(100%-108px)] md:top-[182px] md:bottom-2.5 md:max-h-none'
                : 'right-3 bottom-2 max-h-[calc(100%-108px)] md:top-24 md:bottom-auto'
            }`}
          >
            <InspectorPanel
              t={t}
              lang={lang}
              mode={mode}
              sportMetrics={sportMetrics}
              kneeBio={mode === 'whole-body' ? liveSportKneeBio : kneeBio}
              shoulderBio={mode === 'whole-body' ? liveSportShoulderBio : shoulderBio}
              anthropometry={anthropometry}
              selectedJoint={selectedJoint}
              selectedKneeStructure={selectedKneeStructure}
              selectedShoulderStructure={selectedShoulderStructure}
              onClose={() => {
                setSelectedJoint(null);
                setSelectedKneeStructure(null);
                setSelectedShoulderStructure(null);
              }}
            />
          </div>
        )}
      </main>

      {/* Collapsible Bottom Control Panel */}
      <ControlPanel
        t={t}
        mode={mode}
        activeTab={activeTab}
        collapsed={panelCollapsed}
        playing={currentPlaying}
        onToggleCollapse={() => setPanelCollapsed((c) => !c)}
        onTogglePlay={() => handleTogglePlayForMode(mode)}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setPanelCollapsed(false);
        }}
        onSelectMode={handleModeChange}
        onResetCamera={handleResetCamera}
      >
        {activeTab === 'main' && mode === 'whole-body' && (
          <SportsTab
            t={t}
            lang={lang}
            sportId={sportId}
            phase={phase}
            intensityPct={intensityPct}
            playing={playing}
            speed={speed}
            metrics={sportMetrics}
            selectedJoint={selectedJoint}
            onSelectSport={(id) => {
              setSportId(id);
              setSelectedJoint(null);
              setSelectedKneeStructure(null);
              setSelectedShoulderStructure(null);
            }}
            onPhaseChange={(p) => {
              setPlaying(false);
              controllerRef.current?.setExternalPhase(p);
              setPhase(p);
            }}
            onIntensityChange={setIntensityPct}
            onTogglePlay={() => handleTogglePlayForMode('whole-body')}
            onSpeedChange={setSpeed}
            onSelectJoint={(jId) => {
              setSelectedJoint({ id: jId, side: 'right' });
              setSelectedKneeStructure(null);
              setSelectedShoulderStructure(null);
            }}
            onTransferToKnee={handleTransferToKnee}
            onTransferToShoulder={handleTransferToShoulder}
          />
        )}

        {activeTab === 'main' && mode === 'knee' && (
          <KneeControlsTab
            t={t}
            kneeInput={kneeInput}
            kneeBio={kneeBio}
            playing={kneePlaying}
            speed={kneeSpeed}
            xray={xray}
            exploded={exploded}
            selectedStructure={selectedKneeStructure}
            onSelectActivity={(act) => {
              setKneeInput(KNEE_ACTIVITY_PRESETS[act]);
              controllerRef.current?.setExternalKneeCycle(0.35);
            }}
            onUpdateInput={(patch) => {
              setKneePlaying(false);
              setKneeInput((cur) => ({ ...cur, ...patch }));
            }}
            onTogglePlay={() => handleTogglePlayForMode('knee')}
            onSpeedChange={setKneeSpeed}
            onToggleXray={() => setXray((v) => !v)}
            onToggleExploded={() => setExploded((v) => !v)}
            onSelectStructure={(sId) => setSelectedKneeStructure(sId)}
            onReturnWholeBody={() => handleModeChange('whole-body')}
          />
        )}

        {activeTab === 'main' && mode === 'shoulder' && (
          <ShoulderControlsTab
            t={t}
            shoulderInput={shoulderInput}
            shoulderBio={shoulderBio}
            playing={shoulderPlaying}
            speed={shoulderSpeed}
            xray={xray}
            exploded={exploded}
            isolateDeep={isolateDeep}
            selectedStructure={selectedShoulderStructure}
            onSelectActivity={(act) => {
              setShoulderInput(SHOULDER_ACTIVITY_PRESETS[act]);
              controllerRef.current?.setExternalShoulderCycle(0.35);
            }}
            onUpdateInput={(patch) => {
              setShoulderPlaying(false);
              setShoulderInput((cur) => ({ ...cur, ...patch }));
            }}
            onTogglePlay={() => handleTogglePlayForMode('shoulder')}
            onSpeedChange={setShoulderSpeed}
            onToggleXray={() => setXray((v) => !v)}
            onToggleExploded={() => setExploded((v) => !v)}
            onToggleIsolateDeep={() => setIsolateDeep((v) => !v)}
            onSelectStructure={(sId) => setSelectedShoulderStructure(sId)}
            onReturnWholeBody={() => handleModeChange('whole-body')}
          />
        )}

        {activeTab === 'body' && (
          <AnthropometryTab
            t={t}
            anthropometry={anthropometry}
            derived={derivedAnthro}
            onChange={setAnthropometry}
          />
        )}

        {activeTab === 'charts' && (
          <ChartsTab
            t={t}
            mode={mode}
            sportMetrics={sportMetrics}
            kneeBio={kneeBio}
            shoulderBio={shoulderBio}
            anthropometry={anthropometry}
            onScrubPhase={(p) => {
              setPlaying(false);
              controllerRef.current?.setExternalPhase(p);
              setPhase(p);
            }}
            onScrubFlexion={(deg) => {
              setKneePlaying(false);
              setKneeInput((cur) => ({ ...cur, flexionDeg: deg }));
            }}
            onScrubElevation={(deg) => {
              setShoulderPlaying(false);
              setShoulderInput((cur) => ({ ...cur, elevationDeg: deg }));
            }}
            onExportCsv={handleExportCsv}
          />
        )}
      </ControlPanel>

      <DemoVideoModal
        t={t}
        lang={lang}
        open={demoModalOpen}
        sceneController={sceneCtrlState}
        onClose={() => {
          setDemoModalOpen(false);
        }}
        onDemoEndRestore={restoreAfterDemo}
      />
    </div>
  );
}

export default App;
