"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { searchStudents } from "@/lib/actions/student/main";
import { actionFetcher, searchSWRConfig, swrKeys } from "@/lib/swr/config";
import type { Student } from "./types";
import { studentRoute } from "@/lib/constants/student-routes";
import type { Dispatch, SetStateAction } from "react";

interface StudentSearchState {
    query: string;
    setQuery: Dispatch<SetStateAction<string>>;
    results: Student[];
    isSearching: boolean;
    hasSearchError: boolean;
    queryError: { requestId: string; message?: string } | null;
    searchAccessDenied: boolean;
    retrySearch: () => void;
    handleStudentClick: (studentId: string) => void;
}

/**
 * Hook for student search logic with SWR (replaces manual debounce).
 */
export function useStudentSearch(): StudentSearchState {
    const router = useRouter();
    const [query, setQuery] = useState("");

    // SWR with deduping replaces manual debounce
    const {
        data: searchResult,
        error,
        isValidating: isSearching,
        mutate,
    } = useSWR(
        query.trim() ? swrKeys.studentsSearch(query.trim()) : null,
        actionFetcher(() => searchStudents(query.trim())),
        {
            ...searchSWRConfig,
            keepPreviousData: true, // Show previous results while loading new ones
        },
    );

    // When query is empty, show empty results immediately (no cache)
    const results: Student[] =
        query.trim() &&
        (searchResult?.status === "success" || searchResult?.status === "empty")
            ? searchResult.data
            : [];
    const queryError =
        searchResult?.status === "transient_error"
            ? {
                  requestId: searchResult.requestId,
                  message: searchResult.message,
              }
            : null;
    const searchAccessDenied =
        searchResult?.status === "forbidden" ||
        searchResult?.status === "not_found";
    const retrySearch = useCallback((): void => {
        void mutate();
    }, [mutate]);

    const handleStudentClick = useCallback((studentId: string): void => {
        router.push(studentRoute(studentId));
    }, [router]);

    return {
        query,
        setQuery,
        results,
        isSearching,
        hasSearchError: !!error,
        queryError,
        searchAccessDenied,
        retrySearch,
        handleStudentClick,
    };
}
