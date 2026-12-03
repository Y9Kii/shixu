# Hand-Drawn Polish and Mobile Verification Implementation Plan

> 公开前技术阶段记录（已脱敏）。其中旧PR编号、旧SHA和机器操作属于私有开发阶段，不对应本公开仓库历史，也不是当前待执行任务；当前入口见仓库README与CURRENT。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a restrained hand-drawn visual system to the completed diet experience, then perform full automated, simulated-viewport, and 目标 Android 手机 verification before updating authoritative documentation.

**Architecture:** Production illustrations are generated one asset at a time, cleaned and resized before entering the repository, and consumed through a small decorative component with an accessible no-image fallback. Illustration work is isolated from data and interaction logic; the final task verifies all three implementation stages and records current evidence.

**Tech Stack:** Built-in `image_gen` for original raster artwork, transparent PNG assets, React 19.3.1, TypeScript 7, Vite 8, Vitest 5, CSS masks/tokens, PowerShell `System.Drawing` for deterministic resizing on the current Windows workspace. Add no npm dependency.

## Global Constraints

- Stage 1 and Stage 2 must be complete and approved before this plan starts.
- Do not use the earlier multi-element concept sheet as a production asset; it contains invalid colored edge artifacts.
- Do not introduce a mascot, face, eyes, slogan, watermark, sticker outline, purple/blue accent, neon edge, or 3D treatment.
- Generate each distinct asset with a separate built-in `image_gen` call; do not request or expose an API key.
- Store every project-referenced final asset inside the workspace; do not reference `$CODEX_HOME/generated_images` from application code.
- Every illustration is decorative (`aria-hidden`) and may fail to load without hiding text, numbers, or controls.
- At most one primary hand-drawn decoration appears on a screen.
- Do not change nutrition logic, storage schema, saved meals, secrets, deployment, publishing, package version, or paid services.
- Final phone checks use test drafts and cancel without saving test meals into the user's real data.

---

## File Structure

- `src/assets/illustrations/rice-sprig-mask.png`: monochrome alpha mask for the daily overview.
- `src/assets/illustrations/leaf-curve-mask.png`: monochrome alpha mask for separators or small states.
- `src/assets/illustrations/grain-sequence-mask.png`: monochrome alpha mask for loading/success detail.
- `src/assets/illustrations/empty-meals-light.png`: bowl, apple, and grain empty-state illustration for the light theme.
- `src/assets/illustrations/empty-meals-dark.png`: identity-preserving dark-theme variant.
- `scripts/prepare-illustration.ps1`: resize transparent PNGs with preserved alpha and reject oversized output.
- `src/shared/DecorativeMotif.tsx`: typed motif selection and image-failure fallback.
- `src/shared/DecorativeMotif.test.tsx`: accessibility and failure behavior.
- `src/features/nutrition/components/DailyOverview.tsx`: one rice-sprig accent.
- `src/features/nutrition/components/MealList.tsx`: light/dark empty-state artwork.
- `src/styles/app.css`: motif placement, theme coloring, reduced motion, and print-safe behavior.
- `docs/meal-recording-stage-a-checks.md`: final automated, browser, and phone evidence.
- `docs/handoff/CURRENT.md`, `docs/product/roadmap.md`, `CHANGELOG.md`: current project truth after all stages pass.

---

### Task 1: Generate, clean, and validate production illustration assets

**Files:**
- Create: `scripts/prepare-illustration.ps1`
- Create: `src/assets/illustrations/rice-sprig-mask.png`
- Create: `src/assets/illustrations/leaf-curve-mask.png`
- Create: `src/assets/illustrations/grain-sequence-mask.png`
- Create: `src/assets/illustrations/empty-meals-light.png`
- Create: `src/assets/illustrations/empty-meals-dark.png`

**Interfaces:**
- Produces: five transparent PNG assets with clean alpha edges; mask assets are interpreted through alpha only.
- Consumes: built-in image generation and the confirmed oat/sage/moss/charcoal palette.

- [ ] **Step 1: Add the deterministic preparation script**

