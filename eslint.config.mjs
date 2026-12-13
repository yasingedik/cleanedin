import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';

export default [
  {
    ignores: ['dist/**', 'node_modules/**']
  },
  {
    files: ['wxt.config.ts', 'entrypoints/**/*.ts', 'src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: './tsconfig.json',
        sourceType: 'module'
      }
    },
    plugins: {
      '@typescript-eslint': tsPlugin
    },
    rules: {
      ...tsPlugin.configs.recommended.rules
    }
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/platform/webextension.ts'],
    languageOptions: {
      globals: { window: 'readonly', self: 'readonly', globalThis: 'readonly' }
    },
    rules: {
      'no-restricted-globals': ['error', {
        globals: ['chrome', 'browser', 'localStorage', 'sessionStorage'],
        checkGlobalObject: true
      }],
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['wxt', 'wxt/*', '@wxt-dev/*', '#imports', 'webextension-polyfill', '**/platform/webextension', '**/platform/webextension.*'],
          message: 'Inject platform contracts at an entrypoint.'
        }]
      }],
      'no-restricted-syntax': ['error', {
        selector: "TSQualifiedName[left.name=/^(chrome|browser)$/]",
        message: 'Use browser-independent platform types.'
      }, {
        selector: "ImportExpression[source.value=/^(wxt|@wxt-dev|#imports|webextension-polyfill)|platform\\/webextension/]",
        message: 'Inject platform contracts at an entrypoint.'
      }]
    }
  },
  ...['core', 'features/linkedin'].map((layer) => ({
    files: [`src/${layer}/**/*.ts`],
    rules: {
      // Restrict both type and runtime imports. No parent traversal except
      // from the feature layer to core. ES-only compilation checks globals.
      'no-restricted-imports': ['error', {
        patterns: [{
          regex: layer === 'core'
            ? '^(?!\\./)|(?:^|/)\\.\\./'
            : '^(?!\\./|\\.\\./\\.\\./core/)|^(?:\\./|\\.\\./\\.\\./core/).*\\.\\./',
          message: 'Keep evaluation independent of site extraction, UI, storage and host APIs.'
        }]
      }],
      'no-restricted-syntax': ['error', {
        selector: 'ImportExpression, TSImportType, CallExpression[callee.name="require"]',
        message: 'Use static imports in the filtering layers.'
      }]
    }
  }))
];
