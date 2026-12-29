# KNOWVIA | Official Brand Identity Guidelines

**Brand Name:** KNOWVIA  
**Category:** AI-Powered Document Intelligence Platform  
**Tagline:** Ask. Explore. Understand.  
**Brand Personality:** Intelligent · Trustworthy · Minimal · Innovative · Approachable · Professional

---

## 1. Approved Logo Direction

**Custom `K` Lettermark + `KNOWVIA` Wordmark**

### 1.1 The `K` Lettermark
Constructed on an explicit **`64 × 64` mathematical architectural grid** with `4`-unit negative-space channels and uniform parallel stroke geometry:

- **Vertical Pillar (Knowledge & Grounded Evidence):** Solid structural spine on the left (`x: 11–22, y: 8–56`) anchored with an inward geometric chevron notch (`22, 25.5 → 16.5, 32 → 22, 38.5`), forming a directional aperture inside the core of the letter.
- **Ascending Wing (Intelligence & Exploration):** Uniform parallel diagonal stroke (`#6366F1` Electric Indigo) rising from the central prism (`41, 8 → 53.5, 8 → 37.5, 30 → 25, 30`), communicating upward clarity and retrieval velocity.
- **Lower Leg (Synthesis & Understanding):** Mirror-balanced grounded diagonal (`25, 34 → 37.5, 34 → 53.5, 56 → 41, 56`) anchored on the same `4`-unit horizontal split so both diagonals never blur together at small pixel sizes (`16 × 16px`).

### 1.2 The `KNOWVIA` Wordmark
- **Exact Spelling:** `KNOWVIA` (always uppercase in primary brand lockups).
- **Primary Typeface:** **Space Grotesk** (Bold `700` for wordmark; Medium `500` & SemiBold `600` for UI/marketing headings).
- **Alternative Typeface:** **Geist** (`600`/`700` for dense SaaS product interfaces where Space Grotesk is unavailable).
- **Custom Typographic Refinements:** Tightened `W–V` (`-38u`), `I–A` (`-18u`), `V–I` (`-14u`), `O–W` (`-12u`), and `K–N` (`-10u`) kerning pairs with balanced `+42u` base tracking, optically baseline-aligned and cap-height paired (`40u` wordmark vs `42u` visual `K` mark height). All `.svg` deliverables convert `KNOWVIA` into pure outline `<path>` vectors.

---

## 2. Official Color Palette

Use a flat-color system. Avoid heavy gradients, drop shadows, or ornamental textures on the logo mark.

| Color Name | Hex | RGB | Purpose |
|---|---|---|---|
| **Deep Navy** | `#101827` | `16, 24, 39` | Primary brand color, dark backgrounds, light-mode wordmark & spine |
| **Electric Indigo** | `#6366F1` | `99, 102, 241` | Brand accent, ascending `K` stroke, primary interactive actions |
| **Soft Indigo** | `#A5B4FC` | `165, 180, 252` | Secondary accent, dark-mode taglines, highlights & badges |
| **Pure White** | `#FFFFFF` | `255, 255, 255` | Light logo on dark surfaces, pure white monochrome logo |
| **Off White** | `#F8FAFC` | `248, 250, 252` | Light background surface, marketing canvas |

---

## 3. Clearspace, Proportions & Minimum Sizes

- **Clearspace:** Maintain unobstructed padding equal to at least **`1×` pillar width (`11/48` of mark height)** on all four sides around the standalone mark or full lockup.
- **Minimum Sizes:**
  - **Standalone `K` Mark / Favicon:** `16 × 16 px` (`brand/favicon/favicon.svg` & `favicon-16x16.png` use integer `4`-unit grid alignment for pixel-crisp rendering).
  - **Horizontal Lockup:** `112 px` width digital (`24 mm` print).
  - **Stacked Lockup:** `72 px` width digital (`18 mm` print).

---

## 4. Usage Guidelines

### Do
- Pair the `#101827` logo with `#F8FAFC` or `#FFFFFF` light backgrounds.
- Pair the `#FFFFFF` + `#6366F1` logo with `#101827` or darker slate backgrounds.
- Use Pure White (`knowvia-logo-mono-white`) or Pure Black (`knowvia-logo-mono-black`) monochrome logos for watermarking, embossing, single-color print, or partner strips.

### Don't
- Do not add drop shadows, glows, bevels, or multi-stop gradients to the logo.
- Do not stretch, rotate, skew, or rearrange the `K` symbol relative to `KNOWVIA`.
- Do not substitute generic system fonts (`Arial`, `Inter`, `Roboto`) for the `KNOWVIA` wordmark.
- Do not place Electric Indigo `#6366F1` on medium-blue or low-contrast backgrounds.

---

## 5. Deliverable Asset Inventory (`brand/`)

| Directory | Contents |
|---|---|
| `brand/svg/` | Clean pure-vector `.svg` files (0 raster embeds): horizontal (light, dark, dark card, light card), stacked (light, dark), standalone `K` mark (light, dark), monochrome white & black (full lockup + mark), square app icon, favicon, social icon |
| `brand/png/` | Transparent `@2x` & high-res PNG exports (`2400px` wide horizontal, `1600px` wide stacked, `512×512` & `1024×1024` marks & rounded square app icon) |
| `brand/favicon/` | `favicon.svg`, `favicon.ico` (embedded `16/32/48`), `favicon-16x16.png`, `favicon-32x32.png`, `favicon-48x48.png`, `apple-touch-icon-180x180.png`, `android-chrome-512x512.png` |
| `brand/social/` | `knowvia-github-avatar-512.png`, `knowvia-social-profile-1024.png`, `knowvia-social-banner.svg`, `knowvia-og-banner-1200x630.png` |
| `brand/fonts/` | `SpaceGrotesk-Medium.ttf`, `SpaceGrotesk-SemiBold.ttf`, `SpaceGrotesk-Bold.ttf` |
