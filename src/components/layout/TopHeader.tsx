import { ShieldCheck, Sparkles, Volume2, VolumeX, Cpu } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { voiceCoach } from '@/features/voiceCoach';

interface TopHeaderProps {
  onQuickDemo: (kind: 'good' | 'bad' | 'dynamic') => void;
}

export function TopHeader({ onQuickDemo }: TopHeaderProps) {
  const voiceEnabled = useAppStore((s) => s.voiceEnabled);
  const toggleVoiceEnabled = useAppStore((s) => s.toggleVoiceEnabled);
  const detectorReady = useAppStore((s) => s.detectorReady);
  const detectorLoading = useAppStore((s) => s.detectorLoading);
  const detectorDelegate = useAppStore((s) => s.detectorDelegate);

  const handleToggleVoice = () => {
    const next = !voiceEnabled;
    toggleVoiceEnabled();
    voiceCoach.setEnabled(next);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070B12]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          {/* Brand */}
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#C6FF00]/40 bg-[#C6FF00]/10 shadow-[0_0_20px_rgba(198,255,0,0.16)] sm:h-10 sm:w-10">
              <svg viewBox="0 0 28 28" className="h-5 w-5 sm:h-6 sm:w-6" fill="none" aria-hidden="true">
                <circle cx="14" cy="5.5" r="2.5" stroke="#C6FF00" strokeWidth="1.8" />
                <path
                  d="M14 8.5V15.5M14 10.5L8.5 13.5M14 10.5L19.5 13.5M14 15.5L9.5 22.5M14 15.5L18.5 22.5"
                  stroke="#C6FF00"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="9.5" cy="22.5" r="1.4" fill="#38BDF8" />
                <circle cx="18.5" cy="22.5" r="1.4" fill="#38BDF8" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="whitespace-nowrap text-base font-extrabold tracking-tight text-white sm:text-lg">
                  FitCheck <span className="text-[#C6FF00]">Pro</span>
                </span>
                <span className="hidden whitespace-nowrap rounded-md border border-[#C6FF00]/30 bg-[#C6FF00]/10 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-[#C6FF00] xl:inline-block">
                  33-KEYPOINT HUD
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-400">
                纯前端 AI 健身动作纠错私教 · 波形回放与饮食闭环
              </p>
            </div>
          </div>

          {/* Section Nav (Desktop, strictly single-line) */}
          <nav className="hidden shrink-0 items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/60 p-1 md:flex">
            <a
              href="#trainer"
              className="whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-800 hover:text-[#C6FF00]"
            >
              01 实时训练台
            </a>
            <a
              href="#analytics"
              className="whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-[#C6FF00]"
            >
              02 波形与战报
            </a>
            <a
              href="#nutrition"
              className="whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-slate-800 hover:text-[#C6FF00]"
            >
              03 饮食联动
            </a>
          </nav>

          {/* Status & Controls (strictly single-line) */}
          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden whitespace-nowrap items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 lg:flex">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>0 数据上传</span>
            </div>

            <div
              className="hidden whitespace-nowrap items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 sm:flex"
              title="同源本地 MediaPipe WASM 引擎状态"
            >
              <Cpu className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              <span>
                {detectorLoading
                  ? '加载模型...'
                  : detectorReady
                    ? `本地 ${detectorDelegate ?? 'WASM'}`
                    : '本地模型待命'}
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleVoice}
              className={`flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                voiceEnabled
                  ? 'border-[#C6FF00]/40 bg-[#C6FF00]/10 text-[#C6FF00]'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
              title={voiceEnabled ? '已开启中文语音纠偏（含防刷屏节流）' : '语音已静音'}
            >
              {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{voiceEnabled ? '语音开' : '静音'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Judge 30-second Guided Demo Bar (in normal document flow so mobile sticky header stays compact) */}
      <div className="border-b border-slate-800/70 bg-slate-950/75">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#C6FF00]" />
            <span className="font-semibold text-white">免摄像头 30 秒极速体验：</span>
            <span className="hidden text-slate-400 lg:inline">
              无需授权镜头，一键驱动真实几何引擎验证标准绿勾、错误标红与 6 秒动态计次闭环
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onQuickDemo('good')}
              className="whitespace-nowrap rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              ① 标准绿勾示范
            </button>
            <button
              type="button"
              onClick={() => onQuickDemo('bad')}
              className="whitespace-nowrap rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
            >
              ② 错误标红报警
            </button>
            <button
              type="button"
              onClick={() => onQuickDemo('dynamic')}
              className="whitespace-nowrap rounded-lg border border-[#C6FF00]/50 bg-[#C6FF00]/15 px-3 py-1 text-xs font-bold text-[#C6FF00] transition hover:bg-[#C6FF00]/25"
            >
              ③ 6 秒动态闭环演示
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
