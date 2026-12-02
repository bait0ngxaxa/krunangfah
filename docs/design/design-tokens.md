# Design tokens — Soft Jade & Deep Teal

[app/design-tokens.css](../../app/design-tokens.css) defines the palette and application roles. [app/buttons.css](../../app/buttons.css) pairs those roles for each variant. [app/globals.css](../../app/globals.css) imports both and uses the same tokens for the application shell.

## Palette and roles

| Role | Value | CSS variable | Tailwind utility example |
| --- | --- | --- | --- |
| Brand Jade | `#00DB87` | `--ui-jade` | `bg-jade` |
| Primary action | `#087B80` | `--ui-action` | `bg-action` |
| Primary hover | `#06686D` | `--ui-action-hover` | `hover:bg-action-hover` |
| Primary pressed | `#05585C` | `--ui-action-active` | `active:bg-action-active` |
| Primary pending | `#08777B` | `--ui-action-loading` | `bg-action-loading` |
| On primary | `#FFFFFF` | `--ui-on-action` | `text-on-action` |
| Soft/selected surface | `#E7F6F3` | `--ui-selection` | `bg-selection` |
| Secondary foreground | `#086D70` | `--ui-accent` | `text-accent` |
| Interactive border | `#458A84` | `--ui-control` | `border-control` |
| Page canvas | `#F1FAF6` | `--ui-canvas` | `bg-canvas` |
| Card surface | `#FFFFFF` | `--ui-surface` | `bg-surface` |
| Decorative border | `#D6E7E2` | `--ui-subtle` | `border-subtle` |
| Heading | `#1E293B` | `--ui-heading` | `text-heading` |
| Body | `#4B5563` | `--ui-body` | `text-body` |
| Muted on white | `#64748B` | `--ui-muted` | `text-muted` |
| Disabled surface | `#E5ECEB` | `--ui-disabled-surface` | `bg-disabled-surface` |
| Disabled foreground | `#52646A` | `--ui-disabled-text` | `text-disabled-text` |
| Disabled border | `#CFDAD7` | `--ui-disabled-border` | `border-disabled-border` |
| Danger foreground | `#B42335` | `--ui-danger` | `text-danger` |
| Danger soft surface | `#FDECEF` | `--ui-danger-soft` | `bg-danger-soft` |
| Focus indicator | `#087B80` | `--ui-focus` | `focus-visible:outline-focus` |

`--palette-*` stores primitive color values. `--ui-*` describes a color's role. `@theme inline` exposes the roles to Tailwind, including slash opacity such as `bg-surface/90`. Component aliases such as `--btn-hover` resolve within the selected variant. Use complete CSS colors when introducing primitives so both CSS and Tailwind can apply alpha. [Tailwind theme variables](https://tailwindcss.com/docs/theme)

Use `text-muted-on-tint` (`#5C6B81`) for normal-sized muted text on the canvas, selection, or a translucent white card. The approved muted tone gives 4.47:1 on the canvas and 4.28:1 on the selected surface. Secondary and ghost pressed states use `#CEEAE4`. Danger pressed uses `#F9DBE1`. Dark ink pairs with the Jade navbar across the gradient. Existing bright greens for completion retain their role and use dark green ink where a completion mark needs contrast.

## Buttons

| Variant | Default | Hover | Pressed | Pending |
| --- | --- | --- | --- | --- |
| Primary | Solid Deep Teal, white | Primary hover, white | Primary pressed, white | Primary pending, white |
| Secondary | White, teal text and border | Soft Mint | Pressed Mint | Soft Mint with pending text or spinner |
| Ghost | Transparent, teal text, transparent border | Soft Mint | Pressed Mint | Soft Mint with pending text or spinner |
| Danger | White, danger text and border | Soft danger | Pressed danger | Soft danger with pending text or spinner |

All disabled variants use the explicit disabled surface, text, and border. Focus-visible uses a 2px outline with a 2px offset. Pending uses `aria-busy="true"`; the disabled rule excludes busy buttons and the hover and pressed rules exclude both pending and disabled buttons. `Button` sets native `disabled` if busy. Pass native `disabled` explicitly when using `buttonVariants()` on a `<button>`. Links retain link semantics. Form handlers still own the request lifecycle and duplicate-submission protections.

