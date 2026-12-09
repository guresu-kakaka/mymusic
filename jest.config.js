/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/__tests__'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@assets/(.*)$': '<rootDir>/assets/$1',
    '^expo-sqlite$': '<rootDir>/__tests__/__mocks__/expoSqliteMock.ts',
    '\\.(webp|png|jpg|jpeg|gif)$': '<rootDir>/__tests__/__mocks__/assetMock.ts',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          strict: true,
          esModuleInterop: true,
          resolveJsonModule: true,
          jsx: 'react-jsx',
        },
      },
    ],
  },
  collectCoverageFrom: [
    'src/services/**/*.ts',
    'src/plugins/**/*.ts',
    'src/mascot/**/*.ts',
  ],
};
