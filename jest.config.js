/**
@type {import('jest').Config}
*/
module.exports = {
  // Specs declare jsdom via a per-file docblock (`@jest-environment jsdom`),
  // because only createImagePromise touches browser APIs (Image, decode).
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  // Sources use Node-ESM-style `.js` specifiers for `.ts` files; map them
  // back so jest's resolver finds the TypeScript files.
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.test.json' }],
  },
  collectCoverage: true,
  coverageProvider: 'v8',
  coverageReporters: ['text-summary', 'text', 'lcov', 'html'],
  coverageThreshold: {
    global: {
      statements: 80,
      branches: 85,
      functions: 80,
      lines: 80,
    },
  },
}
