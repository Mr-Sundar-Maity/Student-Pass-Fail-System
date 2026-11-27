import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { PredictionRecord, SemesterAssessmentResult } from '../lib/types';

let inMemoryToken: string | null = null;

const STORAGE_KEY = 'pfs_session_token';

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
  if (token) {
    try {
      localStorage.setItem(STORAGE_KEY, token);
    } catch {
      // localStorage unavailable (private mode, etc.) — rely on memory only
    }
  } else {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

export function getAuthToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  if (typeof localStorage !== 'undefined') {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }
  return null;
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const fullUrl = API_BASE_URL ? `${API_BASE_URL}${url}` : url;
  const res = await fetch(fullUrl, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function downloadAuthenticatedFile(url: string, fallbackFilename: string): Promise<void> {
  const headers = new Headers();
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error('Failed to generate export file.');
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export function exportPredictionsPdf(
  title: string,
  subtitle: string,
  records: PredictionRecord[]
): void {
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFontSize(16);
  doc.setTextColor(15, 39, 68);
  doc.text(title, 14, 18);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, 14, 25);
  doc.text(
    'Advisory Notice: Predictions are early-warning ML estimates, not official examination grades.',
    14,
    31
  );

  autoTable(doc, {
    startY: 37,
    head: [
      [
        'Student ID',
        'Student Name',
        'Subject',
        'Outcome',
        'Fail Prob.',
        'Risk Tier',
        // 'Model Version',
        'Predicted At',
      ],
    ],
    body: records.map((r) => [
      r.studentNumber,
      r.studentName,
      `${r.subjectCode} · ${r.subjectName}`,
      r.prediction,
      `${(r.failProbability * 100).toFixed(1)}%`,
      r.risk,
      // `${r.algorithmName} (${r.modelVersion})`,
      new Date(r.createdAt).toLocaleString(),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 39, 68], textColor: 255 },
  });

  doc.save('academic_predictions_report.pdf');
}

export function exportSemesterPdf(assessment: SemesterAssessmentResult): void {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.setTextColor(15, 39, 68);
  doc.text('Semester Academic Assessment Report', 14, 18);

  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `${assessment.studentNumber} · ${assessment.studentName} · ${assessment.departmentName}`,
    14,
    26
  );
  doc.text(
    `Semester ${assessment.semesterNumber} (${assessment.academicYear}) · Status: ${assessment.status} · Risk: ${assessment.summaryRisk}`,
    14,
    32
  );

  autoTable(doc, {
    startY: 39,
    head: [['Subject Code', 'Subject Name', 'Credits', 'Mandatory', 'Outcome', 'Fail Prob.', 'Risk']],
    body: assessment.subjectBreakdown.map((s) => [
      s.subjectCode,
      s.subjectName,
      String(s.credits),
      s.isMandatoryPass ? 'Yes' : 'No',
      s.prediction,
      s.failProbability !== null ? `${(s.failProbability * 100).toFixed(1)}%` : 'N/A',
      s.risk ?? 'N/A',
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 39, 68], textColor: 255 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 110;
  doc.setFontSize(10);
  doc.setTextColor(15, 39, 68);
  doc.text('Institutional Rule Evaluation & Recommendations', 14, finalY + 10);
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const lines = [...assessment.ruleNotes, ...assessment.recommendations];
  let y = finalY + 17;
  for (const line of lines) {
    const wrapped = doc.splitTextToSize(`• ${line}`, 180);
    doc.text(wrapped, 14, y);
    y += wrapped.length * 5;
  }

  doc.save(`${assessment.studentNumber}_sem${assessment.semesterNumber}_assessment.pdf`);
}
