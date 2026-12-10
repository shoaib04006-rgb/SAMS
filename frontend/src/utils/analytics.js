export function computeAttendanceAdvisor(attended, total) {
  if (!total || total === 0) {
    return {
      percentage: 100.0,
      is_below_75: false,
      classes_needed: 0,
      safe_bunks: 0,
      advice: 'No classes recorded yet.',
    };
  }

  const pct = Math.round((attended / total) * 1000) / 10;
  if (pct < 75.0) {
    const needed = Math.max(0, Math.ceil(3 * total - 4 * attended));
    return {
      percentage: pct,
      is_below_75: true,
      classes_needed: needed,
      safe_bunks: 0,
      advice: `Attend next ${needed} consecutive class${needed === 1 ? '' : 'es'} to reach 75%.`,
    };
  }

  const safeBunks = Math.max(0, Math.floor((4 * attended - 3 * total) / 3));
  return {
    percentage: pct,
    is_below_75: false,
    classes_needed: 0,
    safe_bunks: safeBunks,
    advice:
      safeBunks > 0
        ? `Safe margin: you can miss up to ${safeBunks} class${safeBunks === 1 ? '' : 'es'} and stay >= 75%.`
        : 'Right on the 75% border - avoid missing the next class.',
  };
}

export function computeGrade(totalMarks) {
  if (totalMarks >= 90) return { grade: 'O', point: 10 };
  if (totalMarks >= 80) return { grade: 'A+', point: 9 };
  if (totalMarks >= 70) return { grade: 'A', point: 8 };
  if (totalMarks >= 60) return { grade: 'B+', point: 7 };
  if (totalMarks >= 50) return { grade: 'B', point: 6 };
  if (totalMarks >= 40) return { grade: 'C', point: 5 };
  return { grade: 'F', point: 0 };
}
