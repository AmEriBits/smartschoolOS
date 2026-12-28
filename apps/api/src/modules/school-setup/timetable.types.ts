export type TimetablePeriod = { id: string; name: string; start: string; end: string; number: number };
export type TimetableEntry = { id: string; periodId: string; assignmentId: string; day: number; room: string };
export type TimetableCover = { entryId: string; date: string; assignmentId: string };
export type TimetableData = { periods: TimetablePeriod[]; entries: TimetableEntry[]; covers: TimetableCover[] };
export const emptyTimetable = (): TimetableData => ({ periods: [], entries: [], covers: [] });
export function timetableData(value: unknown): TimetableData {
  if (!value || typeof value !== "object") return emptyTimetable();
  const data = value as Partial<TimetableData>;
  return { periods: Array.isArray(data.periods) ? data.periods : [], entries: Array.isArray(data.entries) ? data.entries : [],
    covers: Array.isArray(data.covers) ? data.covers : [] };
}
export const overlaps = (a: TimetablePeriod, b: TimetablePeriod) => a.start < b.end && b.start < a.end;
