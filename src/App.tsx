import { useRef } from 'react';
import { AnalyticsSection } from '@/components/analytics/AnalyticsSection';
import { TopHeader } from '@/components/layout/TopHeader';
import { NutritionSection } from '@/components/nutrition/NutritionSection';
import {
  TrainerWorkbench,
  type TrainerWorkbenchHandle,
} from '@/components/trainer/TrainerWorkbench';

export function App() {
  const trainerRef = useRef<TrainerWorkbenchHandle | null>(null);

  return (
    <div className="min-h-screen flex flex-col">
      <TopHeader
        onQuickDemo={(kind) => {
          trainerRef.current?.triggerQuickDemo(kind);
        }}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-12 px-4 py-6 sm:px-6 sm:py-8">
        <TrainerWorkbench ref={trainerRef} />
        <div className="border-t border-slate-800/70" />
        <AnalyticsSection />
        <div className="border-t border-slate-800/70" />
        <NutritionSection />
      </main>

      <footer className="mt-10 border-t border-slate-800/70 bg-slate-950/60 py-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-slate-500 sm:px-6">
          <span>
            FitCheck Pro · 纯前端 WASM + MediaPipe PoseLandmarker 33 关键点 AI 健身纠错私教
          </span>
          <span>100% 本地推理 · 模型同源内置 · 零摄像头画面上传</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