```powershell
param(
  [Parameter(Mandatory=$true)][string]$InputPath,
  [Parameter(Mandatory=$true)][string]$OutputPath,
  [int]$MaxEdge = 640,
  [int]$MaxBytes = 600000
)
Add-Type -AssemblyName System.Drawing
$source = [System.Drawing.Image]::FromFile((Resolve-Path -LiteralPath $InputPath))
$scale = [Math]::Min(1.0, $MaxEdge / [Math]::Max($source.Width, $source.Height))
$width = [Math]::Max(1, [int][Math]::Round($source.Width * $scale))
$height = [Math]::Max(1, [int][Math]::Round($source.Height * $scale))
$bitmap = New-Object System.Drawing.Bitmap($width, $height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.Clear([System.Drawing.Color]::Transparent)
$graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$graphics.DrawImage($source, 0, 0, $width, $height)
$bitmap.Save($OutputPath, [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose(); $bitmap.Dispose(); $source.Dispose()
if ((Get-Item -LiteralPath $OutputPath).Length -gt $MaxBytes) { throw "Illustration exceeds $MaxBytes bytes" }
```

Wrap disposal in `try/finally` in the committed script so failed writes cannot leave file locks.

- [ ] **Step 2: Generate the rice-sprig mask with built-in image generation**

Use one call with transparent output and this exact production prompt:

```text
Use case: logo-brand
Asset type: monochrome alpha-mask decoration for a mobile nutrition UI
Primary request: one original hand-drawn drooping rice sprig, calm and asymmetrical
Style/medium: refined dry pencil and ink linework, flat monochrome silhouette with subtle alpha texture
Composition/framing: isolated centered sprig, generous transparent margin, strong readable silhouette at 80px
Color palette: solid black artwork only; transparency supplies all empty space
Constraints: genuinely transparent background; no text; no face; no bowl; no apple; no shadow; no colored fringe; no white halo; no watermark
```

Inspect the output with `view_image`. Reject it if any colored fringe, opaque rectangular background, face-like mark, or detached noise remains. Copy the accepted source to the ignored path `.superpowers/brainstorm/production-assets/rice-sprig-source.png`, then run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/prepare-illustration.ps1 -InputPath .superpowers/brainstorm/production-assets/rice-sprig-source.png -OutputPath src/assets/illustrations/rice-sprig-mask.png -MaxEdge 640 -MaxBytes 600000
```

- [ ] **Step 3: Generate the leaf-curve and grain-sequence masks separately**

Generate the leaf curve with one built-in call:

```text
Use case: logo-brand
Asset type: monochrome alpha-mask decoration for a mobile nutrition UI
Primary request: one original hand-drawn curved leaf divider with a single small leaf, horizontal, calm and asymmetrical
Style/medium: refined dry pencil and ink linework, flat monochrome silhouette with subtle alpha texture
Composition/framing: isolated centered horizontal curve, generous transparent margin, readable at 80px wide
Color palette: solid black artwork only; transparency supplies all empty space
Constraints: genuinely transparent background; no text; no face; no bowl; no apple; no shadow; no colored fringe; no white halo; no watermark
```

Copy the accepted output to `.superpowers/brainstorm/production-assets/leaf-curve-source.png`, then run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/prepare-illustration.ps1 -InputPath .superpowers/brainstorm/production-assets/leaf-curve-source.png -OutputPath src/assets/illustrations/leaf-curve-mask.png -MaxEdge 640 -MaxBytes 600000
```

Generate the grain sequence with a separate built-in call:

```text
Use case: logo-brand
Asset type: monochrome alpha-mask decoration for a mobile nutrition UI
Primary request: three original hand-drawn rice grains arranged as a gentle left-to-right sequence, clearly separated
Style/medium: refined dry pencil and ink linework, flat monochrome silhouettes with subtle alpha texture
Composition/framing: isolated centered horizontal sequence, generous transparent margin, readable at 32px wide
Color palette: solid black artwork only; transparency supplies all empty space
Constraints: genuinely transparent background; no text; no face; no bowl; no apple; no shadow; no colored fringe; no white halo; no watermark
```

