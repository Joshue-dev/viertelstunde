import type { TestProject } from 'vitest/node';
import { startTestDatabase, type TestDatabaseUrls } from '../src/testing.js';

declare module 'vitest' {
  interface ProvidedContext {
    urls: TestDatabaseUrls;
  }
}

export default async function setup(project: TestProject) {
  const { urls, stop } = await startTestDatabase();
  project.provide('urls', urls);
  return stop;
}
