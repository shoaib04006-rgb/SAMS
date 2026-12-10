import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function exportAttendanceCsv(rows, isStudent) {
  const headers = isStudent
    ? ['Subject Code', 'Subject Name', 'Attended', 'Total Classes', 'Percentage', 'Status']
    : ['Roll No', 'Student Name', 'Department', 'Semester', 'Attended', 'Total', 'Percentage', 'Status'];

  const body = rows.map((r) =>
    isStudent
      ? [
          r.subject_code,
          r.subject_name,
          r.attended_classes,
          r.total_classes,
          `${r.percentage}%`,
          r.is_below_75 ? 'LOW (<75%)' : 'ELIGIBLE',
        ]
      : [
          r.roll_no || '-',
          r.name,
          r.department || 'CSE',
          r.semester || 3,
          r.attended_classes,
          r.total_classes,
          `${r.percentage}%`,
          r.is_below_75 ? 'LOW (<75%)' : 'ELIGIBLE',
        ]
  );

  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers, ...body].map((line) => line.map(escape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ssms_attendance_report.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportAttendancePdf(rows, isStudent, userName) {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text('Student Smart Attendance Management System', 14, 18);
  doc.setFontSize(10);
  doc.text(`Attendance Report | Generated: ${new Date().toISOString().slice(0, 10)} | User: ${userName}`, 14, 25);

  const head = isStudent
    ? [['Code', 'Subject Name', 'Attended', 'Percent', 'Status']]
    : [['Roll No', 'Student Name', 'Attended', 'Percent', 'Status']];

  const body = rows.map((r) =>
    isStudent
      ? [
          r.subject_code,
          r.subject_name,
          `${r.attended_classes}/${r.total_classes}`,
          `${r.percentage}%`,
          r.is_below_75 ? 'LOW (<75%)' : 'ELIGIBLE',
        ]
      : [
          r.roll_no || '-',
          r.name,
          `${r.attended_classes}/${r.total_classes}`,
          `${r.percentage}%`,
          r.is_below_75 ? 'LOW (<75%)' : 'ELIGIBLE',
        ]
  );

  autoTable(doc, {
    head,
    body,
    startY: 31,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [79, 70, 229] },
  });

  doc.save('ssms_attendance_report.pdf');
}

export function exportReportCardPdf(student, markRows, sgpa) {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text('SSMS - Semester Academic Report Card', 14, 18);
  doc.setFontSize(10);
  doc.text(
    `Student: ${student.name} (${student.roll_no || '-'}) | Dept: ${student.department || 'CSE'} | Sem: ${student.semester || 3}`,
    14,
    25
  );

  autoTable(doc, {
    head: [['Code', 'Subject', 'Int (30)', 'Mid (20)', 'End (50)', 'Total', 'Grade']],
    body: markRows.map((r) => [
      r.subject_code,
      r.subject_name,
      r.internal_marks,
      r.mid_sem_marks,
      r.end_sem_marks,
      r.total_marks,
      r.grade,
    ]),
    startY: 31,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [79, 70, 229] },
  });

  const finalY = (doc.lastAutoTable?.finalY || 80) + 10;
  doc.setFontSize(12);
  doc.text(`Calculated SGPA: ${sgpa} / 10.0`, 14, finalY);
  doc.save(`${student.roll_no || 'student'}_report_card.pdf`);
}
