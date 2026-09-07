// @ts-check
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import unicorn from 'eslint-plugin-unicorn'

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'node_modules/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  unicorn.configs.recommended,
  {
    rules: {
      // The source style relies on non-null assertions guarded by prior
      // membership checks (`key in object`), keep them allowed.
      '@typescript-eslint/no-non-null-assertion': 'off',
      // Allow `_`-prefixed placeholders in specs (unused unsubscribe handles).
      '@typescript-eslint/no-unused-vars': ['error', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      }],
      // Class modules are PascalCase (ImagePump.ts), as in the project of origin.
      'unicorn/filename-case': 'off',
      // The `widthKey in imageState` membership idiom is the core of the
      // state model; Object.hasOwn would not read clearer here.
      'unicorn/no-computed-property-existence-check': 'off',
      // `onlyLoaded` is a published API parameter — renaming is a breaking change.
      'unicorn/consistent-boolean-name': 'off',
      // The public `createImageSrc` field is deliberately declared between
      // the private fields (see ADR TRADEOFFS).
      'unicorn/consistent-class-member-order': 'off',
    },
  },
  {
    // Root-level CommonJS: jest config and Node maintenance scripts.
    files: ['scripts/**/*.js', 'jest.config.js'],
    languageOptions: {
      sourceType: 'commonjs',
    },
    rules: {
      'no-undef': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      'unicorn/prefer-module': 'off',
      'unicorn/prevent-abbreviations': 'off',
      // `prepare-dist.js` / `rootDir` / `cjsDir` are established names.
      'unicorn/name-replacements': 'off',
      // The sourceMappingURL patch is a template-vs-template replacement.
      'unicorn/no-unsafe-string-replacement': 'off',
    },
  },
  {
    files: ['**/*.spec.ts'],
    rules: {
      // Specs intentionally define throwaway closures capturing nothing.
      'unicorn/consistent-function-scoping': 'off',
      // Specs pass explicit `undefined` to pin call signatures.
      'unicorn/no-useless-undefined': 'off',
      // Specs build deeply nested fc/expect fixtures and interpret generated
      // command lists with early exits — both are clearer as-is.
      'unicorn/max-nested-calls': 'off',
      'unicorn/no-break-in-nested-loop': 'off',
      'unicorn/no-unreadable-for-of-expression': 'off',
    },
  },
)
