# Soft Jade SVG icons

Soft Jade uses 12 layered icons for feature identity and four compact icons for navigation and small indicators. The registry lives in `lib/constants/brand-icons.ts`. `BrandIcon` resolves the typed variant, reserves a square at the supplied size, and hides the decorative artwork from assistive technology. Put it next to a visible label. Keep the existing accessible name on an icon-only control.

```tsx
<BrandIcon name="school" variant="brand" size={40} />
<BrandIcon name="home" variant="compact" size={20} />
```

The layered variant uses the existing Next Image component with `unoptimized`. Compact artwork inherits the foreground of its parent through a CSS mask. The desktop navbar uses the existing on-brand foreground at 16px and the mobile bar uses its accent foreground at 20px. The home doorway and settings center are transparent so both details remain recognizable when masked.

## Placement

| Icon | Placement |
| --- | --- |
| `import` | Dashboard import card and student import banner |
| `skill` | Dashboard teacher development card and teacher skills banner |
| `students` | Students banner, compact student-count badge, dashboard screening count, and primary student navigation |
| `analytics` | Dashboard screening card, both analytics banners, and primary analytics navigation |
| `admin` | System administration card and header |
| `invite` | System invitation card and header, and the non-primary school administrator’s teacher invitation card |
| `role` | Primary school administrator’s teacher management cards, teacher management headers, teacher profile setup, and dashboard role statistic |
| `school` | School setup header, school information section in settings, and system administrator’s school count |
| `classroom` | Dashboard advisory classroom statistic |
| `care` | Default student worksheet help header |
| `home` | Primary home navigation, compact |
| `settings` | Primary account settings navigation, compact |

The layered home and settings assets are available in the registry for feature entry points. The current dashboard masthead already has a featured illustration, and the account settings title reads clearly by itself. Activity workspaces, conversation and guideline headers, and secondary navigation retain their task or route context. Search, upload actions, back, chevrons, empty states, account controls, forms, and table operations retain their functional icons.

## Asset and browser verification

The supplied ZIP contained 9,490 bytes of SVG source across 16 files. The committed assets total 9,338 bytes. All use a transparent canvas, with a shared 128 × 128 viewBox for layered artwork and a shared 32 × 32 viewBox for compact artwork. Optimization removed an unused gradient and turned the two solid cutouts into transparent geometry. The regression tests verify registry coverage, SVG validity, local asset resolution, decorative semantics, and the existing navigation and role-dependent dashboard destinations.

Before and after captures used Microsoft Edge with the application components, styles, local fonts, and synthetic data. The local preview used fixture responses for the dashboard data and exercised layout at 320, 375, 390, 768, 1024, and 1440 CSS pixels, including long Thai labels and large counts. The browser checks found no horizontal overflow, broken images, or console errors across the preview cases. They covered keyboard focus, opening the account menu with Enter, Escape focus restoration, and mobile targets at least 44px tall. The preview does not exercise sign-in or authorization.

## Phase II

The business workflow extension adds 10 layered and four compact SVGs, bringing the published assets to 30 files and 17,557 bytes. The original 16 assets are byte-for-byte unchanged. The compact additions distinguish screening, worksheet work, counseling, and home visits in student and administrative contexts.

See the [workflow inventory](soft-jade-phase-ii-inventory.md), [SVG contact sheet](soft-jade-phase-ii-contact-sheet.svg), and [before-and-after browser evidence](soft-jade-phase-ii-evidence/README.md).
