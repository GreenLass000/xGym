# Project workflow

This harness applies to the entire xGym repository and every session working in it. The primary session coordinates the work; do not spawn a mandatory coordinator. There is no fixed coordinator model or reasoning effort. New trusted sessions load `.codex/config.toml`; existing running sessions retain their selected model. Global configuration remains unchanged.

## Skills and task process

- Before acting on a task, read the installed `using-superpowers` skill at `/home/marcos/.codex/skills/using-superpowers/SKILL.md`, then read and follow the relevant skills for the task. The legacy path `~/.Codex/skills/graphify/SKILL.md` may not exist; the installed graphify skill is `/home/marcos/.codex/skills/graphify/SKILL.md`.
- For implementation plans, use the Subagent-Driven Development workflow: one task per fresh isolated implementer; apply Test-Driven Development red/green/refactor for each behavior-changing subtask; have the Sol reviewer check specification compliance and code quality after each task and perform the final review.
- The primary session owns the task ledger and assigns fixes to the original implementer. Do not use nested fan-out or let agents write the same files concurrently.
- Explicitly set both model and reasoning effort when dispatching agents if the tool does not apply a configured agent role. Role assignments in project configuration override generic model recommendations in skills. Never silently substitute or fall back to a different model; report unavailable assignments.
- Route bounded or mechanical tasks to Luna. Route integration, debugging, visual, or otherwise complex tasks to Terra. Use these exact mappings when a spawn tool lacks `agent_type`:

  | Role | Model | Reasoning effort |
  | --- | --- | --- |
  | Reviewer | `gpt-6.2-sol` | `high` |
  | Implementer Luna | `gpt-6-luna` | `medium` |
  | Implementer Terra | `gpt-6.1-terra` | `high` |
- For documentation and configuration-only changes, use relevant static validation and do not add artificial application tests. For this project, useful commands are `npm test`, `npm run test:e2e`, and `npm run build`; choose only those relevant to the change.

## Production deployment

- After each app update, run the relevant checks and build, then deploy the public `dist/` files to `xgym.greenlassnetwork.cc` using `ssh server`.
- Caddy serves `/var/www/xgym/current`. Install the build under `/var/www/xgym/releases/<precache-version>`, switch `current` atomically, keep the previous release for rollback, and verify HTTPS serves the new build. Reload Caddy only when its configuration changes.

## `/graphify`

When the user types `/graphify`, read and follow `/home/marcos/.codex/skills/graphify/SKILL.md` before doing anything else.

## Remotion editability

When creating a Remotion video or project, make its composition editable in Remotion Studio by default. Give each independently adjustable scene, clip, text, image, shape, and animated element its own named JSX node and timeline item (`Sequence` or `Interactive`). Use inline editable styles and keyframes, and inline `defaultProps` on compositions. Avoid generating independently editable objects through a shared `.map()` node or flattening the composition into one video layer. If any property must stay controlled by code, state that limitation clearly.

Preserve the user's existing projects and files. Keep each selectable box close to the visible object, allowing only the space needed for stroke, shadow, blur, or rotation. Do not use a full-frame `Sequence` wrapper for a small object; use `layout="none"` with a tightly sized `Interactive` child or give the wrapper the object's actual size and position. Full-frame bounds belong to backgrounds and full-screen scenes. Do not put `style` on a `<Sequence layout="none">`; Remotion throws at runtime.

Favor more and longer source code when it gives the user direct control in Remotion Studio. For custom visual components, use `Interactive.withSchema()` and expose each relevant text, color, size, asset, and transform as a Studio control with literal props on each instance. Be explicit about animation or algorithm logic that still needs source code changes. For small objects, prefer `Interactive.Div` or `Interactive.Svg` with `name`, `from`, and `durationInFrames` directly on the element. Inspect which properties the Inspector can actually edit. Preserve the current visual layout and animation when improving editability, and keep a backup before edits.
