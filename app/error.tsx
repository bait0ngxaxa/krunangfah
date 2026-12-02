"use client";

import { useEffect } from "react";
import { Frown } from "lucide-react";

export default function Error({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error("Page error:", error);
    }, [error]);

    return (
        <main
            id="main-content"
            tabIndex={-1}
            className="min-h-screen bg-linear-to-br from-pink-50 via-purple-50 to-blue-50 flex items-center justify-center p-4"
        >
            <div className="max-w-md w-full bg-surface rounded-2xl shadow-xl p-8 text-center">
                <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-orange-100 flex items-center justify-center">
                    <Frown className="w-10 h-10 text-orange-500" />
                </div>
                <h2 className="text-2xl font-bold text-heading mb-3">
                    เกิดข้อผิดพลาด
                </h2>
                <p className="text-body mb-6">
                    ขออภัย ไม่สามารถโหลดหน้านี้ได้ กรุณาลองใหม่อีกครั้ง
                </p>
                {process.env.NODE_ENV === "development" && error.message && (
                    <p className="text-sm text-muted-on-tint mb-4 p-3 bg-gray-50 rounded-lg font-mono text-left overflow-auto max-h-32">
                        {error.message}
                    </p>
                )}
                {error.digest && (
                    <p className="text-xs text-gray-400 mb-4">
                        Error ID: {error.digest}
                    </p>
                )}
                <div className="flex gap-3 justify-center">
                    <button
                        onClick={reset}
                        className="px-6 py-3 ui-button ui-button--primary rounded-lg transition-colors font-medium"
                    >
                        ลองใหม่อีกครั้ง
                    </button>
                    <a
                        href="/dashboard"
                        className="px-6 py-3 bg-gray-100 text-body rounded-lg hover:bg-gray-200 transition-base font-medium"
                    >
                        กลับ Dashboard
                    </a>
                </div>
            </div>
        </main>
    );
}
