# Recoza UI audit, round 2: landing, login, assistant, settings

Audited 11 Dec 2026 from the source plus the running app (1440px and ~740px wide).
Round 1 (`docs/ui-audit.md`) covered the signed-in pages and is mostly done; this round goes box by box
through the four main screens and only repeats round-1 items that are **still open**.

Legend: **P0** fix now (trust or broken) · **P1** add or fix next · **P2** polish.

---

## Across the whole site

| # | Pri | Issue | Fix |
|---|-----|-------|-----|
| G1 | P0 | **No feedback when something fails.** Save, like, dislike and similar calls only `console.error` (7 places). The user clicks Save, the request fails, and nothing tells them. There is no toast system at all. | Add one small toast/snackbar (Sonner, or 30 lines of your own) and use it for save, like, dislike, copy, preference saves and errors. Add "Undo" on dislike. |
| G2 | P0 | **Currency is mixed.** Landing hero budgets are `$15–$80`; the Ask examples and Reasons card use `₹`; counts use `en-IN` formatting; the chat card falls back to `$`. | Pick one per data source and label it: catalog = USD, web results = local currency. Say it once ("Catalog prices in USD"). |
| G3 | P1 | **Same browser tab title everywhere:** `recoza. — Find what fits you.` on login, chat and settings. It is also lowercase with a period while the wordmark says "Recoza". | Set `document.title` per route ("Sign in · Recoza", "Settings · Profile · Recoza", chat title). |
| G4 | P1 | **No meta description or Open Graph tags** in `index.html`, so shared links show nothing. | Add `description`, `og:title`, `og:description`, `og:image`. |
| G5 | P1 | **No dark mode**, even though "Appearance" exists and `Evidence.tsx` already talks about "both themes". | Either add a dark theme (the tokens are already central in `index.css`) or remove the hint. Low priority unless you want it for the demo. |
| G6 | P2 | 5 web fonts (Anton, Inter, Barlow Condensed, Caveat, JetBrains Mono). Heavy first paint on slow networks. | Self-host and subset, or drop one (Caveat is used for one line per screen). |
| G7 | P2 | 15 uses of `text-[11px]` remain; round 1 set 12–13px as the floor. | Raise to 12px (login field labels, chat meta row, settings badges). |

---

## 1. Landing page (`src/landing/*`)

### Box inventory

| Box | File | Verdict |
|-----|------|---------|
| Skip link | `Landing.tsx` | Good. |
| Sticky nav: logo, "Live demo" sticker, 3 anchors, Sign in, Start free, mobile menu | `Nav.tsx` | Good. Mobile menu has no Start free inside it (it stays in the bar, fine). |
| Hero left: note, H1, intro paragraph | `Hero.tsx` | Strong. |
| Hero pickers: kind chips + budget chips + two CTAs | `Hero.tsx` | Good, but budgets in `$` (G2). |
| Hero right: "Live from the catalog" card on a paper stack, 3 result rows | `Hero.tsx` | Rows with no photo leave an empty 48px slot (intentional, but it looks like a broken image). Show a small category icon instead. |
| Ticker strip | `motion.tsx` | Decorative, pauses on hover. Fine. |
| 01 Ask: copy, example chips, prompt bar, answer card | `Ask.tsx` | Good. Answer card has no "Continue in the app" link; that's the moment to convert. |
| 02 How it works: segmented bar + 4 counted steps | `Stages.tsx` | Good. Before the hero answer loads the counts show "…". |
| 03 Why the picks hold up: 5 alternating rows with art cards | `Reasons.tsx` | Good. Long on phones (5 tall rows). |
| 04 Evidence (dark): 2 stat tiles, table, caveats | `Evidence.tsx` | Honest and clear. |
| 05 FAQ: 6 `<details>` rows | `Closing.tsx` | Good. |
| CTA band + spinning sticker | `Closing.tsx` | Good. |
| Footer: project line, GitHub, mono links, credits | `Closing.tsx` | **No privacy policy or terms link** while the site collects emails and passwords. |

