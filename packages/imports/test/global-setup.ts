import type { TestProject } from 'vitest/node';
import { startTestDatabase, type TestDatabaseUrls } from '@viertelstunde/db/testing';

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
