import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import importX from 'eslint-plugin-import-x'
import simpleImportSort from 'eslint-plugin-simple-import-sort'
import tseslint from 'typescript-eslint'

const layerBoundaries = {
  zones: [
    {
      target: './src/domain',
      from: './src/application',
      message: 'domain must not import from application',
    },
    {
      target: './src/domain',
      from: './src/infrastructure',
      message: 'domain must not import from infrastructure',
    },
    {
      target: './src/domain',
      from: './src/api',
      message: 'domain must not import from api',
    },
    {
      target: './src/application',
      from: './src/infrastructure',
      message: 'application must not import from infrastructure',
    },
    {
      target: './src/application',
      from: './src/api',
      message: 'application must not import from api',
    },
    {
      target: './src/api',
      from: './src/infrastructure',
      message: 'api must not import from infrastructure adapters',
    },
    {
      target: './src/infrastructure',
      from: './src/api',
      message: 'infrastructure must not import from api',
    },
  ],
}

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    plugins: {
      'import-x': importX,
      'simple-import-sort': simpleImportSort,
    },
    settings: {
      'import-x/resolver': { typescript: true, node: true },
    },
    rules: {
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      'no-duplicate-imports': 'error',
      'import-x/no-restricted-paths': ['error', layerBoundaries],
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          args: 'all',
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        module: 'writable',
        require: 'readonly',
        process: 'readonly',
        __dirname: 'readonly',
      },
    },
  },
  prettier,
)
