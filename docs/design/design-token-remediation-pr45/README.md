# PR #45 — Pending actions and control boundaries

Chrome rendered the application’s React components with the application’s compiled Tailwind CSS and local Google Sans font. The fixture used synthetic student data and controlled responses through the existing action interfaces. The test held requests open to inspect pending styles, then resolved or rejected them to inspect recovery. Identifier and sign-in input values were masked in the captures.

The [computed style log](computed-styles.json) contains one record per capture with the viewport, background, foreground, border, opacity, outline, shadow, native disabled flag, `aria-busy` and spinner stroke. It also records the profile button dimensions before and during submission. All cases were checked at 1440×900, 390×844, 320×568 and 568×320 in reduced-motion mode.

| Case | Representative captures |
| --- | --- |
| Student profile | [Idle desktop](profile-idle-1440x900.webp) · [Pending mobile](profile-pending-390x844.webp) · [Failure recovery](profile-recovery-390x844.webp) |
| Student identifier | [Loading](identifier-loading-390x844.webp) · [Focused input and default select](identifier-focus-390x844.webp) · [Saving](identifier-saving-390x844.webp) · [Clearing](identifier-clearing-390x844.webp) |
| Sessions | [Refresh pending](session-refresh-390x844.webp) · [Only the selected row busy](session-revoke-390x844.webp) |
| Destructive confirmation | [Idle small mobile](confirm-idle-320x568.webp) · [Pending small mobile](confirm-pending-320x568.webp) |
| Pagination and keyboard | [First desktop](pagination-first-1440x900.webp) · [Middle standard mobile](pagination-middle-390x844.webp) · [Last landscape](pagination-last-568x320.webp) · [Keyboard focus](keyboard-focus-390x844.webp) |
| Variants | [All four variants](button-variants-1440x900.webp) · [Pending with forced hover and pressed selectors](pending-forced-hover-pressed-1440x900.webp) |
| Authentication and care | [Sign-in pending](auth-pending-390x844.webp) · [Sign-in recovery](auth-recovery-390x844.webp) · [Teacher notes pending](care-notes-pending-390x844.webp) |

Primary pending computed to `#08777B` on white text at 5.34:1. Danger confirmation pending computed to `#FDECEF` on `#B42335` text and spinner at 5.70:1. Disabled neighbors computed to `#E5ECEB` on `#52646A` text at 5.17:1. The identifier input’s focus border computed to `#087B80` and the adjacent select’s default border computed to `#458A84`. The keyboard-focused button displayed a 2 px teal outline. The ghost default background is transparent over the white fixture surface. The active spinner inherited the button foreground, remained static under reduced motion, and was hidden from assistive technology.

No horizontal viewport overflow was observed on the captured states. The browser evidence covers rendered client behavior and controlled failure recovery. Server mutation behavior is covered separately by the GitHub PostgreSQL integration suite. The capture did not exercise production endpoints, a hardware keyboard on a physical mobile device, or screen-reader announcements.

The profile action kept its width and 42 px height during the pending transition at all four viewports. At 320 px, the confirmation label wrapped to two lines and the button height increased from 42 px to 62 px with no clipping.
