import { useMemo } from 'react';
import { Flame, Utensils, Zap, CheckCircle2 } from 'lucide-react';
import { computeNutritionPlan } from '@/features/nutrition';
import { useAppStore } from '@/stores/useAppStore';
import type { ActivityLevel, FitnessGoal, Gender } from '@/types/session';

export function NutritionSection() {
  const profile = useAppStore((s) => s.nutritionProfile);
  const updateProfile = useAppStore((s) => s.updateNutritionProfile);
  const sessions = useAppStore((s) => s.sessions);

  const plan = useMemo(() => computeNutritionPlan(profile, sessions), [profile, sessions]);

  return (
    <section id="nutrition" className="scroll-mt-28 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold tracking-widest text-[#C6FF00] uppercase">
            <span>03 · NUTRITION LINKAGE</span>
          </div>
          <h2 className="mt-1 text-xl font-extrabold text-white sm:text-2xl">
            训练 ↔ 离线饮食营养自动联动
          </h2>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            基于 Mifflin-St Jeor 公式纯本地精算 BMR/TDEE，自动识别今日训练部位动态调节碳水，并换算为食堂/居家常见食物克数。
          </p>
        </div>

        {/* Dynamic training linkage badge */}
        <div
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
            plan.hasBigMuscleTrainingToday
              ? 'border-[#C6FF00]/45 bg-[#C6FF00]/12 text-[#C6FF00]'
              : plan.carbBoostPercent > 0
                ? 'border-sky-400/40 bg-sky-400/10 text-sky-300'
                : 'border-slate-700 bg-slate-900/80 text-slate-300'
          }`}
        >
          <Zap className="h-4 w-4 shrink-0" />
          {plan.hasBigMuscleTrainingToday ? (
            <span>
              已识别今日大肌群训练（{plan.trainedMusclesToday.slice(0, 3).join(' / ')}）· 碳水自动{' '}
              <strong>+{plan.carbBoostPercent}%</strong>
            </span>
          ) : plan.carbBoostPercent > 0 ? (
            <span>
              已识别今日核心/有氧训练 · 碳水自动 <strong>+{plan.carbBoostPercent}%</strong>
            </span>
          ) : (
            <span>今日暂无训练记录（休息日基线）· 跑一次 6 秒动态演示即可体验联动</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Profile & BMR/TDEE Overview */}
        <div className="hud-card rounded-2xl p-5 lg:col-span-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">个人生理参数（本地存储）</h3>
            <span className="text-[11px] text-slate-400">实时重算</span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">性别</span>
              <select
                value={profile.gender}
                onChange={(e) => updateProfile({ gender: e.target.value as Gender })}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-slate-100 outline-none focus:border-[#C6FF00]"
              >
                <option value="male">男</option>
                <option value="female">女</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">训练目标</span>
              <select
                value={profile.goal}
                onChange={(e) => updateProfile({ goal: e.target.value as FitnessGoal })}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-slate-100 outline-none focus:border-[#C6FF00]"
              >
                <option value="cut">减脂刷脂 (-15%)</option>
                <option value="maintain">塑形维持 (均衡)</option>
                <option value="bulk">增肌进阶 (+10%)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">年龄 (岁)</span>
              <input
                type="number"
                min={14}
                max={80}
                value={profile.age}
                onChange={(e) => updateProfile({ age: Math.max(14, Number(e.target.value) || 20) })}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-slate-100 outline-none focus:border-[#C6FF00]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">身高 (cm)</span>
              <input
                type="number"
                min={130}
                max={220}
                value={profile.heightCm}
                onChange={(e) =>
                  updateProfile({ heightCm: Math.max(130, Number(e.target.value) || 170) })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-slate-100 outline-none focus:border-[#C6FF00]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">体重 (kg)</span>
              <input
                type="number"
                min={35}
                max={160}
                value={profile.weightKg}
                onChange={(e) =>
                  updateProfile({ weightKg: Math.max(35, Number(e.target.value) || 65) })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-slate-100 outline-none focus:border-[#C6FF00]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">日常活动量</span>
              <select
                value={profile.activity}
                onChange={(e) => updateProfile({ activity: e.target.value as ActivityLevel })}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-slate-100 outline-none focus:border-[#C6FF00]"
              >
                <option value="sedentary">久坐少动</option>
                <option value="light">每周练 1–3 次</option>
                <option value="moderate">每周练 3–5 次</option>
                <option value="active">高强度日练</option>
              </select>
            </label>
          </div>

          {/* Energy KPI box */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-slate-400">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                基础代谢 BMR / 每日消耗 TDEE
              </span>
              <span className="font-mono font-bold text-slate-200">
                {plan.bmr} / {plan.tdee} kcal
              </span>
            </div>

            <div className="flex items-baseline justify-between border-t border-slate-800/80 pt-2.5">
              <span className="text-xs font-semibold text-slate-300">今日建议总摄入</span>
              <span className="font-mono text-2xl font-extrabold text-[#C6FF00]">
                {plan.targetCalories} <span className="text-xs font-medium text-slate-400">kcal</span>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-center">
              <div className="rounded-lg bg-sky-500/10 py-2">
                <div className="text-[11px] text-sky-300">蛋白质</div>
                <div className="font-mono text-base font-extrabold text-white">{plan.proteinG}g</div>
              </div>
              <div className="rounded-lg bg-[#C6FF00]/10 py-2">
                <div className="text-[11px] text-[#C6FF00]">
                  碳水 {plan.carbBoostPercent > 0 ? `+${plan.carbBoostPercent}%` : ''}
                </div>
                <div className="font-mono text-base font-extrabold text-white">{plan.carbsG}g</div>
              </div>
              <div className="rounded-lg bg-amber-500/10 py-2">
                <div className="text-[11px] text-amber-300">优质脂肪</div>
                <div className="font-mono text-base font-extrabold text-white">{plan.fatG}g</div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: 4 Meals Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8">
          {plan.meals.map((meal) => (
            <div
              key={meal.id}
              className="hud-card flex flex-col justify-between rounded-2xl p-4 transition hover:border-slate-700"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Utensils className="h-4 w-4 text-[#C6FF00]" />
                    <h4 className="text-sm font-bold text-white">{meal.name}</h4>
                  </div>
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#C6FF00]">
                    {meal.ratioPercent}% · {meal.calories} kcal
                  </span>
                </div>

                <div className="mt-2.5 flex gap-3 text-[11px] font-mono text-slate-400">
                  <span>蛋白 {meal.proteinG}g</span>
                  <span>·</span>
                  <span>碳水 {meal.carbsG}g</span>
                  <span>·</span>
                  <span>脂肪 {meal.fatG}g</span>
                </div>

                <ul className="mt-3 space-y-2 border-t border-slate-800/80 pt-3">
                  {meal.foods.map((f) => (
                    <li
                      key={f.name}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400/80" />
                        <span>{f.name}</span>
                        {f.note && (
                          <span className="hidden text-[11px] text-slate-500 sm:inline">
                            ({f.note})
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-mono font-bold text-white">{f.grams}g</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
