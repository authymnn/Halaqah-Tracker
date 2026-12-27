"use client";

import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BookOpen, Coins, Users } from "lucide-react";
import type { ComputedSession } from "@/types/halaqah";

interface StatsChartProps {
  pastSessions: ComputedSession[];
  isDark: boolean;
}

type Category = "attendance" | "pages" | "finance";

export function StatsChart({ pastSessions, isDark }: StatsChartProps) {
  const [category, setCategory] = useState<Category>("attendance");
  const [limit, setLimit] = useState<string>("10");

  const data = useMemo(() => {
    const asc = [...pastSessions].sort((a, b) => a.id - b.id);
    const sliced = limit === "all" ? asc : asc.slice(-Number(limit));
    return sliced.map((s) => ({
      label: `#${s.id}`,
      fullLabel: `ครั้งที่ ${s.id} (${s.dateDisplay})`,
      ลงชื่อ: s.registered || 0,
      มาจริง: s.attended || 0,
      จำนวนหน้า: s.totalPages || 0,
      รายจ่าย: s.expense || 0,
      คงเหลือ: s.balance || 0,
    }));
  }, [pastSessions, limit]);

  if (pastSessions.length === 0) return null;

  const gridColor = isDark ? "#262626" : "#e2e8f0";
  const axisColor = isDark ? "#a3a3a3" : "#64748b";
  const tooltipBg = isDark ? "#171717" : "#ffffff";
  const tooltipBorder = isDark ? "#333333" : "#e2e8f0";

  return (
    <section className="rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-emerald-950 dark:text-emerald-300">
          สถิติย้อนหลัง
        </h2>
        <select
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 outline-none focus:border-emerald-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
        >
          <option value="5">5 ครั้งล่าสุด</option>
          <option value="10">10 ครั้งล่าสุด</option>
          <option value="20">20 ครั้งล่าสุด</option>
          <option value="all">ทั้งหมด ({pastSessions.length})</option>
        </select>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setCategory("attendance")}
          className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold transition ${
            category === "attendance"
              ? "border-emerald-600 bg-emerald-700 text-white shadow-sm"
              : "border-slate-200 bg-slate-50/70 text-slate-600 hover:border-emerald-300 dark:border-neutral-800 dark:bg-neutral-800/60 dark:text-neutral-300"
          }`}
        >
          <Users className="h-4 w-4" />
          ผู้เข้าร่วม
        </button>
        <button
          type="button"
          onClick={() => setCategory("pages")}
          className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold transition ${
            category === "pages"
              ? "border-amber-600 bg-amber-600 text-white shadow-sm"
              : "border-slate-200 bg-slate-50/70 text-slate-600 hover:border-amber-300 dark:border-neutral-800 dark:bg-neutral-800/60 dark:text-neutral-300"
          }`}
        >
          <BookOpen className="h-4 w-4" />
          จำนวนหน้า
        </button>
        <button
          type="button"
          onClick={() => setCategory("finance")}
          className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold transition ${
            category === "finance"
              ? "border-emerald-600 bg-emerald-700 text-white shadow-sm"
              : "border-slate-200 bg-slate-50/70 text-slate-600 hover:border-emerald-300 dark:border-neutral-800 dark:bg-neutral-800/60 dark:text-neutral-300"
          }`}
        >
          <Coins className="h-4 w-4" />
          รายจ่าย
        </button>
      </div>

      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {category === "attendance" ? (
            <LineChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} />
              <YAxis tick={{ fill: axisColor, fontSize: 11 }} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  borderColor: tooltipBorder,
                  borderRadius: 12,
                  fontSize: 12,
                }}
                labelFormatter={(_, payload) =>
                  payload?.[0]?.payload?.fullLabel || ""
                }
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line
                type="monotone"
                dataKey="ลงชื่อ"
                stroke="#ca8a04"
                strokeWidth={2.5}
                dot={{ r: 3.5 }}
                activeDot={{ r: 5 }}
              />
              <Line
                type="monotone"
                dataKey="มาจริง"
                stroke="#059669"
                strokeWidth={2.5}
                dot={{ r: 3.5 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          ) : category === "pages" ? (
            <AreaChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="pagesFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ca8a04" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#ca8a04" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} />
              <YAxis tick={{ fill: axisColor, fontSize: 11 }} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  borderColor: tooltipBorder,
                  borderRadius: 12,
                  fontSize: 12,
                }}
                labelFormatter={(_, payload) =>
                  payload?.[0]?.payload?.fullLabel || ""
                }
              />
              <Area
                type="monotone"
                dataKey="จำนวนหน้า"
                stroke="#ca8a04"
                strokeWidth={2.5}
                fill="url(#pagesFill)"
                dot={{ r: 3 }}
              />
            </AreaChart>
          ) : (
            <AreaChart data={data} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="expFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#059669" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} />
              <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  borderColor: tooltipBorder,
                  borderRadius: 12,
                  fontSize: 12,
                }}
                labelFormatter={(_, payload) =>
                  payload?.[0]?.payload?.fullLabel || ""
                }
                formatter={(val, name) => [`฿${Number(val || 0).toLocaleString()}`, name]}
              />
              <Area
                type="monotone"
                dataKey="รายจ่าย"
                stroke="#059669"
                strokeWidth={2.5}
                fill="url(#expFill)"
                dot={{ r: 3 }}
              />
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>
    </section>
  );
}