### What to add / fix

| # | Pri | Item |
|---|-----|------|
| L1 | P1 | **Show the real app.** The page never shows the signed-in assistant (chat + cards + "Why"). Add one framed screenshot or short loop between Ask and How it works. Visitors don't know what they get after "Start free". |
| L2 | P1 | Add **"Continue this in the app →"** under the Ask answer, carrying the query to `/signup` (the auth route already supports `state.prompt`). |
| L3 | P1 | Footer: **Privacy** and **Terms** links (even a single short page). |
| L4 | P2 | Hero rows without a photo: icon placeholder instead of an empty slot (reuse `ProductPlaceholder compact`). |
| L5 | P2 | Reasons section on phones: tighten spacing (`space-y-20` → `space-y-14` below `md`). |

---

## 2. Login / sign-up (`components/auth/AuthPage.tsx`)

### Box inventory

| Box | Verdict |
|-----|---------|
| Brand panel (desktop): logo, Home link, H1 "Pick up where you left off.", 3 numbered points | Good. Hidden on phones, which is right. |
| Phone top bar: logo + Home | Good. |
| Segmented toggle Sign in / Create account | Works, but duplicates the "New to Recoza? Create a free account" link under the button. Two switches for one choice. |
| Heading + subtitle | Good. |
| Notice box (error / success) | Good. |
| Fields: name, email, password (+show/hide), confirm, strength meter | Good validation. Labels are 11px mono uppercase: small and low-contrast for the most important text on the page. |
| Primary button | Good; "Please wait…" while loading, no spinner. |
| Supabase note, demo profiles block | Fine. |
| Signed-in card | Good. |

### What to add / fix

| # | Pri | Item |
|---|-----|------|
| A1 | P1 | **Keep one mode switch.** Drop either the top toggle or the bottom link (keep the bottom link; it is the common pattern and leaves the heading on top). |
| A2 | P1 | **"Continue with Google"** (Supabase supports it with config only). Biggest sign-up friction cut available. |
| A3 | P1 | Labels: 12–13px Inter, `text-body`, sentence case. Keep mono for the eyebrow only. |
| A4 | P2 | Caps-lock warning on the password field; spinner in the submit button. |
| A5 | P2 | Show/hide button is positioned with `top-[26px]`; it misaligns if a label wraps or the font loads late. Put the button inside a relative wrapper around the input itself. |

---

## 3. Assistant / dashboard (`components/dashboard/Dashboard.tsx`, `app/AppShell.tsx`)

### Box inventory

| Box | Verdict |
|-----|---------|
| Sidebar: logo + collapse, New chat sticker, Menu nav (6) with counts, account popover | Good. Collapse to icon rail with tooltips works. |
| Chat header: title, "Grounded in the Recoza catalog graph" with pinging dot, New chat button | **Still static**: says "catalog graph" on web-search answers (round 1, still open). New chat duplicates the sidebar button on desktop. |
| Starter screen: H1 with name, 4 starter cards | Good. |
| User bubble + gold avatar | Good. |
| Assistant bubble + Sparkles avatar | Good. |
| Web results block | Good (labelled, link-checked). |
| Recommendation cards: image, Top pick, category, title, store, rating, price, Why box, 6 actions | **6 actions per card** (round 1, still open). Action buttons are 32px, under the 44px touch minimum. |
| Follow-up chips | Fine. |
| Meta row: time, stopped, model line, sources, copy, ask again | Useful, but dense 11px text. |
| Typing indicator + skeleton cards | Good. |
| Composer: active filter chips, input, send/stop, settings hint line | **Single-line `<input>`**: long requests can't wrap, no Shift+Enter. The hint line under it is noise on every screen. |
| Dislike dialog | Custom `div`, unlike Settings' native `<dialog>`: focus is not moved into it or trapped, and focus doesn't return to the button after closing. |

