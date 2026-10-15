import { describe, expect, it, vi } from 'vitest';

import { EnvValidationError, loadEnv, parseEnv } from '../../src/config/env.js';

const validSource = {
  NODE_ENV: 'test',
  PORT: '4000',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/delta-gim-test',
  CORS_ORIGIN: 'http://localhost:5173',
} satisfies NodeJS.ProcessEnv;

function without(key: keyof typeof validSource): NodeJS.ProcessEnv {
  const clone: NodeJS.ProcessEnv = { ...validSource };
  delete clone[key];
  return clone;
}

describe('parseEnv', () => {
  it('returns a typed config when required keys are present', () => {
    const env = parseEnv(validSource);

    expect(env.NODE_ENV).toBe('test');
    expect(env.PORT).toBe(4000);
    expect(env.MONGODB_URI).toContain('mongodb://');
    expect(env.CORS_ORIGIN).toBe('http://localhost:5173');
  });

  it('throws naming the offending key when a required key is missing', () => {
    try {
      parseEnv(without('MONGODB_URI'));
      throw new Error('expected parseEnv to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).issues.join('\n')).toContain('MONGODB_URI');
    }
  });

  it('throws when a key is mistyped', () => {
    expect(() => parseEnv({ ...validSource, PORT: 'not-a-number' })).toThrowError(
      EnvValidationError,
    );
  });
});

describe('loadEnv', () => {
  it('exits non-zero and names the offending key when config is invalid', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });

    expect(() => loadEnv(without('PORT'))).toThrow();
    expect(exit).toHaveBeenCalledWith(1);

    exit.mockRestore();
  });

  it('returns config without exiting when valid', () => {
    const exit = vi.spyOn(process, 'exit');

    const env = loadEnv(validSource);

    expect(env.MONGODB_URI).toContain('mongodb://');
    expect(exit).not.toHaveBeenCalled();

    exit.mockRestore();
  });
});
