export type SafeMetaApiFailure = {
  httpStatus: number;
  code?: number;
  errorSubcode?: number;
  errorType?: string;
  isTransient?: boolean;
  fbtraceId?: string;
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedString(value: unknown, maxLength = 120): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const normalized = value.trim();
  return normalized ? normalized.slice(0, maxLength) : undefined;
}

export function safeMetaApiFailure(
  httpStatus: number,
  payload: unknown,
): SafeMetaApiFailure {
  const root = isRecord(payload) ? payload : undefined;
  const providerError =
    root && isRecord(root.error) ? root.error : undefined;

  return {
    httpStatus,
    ...(typeof providerError?.code === "number"
      ? { code: providerError.code }
      : {}),
    ...(typeof providerError?.error_subcode === "number"
      ? { errorSubcode: providerError.error_subcode }
      : {}),
    ...(boundedString(providerError?.type)
      ? { errorType: boundedString(providerError?.type) }
      : {}),
    ...(typeof providerError?.is_transient === "boolean"
      ? { isTransient: providerError.is_transient }
      : {}),
    ...(boundedString(providerError?.fbtrace_id)
      ? { fbtraceId: boundedString(providerError?.fbtrace_id) }
      : {}),
  };
}

export async function getMetaApiFailure(
  response: Response,
): Promise<SafeMetaApiFailure | null> {
  const payload: unknown = await response.clone().json().catch(() => null);
  const hasProviderError =
    isRecord(payload) && Object.prototype.hasOwnProperty.call(payload, "error");

  if (response.ok && !hasProviderError) {
    return null;
  }

  return safeMetaApiFailure(response.status, payload);
}