### What to add / fix

| # | Pri | Item |
|---|-----|------|
| D1 | P0 | Errors and confirmations through the toast (G1): "Saved", "Removed", "Got it, fewer like this · Undo". |
| D2 | P1 | **Composer → auto-growing `<textarea>`**, Enter sends, Shift+Enter new line. Remove the settings hint line (or show it once). |
| D3 | P1 | **Card actions:** keep Why this?, Save, Buy visible; move Similar / Like / Dislike into a `⋯` menu or a hover row. Make each target 40–44px on touch. |
| D4 | P1 | Header provenance line driven by `msg.mode`: "Catalog graph" vs "Web search". Drop the always-on ping animation. |
| D5 | P1 | **Edit last message** (round 1, still open). |
| D6 | P1 | Dislike dialog → native `<dialog>` like `ConfirmDialog` (focus trap and restore come free). |
| D7 | P2 | Hide the header "New chat" button on `md+` (sidebar has it). |
| D8 | P2 | "Scroll to latest" button when the user has scrolled up during streaming. |

---

## 4. Settings (`app/settings/*`)

### Box inventory

| Box | Verdict |
|-----|---------|
| Settings nav: 8 sections, rust bar, Danger zone split off | Good on desktop. On phones it is a row of 8 pills that scrolls sideways with **no hint that it scrolls**; Danger zone and Research sit off-screen. |
| Section header (eyebrow, title, description) | Good. |
| Profile: avatar letter, email, account badge, name / role / bio, Save | Avatar is styled differently from the sidebar avatar (no ink border, sans font). No photo upload. |
| Account & security: change password (3 fields), sessions card | Password fields are 3 across at `sm`, cramped; **no show/hide or strength meter** although `PasswordField` and `StrengthMeter` exist in `AuthPage.tsx`. Sessions shows only a count, not which devices. |
| AI & recommendations | Instant save. |
| Personalization: interests, ranking sliders, what Recoza has learned | Instant save. Fine. |
| Privacy & data: export, remove data | Good. |
| Appearance: card density, prices | Only 2 options under a big heading (see G5). |
| Research & system | Technical by design; fine as the one place for α, λ, MMR. |
| Danger zone: delete with type-DELETE confirm | Good. Dialog says "Export your data first" but has no link to the export. |

### What to add / fix

| # | Pri | Item |
|---|-----|------|
| S1 | P1 | **One save model.** Profile and password use a Save button; the other sections save instantly. Either way is fine, but the instant ones need a visible "Saved" toast (G1) so users know it took. |
| S2 | P1 | Security: reuse `PasswordField` + `StrengthMeter`; stack the 3 fields vertically. |
| S3 | P1 | Phones: settings nav as a list page (`/app/settings` shows the 8 rows, tapping opens the section with a Back link), or at least a fade on the scrolling edge. |
| S4 | P2 | Sessions: list each session (browser, last seen) with "Sign out this one". |
| S5 | P2 | Profile avatar: same style as the sidebar avatar; optional photo upload later. |
| S6 | P2 | Delete dialog: "Export your data" link to Privacy & data. |
| S7 | P2 | Move "Research & system" below a divider labelled "For reviewers", so normal users don't land in it. |

---

## Focus order (do these first)

1. **Toasts + error feedback** (G1, D1, S1). One component, fixes silent failures on every page.
2. **Currency consistency** (G2).
3. **Composer textarea + card action cleanup** (D2, D3), the screen people spend the most time on.
4. **Landing → app bridge** (L1, L2): show the app, carry the Ask query into sign-up.
5. **Login simplification** (A1, A3), then Google sign-in (A2) if Supabase is the target.
6. **Per-page titles and meta tags** (G3, G4).
7. Settings on phones and the security form (S2, S3).
8. Everything P2.
