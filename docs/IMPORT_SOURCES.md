# Источники по форматам импорта (Sprint 4)

- Clue: Settings → Download my data → JSON-архив (парольная ссылка, 72 ч); measurements.json — записи {date, type, value}, type "period" с value.flow. https://support.helloclue.com/hc/en-us/articles/17320910724125-How-do-I-get-a-copy-of-my-Clue-data ; https://www.stickyricelabs.com/plum/blog/how-to-export-clue-data/
- Flo: выгрузка JSON по запросу через Help → Contact us (чат поддержки), файл приходит по email с паролем. https://help.flo.health/hc/en-us/articles/360054973811-How-do-I-get-a-copy-of-my-data ; https://readyourbody.zendesk.com/hc/en-gb/articles/25582184727964-Flo-import-instructions
- Импортёр определяет формат по содержимому (own/clue-like/flo-like/csv), а не по расширению; неразобранное — в skipped с причинами.
