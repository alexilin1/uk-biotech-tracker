// How fresh each record is: "Updated Dec 2026" and the "New" badge.

import { LAUNCH_DATE } from './data.js';
import { daysSince, formatDate, isIsoDate } from './format.js';

export const NEW_FOR_DAYS = 30;

// Added after the site launched, within the last 30 days.
export function isNew(company, now = new Date()) {
  if (!isIsoDate(company.dateAdded) || company.dateAdded <= LAUNCH_DATE) return false;
  const days = daysSince(company.dateAdded, now);
  return days != null && days >= 0 && days <= NEW_FOR_DAYS;
}

// "Updated Dec 2026", from lastVerified.
export function updatedLabel(company) {
  return isIsoDate(company.lastVerified)
    ? `Updated ${formatDate(company.lastVerified.slice(0, 7))}`
    : 'Update date not recorded';
}
