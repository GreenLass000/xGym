# UI task plan
1. Build responsive application shell: week, session, progress and profile views, with editorial cream/forest/orange styling.
2. Implement local state persistence, set editing/checks, session timer, completion review, adaptation and catalogue details.
3. Preserve recorded history and week when settings change; expose demo and local-only limitations.
4. Run syntax/build integration checks where available; parent runs browser verification.

Status: implementing. Applying frontend-design skill. All changes limited to owned UI files plus this report.

## Implementation result
Completed `src/main.js` and `src/style.css`.
- Responsive editorial dashboard with seven-day selector, recovery days, session counts, desktop rail and mobile bottom navigation.
- Editable validated reps/kg, set completion, manual series additions, persisted session timer, finishing effort/pain review and immutable history snapshot.
- Adaptation for place, time and pain; original records retained by engine; completed sessions cannot be edited.
- Exercise detail modal with demo metadata, muscles, tags, IDs and honest “Vídeo pendiente” when no URL exists.
- Progress/history, persistent profile settings, explicit next-week generation, JSON export, local-storage disclosure, input escaping, accessible input labels/dialogs and reduced-motion support.
- Changing profile does not regenerate current week. New-week action blocks while unfinalized work exists. Next week advances from the existing calendar rather than repeatedly creating the same dates.

## Verification
- `node --check src/main.js`: passed.
- `npm run build`: passed (Vite 8.1.5; 8 modules transformed).
- Parent handles Playwright desktop/mobile integration verification and fresh review.

## Integration notes
- User interactions use `data-action` attributes; forms: `#profile-form`, `#adapt-form`, `#finish-form`.
- State key: `xgym-prototype-v1`; fields follow shared contract.
- Intensity selector removed after engine clarification (engine intensity represents pain severity, not lighter training).
- Google Fonts imports have local fallback stacks; no image assets required.
