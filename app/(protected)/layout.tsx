import { Suspense } from "react";
import { redirect } from "next/navigation";
import { NavbarWrapper } from "@/components/layout/NavbarWrapper";
import { NavbarFallback } from "@/components/layout/NavbarFallback";
import { requireAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/database/prisma";
import { Providers } from "@/components/ui/Providers";

export default async function ProtectedLayout({
    children,
}: {
    children: React.ReactNode;
}): Promise<React.ReactElement> {
    const session = await requireAuth();

    // Onboarding guard: check DB directly so claims stay current.
    if (session.user.role !== "system_admin") {
        const dbUser = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: {
                schoolId: true,
                isPrimary: true,
                onboardingStatus: true,
                teacher: { select: { id: true } },
            },
        });

        if (!dbUser?.teacher) {
            redirect("/teacher-profile");
        }

        if (!dbUser?.schoolId) {
            redirect("/school-setup");
        }

        if (
            session.user.role === "school_admin" &&
            dbUser.isPrimary &&
            dbUser.onboardingStatus !== "COMPLETED"
        ) {
            redirect("/school-setup");
        }
    }

    return (
        <Providers>
            <div className="protected-shell min-h-screen">
                <Suspense fallback={<NavbarFallback />}>
                    <NavbarWrapper />
                </Suspense>
                <main id="main-content" tabIndex={-1} className="lg:pt-[var(--navbar-height)]">
                    {children}
                </main>
            </div>
        </Providers>
    );
}
