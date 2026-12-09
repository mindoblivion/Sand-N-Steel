/**
 * crashReporting.test.ts — the Crashlytics gate stays shut unless the release
 * build flag is set AND the runtime is native Android. Web, dev and
 * flag-less builds must never import or call the plugin.
 *
 * Run with: bun test src/services/crashReporting.test.ts
 */
// @ts-ignore — bun:test is available at runtime via bun test
import { describe, expect, test } from 'bun:test';
import { crashReportingEnabled, describeError } from './crashReporting';

describe('crashReportingEnabled', () => {
  test('on only for flag=1 + native + android', () => {
    expect(crashReportingEnabled({ flag: '1', isNative: true, platform: 'android' })).toBe(true);
  });
  test('off without the build flag (default build)', () => {
    expect(crashReportingEnabled({ flag: undefined, isNative: true, platform: 'android' })).toBe(false);
    expect(crashReportingEnabled({ flag: '0', isNative: true, platform: 'android' })).toBe(false);
    expect(crashReportingEnabled({ flag: 'true', isNative: true, platform: 'android' })).toBe(false);
  });
  test('off on web even with the flag', () => {
    expect(crashReportingEnabled({ flag: '1', isNative: false, platform: 'web' })).toBe(false);
  });
  test('off on iOS until an iOS build is configured', () => {
    expect(crashReportingEnabled({ flag: '1', isNative: true, platform: 'ios' })).toBe(false);
  });
});

describe('describeError', () => {
  test('message first, capped at 1000 chars', () => {
    const err = new Error('boom');
    expect(describeError(err, undefined).startsWith('boom')).toBe(true);
    expect(describeError(new Error('x'.repeat(5000)), undefined).length).toBe(1000);
  });
  test('non-Error values fall back safely', () => {
    expect(describeError('nope', undefined)).toBe('nope');
    expect(describeError(undefined, 'window error')).toBe('window error');
    expect(describeError(null, undefined)).toBe('unknown error');
  });
});