```tsx
<Button type="submit" variant="primary" disabled={isSubmitting || !canSave} aria-busy={isSubmitting}>
    {isSubmitting && <ButtonSpinner />}
    {isSubmitting ? "กำลังบันทึก…" : "บันทึก"}
</Button>

<Link href="/students" className={buttonVariants({ variant: "secondary" })}>
    จัดการนักเรียน
</Link>
```

Use `ButtonSpinner` for decorative loading feedback. It inherits `currentColor`, is hidden from assistive technology, and spins only when motion is allowed. For custom geometry such as the auth pill, use `ui-button ui-button--primary` together with the existing layout utilities. Avoid adding a color override to a shared button since variant states use matched foreground/background pairs.

| Prefer | Avoid |
| --- | --- |
| `bg-action text-on-action` for primary action-colored content | `bg-cyan-500 text-on-action` |
| `bg-jade text-on-brand` for branding | Applying white button ink to brand Jade |
| `border-control` on a field whose boundary identifies the control | Using `border-subtle` as the only field boundary |
| `aria-busy={pending}` and native `disabled` on a pending action | `disabled:opacity-50` on a pending action |
| A labelled status from the risk mapping, including its own color pair | Reusing destructive-action colors to signal risk |

## Audit inventory

| Category | Findings and treatment |
| --- | --- |
| Brand and decorative identity | The Jade navbar gradient, safe-area fill, edge, and shadows shared literal values. Brand and navbar tokens preserve the original Jade endpoints. Landing typography effects and dashboard stat decorations keep their own palette roles. The page canvas and decorative glows use the theme. |
| Semantic application colors | Card surfaces and borders, typography, overlays, neutral shadows, skeletons, and auth feedback used independent CSS or Tailwind values. Migrate shared patterns to semantic roles across teacher, school and platform administration, student and care, import/export, account and analytics pages. |
| Interactive component colors | Cyan actions used dark foregrounds, shared buttons used a double-stop gradient and disabled opacity, and auth had its own Jade button. Native actions in onboarding, class management, referral/care and import use shared styling and existing pending flags. Fields, tabs and navigation use explicit teal focus and selection cues. |
| Clinical and domain status | Risk colors, assessment and referral categories, warning and completion indicators, and chart series continue to come from existing domain mappings and contextual styles. Neutral chart containers consume shared surface, border and shadow tokens. Color and text identify a status together. |
| Intentional exceptions | SVG/image assets and vendor marks, glow-mask alpha samples in `app/glow-blobs.css`, email HTML, chart axes and series, and reference tests may contain explicit colors. Existing risk and contextual palettes include `lib/constants/risk-levels.ts`, activity and help content configuration, and the distinct educational tool icons in `lib/constants/healthyEmotionTools.ts`. The latter use paired dark or white icon ink according to the retained tile color. |

Existing risk mappings can render white icons/text on bright risk fills. For example, white on the green chart/risk color `#34D399` is about 1.92:1. Assess each clinical rendering with its label, background and chart legend before adjusting these palettes. Editorial illustration gradients and contextual role or business badges may use Tailwind colors where the hue identifies the content. Default card surface, generic dividers, placeholder text and control focus belong to the theme.

## Verification

| Implemented pairing | Contrast |
| --- | --- |
| White on primary default / hover / pressed / pending | 5.05 / 6.54 / 8.21 / 5.34 |
| Teal text on white / Soft Mint / Pressed Mint | 6.12 / 5.50 / 4.81 |
| Danger text on white / soft danger / pressed danger | 6.50 / 5.70 / 5.03 |
| Disabled text on disabled surface | 5.17 |
| Interactive border against white / canvas / Pressed Mint | 4.02 / 3.78 / 3.16 |
| Focus indicator against white / canvas / Soft Mint | 5.05 / 4.75 / 4.54 |
| Navbar dark ink against the darker Jade endpoint | 7.96 |

```bash
npm run test:ci -- tests/unit/utils/color-contrast.test.ts tests/unit/utils/design-token-usage.test.ts tests/unit/components/button.test.tsx
npm run lint
npm run typecheck
npm run test:ci
```

Verify actual computed foreground/background pairs on affected routes and states, including alpha, keyboard focus and reduced motion. Normal text needs 4.5:1 and meaningful control boundaries and icons need 3:1. Include narrow mobile and landscape layouts with Thai text. Static palette checks and the usage guard cover token references and selected source patterns. [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) · [WCAG focus visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html)
