# Activate the teacher and student classroom

The five-question quizzes work immediately in independent practice. Shared accounts and progress require the Supabase database connection below. Until connected, the login page explicitly says classroom accounts are not activated and does not pretend to save remotely.

## Connection

1. Connect the Supabase app to ChatGPT, or open your own Supabase project dashboard.
2. Use a dedicated school-approved project for this lab. Run `supabase/migrations/001_classroom.sql`, then `002_assessment_catalog.sql`, then `20261229233054_esb_private_api.sql`, in that order, as the project owner. The first file creates private tables and checked RPCs; the second installs only public practice content.
3. In Authentication, enable email/password and email confirmation. The provider minimum is six characters. Keep required character categories disabled to allow numbers-only passwords; five-digit passwords are unsupported. The web forms accept six or more characters without requiring symbols or capital letters. Configure school-approved SMTP so confirmation and reset emails can reach student addresses. The built-in email service is not suitable for a whole class without checking its recipient restrictions and limits.
4. Set the Auth Site URL and allowed redirect URL to `https://myrakperic.github.io/esb-study-lab/`. The confirmation and password reset links return here. Test both with an authorized test account before student use.
5. Add the teacher's exact, verified email to `public.esb_teacher_allowlist` through the database owner dashboard. Use a parameterized query when automating. Do not commit the real email or roster into this public repository. Creating an account or selecting Teacher login never grants teacher rights.
6. Put the project's public URL and publishable key in `cloud-config.js`. These are public connection settings. Never use a `service_role`, database password, secret API key, or teacher password in this file or repository.
7. Run the SQL access tests in `supabase/tests/classroom-access.sql` in an isolated test project with the same schema. They roll back their fixtures. Complete the two-account browser test below before enabling the public connection.

## Current deployment status

The dedicated SMA ESB project has the schema, assessment catalog, private RPC implementations, teacher allowlist, and GitHub Pages return address configured. Rollback access tests passed; the security advisor returned no notices. The public frontend connection remains disabled until email delivery and real Auth/browser integration checks are completed. No student accounts or progress records have been created. A shared student password has not been provisioned; anyone knowing it and a classmate's email could impersonate that classmate.

## Teacher workflow

Create an Auth account using the allowlisted email, confirm it, and choose Teacher login. Create a class such as ESB Period 2. Give students the generated join code. Approve the matching name and Student ID in the roster. A code only requests membership; teacher approval is required before tracked assessments begin.

While the dashboard is open, it refreshes every 10 seconds. It shows saved answers, open attempts, completed or timed-out attempts, scores, topic totals, student names and Student IDs. Filter attempts by name, ID, or assessment. Details shows each saved response, the answer guidance, and open-response rubrics. CSV exports protect cells that could otherwise be interpreted as spreadsheet formulas.

Class averages include completed attempts and retakes; abandoned attempts are excluded. Domain rates use all scored responses in completed attempts, not the best score per student. A timed-out attempt is shown as expired on the teacher dashboard and is finalized when the student resumes it or starts a new attempt. Unanswered auto-scored items count as incorrect; essay responses need separate teacher review and are excluded from automatic percentages. Open attempts show progress, not a final score. “Open attempt” is not a presence or attendance claim.

Only the owner of a class can see its roster and attempt details. Student role is the default. Teacher authority also checks the current allowlist, so removing a teacher's allowlist entry removes teacher access on the next server operation.

## Student workflow

Choose Student login, Create student account, and use a school email and a password of at least six characters. Numbers-only passwords are accepted. Confirm the email and sign in. Save the Student name and optional Student ID requested by the teacher, enter the class code, and wait for approval. Choose the approved class before starting a quiz or exam.

Each week has four short quizzes, one per lesson: 5 questions and 8 minutes. The 40-question weekly quizzes, focused practice sets, and 45-question simulations remain available. Classroom answers are acknowledged by the server before the student advances. If saving fails, the page asks the student to retry and does not mark the answer saved. The server timer continues after leaving a page. Resume from My classroom on the same or another device. One open attempt is allowed per student per class.

Sign out after using a shared computer. Sessions persist only in the current browser tab's session storage; signing out does not erase server records. Independent practice stores anonymous progress locally in the browser and is separate from classroom attempts. Existing browser-only results are not automatically attributed to a student.

## Validation before classroom activation

Use a teacher and two student accounts, with a second teacher owning a different class. Check sign-up, email confirmation, password reset, approval, saved answers, reload/resume, final scores, timed expiration, CSV export, and teacher details. Confirm the first student cannot fetch another student's attempts, cannot approve themselves, cannot create a class, cannot change a score, and cannot read the assessment answer catalog. Confirm the other teacher cannot see the first teacher's records. Revoke a membership and verify subsequent answers are rejected. Run the rollback-only SQL test alongside these Auth tests.

This is a practice lab with a public study bank and explanations. It is not a secure certification test delivery system. No real student records belong in GitHub, the study bank, migration files, or screenshots used for testing.

## References

- https://supabase.com/docs/guides/auth/passwords
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/reference/javascript/installing

## Local checks

`node tests/v2-content.test.cjs`

`node tests/short-quizzes.test.cjs`

The browser smoke test and database access tests are separate from these content checks. Passing a content check does not validate a live authentication provider or deployed access policy.
