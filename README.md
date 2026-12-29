# ESB V.2 Study Lab

Independent U.S. Entrepreneurship and Small Business V.2 classroom review.

## V.2 coverage

The dashboard and scoring now use the four V.2 domains. The lesson library includes 32 scaffolded lessons in eight labeled weeks. New coverage includes business life cycle, design thinking, lean canvas, pitch decks, compensation, licensed materials, MVP/product-market fit, measurable quality, physical/digital/service production, direct distribution and fulfillment, ROI, and funding requirements.

- Eight 40-question weekly practice quizzes match the classroom packets and Kahoot imports.
- Thirty-two short quizzes provide five selected questions per lesson day, with an eight-minute practice timer.
- Four focused V.2 domain reviews supplement the existing tests.
- Full-length practice samples 45 scored multiple-choice items across all four domains (12 concepts, 12 marketing, 10 production, 11 financials). These are training quotas, not official exam percentages. The 50-minute timer is a practice setting.
- Original flashcard positions and saved test IDs are preserved. Added vocabulary appends to the deck.
- Practice averages are study feedback, not a validated certification prediction.

## Use

Open index.html locally or use the existing GitHub Pages deployment for independent practice. No build or account is needed for that mode. The v2-content.js script must load before app.js. short-quizzes.js appends the daily quiz sets, and classroom.js supplies teacher/student account screens.

Teacher and student cloud access uses Supabase Auth and a private Postgres database. Follow [CLASSROOM-SETUP.md](CLASSROOM-SETUP.md). The committed connection file is intentionally empty until a real project is connected and access checks pass. Login screens state that activation is pending; they do not simulate a working login.

## Sources

Primary alignment: [Pearson/Certiport ESB V.2 objectives](https://www.pearson.com/content/dam/pearson-sites/shared/documents/pdf/certiport/certiport-esb-exam-objectives-v2.pdf), reviewed December 28, 2026. These are independent learning materials and do not reproduce secure official questions or claim endorsement. The eight-week sequence is review within a broader CTE program, not a claim to replace the experience described by the certification provider.

## Privacy

Independent practice uses localStorage in the browser. After activation, signed-in classroom attempts save answers and server-scored results to Supabase, where checked RPCs enforce student ownership and teacher class ownership. Teacher rights require an owner-managed email allowlist, and students need class approval. Sessions use sessionStorage on shared devices. Existing anonymous browser results are not uploaded or assigned to an account. Never enter private student information, passwords, or secret keys into public repository files.

The teacher dashboard polls every ten seconds while open. It includes class rosters with Student name and Student ID, join approval, attempts in progress, completed scores, domain totals, answer details, and CSV export. Students can resume saved attempts across devices. This public study bank is a practice aid, not a secure high-stakes exam platform.

## Verification

Run `node tests/v2-content.test.cjs` to check all weekly question counts, answer keys, four-domain mapping, appended flashcards, and randomized simulation coverage.

Run `node tests/short-quizzes.test.cjs` for all 32 short quizzes and the populated-simulation regression. `supabase/tests/classroom-access.sql` is a rollback-only access test for an isolated Supabase validation project. Hosted Auth, email delivery, and database policies must also be verified before activation; content and stubbed browser tests do not establish that a real backend is ready.
