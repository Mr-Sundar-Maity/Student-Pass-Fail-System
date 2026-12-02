import { createFileRoute } from "@tanstack/react-router";
import { Brain, Play } from "lucide-react";
import { useMemo, useState } from "react";
import { PageShell } from "@/components/site/PageShell";
import { Button } from "@/components/ui/button";
import { FEATURES, predictRaw, runPipeline } from "@/lib/ml-model";

export const Route = createFileRoute("/project")({
  head: () => ({
    meta: [
      { title: "Project Report & ML Model — Student Pass-Fail System" },
      {
        name: "description",
        content:
          "Problem, dataset, methodology, Logistic Regression model, accuracy and limitations of the AI pass/fail predictor.",
      },
      { property: "og:title", content: "Project Report & ML Model — Student Pass-Fail System" },
      {
        property: "og:description",
        content: "Full viva-ready project report with a live-trained machine learning model.",
      },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProjectPage,
});

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

const QA: { q: string; a: React.ReactNode }[] = [
  {
    q: "What is the project about?",
    a: "Student Pass-Fail System is an AI-based web app that predicts whether a student will pass or fail from marks, attendance and study habits, explains why, and gives a personalised study plan. Teachers manage whole classes; students check their own result; an AI assistant (text + voice) answers questions.",
  },
  {
    q: "Why did you select this project?",
    a: "Every year many students fail because weak subjects or low attendance are noticed too late. Teachers handle 40–60 students and cannot analyse each one manually. We wanted an early-warning tool that is free and works for every level, from school to engineering and postgraduate.",
  },
  {
    q: "What real-world problem does it address? What is the actual problem?",
    a: "Late identification of at-risk students. Results are known only after the exam, when it is too late to help. There is no simple tool that predicts risk early and tells the student exactly what to study.",
  },
  {
    q: "What is the existing approach?",
    a: "Manual checking of registers and mark sheets, Excel sheets with fixed formulas, and teacher intuition. It is slow, error-prone, gives only pass/fail after the exam, and gives no personalised guidance.",
  },
  {
    q: "What is the proposed solution? How does it improve the process?",
    a: "(1) Rule engine applies official pass marks per level (33% school, 40% engineering, 50% PG, 75% attendance). (2) A Machine Learning model (Logistic Regression) predicts pass probability and a risk score. (3) NLP / Large Language Model writes explanations, study plans and answers questions in Hindi, English or Hinglish. Result: instant, early, explainable and personalised predictions instead of manual work.",
  },
  {
    q: "Why are ML and NLP required?",
    a: "ML learns the pattern between features (attendance, marks, study hours…) and the outcome, giving a probability and risk instead of a fixed yes/no — it can predict for new students. NLP is needed to understand questions typed or spoken in natural language (Hinglish too) and to generate human-readable feedback, study plans and voice replies.",
  },
  {
    q: "Objectives, expected output and beneficiaries",
    a: (
      <ul className="list-disc pl-5">
        <li>Predict pass/fail early with high accuracy</li>
        <li>Identify weak subjects and risk level</li>
        <li>Generate a personalised AI study plan + free material</li>
        <li>Give teachers class-level analysis</li>
        <li>Output: PASS/FAIL, probability, grade, risk score, study plan</li>
        <li>Beneficiaries: students, teachers, parents, schools/colleges</li>
      </ul>
    ),
  },
  {
    q: "Technology stack and purpose of each language",
    a: (
      <ul className="list-disc pl-5">
        <li>
          <b>TypeScript</b> — type-safe logic for both browser and server (ML model, rules)
        </li>
        <li>
          <b>React + TanStack Start</b> — interactive frontend and server functions
        </li>
        <li>
          <b>Tailwind CSS</b> — styling / design system
        </li>
        <li>
          <b>Lovable Cloud (PostgreSQL)</b> — login and saved student records with row-level
          security
        </li>
        <li>
          <b>Gemini API</b> — explanations, study plans, and chatbot
        </li>
        <li>
          <b>Web Speech API</b> — voice input / read-aloud
        </li>
        <li>
          <b>Vitest</b> — automated tests
        </li>
      </ul>
    ),
  },
  {
    q: "What is classification? What is regression?",
    a: "Classification predicts a category (Pass / Fail) — our problem is binary classification. Regression predicts a continuous number (e.g. predicting the exact percentage). Logistic Regression, despite its name, is a classification algorithm: it outputs a probability between 0 and 1, and ≥ 0.5 means Pass.",
  },
  {
    q: "What is a feature, a label and a target variable?",
    a: `Features are the input columns the model learns from: ${FEATURES.join(", ")}. The label / target variable is the output we want to predict: result (1 = Pass, 0 = Fail). Input = features, Output = target.`,
  },
  {
    q: "Selected algorithm: Logistic Regression — why and how it works",
    a: (
      <>
        Chosen because the problem is binary, data is tabular and small, it is fast, and it is{" "}
        <b>interpretable</b> (each weight shows how much a feature pushes towards pass/fail —
        important for explaining results to students). It computes z = w₁x₁ + … + wₙxₙ + b, then the
        sigmoid σ(z) = 1/(1+e⁻ᶻ) turns it into a probability. Weights are learned by gradient
        descent minimising log-loss (binary cross-entropy).
      </>
    ),
  },
  {
    q: "Advantages, disadvantages and important parameters",
    a: (
      <>
        <b>Advantages:</b> simple, fast, interpretable, gives probabilities, works well on small
        data, less prone to overfitting with regularisation.
        <br />
        <b>Disadvantages:</b> assumes a linear decision boundary, sensitive to outliers and unscaled
        features, can underfit complex patterns.
        <br />
        <b>Parameters:</b> learning rate (0.5), epochs/iterations (300), L2 regularisation λ (0.01),
        decision threshold (0.5).
      </>
    ),
  },
  {
    q: "Overfitting and underfitting",
    a: "Overfitting: model memorises training data (high train accuracy, low test accuracy). Underfitting: model is too simple and performs badly on both. We avoid them with a train/test split, L2 regularisation and comparing train vs test accuracy — ours are close (see live result above), so the model generalises well.",
  },
  {
    q: "What is model accuracy?",
    a: "Accuracy = (correct predictions) / (total predictions) = (TP + TN) / (TP + TN + FP + FN). We also report precision (of predicted passes, how many really passed), recall (of real passes, how many we caught) and F1 score (balance of both), using the confusion matrix.",
  },
  {
    q: "Did you implement it yourself? How?",
    a: "Yes. Steps: designed the problem and pass rules → generated and cleaned the dataset → wrote Logistic Regression from scratch in TypeScript (no ML library) with gradient descent → evaluated with accuracy/confusion matrix → built the web app (student check page, teacher dashboard with login and database) → integrated an LLM for NLP explanations and chatbot → added voice → wrote automated tests for the rules and the model.",
  },
  {
    q: "Limitations",
    a: (
      <ul className="list-disc pl-5">
        <li>Dataset is synthetic (simulated); real institutional data would improve reliability</li>
        <li>Logistic Regression captures only linear relationships</li>
        <li>Does not consider health, family or mental factors</li>
        <li>AI explanations depend on an internet connection and LLM quality</li>
        <li>Voice input works best in Chrome</li>
        <li>Pass rules are general norms; each university may differ</li>
      </ul>
    ),
  },
];

function ProjectPage() {
  const [res, setRes] = useState<ReturnType<typeof runPipeline> | null>(null);
  const [input, setInput] = useState([80, 55, 40, 3, 55, 70]);
  const prob = useMemo(() => (res ? predictRaw(res, input) : null), [res, input]);

  return (
    <PageShell>
      <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-muted-foreground">
          Project report
        </p>
        <h1 className="mt-2 text-4xl font-semibold sm:text-5xl">
          How the <span className="marker">AI</span> works
        </h1>

        <div className="card-ink mt-8 space-y-4 p-6">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <Brain className="h-5 w-5" /> Dataset & live model training
          </h2>
          <p className="text-sm text-muted-foreground">
            Dataset: 1,000 simulated student records (seeded, reproducible) modelled on Indian pass
            rules. Features: {FEATURES.join(", ")}. Target: result (Pass=1 / Fail=0). Some values
            are intentionally missing and some rows duplicated so preprocessing can be demonstrated.
          </p>
          <Button variant="highlight" onClick={() => setRes(runPipeline())}>
            <Play /> {res ? "Train again" : "Train model now"}
          </Button>
          {res && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border-2 border-ink p-4 font-mono text-sm">
                <p className="mb-2 font-sans text-xs font-bold uppercase tracking-widest">
                  Preprocessing
                </p>
                <p>Raw rows: {res.prep.total + res.prep.duplicates}</p>
                <p>Duplicates removed: {res.prep.duplicates}</p>
                <p>Missing values filled (mean): {res.prep.missing}</p>
                <p>Clean records: {res.prep.total}</p>
                <p>Training (80%): {res.prep.train.length}</p>
                <p>Testing (20%): {res.prep.test.length}</p>
                <p>Scaling: standardisation (z-score)</p>
              </div>
              <div className="rounded-lg border-2 border-ink p-4 font-mono text-sm">
                <p className="mb-2 font-sans text-xs font-bold uppercase tracking-widest">
                  Evaluation
                </p>
                <p>Train accuracy: {pct(res.train.accuracy)}</p>
                <p className="font-bold">Test accuracy: {pct(res.test.accuracy)}</p>
                <p>Precision: {pct(res.test.precision)}</p>
                <p>Recall: {pct(res.test.recall)}</p>
                <p>F1 score: {pct(res.test.f1)}</p>
                <table className="mt-2 border-collapse text-xs">
                  <tbody>
                    <tr>
                      <td />
                      <td className="px-2">Pred Pass</td>
                      <td className="px-2">Pred Fail</td>
                    </tr>
                    <tr>
                      <td>Actual Pass</td>
                      <td className="bg-pass-soft px-2 text-center">{res.test.tp}</td>
                      <td className="bg-fail-soft px-2 text-center">{res.test.fn}</td>
                    </tr>
                    <tr>
                      <td>Actual Fail</td>
                      <td className="bg-fail-soft px-2 text-center">{res.test.fp}</td>
                      <td className="bg-pass-soft px-2 text-center">{res.test.tn}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="rounded-lg border-2 border-ink p-4 sm:col-span-2">
                <p className="mb-3 text-xs font-bold uppercase tracking-widest">Try a prediction</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {FEATURES.map((f, j) => (
                    <label key={f} className="text-sm">
                      <span className="font-mono">
                        {f}: {input[j]}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={f === "study_hours" ? 10 : 100}
                        value={input[j]}
                        onChange={(e) =>
                          setInput(input.map((v, k) => (k === j ? Number(e.target.value) : v)))
                        }
                        className="w-full"
                      />
                    </label>
                  ))}
                </div>
                {prob !== null && (
                  <p
                    className={`mt-3 text-lg font-bold ${prob >= 0.5 ? "text-pass" : "text-fail"}`}
                  >
                    {prob >= 0.5 ? "PASS" : "FAIL"} — pass probability {pct(prob)}
                  </p>
                )}
              </div>
              <div className="rounded-lg border-2 border-ink p-4 font-mono text-xs sm:col-span-2">
                <p className="mb-2 font-sans text-xs font-bold uppercase tracking-widest">
                  Learned weights (feature importance)
                </p>
                {FEATURES.map((f, j) => (
                  <p key={f}>
                    {f}: {(res.model.w[j] ?? 0).toFixed(3)}
                  </p>
                ))}
                <p>bias: {res.model.b.toFixed(3)}</p>
              </div>
            </div>
          )}
        </div>

        <div className="card-ink mt-8 p-6">
          <h2 className="mb-3 text-xl font-semibold">Methodology (ML workflow)</h2>
          <ol className="flex flex-wrap gap-2 text-sm font-semibold">
            {[
              "Data collection",
              "Preprocessing",
              "Feature extraction & scaling",
              "Train/test split 80/20",
              "Model training",
              "Evaluation",
              "Prediction",
              "AI explanation (NLP)",
              "Final output",
            ].map((s, i) => (
              <li key={s} className="rounded-md border-2 border-ink bg-highlight px-2 py-1">
                {i + 1}. {s}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-muted-foreground">
            Preprocessing is required because real data has missing values, duplicates and features
            on different scales (attendance 0–100 vs study hours 0–10); unclean or unscaled data
            makes gradient descent slow and the model biased.
          </p>
        </div>

        <div className="mt-8 space-y-3">
          {QA.map(({ q, a }) => (
            <details key={q} className="card-ink p-4">
              <summary className="cursor-pointer font-semibold">{q}</summary>
              <div className="mt-2 text-sm leading-relaxed">{a}</div>
            </details>
          ))}
        </div>
      </section>
    </PageShell>
  );
}
