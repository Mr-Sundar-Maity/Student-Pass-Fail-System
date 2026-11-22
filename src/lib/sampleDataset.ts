import type { DatasetRowInput } from './types';

function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a clearly labelled synthetic college dataset (160 records across 40 students x 4 subjects)
 * conforming to the PRD §5.2 Proposed College Dataset Schema.
 */
export function generateSyntheticCollegeDataset(seed = 2026): DatasetRowInput[] {
  const rng = seededRng(seed);
  const departments = ['CSE', 'IT', 'ECE'];
  const subjectsByDept: Record<string, string[]> = {
    CSE: ['CS301', 'CS302', 'CS303', 'CS304'],
    IT: ['IT301', 'IT302', 'IT303', 'IT304'],
    ECE: ['EC301', 'EC302', 'EC303', 'EC304'],
  };

  const rows: DatasetRowInput[] = [];
  let rowIndex = 1;

  for (let s = 1; s <= 40; s++) {
    const studentId = `HIST-${String(s).padStart(3, '0')}`;
    const dept = departments[(s - 1) % departments.length];
    const baseAbility = 0.18 + rng() * 0.78; // Diverse academic performance across cohort
    const prevPct = Math.round((36 + baseAbility * 56 + (rng() - 0.5) * 8) * 10) / 10;
    const clampedPrevPct = Math.max(30, Math.min(96, prevPct));
    const prevBacklogs = clampedPrevPct < 54 ? (rng() > 0.35 ? 2 : 1) : clampedPrevPct < 64 && rng() > 0.65 ? 1 : 0;
    const studyHours = Math.round((0.8 + baseAbility * 4.0 + (rng() - 0.5) * 0.8) * 10) / 10;

    const subjectCodes = subjectsByDept[dept];
    for (const subjectCode of subjectCodes) {
      const subjectNoise = (rng() - 0.5) * 0.24;
      const eff = Math.max(0.08, Math.min(0.98, baseAbility + subjectNoise));

      const attendance = Math.round(Math.max(40, Math.min(99, 48 + eff * 48 + (rng() - 0.5) * 12)));
      const internalMarks = Math.round(Math.max(4, Math.min(30, 5 + eff * 23 + (rng() - 0.5) * 4)));
      const assignmentMarks = Math.round(Math.max(3, Math.min(20, 3 + eff * 16 + (rng() - 0.5) * 3)));
      const practicalMarks = Math.round(Math.max(4, Math.min(25, 5 + eff * 19 + (rng() - 0.5) * 4)));
      const classTestMarks = Math.round(Math.max(3, Math.min(25, 4 + eff * 19 + (rng() - 0.5) * 4)));

      const formativeScore =
        (internalMarks / 30) * 30 +
        (assignmentMarks / 20) * 20 +
        (practicalMarks / 25) * 25 +
        (classTestMarks / 25) * 25;

      const finalScore =
        formativeScore * 0.55 +
        attendance * 0.22 +
        clampedPrevPct * 0.23 -
        prevBacklogs * 4.5 +
        (rng() - 0.5) * 7;

      const passed = attendance >= 68 && finalScore >= 53;

      rows.push({
        rowIndex: rowIndex++,
        student_id: studentId,
        department: dept,
        semester: 3,
        academic_year: '2024-25',
        subject_code: subjectCode,
        attendance,
        internal_marks: internalMarks,
        assignment_marks: assignmentMarks,
        practical_marks: practicalMarks,
        class_test_marks: classTestMarks,
        previous_semester_percentage: clampedPrevPct,
        previous_backlogs: prevBacklogs,
        study_hours: Math.max(0.5, Math.min(8, studyHours)),
        final_subject_marks: Math.round(Math.max(15, Math.min(98, finalScore))),
        final_subject_result: passed ? 'PASS' : 'FAIL',
      });
    }
  }

  return rows;
}
