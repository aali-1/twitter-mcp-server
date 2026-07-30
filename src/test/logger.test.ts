describe('logger', () => {
  test('routes every supported level away from the MCP stdout stream', async () => {
    expect.assertions(1);

    const originalBackend = process.env.TWITTER_API_BACKEND;
    const originalApiKey = process.env.XQUIK_API_KEY;
    const originalLogLevel = process.env.LOG_LEVEL;
    process.env.TWITTER_API_BACKEND = 'xquik';
    process.env.XQUIK_API_KEY = 'xq_test';
    process.env.LOG_LEVEL = 'info';

    try {
      const { default: logger } = await import('../logger.js');
      const transport = logger.transports[0] as unknown as {
        stderrLevels: Record<string, boolean>;
      };

      expect(Object.keys(transport.stderrLevels).sort()).toEqual(
        ['debug', 'error', 'http', 'info', 'silly', 'verbose', 'warn'].sort()
      );

      logger.close();
    } finally {
      restoreEnvironment('TWITTER_API_BACKEND', originalBackend);
      restoreEnvironment('XQUIK_API_KEY', originalApiKey);
      restoreEnvironment('LOG_LEVEL', originalLogLevel);
    }
  });
});

function restoreEnvironment(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }

  process.env[name] = value;
}
