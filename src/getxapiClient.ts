type GetXAPIRecord = Record<string, unknown>;

const DEFAULT_GETXAPI_BASE_URL = "https://api.getxapi.com";

export const configuredGetXAPIApiKey = (
  env: NodeJS.ProcessEnv = process.env
): string | undefined => env.GETXAPI_API_KEY || env.GETXAPI_KEY;

export const configuredGetXAPIBaseUrl = (
  env: NodeJS.ProcessEnv = process.env
): string => {
  const baseUrl = env.GETXAPI_BASE_URL || DEFAULT_GETXAPI_BASE_URL;
  return baseUrl.replace(/\/+$/, "");
};

export const hasGetXAPIBackend = (): boolean =>
  Boolean(configuredGetXAPIApiKey());

export const buildGetXAPIUrl = (
  path: string,
  query: Record<string, string | number | boolean | undefined>,
  env: NodeJS.ProcessEnv = process.env
): string => {
  const url = new URL(path, `${configuredGetXAPIBaseUrl(env)}/`);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
};

const requestGetXAPIJson = async (
  path: string,
  query: Record<string, string | number | boolean | undefined>
): Promise<unknown> => {
  const apiKey = configuredGetXAPIApiKey();
  if (!apiKey) {
    throw new Error("Set GETXAPI_API_KEY to use GetXAPI reads");
  }

  const response = await fetch(buildGetXAPIUrl(path, query), {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${apiKey}`,
      "User-Agent": "mcp_twitter-getxapi/1.0",
    },
  });

  if (!response.ok) {
    throw new Error(`GetXAPI read backend returned HTTP ${response.status}`);
  }

  return response.json();
};

export const extractGetXAPITweets = (payload: unknown): GetXAPIRecord[] => {
  if (Array.isArray(payload)) {
    return payload.filter(
      (item): item is GetXAPIRecord => typeof item === "object" && item !== null
    );
  }
  if (!payload || typeof payload !== "object") {
    return [];
  }

  const record = payload as GetXAPIRecord;
  for (const key of ["tweets", "results", "items"]) {
    const value = record[key];
    if (Array.isArray(value)) {
      return value.filter(
        (item): item is GetXAPIRecord => typeof item === "object" && item !== null
      );
    }
  }

  const data = record.data;
  if (Array.isArray(data)) {
    return data.filter(
      (item): item is GetXAPIRecord => typeof item === "object" && item !== null
    );
  }
  if (data && typeof data === "object") {
    return extractGetXAPITweets(data);
  }

  return [];
};

export const searchGetXAPITweets = async (
  query: string,
  limit = 25
): Promise<GetXAPIRecord[]> => {
  const payload = await requestGetXAPIJson("/twitter/tweet/advanced_search", {
    q: query,
    limit,
  });
  return extractGetXAPITweets(payload);
};

export const getGetXAPIBackendStatus = async () => {
  return {
    status: "ok",
    configured: hasGetXAPIBackend(),
    base_url: configuredGetXAPIBaseUrl(),
    endpoint: "/twitter/tweet/advanced_search",
    auth: "Bearer",
  };
};
