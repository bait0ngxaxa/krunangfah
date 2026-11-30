import type { RiskLevelSummary } from "@/lib/actions/analytics/types";
import { RISK_LEVELS } from "@/lib/constants/risk-levels";
import { toSafeCount } from "../utils";

interface PhqSummaryTableProps {
    riskLevelSummary: RiskLevelSummary[];
}

export function PhqSummaryTable({ riskLevelSummary }: PhqSummaryTableProps) {
    const orderedSummary = RISK_LEVELS
        .map((level) =>
            riskLevelSummary.find((item) => item.riskLevel === level),
        )
        .filter((item): item is RiskLevelSummary => item !== undefined);

    return (
        <div className="relative overflow-hidden rounded-3xl border border-gray-200/80 bg-linear-to-br from-white via-slate-50/60 to-emerald-50/40 p-3 sm:p-6 shadow-[0_16px_35px_-22px_rgba(15,23,42,0.45)]">
            <div className="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-emerald-200/35 glow-blob-k138" />
            <div className="pointer-events-none absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-cyan-200/25 glow-blob-k150" />
            <h2 className="relative mb-6 text-center text-xl font-extrabold tracking-tight text-slate-800">
                ผลการคัดกรอง PHQ-A
            </h2>
            <div role="region" aria-label="ผลการคัดกรอง PHQ-A" tabIndex={0} className="focus-visible:outline-2 focus-visible:-outline-offset-2 relative overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/80 shadow-sm">
                <table className="w-full" aria-label="ผลการคัดกรอง PHQ-A">
                    <thead>
                        <tr className="bg-slate-50/80 border-b border-slate-200">
                            <th scope="col" className="px-6 py-4 text-left text-sm font-bold text-slate-700">
                                จากนักเรียนที่คัด
                                <br />
                                กรองได้ทั้งหมด
                            </th>
                            <th scope="col" className="px-3 py-4 text-center sm:px-6 text-sm font-bold text-slate-700 w-32">
                                จำนวน (คน)
                            </th>
                            <th scope="col" className="px-3 py-4 text-center sm:px-6 text-sm font-bold text-slate-700">
                                สั่งต่อโรงพยาบาล
                            </th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {orderedSummary.map((item) => {
                            const count = toSafeCount(item.count);
                            const referralCount = toSafeCount(item.referralCount);

                            return (
                                <tr
                                    key={item.riskLevel}
                                    className="hover:bg-cyan-50/50 transition-colors"
                                    style={{
                                        backgroundColor:
                                            count > 0
                                                ? `${item.color}08`
                                                : "transparent",
                                    }}
                                >
                                    <th scope="row" className="px-3 py-4 text-left text-sm font-bold sm:px-6"
                                        style={{ color: item.color }}
                                    >
                                        <span className="flex items-center gap-2">
                                            <span
                                                className="w-3 h-3 shrink-0 rounded-full shadow-sm"
                                                style={{
                                                    backgroundColor: item.color,
                                                }}
                                                aria-hidden="true"
                                            />
                                            {item.label}
                                        </span>
                                    </th>
                                    <td className="px-3 py-4 text-center sm:px-6 text-xl font-bold text-gray-800">
                                        {count}
                                    </td>
                                    <td className="px-3 py-4 text-center sm:px-6">
                                        {referralCount > 0 ? (
                                            <span className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-full bg-rose-100 px-3 text-sm font-bold text-rose-600 shadow-sm">
                                                {referralCount}
                                            </span>
                                        ) : (
                                            <span className="text-gray-400 font-medium">
                                                -
                                            </span>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
