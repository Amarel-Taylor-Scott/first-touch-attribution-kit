# Attribution, Prior Art, and Originality Notice

This repository contains **original, clean-room zero-dependency JavaScript implementations** released under the MIT License (`LICENSE`). No third-party source code is copied or vendored.

| Concept Used | Foundational Reference / Convention | Our Implementation |
| :--- | :--- | :--- |
| UTM Campaign Parameter Convention | Urchin / Google Analytics UTM parameter naming standard | Allowlisted `utm_source`, `utm_medium`, `utm_campaign` capture with unknown-bucket routing in `src/index.js`. |
| First-Touch Attribution Modeling | Standard marketing multi-touch / first-touch attribution literature | Non-overwriting first-touch capture window with expiry protection and strict PII exclusion. |
| Cohort Conversion Scorecards | Standard SaaS/product funnel stage-ratio analysis | Measured-only cohort ratio calculation governed by `config/scorecard_grid.json` (`src/scorecard.js`), excluding modeled rows from measured totals. |
| Data Minimization & Privacy by Design | GDPR Art. 5(1)(c) minimization principle / A. Cavoukian (2009) | Fail-closed rejection of PII fields and embedded email strings. |

Please report any missing attribution or license notice issue via the repository tracker.
