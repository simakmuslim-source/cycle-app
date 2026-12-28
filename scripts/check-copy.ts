import { readFileSync } from 'node:fs';
import { strings } from '../src/ui/strings';

const FORBIDDEN = [
  'вы беременны',
  'беременность маловероятна',
  'безопасные дни',
  'опасные дни',
  'можно не предохраняться',
  'надёжная контрацепция',
  'проверка симптомов',
  '100% точность',
  'сделайте аборт',
  'лучше не рожать',
  'как не иметь детей',
  'клон',
  'реплика',
];
const NEUTRAL_LEAK = /менстру|месячн|овуляц|пмс|цикл|таблетк/i;

const review = readFileSync('docs/copy-review.md', 'utf8');
const registered = [...review.matchAll(/`([a-z0-9.*]+)`/gi)].map((m) => m[1]);
const covered = (k: string): boolean =>
  registered.some(
    (r) => r === k || (r.endsWith('.*') && k.startsWith(r.slice(0, -1))),
  );

const errors: string[] = [];
for (const [key, value] of Object.entries(strings)) {
  const low = value.toLowerCase();
  if (!covered(key)) errors.push(`нет записи в copy-review.md: ${key}`);
  const hit = FORBIDDEN.find((f) => low.includes(f));
  if (hit) errors.push(`запрещённая формулировка «${hit}» в ${key}`);
  // eslint-disable-next-line no-control-regex
  if (/[^\x00-\x7F\u0400-\u04FF«»—–…%+-]/.test(value)) {
    errors.push(`подозрительный символ в ${key}`);
  }
  if (/\s{2,}|\s$/.test(value)) errors.push(`лишние пробелы в ${key}`);
  if (key.startsWith('notify.neutral') && NEUTRAL_LEAK.test(value)) {
    errors.push(`утечка темы в нейтральном уведомлении: ${key}`);
  }
}

if (process.argv.includes('--release')) {
  const notApproved = [
    ...review.matchAll(/^\|\s*`([^`]+)`[^|]*\|[^|]*\|[^|]*\|\s*(\w+)\s*\|/gm),
  ].filter(([, , status]) => !['approved', 'locked'].includes(status));
  for (const [, key, status] of notApproved) {
    errors.push(`релиз заблокирован: ${key} — ${status}`);
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`copy ok: ${Object.keys(strings).length} ключей`);
