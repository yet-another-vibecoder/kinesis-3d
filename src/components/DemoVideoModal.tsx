import { Download, Film, Square, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { computeDerivedAnthropometry } from '../biomechanics/anthropometry.ts';
import {
  DEMO_DURATION_SEC,
  DEMO_FORMATS,
  evaluateDemoFrame,
} from '../biomechanics/demoScript.ts';
import { evaluateKneeBiomechanics } from '../biomechanics/knee.ts';
import { getLoadColorHex, getLoadSymbol } from '../biomechanics/loadScale.ts';
import { evaluateShoulderBiomechanics } from '../biomechanics/shoulder.ts';
import { evaluateSportFrame } from '../biomechanics/sports.ts';
import type { DemoFormat, Lang } from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';
import type { SceneController } from '../scene/SceneController.ts';

interface DemoVideoModalProps {
  t: TranslationPack;
  lang: Lang;
  open: boolean;
  sceneController: SceneController | null;
  onClose: () => void;
  onDemoEndRestore: () => void;
}

function pickSupportedMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return null;
}

export function DemoVideoModal({
  t,
  lang,
  open,
  sceneController,
  onClose,
  onDemoEndRestore,
}: DemoVideoModalProps) {
  const [format, setFormat] = useState<DemoFormat>('1:1');
  const [recording, setRecording] = useState(false);
  const [progress01, setProgress01] = useState(0);
  const [actIndex, setActIndex] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [fileExt, setFileExt] = useState('webm');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const rafRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const didRecordRef = useRef(false);

  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  if (!open) return null;

  const stopRecording = (cancelled: boolean) => {
    cancelledRef.current = cancelled;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const startRecording = () => {
    if (!sceneController) return;
    const mime = pickSupportedMimeType();
    if (!mime) {
      setErrorMsg(t.demoModal.noSupport);
      return;
    }

    setErrorMsg(null);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }

    const fmt = DEMO_FORMATS[format];
    const compCanvas = document.createElement('canvas');
    compCanvas.width = fmt.width;
    compCanvas.height = fmt.height;
    const ctx = compCanvas.getContext('2d');
    if (!ctx || typeof compCanvas.captureStream !== 'function') {
      setErrorMsg(t.demoModal.noSupport);
      return;
    }

    const stream = compCanvas.captureStream(30);
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: 4_500_000,
    });
    recorderRef.current = recorder;
    cancelledRef.current = false;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    recorder.onstop = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      if (!cancelledRef.current && chunks.length > 0) {
        const blob = new Blob(chunks, { type: mime });
        const url = URL.createObjectURL(blob);
        setFileExt(mime.includes('mp4') ? 'mp4' : 'webm');
        setDownloadUrl(url);
      }
      onDemoEndRestore();
    };

    recorder.start(250);
    didRecordRef.current = true;
    setRecording(true);
    setProgress01(0);
    setActIndex(0);

    const startMs = performance.now();

    const step = () => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      if (elapsedSec >= DEMO_DURATION_SEC || cancelledRef.current) {
        setProgress01(1);
        stopRecording(false);
        return;
      }

      const demo = evaluateDemoFrame(elapsedSec, lang);
      const derived = computeDerivedAnthropometry(demo.anthropometry);
      const sportMetrics = evaluateSportFrame(
        demo.sportId,
        demo.phase01,
        demo.intensityPct,
        demo.anthropometry
      );
      const kneeBio = evaluateKneeBiomechanics(demo.kneeInput, demo.anthropometry);
      const shoulderBio = evaluateShoulderBiomechanics(
        demo.shoulderInput,
        demo.anthropometry
      );

      sceneController.updateState(
        {
          mode: demo.mode,
          sportMetrics,
          anthropometry: demo.anthropometry,
          derivedAnthro: derived,
          kneeBio,
          shoulderBio,
          xray: demo.xray,
          exploded: demo.exploded,
          isolateDeep: false,
          showLiveJoints: false,
          liveKneeXray: false,
          liveShoulderDeep: false,
          liveShoulderXray: false,
          selectedJoint: null,
          selectedKneeStructure: null,
          selectedShoulderStructure: null,
          panelCollapsed: true,
          isPlaying: false,
          speed: 1,
        },
        false
      );
      sceneController.setCameraSpherical(
        demo.cameraAzimuthRad,
        demo.cameraPolarRad,
        demo.cameraZoom
      );

      // Composite WebGL render (cover-crop) + 2D clinical HUD overlay
      const srcCanvas = sceneController.getCanvas();
      ctx.fillStyle = '#0b0f17';
      ctx.fillRect(0, 0, fmt.width, fmt.height);

      const srcAspect = srcCanvas.width / Math.max(1, srcCanvas.height);
      const dstAspect = fmt.width / fmt.height;
      let drawW = fmt.width;
      let drawH = fmt.height;
      let drawX = 0;
      let drawY = 0;
      if (srcAspect > dstAspect) {
        drawW = fmt.height * srcAspect;
        drawX = (fmt.width - drawW) * 0.5;
      } else {
        drawH = fmt.width / srcAspect;
        drawY = (fmt.height - drawH) * 0.5;
      }
      ctx.drawImage(srcCanvas, drawX, drawY, drawW, drawH);

      // Top Brand Banner
      ctx.fillStyle = 'rgba(13, 19, 31, 0.84)';
      ctx.fillRect(36, 36, fmt.width - 72, 118);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(36, 36, fmt.width - 72, 118);

      ctx.fillStyle = '#22d3ee';
      ctx.font = 'bold 28px Inter, sans-serif';
      ctx.fillText('KINESIS 3D · BIOMECHANICS SIMULATOR', 62, 78);

      ctx.fillStyle = '#f1f5f9';
      ctx.font = 'bold 34px Inter, sans-serif';
      ctx.fillText(demo.actTitle, 62, 118);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '22px Inter, sans-serif';
      ctx.fillText(demo.actSubtitle, 62, 144);

      // Bottom Telemetry Strip
      const stripY = fmt.height - 140;
      ctx.fillStyle = 'rgba(13, 19, 31, 0.88)';
      ctx.fillRect(36, stripY, fmt.width - 72, 100);

      const peakJoint = sportMetrics.joints[sportMetrics.peakJointId];
      const badgeColor =
        demo.mode === 'whole-body'
          ? getLoadColorHex(peakJoint.level)
          : demo.mode === 'knee'
            ? getLoadColorHex(kneeBio.ligaments.acl.level)
            : getLoadColorHex(shoulderBio.impingementLevel);
      const badgeText =
        demo.mode === 'whole-body'
          ? `${getLoadSymbol(peakJoint.level)} ${t.joints[peakJoint.id]} ${peakJoint.loadPct}%  ·  GRF ${sportMetrics.grfN} N (${sportMetrics.grfBw}×)`
          : demo.mode === 'knee'
            ? `${getLoadSymbol(kneeBio.ligaments.acl.level)} ${t.hud.flexion} ${Math.round(demo.kneeInput.flexionDeg)}°  ·  ACL ${kneeBio.ligaments.acl.strainPct}% (${kneeBio.ligaments.acl.forceN} N)  ·  TFJ ${kneeBio.tibiofemoralForceKn} kN`
            : `${getLoadSymbol(shoulderBio.impingementLevel)} ${t.hud.elevation} ${Math.round(demo.shoulderInput.elevationDeg)}°  ·  ${t.hud.subacromial} ${shoulderBio.subacromialSpaceMm.toFixed(1)} mm  ·  GH ${shoulderBio.ghReactionKn} kN`;

      ctx.fillStyle = badgeColor;
      ctx.font = 'bold 26px Inter, sans-serif';
      ctx.fillText(badgeText, 62, stripY + 46);

      // Progress bar
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(62, stripY + 68, fmt.width - 124, 10);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(62, stripY + 68, (fmt.width - 124) * demo.progress01, 10);

      setProgress01(demo.progress01);
      setActIndex(demo.actIndex);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  const handleClose = () => {
    const hadRecording = didRecordRef.current;
    didRecordRef.current = false;
    if (recording) {
      stopRecording(true);
    } else if (hadRecording) {
      onDemoEndRestore();
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#0d131f] border border-slate-700 rounded-2xl p-4 sm:p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Film className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-100">
                {t.demoModal.title}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">{t.demoModal.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format Selection */}
        <div className="mt-4">
          <div className="text-xs text-slate-300 font-medium mb-2">
            {t.demoModal.formatLabel}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(['1:1', '9:16', '16:9'] as DemoFormat[]).map((fId) => {
              const info = DEMO_FORMATS[fId];
              return (
                <button
                  key={fId}
                  type="button"
                  disabled={recording}
                  onClick={() => setFormat(fId)}
                  className={`px-3 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    format === fId
                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                      : 'bg-[#0b0f17] text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {lang === 'ru' ? info.labelRu : info.labelEn}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5-Act Storyboard */}
        <div className="mt-4 bg-[#0b0f17] border border-slate-800 rounded-xl p-3">
          <div className="text-[11px] text-slate-400 mb-2">{t.demoModal.actsTitle}</div>
          <div className="space-y-1.5">
            {[0, 1, 2, 3, 4].map((idx) => {
              const sample = evaluateDemoFrame(idx * 4 + 0.5, lang);
              const isActive = recording && actIndex === idx;
              return (
                <div
                  key={idx}
                  className={`flex items-center justify-between text-xs px-2 py-1 rounded-lg ${
                    isActive ? 'bg-cyan-500/15 text-cyan-200' : 'text-slate-300'
                  }`}
                >
                  <span className="truncate">{sample.actTitle}</span>
                  <span className="text-[10px] text-slate-500 font-mono shrink-0">
                    {idx * 4}–{(idx + 1) * 4}s
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Progress / Status */}
        {(recording || downloadUrl) && (
          <div className="mt-3">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-cyan-300">
                {recording ? t.demoModal.recordingStatus : t.demoModal.readyStatus}
              </span>
              <span className="font-mono text-slate-300">
                {Math.round(progress01 * 100)}%
              </span>
            </div>
            <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-cyan-400 transition-all duration-100"
                style={{ width: `${Math.round(progress01 * 100)}%` }}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg p-2">
            {errorMsg}
          </div>
        )}

        {/* Actions */}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {downloadUrl && !recording && (
            <a
              href={downloadUrl}
              download={`kinesis-3d-demo-${format.replace(':', 'x')}.${fileExt}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/50 text-xs font-semibold"
            >
              <Download className="w-4 h-4" />
              <span>{t.demoModal.downloadBtn}</span>
            </a>
          )}

          {!recording ? (
            <button
              type="button"
              onClick={startRecording}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/35 text-cyan-200 border border-cyan-400/60 text-xs font-semibold cursor-pointer"
            >
              <Film className="w-4 h-4" />
              <span>{t.demoModal.startBtn}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => stopRecording(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-400/50 text-xs font-semibold cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span>{t.demoModal.cancelBtn}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
