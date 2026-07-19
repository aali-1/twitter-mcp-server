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
            {
              id: '123',
              text: 'Search result',
              createdAt: '2026-01-01T00:00:00.000Z',
              like_count: 7,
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
    expect(tweets).toEqual([
      {
        id: '123',
        text: 'Search result',
        author_id: undefined,
        created_at: '2026-01-01T00:00:00.000Z',
        public_metrics: {
          retweet_count: 0,
          reply_count: 0,
          like_count: 7,
          quote_count: 0,
        },
      },
    ]);
  });

  test('getTimeline maps usernames and bearer credentials', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              tweetId: '456',
              content: 'Timeline result',
              user: { id: 'author-1' },
              public_metrics: { retweet_count: 2 },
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
    expect(requestUrl.searchParams.get('limit')).toBe('3');
    expect(requestInit.headers).toEqual({
      Authorization: 'Bearer bearer-token',
    });
    expect(tweets[0]).toMatchObject({
      id: '456',
      text: 'Timeline result',
      author_id: 'author-1',
      public_metrics: {
        retweet_count: 2,
        reply_count: 0,
        like_count: 0,
        quote_count: 0,
      },
    });
  });
});
