# PWA Accessibility Improvements

This document summarizes accessibility changes made after the January 2026 evaluation ([PWA_ACCESSIBILITY_EVALUATION.md](PWA_ACCESSIBILITY_EVALUATION.md)). The checklist and "fixed" rows below are that follow-up. A December 2026 read of the same files still shows the focus styles, the focus trap, the keyboard handlers, and the manifest fields described here. There is still no skip link. `share_target` is still absent from `frontend/vite.config.ts`.

## Critical Fixes

### 1. Button Focus Styles (WCAG 2.4.7 - Focus Visible)

**Issue:** Global CSS rule removed all button outlines, making keyboard navigation impossible.

**Fix:** Added explicit focus styles for install prompt buttons that override the global rule.

**Files Modified:**
- `frontend/src/styles/banners.css`

**Changes:**
- Added `:focus-visible` styles with visible outline and box-shadow
- Added fallback `:focus` styles for older browsers
- Ensured focus is visible on all interactive elements in install prompt

### 2. Focus Trap in Modal (WCAG 2.4.3 - Focus Order)

**Issue:** iOS instructions modal didn't trap focus, allowing users to tab to background content.

**Fix:** Implemented focus trap that:
- Traps focus within modal when open
- Cycles focus between first and last elements with Tab/Shift+Tab
- Returns focus to trigger button when modal closes

**Files Modified:**
- `frontend/src/components/layout/InstallPrompt.tsx`

**Changes:**
- Added `useEffect` hook for focus trap logic
- Added refs for modal container and install button
- Implemented Tab key handling to cycle focus
- Returns focus to previous element on close

### 3. Keyboard Navigation Enhancement

**Issue:** Buttons only responded to mouse clicks, not keyboard activation.

**Fix:** Added keyboard event handlers for Enter and Space keys.

**Files Modified:**
- `frontend/src/components/layout/InstallPrompt.tsx`

**Changes:**
- Enhanced `handleKeyDown` to support Enter and Space keys
- Applied handlers to all interactive buttons

---

## Recommended Improvements

### 4. Enhanced Manifest (2026 Best Practices)

**Issue:** Manifest missing some 2026 best practice fields.

**Fix:** Added:
- `lang: 'en'` - Language specification
- `dir: 'ltr'` - Text direction
- `prefer_related_applications: false` - Explicitly prefer PWA
- `shortcuts` array - App shortcuts for quick actions

**Files Modified:**
- `frontend/vite.config.ts`

**Changes:**
- Added language and direction fields
- Added shortcuts configuration for "New Comparison" action
- Explicitly set `prefer_related_applications` to false

---

## Testing Recommendations

### Automated Testing

1. **Run Lighthouse PWA Audit**
   ```bash
   npm run build
   npm run preview
   # Open Chrome DevTools → Lighthouse → PWA
   ```

2. **Run Accessibility Tests** (from `frontend/`; matches `test.describe('Accessibility Tests')` in `frontend/e2e/10-accessibility.spec.ts`)
   ```bash
   npm run test:e2e -- --grep "Accessibility"
   ```
   CI runs that file in the `e2e-test-accessibility` job. `npm run lighthouse:ci` is `lhci autorun`.

### Manual Testing Checklist

- [x] Test keyboard navigation (Tab, Shift+Tab, Enter, Space, Escape)
- [x] Test with screen reader (NVDA/JAWS/VoiceOver)
- [x] Test focus visibility on all buttons
- [x] Test focus trap in modal
- [ ] Test on actual mobile devices (iOS/Android)
- [ ] Test with reduced motion preference
- [ ] Test with high contrast mode
- [ ] Test with zoom at 200%

---

## Files Changed

### New Files
- `docs/accessibility/PWA_ACCESSIBILITY_EVALUATION.md` - Comprehensive evaluation report
- `docs/accessibility/PWA_ACCESSIBILITY_IMPROVEMENTS.md` - This file

### Modified Files
- `frontend/src/components/layout/InstallPrompt.tsx` - Focus trap and keyboard handlers
- `frontend/src/styles/banners.css` - Focus styles for buttons
- `frontend/src/components/layout/MainLayout.tsx` - Added main content ID
- `frontend/vite.config.ts` - Enhanced manifest configuration

---

## Next Steps (Optional Enhancements)

### Medium Priority
1. **Add Share Target** - Configure `share_target` in manifest for receiving shared content
2. **Enhanced iOS Instructions** - Add visual aids and dark mode support
3. **Focus Management Tests** - Add E2E tests specifically for focus trap

### Low Priority
1. **Video Tutorial** - Add video link in iOS instructions modal
2. **More Shortcuts** - Add additional app shortcuts (e.g., "View History", "Settings")
3. **Offline Page Accessibility** - Ensure offline page has proper ARIA labels

---

## Compliance Status

### WCAG 2.1 Level AA Compliance

| Criterion | Status | Notes |
|-----------|--------|-------|
| 2.4.1 Bypass Blocks | Partial | No skip link; keyboard users tab through nav |
| 2.4.3 Focus Order | Fixed | Focus trap in modal |
| 2.4.7 Focus Visible | Fixed | Visible focus styles |
| 3.2.1 On Focus | Pass | No context changes |
| 4.1.2 Name, Role, Value | Pass | Proper ARIA labels |

### 2026 PWA Best Practices

| Practice | Status | Notes |
|----------|--------|-------|
| User Engagement Heuristics | Pass | Already implemented |
| Reduced Motion Support | Pass | Already implemented |
| Safe Area Insets | Pass | Already implemented |
| Manifest Shortcuts | Fixed | Added shortcuts array |
| Language/Direction | Fixed | Added lang and dir |
| Prefer Related Apps | Fixed | Explicitly set to false |

---

## Conclusion

The install-prompt items this memo calls critical (visible focus, focus trap, Enter/Space) are present in the files listed above. Bypass Blocks (2.4.1) stays partial: there is no skip link. This memo does not record a fresh whole-app WCAG audit. Playwright checks for the pages in `frontend/e2e/10-accessibility.spec.ts` run in CI.
