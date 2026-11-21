import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';

/**
 * Weekly Review (20 November 2026): each shepherd's week for the House
 * Caring Fellowship meeting, what the meeting agreed, and the shepherd's
 * own week on My follow-up.
 */
export interface WeekFigures { due: number; done: number; reason: number; none: number; not_yet: number; overdue: number }

export interface WeekNote { week_end: string; agreed: string; reviewed: boolean; outcome: '' | 'done' | 'not-done'; by: string; at: string }

export interface WeekShepherd extends WeekFigures {
  id: number; name: string; people: number; note: WeekNote | null; last: WeekNote | null;
}

export interface WeekOverview {
  week_start: string; week_end: string; meeting_day: string;
  totals: WeekFigures & { shepherds: number; reviewed: number };
  shepherds: WeekShepherd[];
}

export interface WeekTask {
  id: number; type: 'member' | 'newcomer'; person: string; person_id: number; kind: string; task: string;
  due: string; due_text: string; happened: string; reason: string;
  status: 'done' | 'reason' | 'none' | 'not-yet' | 'overdue-done' | 'overdue-open'; label: string; colour: string;
}

export interface ShepherdWeek {
  week_start: string; week_end: string; meeting_day: string;
  shepherd: { id: number; name: string; people: number };
  figures: WeekFigures; tasks: WeekTask[]; note: WeekNote | null; last: WeekNote | null;
}

const p = (weekEnd: string, location: string | null) => ({ ...(weekEnd ? { week_end: weekEnd } : {}), ...(location ? { location } : {}) });

export function useWeekOverview(weekEnd: string, location: string | null) {
  return useQuery({
    queryKey: ['weekly', weekEnd, location],
    queryFn: async () => (await apiClient.get<WeekOverview>('/followup/weekly/', { params: p(weekEnd, location) })).data,
    placeholderData: keepPreviousData,
  });
}

export function useShepherdWeek(id: number | null, weekEnd: string, location: string | null) {
  return useQuery({
    queryKey: ['weekly-shepherd', id, weekEnd, location],
    enabled: !!id,
    queryFn: async () => (await apiClient.get<ShepherdWeek>(`/followup/weekly/${id}/`, { params: p(weekEnd, location) })).data,
  });
}

export function useMyWeek() {
  return useQuery({
    queryKey: ['weekly-mine'],
    queryFn: async () => (await apiClient.get<ShepherdWeek>('/followup/weekly/mine/')).data,
  });
}

export function useSaveWeekNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (b: { id: number; week_end: string; agreed?: string; reviewed?: boolean }) =>
      (await apiClient.put<WeekNote>(`/followup/weekly/${b.id}/`, b)).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['weekly'] }); qc.invalidateQueries({ queryKey: ['weekly-shepherd'] }); },
  });
}

export function useWeekOutcome() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (b: { id: number; week_end: string; outcome: '' | 'done' | 'not-done' }) =>
      (await apiClient.post<WeekNote>(`/followup/weekly/${b.id}/outcome/`, b)).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['weekly'] }); qc.invalidateQueries({ queryKey: ['weekly-shepherd'] }); },
  });
}

export async function downloadWeekExcel(weekEnd: string, location: string | null) {
  const r = await apiClient.get('/followup/weekly/excel/', { params: p(weekEnd, location), responseType: 'blob' });
  const cd = String(r.headers['content-disposition'] ?? '');
  const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? 'Weekly Review.xlsx';
  const url = URL.createObjectURL(r.data as Blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Moves a week end on by whole weeks. */
export function shiftWeek(iso: string, weeks: number) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + 7 * weeks);
  return d.toISOString().slice(0, 10);
}

const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function longDay(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${M[d.getMonth()]}`;
}
export function weekRange(start: string, end: string) {
  const a = new Date(`${start}T12:00:00`), b = new Date(`${end}T12:00:00`);
  return `${DAYS[a.getDay()]} ${a.getDate()}${a.getMonth() !== b.getMonth() ? ` ${M[a.getMonth()]}` : ''} to ${DAYS[b.getDay()]} ${b.getDate()} ${M[b.getMonth()]}`;
}
