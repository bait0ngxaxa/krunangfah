"use client";

import "./globals.css";
import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";

export default function GlobalError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        // Log the error to an error reporting service
        console.error("Global error:", error);
    }, [error]);

    return (
        <html>
            <body>
                <div className="min-h-screen bg-linear-to-br from-pink-50 via-purple-50 to-blue-50 flex items-center justify-center p-4">
                    <div className="max-w-md w-full bg-surface rounded-2xl shadow-xl p-8 text-center">
                        <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-red-100 flex items-center justify-center">
                            <AlertTriangle className="w-10 h-10 text-red-500" />
                        </div>
                        <h2 className="text-2xl font-bold text-heading mb-3">
                            เกิดข้อผิดพลาด
                        </h2>
                        <p className="text-body mb-6">
                            ขออภัย เกิดข้อผิดพลาดที่ไม่คาดคิด
                            กรุณาลองใหม่อีกครั้ง
                        </p>
                        {error.digest && (
                            <p className="text-xs text-gray-400 mb-4 font-mono">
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
                            <Link
                                href="/"
                                className="px-6 py-3 bg-gray-100 text-body rounded-lg hover:bg-gray-200 transition-base font-medium"
                            >
                                กลับหน้าหลัก
                            </Link>
                        </div>
                    </div>
                </div>
            </body>
        </html>
    );
}
