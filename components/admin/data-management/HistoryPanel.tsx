import { EventRow } from "./EventRow";
import type { DataManagementEventItem } from "./types";

export function HistoryPanel({ events }: { events: DataManagementEventItem[] }) {
    return (
        <section className="rounded-2xl border border-emerald-100 bg-surface p-4 shadow-sm lg:col-span-2">
            <h2 className="text-base font-bold text-heading">
                ประวัติการจัดการข้อมูลล่าสุด
            </h2>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
                {events.length === 0 ? (
                    <p className="text-sm text-muted-on-tint">เลือกข้อมูลเพื่อโหลดประวัติ</p>
                ) : (
                    events.slice(0, 8).map((event) => (
                        <EventRow key={event.id} event={event} />
                    ))
                )}
            </div>
        </section>
    );
}
