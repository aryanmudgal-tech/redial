# Redial UI — MongoDB (LeafyGreen) design standards

Derived from MongoDB's design system (mongodb.design, LeafyGreen dark mode).
The stage UI follows these tokens so the product looks native to the sponsor's ecosystem.

## Color tokens (dark mode)

| Token | Hex | Use in Redial |
|---|---|---|
| MongoDB Black | `#001E2B` | page background |
| Gray Dark4 | `#112733` | secondary surfaces (header, ribbon, log) |
| Gray Dark3 | `#1C2D38` | cards, keys, nodes, stats |
| Gray Dark2 | `#3D4F58` | borders / dividers |
| Gray Dark1 | `#5C6C75` | stale/decayed elements |
| Gray Base | `#889397` | secondary text |
| Gray Light2 | `#E8EDEB` | primary text |
| **Green Base** | `#00ED64` | THE accent: wordmark, key flash, zero-LLM counter, human node, primary button, dtmf chips |
| Green Light1 | `#71F6BA` | primary button hover |
| Green Dark2 | `#00684A` | green element borders/pressed |
| Blue Light1 | `#0498EC` | informational: tripwire "checking", links |
| Yellow Base | `#FFC010` | explore mode, utterance ("say …") chips, warnings |
| Red Base | `#DB3030` | repair mode, SHUFFLE, divergence |

## Rules

- Green is the hero and means "memory working" (zero counter, verified, human reached, burst). Never use green for anything ambiguous.
- Yellow = the system is thinking/exploring (LLM in the loop). Red = the world changed (divergence/repair/SHUFFLE). Blue = neutral checks.
- Typography: `"Euclid Circular A", "Helvetica Neue", -apple-system, system-ui, sans-serif` (MongoDB's UI face with graceful fallback); numerals/stopwatch/log in `"Source Code Pro", ui-monospace, Menlo` (LeafyGreen code face).
- Radius: 6px buttons (LeafyGreen), 8–12px cards. Borders 1px `#3D4F58`.
- Primary action (CALL) is a LeafyGreen primary button: green fill, `#001E2B` text. Destructive (SHUFFLE) is red-outlined.
- Dark mode only — the stage/projector environment.
