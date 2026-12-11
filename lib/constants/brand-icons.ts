export const brandIcons = {
    brand: {
        students: "/assets/icons/brand/students.svg",
        care: "/assets/icons/brand/care.svg",
        classroom: "/assets/icons/brand/classroom.svg",
        skill: "/assets/icons/brand/skill.svg",
        home: "/assets/icons/brand/home.svg",
        role: "/assets/icons/brand/role.svg",
        analytics: "/assets/icons/brand/analytics.svg",
        settings: "/assets/icons/brand/settings.svg",
        invite: "/assets/icons/brand/invite.svg",
        school: "/assets/icons/brand/school.svg",
        import: "/assets/icons/brand/import.svg",
        admin: "/assets/icons/brand/admin.svg",
        assessment: "/assets/icons/brand/assessment.svg",
        audit: "/assets/icons/brand/audit.svg",
        conversation: "/assets/icons/brand/conversation.svg",
        "data-management": "/assets/icons/brand/data-management.svg",
        encouragement: "/assets/icons/brand/encouragement.svg",
        guidelines: "/assets/icons/brand/guidelines.svg",
        "home-visit": "/assets/icons/brand/home-visit.svg",
        referral: "/assets/icons/brand/referral.svg",
        security: "/assets/icons/brand/security.svg",
        worksheet: "/assets/icons/brand/worksheet.svg",
    },
    compact: {
        home: "/assets/icons/compact/home.svg",
        students: "/assets/icons/compact/students.svg",
        analytics: "/assets/icons/compact/analytics.svg",
        settings: "/assets/icons/compact/settings.svg",
        conversation: "/assets/icons/compact/conversation.svg",
        "home-visit": "/assets/icons/compact/home-visit.svg",
        screening: "/assets/icons/compact/screening.svg",
        worksheet: "/assets/icons/compact/worksheet.svg",
    },
} as const;

export type BrandIconName = keyof typeof brandIcons.brand;
export type CompactIconName = keyof typeof brandIcons.compact;
