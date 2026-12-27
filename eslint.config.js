import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { globalIgnores } from 'eslint/config'

export default tseslint.config([
  // android/: the native project and its Gradle build output (docs/android.md).
  globalIgnores(['dist', 'android']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
  {
    // What something is called goes through domain/names. `ownName` is only what was typed, '' for an
    // instant whose chip says its habit's or its span's name, so a screen, card or notification that
    // read it said "3:40p" for "Adderall". Asking whether it has one (`!x.ownName`) is fine; a rename
    // box or a width estimate says so with a disable comment.
    files: ['src/components/**/*.{ts,tsx}', 'src/services/**/*.ts', 'src/hooks/**/*.{ts,tsx}'],
    ignores: ['**/*.test.*'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: 'MemberExpression[property.name="ownName"]:not(UnaryExpression[operator="!"] > MemberExpression)',
        message: 'ownName is only the typed name (empty when unnamed). To say what it is called: useInstantName, useKnownName, useNames or namesIn (store/entities, domain/names).',
      }],
    },
  },
])
