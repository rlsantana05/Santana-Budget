module.exports = {
  root: true,
  env: {
    browser: true,
    es2022: true,
  },
  extends: [
    'airbnb',
    'airbnb-typescript',
    'airbnb/hooks',
  ],
  parserOptions: {
    project: './tsconfig.app.json',
    tsconfigRootDir: __dirname,
  },
  rules: {
    // React 19 uses the automatic JSX runtime
    'react/react-in-jsx-scope': 'off',
    // Allow Vite / React function components using arrow functions or declarations
    'react/function-component-definition': [
      'error',
      {
        namedComponents: ['arrow-function', 'function-declaration'],
        unnamedComponents: 'arrow-function',
      },
    ],
    // TypeScript handles optional props without defaultProps
    'react/require-default-props': 'off',
    // Relax legacy 2016 Airbnb stylistic rules that clash with modern TS / Tailwind
    'max-len': 'off',
    'no-restricted-syntax': 'off',
    'no-continue': 'off',
    'no-plusplus': 'off',
    'import/prefer-default-export': 'off',
    // Allow helper functions/components declared below the main exported component
    '@typescript-eslint/no-use-before-define': ['error', { functions: false, classes: true, variables: false }],
    // Allow autoFocus on intentional inline editors & modal first-inputs
    'jsx-a11y/no-autofocus': 'off',
    // Accept either htmlFor or nested control inside <label>, including custom MoneyInput
    'jsx-a11y/label-has-associated-control': [
      'error',
      { assert: 'either', controlComponents: ['MoneyInput'] },
    ],
  },
  ignorePatterns: ['dist/', 'node_modules/', 'server/', 'tests/', 'vite.config.ts'],
  overrides: [
    {
      files: ['src/engine/**/*.ts', 'src/utils/**/*.ts', 'src/types/**/*.ts'],
      rules: {
        'import/extensions': [
          'error',
          'ignorePackages',
          {
            ts: 'always',
            tsx: 'never',
            js: 'always',
            mjs: 'always',
          },
        ],
      },
    },
  ],
};
