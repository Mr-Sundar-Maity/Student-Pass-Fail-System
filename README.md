# Student Pass-Fail System

An AI-powered result checker for students and teachers. A transparent rule engine
decides pass or fail (per study level), and an LLM explains the result and writes a
personal study plan. Teachers can save a whole class, see who is at risk, compare
test-to-test progress and generate an AI class report.

Built with [Lovable](https://lovable.dev) and TanStack Start.

## Features

- **Student result check** â€” enter marks, attendance and study level; get an instant
  pass/fail verdict, grade, subject bars against the pass line, risk score and an AI
  study plan.
- **Teacher dashboard** â€” email/password and OAuth login, private saved students
  (row-level security), class pass rate, averages, AI class report, per-student AI
  analysis, and test-to-test progress charts.
- **AI assistant** â€” chat about results, rules and study material in Hindi, English or
  Hinglish, with optional read-aloud and microphone input.
- **Study material** â€” free, level-appropriate resources (NCERT, NPTEL, SWAYAM, MIT
  OCW, Khan Academy, OpenStax, freeCodeCamp).
- **Project report** â€” a viva-ready write-up with a from-scratch Logistic Regression
  model that trains live in the browser.
- **Design system** â€” the "Exam Notebook" visual language (colors, fonts, components).

## Tech stack

| Area        | Technology                                             |
| ----------- | ------------------------------------------------------ |
| Framework   | TanStack Start + TanStack Router, React 19, TypeScript |
| Styling     | Tailwind CSS v4, shadcn/ui (Radix)                     |
| Data & auth | Supabase (Lovable Cloud), PostgreSQL with RLS          |
| AI          | Gemini Developer API (server-side)                     |
| Charts      | Recharts                                               |
| Tests       | Vitest + Testing Library                               |

## Prerequisites

- [Bun](https://bun.sh) 1.2+ (recommended â€” the repo ships `bun.lock`) or Node.js 20+.
- A Supabase project connected through Lovable Cloud **for teacher features**
  (optional â€” the public pages run without it).
- A Gemini API key (`GEMINI_API_KEY`) for AI features (optional; the pass/fail rule engine works without it).

## Quick start

```sh
bun install
cp .env.example .env        # Windows: copy .env.example .env
bun run dev
```

Open the printed URL (usually <http://localhost:8080>). A `.env` file is already
present with the project ref (`bbcgmdryewslcymtfays`) â€” you only need to paste the
keys below.

### 1. Connect Supabase (teacher login, saved classes, chatbot)

1. Open your project in the Lovable editor.
2. Go to **Cloud â†’ Settings â†’ API keys** and copy the **publishable** key.
3. In `.env`, set both:
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_PUBLISHABLE_KEY`
4. Restart the dev server.

The URL values are already filled in as
`https://bbcgmdryewslcymtfays.supabase.co`.

> Without these values the app does not crash. The landing page, result checker,
> study material, project report and design page work in demo mode; `/auth` shows a
> "Connect Supabase" setup card instead of the login form.

The database schema (students, student_scores, chat_messages) lives in
`drizzle/migrations/`. It is managed by Lovable â€” do not edit those migrations by
hand. If the connected project is missing the tables, ask Lovable to apply the
schema.

### 2. AI features (study plan, class report, chatbot)

Set `GEMINI_API_KEY` in your server environment. For Vercel, open **Project Settings → Environment Variables**, add `GEMINI_API_KEY` for Production and Preview, then redeploy. Never add a `VITE_` prefix to this key; it must stay server-only.

## Scripts

| Command                | What it does                                 |
| ---------------------- | -------------------------------------------- |
| `bun run dev`          | Start the dev server                         |
| `bun run build`        | Production build                             |
| `bun run preview`      | Preview the production build                 |
| `bun run test`         | Run the Vitest suite                         |
| `bun run test:watch`   | Watch mode                                   |
| `bun run typecheck`    | TypeScript check (`tsc --noEmit`)            |
| `bun run lint`         | ESLint (Prettier is enforced through ESLint) |
| `bun run format`       | Format the project                           |
| `bun run format:check` | Verify formatting                            |
| `bun run check`        | Type-check, lint and test in one go          |

## How pass/fail is decided

`src/lib/result-rules.ts` is the single source of truth, shared by the browser,
server functions and tests. A student passes only when **every** subject reaches the
level's pass mark **and** attendance reaches the minimum:

| Level                          | Pass mark | Min. attendance |
| ------------------------------ | --------- | --------------- |
| School (Class 1â€“10)          | 33%       | 75%             |
| Class 11â€“12                  | 33%       | 75%             |
| College (BA/BSc/BCom/BCA)      | 35%       | 75%             |
| Engineering (BTech/BE/Diploma) | 40%       | 75%             |
| Postgraduate (MTech/MBA/MSc)   | 50%       | 75%             |

The AI is only allowed to explain the verdict, never to contradict it.

## Project structure

```
src/
  components/
    result/       Marks form, result card pieces, progress charts
    site/         Header, footer, logo, page shell
    ui/           shadcn/ui primitives
  hooks/          Session hook
  integrations/   Supabase and Lovable clients (generated â€” do not edit)
  lib/
    result-rules.ts       Rule engine (pure, tested)
    student-schema.ts     Zod validation + subject defaults
    analysis.functions.ts Server functions for student/class AI analysis
    chat.functions.ts     AI assistant server function
    ai-analysis.server.ts AI Gateway prompts and JSON schemas
    ml-model.ts           From-scratch Logistic Regression pipeline
    progress.ts           Test-to-test comparison helpers
    env.ts                Supabase configuration guard
  routes/         File-based routes (/, /check, /study, /project, /design,
                  /auth, /dashboard, /assistant)
  test/           Test setup and routing smoke test
drizzle/          Database migrations (managed by Lovable)
supabase/         Local Supabase config
```

## Testing

```sh
bun run check
```

The suite covers the pass/fail rules, progress comparison, the Logistic Regression
pipeline, speech helpers and route matching.

## Working with Lovable

This project is connected to Lovable. Commits pushed to the connected branch sync
back to the editor, so keep the branch working. Avoid force-pushing or rewriting
published history. Do not hand-edit generated files (headers say so) or the
migrations â€” make those changes through Lovable.
