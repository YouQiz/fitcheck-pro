import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  History,
  RotateCcw,
  Trash2,
  Trophy,
} from 'lucide-react';
import { EXERCISES } from '@/config/exercises';
import { computeNutritionPlan } from '@/features/nutrition';
import { exportReportCardPng } from '@/features/reportCard';
import { useAppStore } from '@/stores/useAppStore';

export function AnalyticsSection() {
  const sessions = useAppStore((s) => s.sessions);
  const inspectedSessionId = useAppStore((s) => s.inspectedSessionId);
  const setInspectedSessionId = useAppStore((s) => s.setInspectedSessionId);
  const deleteSession = useAppStore((s) => s.deleteSession);
  const undoDeleteSession = useAppStore((s) => s.undoDeleteSession);
  const lastDeletedSession = useAppStore((s) => s.lastDeletedSession);
  const liveAnalysis = useAppStore((s) => s.analysis);
  const nutritionProfile = useAppStore((s) => s.nutritionProfile);

  const [selectedRepIdx, setSelectedRepIdx] = useState<number | 'all'>('all');

  const activeSession = useMemo(() => {
    if (!sessions.length) return null;
    return sessions.find((s) => s.id === inspectedSessionId) ?? sessions[0];
  }, [sessions, inspectedSessionId]);

  const nutritionPlan = useMemo(
    () => computeNutritionPlan(nutritionProfile, sessions),
    [nutritionProfile, sessions],
  );

  // Build waveform data: prefer inspected session telemetry, fall back to live wave
  const activeConfig = activeSession
    ? EXERCISES[activeSession.exerciseId]
    : liveAnalysis
      ? EXERCISES[liveAnalysis.exerciseId]
      : EXERCISES.squat;

  const primaryMetricDef = activeConfig.metrics.find(
    (m) => m.id === activeConfig.primaryMetricId,
  );

  const waveData = useMemo(() => {
    if (activeSession && activeSession.repTelemetries.length > 0) {
      const pts =
        selectedRepIdx === 'all'
          ? activeSession.repTelemetries.flatMap((r) => r.points)
          : (activeSession.repTelemetries[selectedRepIdx]?.points ?? []);
      const baseT = pts[0]?.tMs ?? 0;
      return pts.map((p, idx) => ({
        idx,
        sec: Number(((p.tMs - baseT) / 1000).toFixed(2)),
        value: p.primaryValue,
        hasError: p.hasError,
      }));
    }

    if (liveAnalysis && liveAnalysis.liveWave.length > 0) {
      const pts = liveAnalysis.liveWave;
      const baseT = pts[0]?.tMs ?? 0;
      return pts.map((p, idx) => ({
        idx,
        sec: Number(((p.tMs - baseT) / 1000).toFixed(2)),
        value: p.primaryValue,
        hasError: p.hasError,
      }));
    }

    return [];
  }, [activeSession, selectedRepIdx, liveAnalysis]);

  const radarData = useMemo(() => {
    const r = activeSession?.radar ?? liveAnalysis?.radar;
    if (!r) {
      return [
        { dim: '幅度深度', score: 0 },
        { dim: '核心稳定', score: 0 },
        { dim: '左右对称', score: 0 },
        { dim: '节奏控制', score: 0 },
        { dim: '标准达标', score: 0 },
      ];
    }
    return [
      { dim: '幅度深度', score: r.depth },
      { dim: '核心稳定', score: r.stability },
      { dim: '左右对称', score: r.symmetry },
      { dim: '节奏控制', score: r.tempo },
      { dim: '标准达标', score: r.accuracy },
    ];
  }, [activeSession, liveAnalysis]);

  const selectedRepObj =
    activeSession && selectedRepIdx !== 'all'
      ? activeSession.repTelemetries[selectedRepIdx] ?? null
      : null;

  return (
    <section id="analytics" className="scroll-mt-28 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs font-bold tracking-widest text-sky-400 uppercase">
            02 · TELEMETRY &amp; REVIEW
          </div>
          <h2 className="mt-1 text-xl font-extrabold text-white sm:text-2xl">
            动作波形回放、五维雷达与错误归因复盘
          </h2>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            每次训练自动归档单次关节角度波形、离心/向心耗时与高频代偿标签，支持一键导出高清训练复盘战报 PNG。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastDeletedSession && (
            <button
              type="button"
              onClick={undoDeleteSession}
              className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-400/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              撤销删除「{lastDeletedSession.exerciseName}」
            </button>
          )}

          {activeSession && (
            <button
              type="button"
              data-testid="btn-export-png"
              onClick={() => exportReportCardPng(activeSession, nutritionPlan)}
              className="flex items-center gap-1.5 rounded-xl border border-[#C6FF00]/50 bg-[#C6FF00]/15 px-3.5 py-2 text-xs font-bold text-[#C6FF00] transition hover:bg-[#C6FF00]/25"
            >
              <Download className="h-4 w-4" />
              导出高清训练战报 PNG
            </button>
          )}
        </div>
      </div>

      {/* Top Row: Waveform Telemetry + 5-Dim Radar */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Waveform Replay */}
        <div className="hud-card rounded-2xl p-4 sm:p-5 lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-sky-400" />
              <h3 className="text-sm font-bold text-white">
                生物力学角度波形回放（{activeConfig.name} · {primaryMetricDef?.label ?? '主指标'}）
              </h3>
            </div>
            {primaryMetricDef?.idealMin !== undefined && primaryMetricDef?.idealMax !== undefined && (
              <span className="rounded-md bg-[#C6FF00]/10 px-2 py-0.5 font-mono text-[11px] text-[#C6FF00]">
                绿色阴影 = 达标区间 ({primaryMetricDef.idealMin} ~ {primaryMetricDef.idealMax}
                {primaryMetricDef.unit === '°' ? '°' : ''})
              </span>
            )}
          </div>

          {/* Per-Rep selector chips */}
          {activeSession && activeSession.repTelemetries.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedRepIdx('all')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  selectedRepIdx === 'all'
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/50'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                全部波形 ({activeSession.repTelemetries.length} 次)
              </button>
              {activeSession.repTelemetries.map((rep, idx) => (
                <button
                  key={rep.repIndex}
                  type="button"
                  onClick={() => setSelectedRepIdx(idx)}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    selectedRepIdx === idx
                      ? rep.isStandard
                        ? 'bg-[#C6FF00]/20 text-[#C6FF00] ring-1 ring-[#C6FF00]/50'
                        : 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/50'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>#{rep.repIndex}</span>
                  <span>{rep.isStandard ? '达标' : '纠偏'}</span>
                </button>
              ))}
            </div>
          )}

          {/* Chart */}
          <div className="h-56 w-full rounded-xl border border-slate-800/80 bg-[#080D17] p-2">
            {waveData.length > 1 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={waveData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="waveGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis
                    dataKey="sec"
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    unit="s"
                    minTickGap={24}
                  />
                  <YAxis
                    domain={[primaryMetricDef?.min ?? 'auto', primaryMetricDef?.max ?? 'auto']}
                    tick={{ fill: '#64748B', fontSize: 11 }}
                  />
                  {primaryMetricDef?.idealMin !== undefined &&
                    primaryMetricDef?.idealMax !== undefined && (
                      <ReferenceArea
                        y1={primaryMetricDef.idealMin}
                        y2={primaryMetricDef.idealMax}
                        fill="#C6FF00"
                        fillOpacity={0.09}
                      />
                    )}
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1220',
                      border: '1px solid rgba(148,163,184,0.25)',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                    formatter={(val) => [
                      `${val}${primaryMetricDef?.unit === '°' ? '°' : ''}`,
                      primaryMetricDef?.label ?? '指标',
                    ]}
                    labelFormatter={(label) => `时刻 ${label}s`}
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke="#38BDF8"
                    strokeWidth={2.5}
                    fill="url(#waveGrad)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-slate-500">
                <Activity className="h-6 w-6 text-slate-600" />
                <p>点击顶部「③ 6 秒动态闭环演示」或开启摄像头，即可生成实时动作生物力学波形图</p>
              </div>
            )}
          </div>

          {/* Selected single-rep breakdown */}
          {selectedRepObj && (
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs sm:grid-cols-4">
              <div>
                <div className="text-[11px] text-slate-400">波谷 / 波峰</div>
                <div className="font-mono font-bold text-white">
                  {selectedRepObj.minMetric} / {selectedRepObj.maxMetric}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">离心 / 向心耗时</div>
                <div className="font-mono font-bold text-sky-300">
                  {(selectedRepObj.eccentricMs / 1000).toFixed(2)}s /{' '}
                  {(selectedRepObj.concentricMs / 1000).toFixed(2)}s
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">动作抖动标准差</div>
                <div className="font-mono font-bold text-[#C6FF00]">
                  {selectedRepObj.stabilityJitterDeg}°
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">单次判定</div>
                <div
                  className={`font-bold ${selectedRepObj.isStandard ? 'text-emerald-400' : 'text-rose-400'}`}
                >
                  {selectedRepObj.isStandard
                    ? '标准达标'
                    : selectedRepObj.failedTags.join('、') || '未达标'}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 5-Dimension Ability Radar */}
        <div className="hud-card rounded-2xl p-4 sm:p-5 lg:col-span-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[#C6FF00]" />
              <h3 className="text-sm font-bold text-white">五维体态与动作质量雷达</h3>
            </div>
            <div className="rounded-lg bg-[#C6FF00]/15 px-2.5 py-1 font-mono text-xs font-extrabold text-[#C6FF00]">
              综合 {(activeSession?.radar.overall ?? liveAnalysis?.radar.overall ?? 0)} 分
            </div>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart cx="50%" cy="52%" outerRadius="72%" data={radarData}>
                <PolarGrid stroke="rgba(148,163,184,0.2)" />
                <PolarAngleAxis
                  dataKey="dim"
                  tick={{ fill: '#CBD5E1', fontSize: 12, fontWeight: 600 }}
                />
                <PolarRadiusAxis
                  angle={90}
                  domain={[0, 100]}
                  tick={false}
                  axisLine={false}
                />
                <Radar
                  name="得分"
                  dataKey="score"
                  stroke="#C6FF00"
                  strokeWidth={2.2}
                  fill="#C6FF00"
                  fillOpacity={0.24}
                  isAnimationActive={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1220',
                    border: '1px solid rgba(198,255,0,0.35)',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-5 gap-1.5 text-center text-[11px]">
            {radarData.map((d) => (
              <div key={d.dim} className="rounded-lg bg-slate-900/80 px-1 py-1.5">
                <div className="truncate text-slate-400">{d.dim.slice(0, 2)}</div>
                <div className="font-mono font-bold text-white">{d.score}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Session History List with Error Attribution Tags */}
      <div className="hud-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 shrink-0 text-amber-400" />
            <h3 className="text-sm font-bold text-white">
              本地训练记录与错误归因标签（{sessions.length} 条）
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">点击记录切换上方波形与雷达</span>
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
            暂无训练记录。点击上方「③ 6 秒动态闭环演示」跑完演示后将自动保存并联动下方饮食配比。
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {sessions.map((item) => {
              const isSelected = activeSession?.id === item.id;
              const timeStr = new Date(item.createdAt).toLocaleString('zh-CN', {
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={item.id}
                  onClick={() => {
                    setInspectedSessionId(item.id);
                    setSelectedRepIdx('all');
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setInspectedSessionId(item.id);
                      setSelectedRepIdx('all');
                    }
                  }}
                  className={`group cursor-pointer rounded-xl border p-3.5 transition ${
                    isSelected
                      ? 'border-[#C6FF00]/50 bg-[#C6FF00]/5'
                      : 'border-slate-800/90 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white">{item.exerciseName}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#C6FF00]">
                          {item.kind === 'hold'
                            ? `标准 ${item.standardHoldSec.toFixed(1)}s / ${item.holdSec.toFixed(1)}s`
                            : `标准 ${item.standardReps} / ${item.totalReps} 次`}
                        </span>
                        <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[11px] text-sky-300">
                          达标 {item.accuracy}%
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400">
                        {timeStr} · 肌群：{item.primaryMuscles.join(' / ')}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          exportReportCardPng(item, nutritionPlan);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-[#C6FF00]"
                        title="导出该条记录战报 PNG"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteSession(item.id);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400"
                        title="删除记录（支持一键撤销）"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Amber error attribution tags */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {item.topAttributionTags.length > 0 ? (
                      item.topAttributionTags.map((t) => (
                        <span
                          key={t.tag}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-300"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          主要提示：{t.tag} ({t.count})
                        </span>
                      ))
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        全程标准无代偿
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
