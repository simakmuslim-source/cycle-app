import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage', 'android'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // core/ — чистая логика: без платформы и UI.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          { group: ['react*', 'dexie*', '@capacitor/*', '../ui/*', '../db/*', '../platform/*', '../app/*'],
            message: 'core/ — чистая логика: без платформы и UI' },
        ],
      }],
    },
  },
  {
    // Тексты интерфейса — только через t() → ui/strings.ts.
    files: ['src/ui/**/*.tsx', 'src/app/**/*.tsx'],
    rules: {
      'no-restricted-syntax': ['error',
        { selector: "Literal[value=/[А-Яа-яЁё]/]", message: 'Текст только через t() -> ui/strings.ts' },
        { selector: "JSXText[value=/[А-Яа-яЁё]/]", message: 'Текст только через t() -> ui/strings.ts' },
        { selector: "TemplateElement[value.raw=/[А-Яа-яЁё]/]", message: 'Текст только через t()' },
      ],
    },
  },
);
