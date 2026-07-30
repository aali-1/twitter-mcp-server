import dotenv from 'dotenv';
import Joi from 'joi';
import {
  TwitterCredentials,
  ServerConfig,
  RateLimitConfig,
  TwitterApiBackend,
} from './types.js';
import { XquikClientConfig } from './xquikClient.js';

dotenv.config();

const envSchema = Joi.object({
  // Twitter API Credentials
  TWITTER_API_KEY: Joi.string().allow('').optional(),
  TWITTER_API_SECRET: Joi.string().allow('').optional(),
  TWITTER_ACCESS_TOKEN: Joi.string().allow('').optional(),
  TWITTER_ACCESS_TOKEN_SECRET: Joi.string().allow('').optional(),
  TWITTER_BEARER_TOKEN: Joi.string().allow('').optional(),

  // Optional Xquik Backend
  TWITTER_API_BACKEND: Joi.string()
    .valid('twitter', 'xquik')
    .default('twitter'),
  XQUIK_API_KEY: Joi.string().allow('').optional(),
  XQUIK_BASE_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .optional(),

  // Server Configuration
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('production'),
  LOG_LEVEL: Joi.string()
    .valid('error', 'warn', 'info', 'debug')
    .default('info'),

  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: Joi.number().default(900000), // 15 minutes
  RATE_LIMIT_MAX_REQUESTS: Joi.number().default(300),
}).unknown();

const { error, value } = envSchema.validate(process.env);

if (error) {
  throw new Error(`Environment validation error: ${error.message}`);
}

const twitterApiBackend = value.TWITTER_API_BACKEND as TwitterApiBackend;
const xquikApiKey = value.XQUIK_API_KEY || '';
const hasTwitterCredentials = Boolean(
  value.TWITTER_API_KEY &&
    value.TWITTER_API_SECRET &&
    value.TWITTER_ACCESS_TOKEN &&
    value.TWITTER_ACCESS_TOKEN_SECRET &&
    value.TWITTER_BEARER_TOKEN
);

if (twitterApiBackend === 'twitter' && !hasTwitterCredentials) {
  throw new Error(
    'Twitter API credentials are required unless TWITTER_API_BACKEND selects Xquik'
  );
}

if (twitterApiBackend === 'xquik' && !xquikApiKey) {
  throw new Error('XQUIK_API_KEY is required for the Xquik backend');
}

export const twitterCredentials: TwitterCredentials = {
  apiKey: value.TWITTER_API_KEY || '',
  apiSecret: value.TWITTER_API_SECRET || '',
  accessToken: value.TWITTER_ACCESS_TOKEN || '',
  accessTokenSecret: value.TWITTER_ACCESS_TOKEN_SECRET || '',
  bearerToken: value.TWITTER_BEARER_TOKEN || '',
};

export const xquikClientConfig: XquikClientConfig = {
  apiKey: xquikApiKey,
  baseUrl: value.XQUIK_BASE_URL || 'https://xquik.com',
};

export const useXquikReads = twitterApiBackend === 'xquik';

export const serverConfig: ServerConfig = {
  nodeEnv: value.NODE_ENV,
  logLevel: value.LOG_LEVEL,
};

export const rateLimitConfig: RateLimitConfig = {
  windowMs: value.RATE_LIMIT_WINDOW_MS,
  maxRequests: value.RATE_LIMIT_MAX_REQUESTS,
};

export const isDevelopment = serverConfig.nodeEnv === 'development';
export const isProduction = serverConfig.nodeEnv === 'production';
