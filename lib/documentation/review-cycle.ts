import type { ReviewCycle } from './constants';

export const CYCLE_MONTHS: Record<ReviewCycle, number> = {
  quarterly: 3,
  biannual: 6,
  annual: 12,
};

export const addMonthsUtc = (date: Date, months: number) => {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
};

export const nextReviewDate = (from: Date, cycle: ReviewCycle) =>
  addMonthsUtc(from, CYCLE_MONTHS[cycle]);

export const isReviewOverdue = (reviewDate: Date | null, now = new Date()) =>
  !!reviewDate && reviewDate.getTime() < now.getTime();
