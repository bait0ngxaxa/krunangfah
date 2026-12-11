# Soft Jade Phase II browser evidence

Base UI commit 8f7b4f76c46709101142f11156186fdb1d511b02. Head UI commit 6a1d90170a761117705d2470022da8b434f25c6a. The later HeroCard correction narrows its TypeScript prop type while preserving its rendered output. The 1440px Dashboard captures have identical SHA-256 hashes.

Microsoft Edge 158.0.4370.61 rendered application component snapshots with synthetic fixture inputs. Both snapshots used the project CSS, local fonts, and images. The sign-in pair uses the anonymous application route. The previews exercised presentation and safe interactions. They did not sign in or send record mutations. The learning preview replaced external video responses locally. Mobile widths used touch emulation and every capture used reduced motion.

## Screenshot manifest

| Route or component | Role fixture | Viewport | State | Before | After |
| --- | --- | --- | --- | --- | --- |
| /students/[id] | class_teacher | 390 × 844 | populated | [Before](before-student-390.jpg) | [After](after-student-390.jpg) |
| /students/[id] | class_teacher | 1440 × 900 | populated | [Before](before-student-1440.jpg) | [After](after-student-1440.jpg) |
| /students/[id] | class_teacher | 375 × 844 | round 2 counseling-only | [Before](before-student-history-375.jpg) | [After](after-student-history-375.jpg) |
| /students/[id] | class_teacher | 390 × 844 | historical round 1 read-only | [Before](before-student-readonly-390.jpg) | [After](after-student-readonly-390.jpg) |
| /students/[id] | class_teacher | 320 × 844 | empty | [Before](before-student-empty-320.jpg) | [After](after-student-empty-320.jpg) |
| /students/[id]/help | class_teacher | 390 × 844 | conversation entry, blue risk | [Before](before-conversation-390.jpg) | [After](after-conversation-390.jpg) |
| /students/[id]/help/guidelines | class_teacher | 390 × 844 | worksheet guidance header | [Before](before-guidelines-390.jpg) | [After](after-guidelines-390.jpg) |
| /students/[id]/help/start | class_teacher | 390 × 844 | worksheet workspace header | [Before](before-workspace-390.jpg) | [After](after-workspace-390.jpg) |
| /students/[id]/help/start/assessment | class_teacher | 390 × 844 | unfilled assessment | [Before](before-assessment-390.jpg) | [After](after-assessment-390.jpg) |
| /students/[id]/help/start/encouragement | class_teacher | 390 × 844 | first activity, reduced motion | [Before](before-encouragement-390.jpg) | [After](after-encouragement-390.jpg) |
| AddHomeVisitModal | class_teacher | 390 × 844 | new visit dialog | [Before](before-home-dialog-390.jpg) | [After](after-home-dialog-390.jpg) |
| AddCounselingModal | class_teacher | 390 × 844 | new record dialog | [Before](before-counseling-dialog-390.jpg) | [After](after-counseling-dialog-390.jpg) |
| ReferralFormModal | class_teacher | 390 × 844 | follow-up option selected | [Before](before-referral-dialog-390.jpg) | [After](after-referral-dialog-390.jpg) |
| ImportPreview | class_teacher | 390 × 844 | parsed file and term available | [Before](before-import-390.jpg) | [After](after-import-390.jpg) |
| AnalyticsTabContent | school_admin | 1024 × 900 | summary and activity tab available | [Before](before-analytics-1024.jpg) | [After](after-analytics-1024.jpg) |
| /teachers/skill | class_teacher | 390 × 844 | video resources, remote iframe stubbed | [Before](before-learning-390.jpg) | [After](after-learning-390.jpg) |
| TeacherSetupTabs | primary school_admin | 390 × 844 | classes, roster and invitations | [Before](before-teachers-primary-390.jpg) | [After](after-teachers-primary-390.jpg) |
| TeacherSetupTabs | non-primary school_admin | 375 × 844 | invite-only | [Before](before-teachers-non-primary-375.jpg) | [After](after-teachers-non-primary-375.jpg) |
| SchoolClassesTabs | primary school_admin | 768 × 844 | administrator tab | [Before](before-school-768.jpg) | [After](after-school-768.jpg) |
| /settings | primary school_admin | 390 × 844 | populated teacher and school, password and session sections | [Before](before-settings-390.jpg) | [After](after-settings-390.jpg) |
| SystemDetailPanel and SystemCareRecordsPanel | system_admin | 1440 × 900 | selected student and read-only historical records | [Before](before-admin-student-1440.jpg) | [After](after-admin-student-1440.jpg) |
| SystemDetailPanel and SystemDataManagementSection | system_admin | 390 × 844 | school detail and lifecycle section | [Before](before-admin-school-390.jpg) | [After](after-admin-school-390.jpg) |
| SystemDetailPanel | system_admin | 390 × 844 | staff detail | [Before](before-admin-staff-390.jpg) | [After](after-admin-staff-390.jpg) |
| SystemEventPanel | system_admin | 390 × 844 | empty audit timeline | [Before](before-admin-audit-390.jpg) | [After](after-admin-audit-390.jpg) |
| PageHeaderCard and SchoolSetupWizard | onboarding | 390 × 844 | school information step | [Before](before-onboarding-390.jpg) | [After](after-onboarding-390.jpg) |
| /dashboard | class_teacher | 1440 × 900 | large synthetic metrics and active desktop nav | [Before](before-dashboard-1440.jpg) | [After](after-dashboard-1440.jpg) |
| /signin | unauthenticated | 390 × 844 | signed-out form | [Before](before-signin-390.jpg) | [After](after-signin-390.jpg) |

## Checks and observations

- 37 cases per snapshot across 320, 375, 390, 768, 1024, and 1440 CSS pixels. Pages matched the tested viewport width and loaded visible artwork without failed requests or browser console errors during the documented fixture runs.
- The student detail browser check used End and Home to navigate tabs and verified focus, selection, and the existing tab query parameters. It exercised both activity-capable and counseling-only labels. The referral check verified the validation for a blank hospital name.
- Visible icons were decoded and checked for square rendered dimensions, nonempty and transparent pixels, and computed compact masks with inherited foreground color.
- Student detail requested three compact icons totaling 1,005 decoded bytes in the activity-capable case and 1,101 bytes in the counseling-only case. These are local resource-body sizes. Production bundle and page-speed deltas were outside this measurement.
- Browser coverage used one engine and synthetic role inputs. The repository CI suites cover authentication and database authorization.

[Browser measurements](measurements.json) · [SVG contact sheet](../soft-jade-phase-ii-contact-sheet.svg) · [Workflow coverage](../soft-jade-phase-ii-inventory.md)
