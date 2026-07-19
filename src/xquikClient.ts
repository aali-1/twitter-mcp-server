import { Tweet, SearchParams, TimelineParams } from './types.js';

export interface XquikClientConfig {
  apiKey: string;
  baseUrl: string;
}

type JsonRecord = Record<string, unknown>;

export class XquikClient {
  private apiKey: string;
  private baseUrl: string;

  constructor(config: XquikClientConfig) {
    this.apiKey = config.apiKey;
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
  }

  async searchTweets(params: SearchParams): Promise<Tweet[]> {
    const payload = await this.requestJson('/api/v1/x/tweets/search', {
      q: params.query,
      queryType: 'Latest',
      limit: params.max_results ?? 10,
    });

    return this.extractTweets(payload);
  }

  async getTimeline(params: TimelineParams): Promise<Tweet[]> {
    const username = params.username.replace(/^@/, '');
    const payload = await this.requestJson(
      `/api/v1/x/users/${encodeURIComponent(username)}/tweets`,
      {
        limit: params.max_results ?? 10,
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

    const response = await fetch(url, {
      method: 'GET',
      headers: this.headers(),
    });

    const body = await response.text();

    if (!response.ok) {
      throw new Error(`Xquik request failed: ${response.status} ${body}`);
    }

    return body ? JSON.parse(body) : {};
  }

  private headers(): Record<string, string> {
    if (this.apiKey.startsWith('xq_')) {
      return { 'x-api-key': this.apiKey };
    }

    return { Authorization: `Bearer ${this.apiKey}` };
  }

  private extractTweets(payload: unknown): Tweet[] {
    if (Array.isArray(payload)) {
      return payload.map(tweet => this.normalizeTweet(tweet));
    }

    const record = this.asRecord(payload);
    if (!record) {
      return [];
    }

    for (const key of ['tweets', 'items', 'results', 'data']) {
      const value = record[key];
      if (Array.isArray(value)) {
        return value.map(tweet => this.normalizeTweet(tweet));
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

  private normalizeTweet(tweet: unknown): Tweet {
    const record = this.asRecord(tweet);
    if (!record) {
      return { id: '', text: '' };
    }

    const metrics = this.asRecord(record.public_metrics) ?? {};
    const author =
      this.asRecord(record.user) ?? this.asRecord(record.author) ?? {};

    return {
      id:
        this.firstString(record, ['id', 'id_str', 'tweetId', 'tweet_id']) ?? '',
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
