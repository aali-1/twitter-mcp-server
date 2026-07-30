import { XquikClient } from '../xquikClient';

describe('XquikClient', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('searchTweets maps MCP search params to Xquik search', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          tweets: [
            null,
            { text: 'Missing an ID' },
            {
              id: '123',
              text: 'Search result',
              createdAt: '2026-01-01T00:00:00.000Z',
              author: { id: 'author-1' },
              retweetCount: 2,
              replyCount: 3,
              likeCount: 7,
              quoteCount: 1,
            },
          ],
        }),
        { status: 200 }
      )
    );
    global.fetch = fetchMock;
    const client = new XquikClient({
      apiKey: 'xq_test',
      baseUrl: 'https://xquik.test',
    });

    const tweets = await client.searchTweets({
      query: 'AI agents',
      max_results: 5,
    });
    const requestUrl = new URL(String(fetchMock.mock.calls[0][0]));
    const requestInit = fetchMock.mock.calls[0][1] as RequestInit;

    expect(requestUrl.pathname).toBe('/api/v1/x/tweets/search');
    expect(requestUrl.searchParams.get('q')).toBe('AI agents');
    expect(requestUrl.searchParams.get('queryType')).toBe('Latest');
    expect(requestUrl.searchParams.get('limit')).toBe('5');
    expect(requestInit.headers).toEqual({ 'x-api-key': 'xq_test' });
    expect(requestInit.redirect).toBe('error');
    expect(requestInit.signal).toBeInstanceOf(AbortSignal);
    expect(tweets).toEqual([
      {
        id: '123',
        text: 'Search result',
        author_id: 'author-1',
        created_at: '2026-01-01T00:00:00.000Z',
        public_metrics: {
          retweet_count: 2,
          reply_count: 3,
          like_count: 7,
          quote_count: 1,
        },
      },
    ]);
  });

  test('getTimeline maps usernames and bearer credentials', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          tweets: [
            {
              id: '456',
              text: 'Timeline result',
              author: { id: 'author-2' },
              retweetCount: 2,
            },
          ],
        }),
        { status: 200 }
      )
    );
    global.fetch = fetchMock;
    const client = new XquikClient({
      apiKey: 'bearer-token',
      baseUrl: 'https://xquik.test/',
    });

    const tweets = await client.getTimeline({
      username: '@example',
      max_results: 3,
    });
    const requestUrl = new URL(String(fetchMock.mock.calls[0][0]));
    const requestInit = fetchMock.mock.calls[0][1] as RequestInit;

    expect(requestUrl.pathname).toBe('/api/v1/x/users/example/tweets');
    expect(requestUrl.searchParams.get('pageSize')).toBe('3');
    expect(requestUrl.searchParams.has('limit')).toBe(false);
    expect(requestInit.headers).toEqual({
      Authorization: 'Bearer bearer-token',
    });
    expect(tweets[0]).toMatchObject({
      id: '456',
      text: 'Timeline result',
      author_id: 'author-2',
      public_metrics: {
        retweet_count: 2,
        reply_count: 0,
        like_count: 0,
        quote_count: 0,
      },
    });
  });

  test('rejects invalid tool arguments before sending a request', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock;
    const client = new XquikClient({
      apiKey: 'xq_test',
      baseUrl: 'https://xquik.test',
    });

    await expect(client.searchTweets({ query: ' ' })).rejects.toThrow(
      'Invalid query. Provide a non-empty value.'
    );
    await expect(
      client.searchTweets({ query: 'test', max_results: 201 })
    ).rejects.toThrow('Invalid max_results. Use an integer from 1 to 200.');
    await expect(
      client.getTimeline({ username: '@', max_results: 1 })
    ).rejects.toThrow('Invalid username. Use 1-15 letters, numbers, or _.');
    await expect(
      client.getTimeline({ username: '..', max_results: 1 })
    ).rejects.toThrow('Invalid username. Use 1-15 letters, numbers, or _.');
    await expect(
      client.getTimeline({ username: 'example', max_results: 101 })
    ).rejects.toThrow('Invalid max_results. Use an integer from 1 to 100.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('rejects credentials over insecure remote base URLs', () => {
    expect(
      () =>
        new XquikClient({
          apiKey: 'xq_test',
          baseUrl: 'http://xquik.test',
        })
    ).toThrow('Insecure Xquik base URL. Use HTTPS outside local development.');
    expect(
      () =>
        new XquikClient({
          apiKey: 'xq_test',
          baseUrl: 'https://user:password@xquik.test',
        })
    ).toThrow('Invalid Xquik base URL. Remove embedded credentials.');
    expect(
      () =>
        new XquikClient({
          apiKey: 'xq_test',
          baseUrl: 'not a URL',
        })
    ).toThrow('Invalid Xquik base URL. Use an absolute HTTP or HTTPS URL.');
  });

  test('does not expose Xquik response bodies in errors', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      new Response('private upstream response', {
        status: 401,
      })
    );
    global.fetch = fetchMock;
    const client = new XquikClient({
      apiKey: 'xq_test',
      baseUrl: 'https://xquik.test',
    });

    await expect(client.searchTweets({ query: 'test' })).rejects.toThrow(
      /^Xquik authentication failed\. Check XQUIK_API_KEY\.$/
    );
  });

  test('reports invalid JSON without exposing the response', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue(new Response('not-json', { status: 200 }));
    global.fetch = fetchMock;
    const client = new XquikClient({
      apiKey: 'xq_test',
      baseUrl: 'https://xquik.test',
    });

    await expect(client.searchTweets({ query: 'test' })).rejects.toThrow(
      'Xquik returned invalid JSON. Retry later.'
    );
  });

  test('maps request timeouts to an actionable error', async () => {
    const timeout = new Error('upstream timeout details');
    timeout.name = 'TimeoutError';
    const fetchMock = jest.fn().mockRejectedValue(timeout);
    global.fetch = fetchMock;
    const client = new XquikClient({
      apiKey: 'xq_test',
      baseUrl: 'https://xquik.test',
    });

    await expect(client.searchTweets({ query: 'test' })).rejects.toThrow(
      'Xquik request timed out. Retry.'
    );
  });
});
