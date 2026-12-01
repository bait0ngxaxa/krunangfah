"use client";

import { createContext, useContext, useTransition, type ReactElement, type ReactNode } from "react";

const AnalyticsNavigationContext = createContext<ReturnType<typeof useTransition> | null>(null);

export function AnalyticsNavigationProvider({ children }: { children: ReactNode }): ReactElement {
    const navigation = useTransition();
    return (
        <AnalyticsNavigationContext.Provider value={navigation}>
            {children}
        </AnalyticsNavigationContext.Provider>
    );
}

export function useAnalyticsNavigation(): ReturnType<typeof useTransition> {
    const navigation = useContext(AnalyticsNavigationContext);
    if (!navigation) throw new Error("Analytics navigation provider is missing");
    return navigation;
}