Copy the accepted output to `.superpowers/brainstorm/production-assets/grain-sequence-source.png`, then run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/prepare-illustration.ps1 -InputPath .superpowers/brainstorm/production-assets/grain-sequence-source.png -OutputPath src/assets/illustrations/grain-sequence-mask.png -MaxEdge 640 -MaxBytes 600000
```

- [ ] **Step 4: Generate the light empty-meal illustration**

```text
Use case: stylized-concept
Asset type: empty-state illustration for the 食序 mobile nutrition tracker
Primary request: a simple ceramic rice bowl beside one apple half and two loose grains, suggesting that no meal has been recorded yet
Scene/backdrop: genuinely transparent background
Style/medium: mature hand-drawn dry pencil and colored-pencil illustration; quiet imperfect human linework; minimal flat shapes
Composition/framing: compact horizontal cluster, centered, generous transparent margin, readable at 180px wide
Color palette: warm oat beige, ivory, muted sage green, moss green, soft charcoal-green outline
Constraints: no text; no face; no eyes; no mascot; no shadow; no gradient; no sticker outline; no red/yellow/neon fringe; no white halo; no watermark
```

Copy the accepted output to `.superpowers/brainstorm/production-assets/empty-meals-light-source.png`, then run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/prepare-illustration.ps1 -InputPath .superpowers/brainstorm/production-assets/empty-meals-light-source.png -OutputPath src/assets/illustrations/empty-meals-light.png -MaxEdge 640 -MaxBytes 600000
```

- [ ] **Step 5: Derive the dark-theme variant from the accepted light asset**

Use the accepted light image as an edit target:

```text
Change only the illustration colors for a charcoal-green dark UI background. Preserve every shape, position, proportion, texture, and transparent pixel. Use muted oat highlights, soft sage midtones, and pale gray-green outlines with sufficient contrast. No new objects, text, faces, shadows, fringe, halo, or watermark.
```

Inspect it side by side with the light asset. Copy the accepted output to `.superpowers/brainstorm/production-assets/empty-meals-dark-source.png`, then run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/prepare-illustration.ps1 -InputPath .superpowers/brainstorm/production-assets/empty-meals-dark-source.png -OutputPath src/assets/illustrations/empty-meals-dark.png -MaxEdge 640 -MaxBytes 600000
```

- [ ] **Step 6: Verify file properties and repository scope**

Run:

```powershell
Get-ChildItem src\assets\illustrations\*.png | Select-Object Name,Length
git status --short
```

Expected: exactly five new PNGs, each at most 600000 bytes, plus the preparation script; no concept sheet or generated-image default path is staged.

- [ ] **Step 7: Commit Task 1**

```bash
git add scripts/prepare-illustration.ps1 src/assets/illustrations/rice-sprig-mask.png src/assets/illustrations/leaf-curve-mask.png src/assets/illustrations/grain-sequence-mask.png src/assets/illustrations/empty-meals-light.png src/assets/illustrations/empty-meals-dark.png
git commit -m "feat: add hand-drawn food illustrations"
```

---

### Task 2: Integrate motifs without making content depend on them

**Files:**
- Create: `src/shared/DecorativeMotif.tsx`
- Create: `src/shared/DecorativeMotif.test.tsx`
- Modify: `src/features/nutrition/components/DailyOverview.tsx`
- Modify: `src/features/nutrition/components/DailyOverview.test.tsx`
- Modify: `src/features/nutrition/components/MealList.tsx`
- Modify: `src/features/nutrition/components/MealList.test.tsx`
- Modify: `src/styles/app.css`

**Interfaces:**
- Produces:

```ts
export type MotifName = "rice" | "leafCurve" | "grainSequence";
export interface DecorativeMotifProps {
  name: MotifName;
  className?: string;
}
export function DecorativeMotif(props: DecorativeMotifProps): JSX.Element | null;
export function EmptyMealsIllustration(): JSX.Element | null;
```

- Consumes: Task 1 assets; no data or interaction props.

- [ ] **Step 1: Write failing accessibility and failure tests**

```tsx
test("renders decorative motifs outside the accessibility tree", () => {
  const { container } = render(<DecorativeMotif name="rice" />);
  expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});

