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
    'no-restricted-syntax': [
      'error',
      {
        selector: 'JSXAttribute[name.name="role"][value.value=/^(dialog|alertdialog|listbox|menu|slider)$/]',
        message: 'Do not hand-roll interactive ARIA dialog/menu/listbox/slider roles. Use AppDialog (src/components/ui/AppDialog.tsx), ConfirmDialog (src/components/ConfirmDialog.tsx), or the matching @ui-sdk/react/<component> entry.',
      },
      {
        selector: 'JSXOpeningElement[name.name="input"]:has(JSXAttribute[name.name="type"][value.value="date"])',
        message: 'Use DatePickerField from src/components/ui/DatePickerField.tsx instead of raw <input type="date">.',
      },
    ],
    'no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: '@ui-sdk/react',
            message: 'Import components from their entry path (e.g. "@ui-sdk/react/dialog"), not the "@ui-sdk/react" root.',
          },
        ],
        patterns: [
          {
            group: ['@ui-sdk/core/internal/*'],
            message: 'Never import "@ui-sdk/core/internal/*". Use public "@ui-sdk/react/<component>" or "@ui-sdk/core/<primitive>" entries.',
          },
        ],
      },
    ],
    'no-continue': 'off',
    'no-plusplus': 'off',
    'import/prefer-default-export': 'off',
    // Allow helper functions/components declared below the main exported component
    '@typescript-eslint/no-use-before-define': ['error', { functions: false, classes: true, variables: false }],
    // Allow autoFocus on intentional inline editors & modal first-inputs
    'jsx-a11y/no-autofocus': 'off',
    // Accept either htmlFor or nested control inside <label>, including custom MoneyInput and DatePickerField
    'jsx-a11y/label-has-associated-control': [
      'error',
      { assert: 'either', controlComponents: ['MoneyInput', 'DatePickerField'] },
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
