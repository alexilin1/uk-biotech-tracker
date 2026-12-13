// Calendar files (RFC 5545): the text helpers shared by the programme
// deadlines (applications.js) and the follow-up reminders (outreach-followups.js).

// RFC 5545 text: escape \ ; , and newlines, then fold lines at 75 octets.
export const icsText = value => String(value).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

export function foldLine(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts = [];
  let current = '';
  for (const char of line) {
    if (new TextEncoder().encode(current + char).length > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = char;
    } else current += char;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

export const icsStamp = now => now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
