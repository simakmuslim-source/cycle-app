import Dexie, { type Table } from 'dexie';

export interface EncBlob {
  iv: string; // base64
  ct: string; // base64
}

export interface Rec {
  id: string; // случайный UUID, дат не раскрывает
  blob: EncBlob;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

export class CycleDB extends Dexie {
  records!: Table<Rec, string>;
  meta!: Table<MetaRow, string>;

  constructor(name = 'cycle') {
    super(name);
    // Индексов по датам нет намеренно: иначе даты утекли бы на диск в открытом виде.
    this.version(1).stores({ records: 'id', meta: 'key' });
  }
}

export const db = new CycleDB();
