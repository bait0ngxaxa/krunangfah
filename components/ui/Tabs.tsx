"use client";

import {
    useId,
    useState,
    useCallback,
    type KeyboardEvent,
    type ReactNode,
} from "react";
import {
    usePathname,
    useRouter,
    useSearchParams,
} from "next/navigation";

export interface Tab {
    id: string;
    label: ReactNode;
    content: ReactNode;
}

interface TabsProps {
    tabs: Tab[];
    defaultTab?: string;
    /** When true, syncs active tab with URL ?tab= parameter */
    syncWithUrl?: boolean;
    wrapOnMobile?: boolean;
}

export function Tabs({ tabs, defaultTab, syncWithUrl = false, wrapOnMobile = false }: TabsProps) {
    const instanceId = useId();
    const router = useRouter();
    const searchParams = useSearchParams();
    const pathname = usePathname();
    const fallbackTabId = defaultTab || tabs[0]?.id || "";

    const [localActiveTab, setLocalActiveTab] = useState(fallbackTabId);
    const urlTab = syncWithUrl ? searchParams.get("tab") : null;
    const resolvedUrlTab =
        urlTab && tabs.some((tab) => tab.id === urlTab) ? urlTab : null;

    const handleTabChange = useCallback(
        (tabId: string): void => {
            if (!syncWithUrl) {
                setLocalActiveTab(tabId);
                return;
            }

            const params = new URLSearchParams(searchParams.toString());
            params.set("tab", tabId);
            const queryString = params.toString();
            router.replace(
                queryString ? `${pathname}?${queryString}` : pathname,
                { scroll: false },
            );
        },
        [pathname, router, searchParams, syncWithUrl],
    );

    const handleTabKeyDown = useCallback(
        (event: KeyboardEvent<HTMLButtonElement>, tabId: string): void => {
            const currentIndex = tabs.findIndex((tab) => tab.id === tabId);
            if (currentIndex < 0) return;

            let nextIndex: number;
            switch (event.key) {
                case "ArrowRight":
                    nextIndex = (currentIndex + 1) % tabs.length;
                    break;
                case "ArrowLeft":
                    nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
                    break;
                case "Home":
                    nextIndex = 0;
                    break;
                case "End":
                    nextIndex = tabs.length - 1;
                    break;
                default:
                    return;
            }

            event.preventDefault();
            const nextTabId = tabs.find((_, index) => index === nextIndex)?.id;
            if (!nextTabId) return;

            handleTabChange(nextTabId);
            window.requestAnimationFrame(() => {
                document
                    .getElementById(`${instanceId}-tab-${nextTabId}`)
                    ?.focus();
            });
        },
        [handleTabChange, instanceId, tabs],
    );

    const resolvedActiveTab = syncWithUrl
        ? resolvedUrlTab ?? fallbackTabId
        : tabs.some((tab) => tab.id === localActiveTab)
        ? localActiveTab
        : fallbackTabId;
    const activeTabContent = tabs.find((tab) => tab.id === resolvedActiveTab)?.content;
    const activeTabButtonId = `${instanceId}-tab-${resolvedActiveTab}`;
    const tabPanelId = `${instanceId}-tabs-panel`;

    if (tabs.length === 0) {
        return null;
    }

    return (
        <div className="w-full">
            {tabs.length > 1 && (
                <div
                    className={`flex gap-2 mb-6 p-1.5 bg-surface rounded-2xl border-2 border-subtle shadow-sm overflow-x-auto scrollbar-hide ${wrapOnMobile ? "max-sm:mb-4 max-sm:flex-wrap" : ""}`}
                    role="tablist"
                    aria-orientation="horizontal"
                >
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            id={`${instanceId}-tab-${tab.id}`}
                            role="tab"
                            aria-selected={resolvedActiveTab === tab.id}
                            aria-controls={tabPanelId}
                            tabIndex={resolvedActiveTab === tab.id ? 0 : -1}
                            onClick={() => handleTabChange(tab.id)}
                            onKeyDown={(event) =>
                                handleTabKeyDown(event, tab.id)
                            }
                            className={`
                            flex-1 px-3 sm:px-5 py-3 font-bold text-sm sm:text-base rounded-xl transition-base duration-300 cursor-pointer border relative focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:outline-none
                            ${wrapOnMobile ? "min-w-0 max-sm:min-h-11 max-sm:flex-[1_1_auto] max-sm:whitespace-normal sm:min-w-fit sm:whitespace-nowrap motion-reduce:transition-none" : "min-w-fit whitespace-nowrap"}
                            ${
                                resolvedActiveTab === tab.id
                                    ? "text-accent bg-selection border-control shadow-sm"
                                    : "text-body bg-surface border-subtle hover:bg-selection hover:text-accent hover:border-control"
                            }
                        `}
                        >
                            {resolvedActiveTab === tab.id && (
                                <span className="absolute inset-x-3 top-1 h-0.5 rounded-full bg-action" />
                            )}
                            <span className="relative z-10 drop-shadow-sm">
                                {tab.label}
                            </span>
                        </button>
                    ))}
                </div>
            )}

            <div
                id={tabPanelId}
                role="tabpanel"
                aria-labelledby={activeTabButtonId}
                className={wrapOnMobile ? "animate-fadeIn motion-reduce:animate-none" : "animate-fadeIn"}
            >
                {activeTabContent}
            </div>
        </div>
    );
}
