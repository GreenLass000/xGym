/** Civil Gregorian dates are values, never UTC instants. */
export function validateLocalDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError('Expected a LocalDate (YYYY-MM-DD)');
  }
  const [year, month, day] = value.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]) {
    throw new RangeError('Impossible LocalDate');
  }
  return value;
}

/** Accept only unambiguous ISO instants, rejecting Date.parse's overflow repair. */
export function validateInstant(value) {
  if (typeof value !== 'string') throw new RangeError('Expected an ISO instant');
  const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!parts) throw new RangeError('Expected an ISO instant with timezone');
  validateLocalDate(parts[1]);
  const [, , hour, minute, second, offset] = parts;
  if (+hour > 23 || +minute > 59 || +second > 59 ||
      (offset !== 'Z' && (+offset.slice(1, 3) > 23 || +offset.slice(4, 6) > 59)) ||
      !Number.isFinite(Date.parse(value))) {
    throw new RangeError('Invalid ISO instant');
  }
  return value;
}

/** A LocalDate stays civil; a Date/ISO instant is viewed in the supplied zone. */
export function toLocalDate(date, timeZone) {
  if (typeof timeZone !== 'string' || !timeZone.trim()) throw new RangeError('An explicit timezone is required');
  const formatter = new Intl.DateTimeFormat('en-CA', {timeZone, year:'numeric', month:'2-digit', day:'2-digit'});
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) return validateLocalDate(date);
  let instant;
  if (date instanceof Date) instant = date;
  else if (typeof date === 'string') instant = new Date(validateInstant(date));
  else throw new RangeError('Expected a Date, LocalDate or ISO instant');
  if (!Number.isFinite(instant.getTime())) throw new RangeError('Invalid Date');
  const parts = Object.fromEntries(formatter.formatToParts(instant).map(part => [part.type, part.value]));
  return validateLocalDate(`${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`);
}
