/**
 * Офлайн-справка: красные флаги, памятка перед врачом, инструкция по батарее.
 * Тексты приходят из словаря UI (вычитка в copy-review), здесь — только ключи
 * и порядок разделов. Никаких медицинских рекомендаций: только когда стоит
 * обратиться к врачу и как подготовить данные.
 */
import type { StaticStringKey } from './strings';

export interface HelpSection {
  titleKey: StaticStringKey;
  bodyKeys: StaticStringKey[];
}

export const HELP_SECTIONS: HelpSection[] = [
  {
    titleKey: 'help.redFlagsTitle',
    bodyKeys: ['help.redFlagsBody'],
  },
  {
    titleKey: 'help.doctorTitle',
    bodyKeys: ['help.doctorBody', 'help.doctorPdfHint'],
  },
  {
    titleKey: 'help.batteryTitle',
    bodyKeys: ['help.batteryBody'],
  },
  {
    titleKey: 'help.privacyTitle',
    bodyKeys: ['help.privacyBody'],
  },
];
