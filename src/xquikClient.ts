import { Tweet, SearchParams, TimelineParams } from './types.js';

export interface XquikClientConfig {
  apiKey: string;
  baseUrl: string;
  requestTimeoutMs?: number;
}

type JsonRecord = Record<string, unknown>;

const DEFAULT_REQUEST_TIMEOUT_MS = 30000;
const SEARCH_LIMIT_MAXIMUM = 200;
const TIMELINE_LIMIT_MAXIMUM = 100;

export class XquikClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly requestTimeoutMs: number;

  constructor(config: XquikClientConfig) {
    const apiKey = config.apiKey.trim();
    if (!apiKey) {
      throw new Error('Xquik API key is required. Set XQUIK_API_KEY.');
    }

    let baseUrl: URL;
    try {
      baseUrl = new URL(config.baseUrl);
    } catch {
      throw new Error(
        'Invalid Xquik base URL. Use an absolute HTTP or HTTPS URL.'
      );
    }
    if (!['http:', 'https:'].includes(baseUrl.protocol)) {
      throw new Error('Invalid Xquik base URL. Use HTTP or HTTPS.');
    }
    if (baseUrl.username || baseUrl.password) {
      throw new Error('Invalid Xquik base URL. Remove embedded credentials.');
    }
    if (
      baseUrl.protocol === 'http:' &&
      !['localhost', '127.0.0.1', '[::1]'].includes(baseUrl.hostname)
    ) {
      throw new Error(
        'Insecure Xquik base URL. Use HTTPS outside local development.'
      );
    }

    const requestTimeoutMs =
      config.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs < 1) {
      throw new Error('Invalid Xquik timeout. Use a positive integer.');
    }

    this.apiKey = apiKey;
    this.baseUrl = baseUrl.toString().replace(/\/$/, '');
    this.requestTimeoutMs = requestTimeoutMs;
  }

  async searchTweets(params: SearchParams): Promise<Tweet[]> {
    const query = this.requiredText(params.query, 'query');
    const payload = await this.requestJson('/api/v1/x/tweets/search', {
      q: query,
      queryType: 'Latest',
      limit: this.resultLimit(params.max_results, SEARCH_LIMIT_MAXIMUM),
    });

    return this.extractTweets(payload);
  }

  async getTimeline(params: TimelineParams): Promise<Tweet[]> {
    const username = this.username(params.username);
    const payload = await this.requestJson(
      `/api/v1/x/users/${encodeURIComponent(username)}/tweets`,
      {
        pageSize: this.resultLimit(params.max_results, TIMELINE_LIMIT_MAXIMUM),
      }
    );

    return this.extractTweets(payload);
  }

  private async requestJson(
    path: string,
    params: JsonRecord
  ): Promise<unknown> {
    const url = new URL(path, this.baseUrl);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, String(value));
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: this.headers(),
        redirect: 'error',
        signal: AbortSignal.timeout(this.requestTimeoutMs),
      });
    } catch (error: unknown) {
      throw this.transportError(error);
    }

    if (!response.ok) {
      try {
        await response.body?.cancel();
      } catch {
        // Preserve the stable HTTP error when stream cleanup also fails.
      }
      throw new Error(this.httpError(response.status));
    }

    let body: string;
    try {
      body = await response.text();
    } catch (error: unknown) {
      throw this.transportError(error);
    }
    if (!body) {
      return {};
    }

    try {
      return JSON.parse(body);
    } catch {
      throw new Error('Xquik returned invalid JSON. Retry later.');
    }
  }

  private headers(): Record<string, string> {
    if (this.apiKey.startsWith('xq_')) {
      return { 'x-api-key': this.apiKey };
    }

    return { Authorization: `Bearer ${this.apiKey}` };
  }

  private extractTweets(payload: unknown): Tweet[] {
    if (Array.isArray(payload)) {
      return this.normalizeTweets(payload);
    }

    const record = this.asRecord(payload);
    if (!record) {
      return [];
    }

    for (const key of ['tweets', 'items', 'results', 'data']) {
      const value = record[key];
      if (Array.isArray(value)) {
        return this.normalizeTweets(value);
      }
      const nested = this.asRecord(value);
      if (nested) {
        const tweets = this.extractTweets(nested);
        if (tweets.length > 0) {
          return tweets;
        }
      }
    }

    return [];
  }

  private normalizeTweets(tweets: unknown[]): Tweet[] {
    return tweets
      .map(tweet => this.normalizeTweet(tweet))
      .filter((tweet): tweet is Tweet => tweet !== undefined);
  }

  private normalizeTweet(tweet: unknown): Tweet | undefined {
    const record = this.asRecord(tweet);
    if (!record) {
      return undefined;
    }

    const metrics = this.asRecord(record.public_metrics) ?? {};
    const author =
      this.asRecord(record.user) ?? this.asRecord(record.author) ?? {};
    const id = this.firstString(record, [
      'id',
      'id_str',
      'tweetId',
      'tweet_id',
    ]);
    if (!id) {
      return undefined;
    }

    return {
      id,
      text: this.firstString(record, ['text', 'full_text', 'content']) ?? '',
      author_id:
        this.firstString(record, ['author_id']) ??
        this.firstString(author, ['id', 'userId', 'user_id']),
      created_at: this.firstString(record, ['created_at', 'createdAt']),
      public_metrics: {
        retweet_count: this.firstNumber(record, metrics, [
          'retweet_count',
          'retweetCount',
        ]),
        reply_count: this.firstNumber(record, metrics, [
          'reply_count',
          'replyCount',
        ]),
        like_count: this.firstNumber(record, metrics, [
          'like_count',
          'favorite_count',
          'likeCount',
        ]),
        quote_count: this.firstNumber(record, metrics, [
          'quote_count',
          'quoteCount',
        ]),
      },
    };
  }

  private asRecord(value: unknown): JsonRecord | undefined {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as JsonRecord;
    }

    return undefined;
  }

  private firstString(record: JsonRecord, keys: string[]): string | undefined {
    for (const key of keys) {
      const value = record[key];
      if (typeof value === 'string') {
        return value;
      }
      if (typeof value === 'number') {
        return String(value);
      }
    }

    return undefined;
  }

  private requiredText(value: string, name: string): string {
    const normalized = value.trim();
    if (!normalized) {
      throw new Error(`Invalid ${name}. Provide a non-empty value.`);
    }

    return normalized;
  }

  private username(value: string): string {
    const username = value.trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9_]{1,15}$/.test(username)) {
      throw new Error('Invalid username. Use 1-15 letters, numbers, or _.');
    }

    return username;
  }

  private resultLimit(value: number | undefined, maximum: number): number {
    const limit = value ?? 10;
    if (!Number.isInteger(limit) || limit < 1 || limit > maximum) {
      throw new Error(
        `Invalid max_results. Use an integer from 1 to ${maximum}.`
      );
    }

    return limit;
  }

  private httpError(status: number): string {
    switch (status) {
      case 400:
        return 'Xquik rejected the request. Check the tool arguments.';
      case 401:
        return 'Xquik authentication failed. Check XQUIK_API_KEY.';
      case 402:
        return 'Xquik credits are insufficient. Add credits and retry.';
      case 404:
        return 'Xquik resource not found. Check the username or query.';
      case 424:
        return 'Xquik source data is unavailable. Retry later.';
      case 429:
        return 'Xquik rate limit exceeded. Retry later.';
      default:
        return `Xquik request failed with status ${status}. Retry later.`;
    }
  }

  private transportError(error: unknown): Error {
    if (
      error instanceof Error &&
      ['AbortError', 'TimeoutError'].includes(error.name)
    ) {
      return new Error('Xquik request timed out. Retry.');
    }

    return new Error('Xquik request failed. Check the network and retry.');
  }

  private firstNumber(
    primary: JsonRecord,
    fallback: JsonRecord,
    keys: string[]
  ): number {
    for (const record of [primary, fallback]) {
      for (const key of keys) {
        const value = record[key];
        if (typeof value === 'number') {
          return value;
        }
      }
    }

    return 0;
  }
}
