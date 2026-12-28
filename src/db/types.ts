/**
 * Типы записей живут в core/types.ts (чистая логика без БД),
 * здесь — реэкспорт для совместимости существующих импортов из db/.
 */
export { naturalKey, migratePayload } from '../core/types';
export type { ISODate, Payload } from '../core/types';
