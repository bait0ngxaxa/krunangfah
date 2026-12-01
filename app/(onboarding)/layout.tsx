import { requireAuth } from "@/lib/auth/session";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { NavbarGreenBar } from "@/components/layout/NavbarGreenBar";
import { Providers } from "@/components/ui/Providers";

export default async function OnboardingLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    await requireAuth();

    return (
        <Providers>
            <div className="flow-root lg:fixed lg:inset-x-0 lg:top-0 lg:z-50">
                <NavbarGreenBar>
                    <div className="ml-auto pr-6 sm:pr-10 lg:pr-16">
                        <LogoutButton variant="navbar" />
                    </div>
                </NavbarGreenBar>
            </div>
            <main id="main-content" tabIndex={-1} className="lg:pt-[var(--navbar-height)]">
                {children}
            </main>
        </Providers>
    );
}
