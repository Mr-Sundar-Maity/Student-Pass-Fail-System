import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpen, ExternalLink, GraduationCap } from "lucide-react";
import { useState } from "react";
import { PageShell } from "@/components/site/PageShell";
import { Button } from "@/components/ui/button";
import { LEVELS, LEVEL_KEYS, type Level } from "@/lib/result-rules";

export const Route = createFileRoute("/study")({
  head: () => ({
    meta: [
      { title: "Free Study Material — Student Pass-Fail System" },
      {
        name: "description",
        content:
          "Free, open-source study material for school, college, engineering and postgraduate students.",
      },
      { property: "og:title", content: "Free Study Material — Student Pass-Fail System" },
      {
        property: "og:description",
        content: "NCERT, NPTEL, MIT OCW, Khan Academy and more — sorted by your study level.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StudyPage,
});

type Res = { name: string; url: string; about: string };
const RESOURCES: Record<Level, Res[]> = {
  school: [
    {
      name: "NCERT Textbooks",
      url: "https://ncert.nic.in/textbook.php",
      about: "Official free textbooks for Class 1–12, all subjects.",
    },
    {
      name: "Khan Academy",
      url: "https://www.khanacademy.org",
      about: "Free videos and practice for Maths and Science.",
    },
    {
      name: "DIKSHA",
      url: "https://diksha.gov.in",
      about: "Government learning app with lessons for every board.",
    },
    {
      name: "PhET Simulations",
      url: "https://phet.colorado.edu",
      about: "Free interactive Science and Maths simulations.",
    },
  ],
  senior: [
    {
      name: "NCERT Class 11–12",
      url: "https://ncert.nic.in/textbook.php",
      about: "Physics, Chemistry, Maths, Biology — the base for JEE/NEET.",
    },
    {
      name: "NCERT Exemplar",
      url: "https://ncert.nic.in/exemplar-problems.php",
      about: "Harder practice problems with solutions.",
    },
    {
      name: "Khan Academy",
      url: "https://www.khanacademy.org",
      about: "Calculus, physics and chemistry explained step by step.",
    },
    {
      name: "OpenStax",
      url: "https://openstax.org",
      about: "Free open-licence textbooks for Physics, Chemistry, Biology.",
    },
  ],
  college: [
    {
      name: "SWAYAM",
      url: "https://swayam.gov.in",
      about: "Free UGC courses for BA, BSc, BCom with certificates.",
    },
    {
      name: "OpenStax",
      url: "https://openstax.org",
      about: "Open textbooks for economics, accounting, statistics and more.",
    },
    {
      name: "e-PG Pathshala / INFLIBNET",
      url: "https://epgp.inflibnet.ac.in",
      about: "Free study modules across arts, science and commerce.",
    },
    {
      name: "freeCodeCamp",
      url: "https://www.freecodecamp.org",
      about: "Free coding courses for BCA / BSc CS students.",
    },
  ],
  engineering: [
    {
      name: "NPTEL",
      url: "https://nptel.ac.in",
      about: "IIT professors' full courses for every engineering branch.",
    },
    {
      name: "MIT OpenCourseWare",
      url: "https://ocw.mit.edu",
      about: "MIT lecture notes, videos and exams — free.",
    },
    {
      name: "GeeksforGeeks",
      url: "https://www.geeksforgeeks.org",
      about: "DSA, OS, DBMS, networks — notes and practice.",
    },
    {
      name: "freeCodeCamp",
      url: "https://www.freecodecamp.org",
      about: "Projects and full courses in web, Python and more.",
    },
  ],
  postgrad: [
    {
      name: "NPTEL Advanced",
      url: "https://nptel.ac.in",
      about: "Advanced and research-level courses from IITs and IISc.",
    },
    {
      name: "MIT OpenCourseWare",
      url: "https://ocw.mit.edu",
      about: "Graduate-level courses with full material.",
    },
    {
      name: "arXiv",
      url: "https://arxiv.org",
      about: "Free research papers in science, engineering and maths.",
    },
    {
      name: "Shodhganga",
      url: "https://shodhganga.inflibnet.ac.in",
      about: "Indian PhD theses — great for research methodology.",
    },
  ],
};

function StudyPage() {
  const [level, setLevel] = useState<Level>("school");
  return (
    <PageShell>
      <section className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-muted-foreground">
          Free & open source
        </p>
        <h1 className="mt-2 text-4xl font-semibold sm:text-5xl">
          Study <span className="marker">material</span>
        </h1>
        <p className="mt-3 max-w-xl text-muted-foreground">
          Apna level chuniye — school se engineering aur postgraduate tak, sab free resources.
        </p>
        <div className="mt-8 flex flex-wrap gap-2">
          {LEVEL_KEYS.map((k) => (
            <Button
              key={k}
              size="sm"
              variant={k === level ? "highlight" : "paper"}
              onClick={() => setLevel(k)}
            >
              <GraduationCap /> {LEVELS[k].short}
            </Button>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          {LEVELS[level].label}: pass mark <b className="font-mono">{LEVELS[level].passMark}%</b>{" "}
          har subject mein, attendance <b className="font-mono">{LEVELS[level].minAttendance}%</b>.
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {RESOURCES[level].map((r) => (
            <a
              key={r.name}
              href={r.url}
              target="_blank"
              rel="noreferrer"
              className="card-ink group block p-5 transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <BookOpen className="h-5 w-5" /> {r.name}
                </h2>
                <ExternalLink className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{r.about}</p>
            </a>
          ))}
        </div>
        <div className="card-ink mt-8 flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="font-semibold">
            Kisi topic par confusion? AI assistant se bol kar poochiye.
          </p>
          <Button asChild variant="highlight">
            <Link to="/assistant">Open AI Assistant</Link>
          </Button>
        </div>
      </section>
    </PageShell>
  );
}