test("hides a failed decorative image without removing nearby content", () => {
  render(<><span>今天还没有记录</span><EmptyMealsIllustration /></>);
  fireEvent.error(document.querySelector("img")!);
  expect(screen.getByText("今天还没有记录")).toBeInTheDocument();
  expect(document.querySelector("img")).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Run tests and verify RED**

Run: `npm.cmd test -- src/shared/DecorativeMotif.test.tsx`

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement token-colored mask motifs**

```tsx
const motifClasses: Record<MotifName, string> = {
  rice: "motif-rice",
  leafCurve: "motif-leaf-curve",
  grainSequence: "motif-grain-sequence",
};
export function DecorativeMotif({ name, className = "" }: DecorativeMotifProps) {
  return <span aria-hidden="true" className={`decorative-motif ${motifClasses[name]} ${className}`} />;
}
```

CSS uses the corresponding PNG as both `mask-image` and `-webkit-mask-image`, `background: var(--c-accent)`, and `pointer-events: none`. Do not use absolute placement outside a component-scoped container.

`EmptyMealsIllustration` renders light and dark decorative images, tracks image failures independently, and returns `null` only when both variants fail. Both images have empty alt text and `aria-hidden="true"`.

- [ ] **Step 4: Add exactly one motif to DailyOverview**

Place the rice motif behind unused edge space inside the overview, with opacity below 0.18 and no overlap with text at 200%. Hide it under `@media (max-width: 340px)` and when `prefers-reduced-motion` is active if an entry animation exists.

- [ ] **Step 5: Replace the meal-list empty icon with theme-aware artwork**

Render both light and dark empty images as decorative `img` elements whose visibility follows `[data-theme]`. Keep the heading and the single `记一餐` action as real content. Use local error state to remove a failed image without showing a broken icon.

- [ ] **Step 6: Run component and layout regressions**

Run: `npm.cmd test -- src/shared/DecorativeMotif.test.tsx src/features/nutrition/components/DailyOverview.test.tsx src/features/nutrition/components/MealList.test.tsx src/features/nutrition/flow.test.tsx`

Expected: all selected files PASS; accessible names and primary actions are unchanged.

- [ ] **Step 7: Commit Task 2**

```bash
git add src/shared/DecorativeMotif.tsx src/shared/DecorativeMotif.test.tsx src/features/nutrition/components/DailyOverview.tsx src/features/nutrition/components/DailyOverview.test.tsx src/features/nutrition/components/MealList.tsx src/features/nutrition/components/MealList.test.tsx src/styles/app.css
git commit -m "feat: weave hand-drawn motifs into diet views"
```

---

### Task 3: Run final automated and simulated-browser verification

**Files:**
- Modify: `docs/meal-recording-stage-a-checks.md`

**Interfaces:**
- Consumes: all Stage 1–3 code and assets.
- Produces: reproducible evidence before the real-device check.

- [ ] **Step 1: Run the complete automated gate**

Run in order:

```bash
npm.cmd test
npm.cmd run test:scripts
npm.cmd run eval:catalog
npm.cmd run test:server
npm.cmd run typecheck
npm.cmd run build
npm.cmd run catalog:build
git diff --exit-code -- src/features/nutrition/data/localFoodCatalog.generated.ts
git diff --check
```

Expected: every command exits 0. Record current test file/test counts, script/server counts, catalog benchmark count, bundle sizes, and warnings. Historical counts are not evidence.

- [ ] **Step 2: Audit forbidden regressions**

Run:

```bash
rg -n 'type="date"|role="tablist"|更多记录方式|饮食情况一眼看完' src
git status --short
```

Expected: no business native date, no recording-mode tablist, no ordinary-result “更多记录方式”, and no rejected slogan. Status contains only intended Stage 3 and final-document changes.

- [ ] **Step 3: Run the production preview and simulated viewport matrix**

At 320×640, 360×720, and 390×844, in light and dark themes, test:

- empty diet home;
- diet home with three records;
- nested meal history, details, and action sheets;
- dedicated recording-mode picker;
- food input and ordinary single-food result;
- dish path picker;
- package start;
- quick date and expanded calendar;
- all above at default text and representative flows at 200% text.

Measure `innerWidth`, `innerHeight`, `documentElement.scrollWidth`, `documentElement.scrollHeight`, and scroll required to reach the named primary action. Record each result under “Final simulated browser matrix”.

- [ ] **Step 4: Visually inspect every production illustration**

On warm light and charcoal dark backgrounds verify:

- no red/yellow/neon fringe or white halo;
- no face-like marks or accidental text;
- no illustration covers a label, number, button, or focus ring;
- only one primary illustration is visible per screen;
- failed-image simulation leaves all content and controls intact.

- [ ] **Step 5: Commit automated and simulated evidence**

```bash
git add docs/meal-recording-stage-a-checks.md
git commit -m "test: verify polished mobile diet experience"
```

---

### Task 4: Complete 目标 Android 手机 sign-off and authoritative documentation

**Files:**
- Modify: `docs/meal-recording-stage-a-checks.md`
- Modify: `docs/handoff/CURRENT.md`
- Modify: `docs/product/roadmap.md`
- Modify: `CHANGELOG.md`

**Interfaces:**
- Consumes: user-reported real-device observations and current repository facts.
- Produces: final project truth for this worktree; no deployment or release artifact.

- [ ] **Step 1: Provide the real-device checklist without saving test meals**

On 目标 Android 手机 built-in browser after a cold start, ask the user to verify:

1. Diet home: date, intake summary, “记一餐”, three-record layout, and fixed three-item navigation are unobstructed.
2. Meal history: date sheet, detail sheet, action sheet, edit/repeat reachability, and back-to-diet behavior.
3. Recording modes: all three choices fit without scrolling; back-to-modes retains a typed draft; switching with content asks before replacement.
4. Dish start: only two paths show, and both enter the correct form.
5. Date: today/yesterday/day-before apply; “选择其他日期” expands the themed calendar rather than the system picker.
6. Existing nutrition checks: apple 200g = 104 kcal; pork tenderloin range and clarification; apple 100ml unknown/nonzero-safe; unknown food retained.
7. Illustration: no colored fringe, broken image, overlap, or excessive decoration in light/dark themes.
8. 200% text: vertical scroll works, no horizontal overflow, and all primary actions remain reachable.

Use test drafts and cancel; do not create, delete, or modify the user's real meal records.

- [ ] **Step 2: Record the exact phone result**

Write device, browser, cold-start status, text scale if known, each checklist result, actual scroll distance, and any failure into the check document. Do not convert simulated results into phone claims.

- [ ] **Step 3: Update authoritative docs from current facts**

Document:

- three-level diet navigation and nested history;
- custom date/shared overlay coverage;
- dedicated recording picker and dish paths;
- hand-drawn motif system without a mascot;
- current automated counts and 目标 Android 手机 results;
- remaining OCR, cloud/account, deployment, release, and broader training work;
- package version remains `0.1.0` and no real-data migration occurred.

Do not copy old SHAs, ports, counts, or resolved work items as current facts.

- [ ] **Step 4: Run final documentation and repository checks**

Run:

```bash
git diff --check
git status --short
git diff --stat
git log -12 --oneline --decorate
```

Expected: only the four final documentation files are uncommitted; the previously generated catalog has no diff.

- [ ] **Step 5: Commit final documentation**

```bash
git add docs/meal-recording-stage-a-checks.md docs/handoff/CURRENT.md docs/product/roadmap.md CHANGELOG.md
git commit -m "docs: complete mobile diet experience verification"
```

- [ ] **Step 6: Report completion without deploying or publishing**

Report final HEAD, clean/remaining worktree status, current test evidence, real-device result, known limitations, and the fact that no push, deployment, release, tag, secret access, or real-data migration occurred.
