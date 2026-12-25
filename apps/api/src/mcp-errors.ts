import { HttpException } from '@nestjs/common';
import { HostingError } from './deployments/http';

type NextAction = {
  type: 'correct_input' | 'reauthorize' | 'check_access' | 'refresh' | 'wait' | 'check_status' | 'check_hosting' | 'contact_support';
  message: string;
  url?: string;
};
export type McpErrorPayload = {
  code: string;
  status: number;
  statusCode: number;
  message: string | string[];
  error?: string;
  retryable: boolean;
  nextAction: NextAction;
  connectionUrl?: string;
  retryAfterSeconds?: number;
};
type Policy = {
  code: string;
  status: number;
  retryable: boolean;
  label: string;
  action: NextAction['type'];
  advice: string;
};

const checkStatus = 'Check whether the original operation completed before retrying. Reuse the same request key for idempotent operations.';
const policies: Record<number, Policy> = {
  400: { code: 'invalid_input', status: 400, retryable: false, label: 'Bad Request', action: 'correct_input', advice: 'Check the tool input and correct the request.' },
  401: { code: 'authentication_required', status: 401, retryable: false, label: 'Unauthorized', action: 'reauthorize', advice: 'Reconnect the assistant in V-House and try again after authorization.' },
  403: { code: 'permission_denied', status: 403, retryable: false, label: 'Forbidden', action: 'check_access', advice: 'Check ownership and granted permissions. Do not retry without resolving access.' },
  404: { code: 'not_found', status: 404, retryable: false, label: 'Not Found', action: 'refresh', advice: 'Refresh your accessible resources and verify the identifier.' },
  409: { code: 'conflict', status: 409, retryable: false, label: 'Conflict', action: 'refresh', advice: 'Read the latest state and resolve the conflict before submitting again.' },
  413: { code: 'payload_too_large', status: 413, retryable: false, label: 'Payload Too Large', action: 'correct_input', advice: 'Reduce the request size before submitting again.' },
  422: { code: 'invalid_input', status: 422, retryable: false, label: 'Unprocessable Entity', action: 'correct_input', advice: 'Check the tool input and correct the request.' },
  429: { code: 'rate_limited', status: 429, retryable: true, label: 'Too Many Requests', action: 'wait', advice: 'Wait before retrying. ' + checkStatus },
  500: { code: 'internal_error', status: 500, retryable: false, label: 'Internal Server Error', action: 'check_status', advice: checkStatus },
  502: { code: 'upstream_error', status: 502, retryable: false, label: 'Bad Gateway', action: 'check_status', advice: checkStatus },
  503: { code: 'service_unavailable', status: 503, retryable: true, label: 'Service Unavailable', action: 'check_status', advice: checkStatus },
  504: { code: 'upstream_timeout', status: 504, retryable: false, label: 'Gateway Timeout', action: 'check_status', advice: checkStatus },
};

const hostingStatuses: Record<string, number> = {
  reconnect_required: 401,
  provider_permission_required: 403,
  provider_resource_missing: 404,
  deployment_missing: 404,
  invalid_provider_url: 400,
  railway_environment_required: 400,
  worker_name_in_use: 409,
  different_account_connected: 409,
  deployment_in_progress: 409,
  connection_busy: 409,
  lease_lost: 409,
  hosting_account_changed: 409,
  provider_rate_limited: 429,
  provider_unreachable: 503,
  provider_invalid_response: 502,
  provider_response_too_large: 502,
  provider_request_failed: 502,
  railway_operation_failed: 502,
  cloudflare_operation_failed: 502,
  worker_verification_failed: 422,
};

/** Links never use request input, provider responses, or user-supplied paths. */
function ownUrl(appOrigin: string, path: '/deployments' | '/mcp'): string | undefined {
  try {
    const origin = new URL(appOrigin);
    if ((origin.protocol !== 'https:' && origin.protocol !== 'http:') || origin.username || origin.password) return;
    return new URL(path, origin.origin).href;
  } catch { return; }
}

/**
 * 4xx domain messages are intentionally public validation/access feedback. Copy
 * only that field (never response metadata), cap its size, and suppress common
 * accidental credential/stack representations. Unknown and all 5xx errors are
 * opaque. Never pass provider or database error text to HttpException messages.
 */
function publicMessage(value: unknown, fallback: string): string | string[] {
  function clean(item: unknown): string {
    if (typeof item !== 'string' || !item.trim() || item.length > 1000) return fallback;
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:Bearer|Basic)\s+\S+|\b(?:password|access_token|refresh_token|api[_-]?key|client[_-]?secret)\s*[:=]\s*\S+|\b(?:vhak_|gh[pousr]_|github_pat_)[\w-]+|:\/\/[^\s/@]+:[^\s/@]+@|\n\s*at\s+\S+/i.test(item)) return fallback;
    return item;
  }
  if (Array.isArray(value)) return value.slice(0, 10).map(clean);
  return clean(value);
}

export function mcpErrorPayload(error: unknown, appOrigin: string): McpErrorPayload {
  if (error instanceof HostingError) {
    const code = Object.hasOwn(hostingStatuses, error.code) ? error.code : 'provider_request_failed';
    const status = hostingStatuses[code];
    const policy = policies[status];
    const connectionUrl = ownUrl(appOrigin, '/deployments');
    const reconnect = code === 'reconnect_required';
    const message = reconnect ? 'Connect or reconnect the required account in V-House, then continue the same request.' : 'Check the hosting connection in V-House.';
    const nextAction: NextAction = {
      type: reconnect ? 'reauthorize' : status === 429 ? 'wait' : status >= 500 ? 'check_status' : 'check_hosting',
      message: reconnect ? message : status === 429 ? policy.advice : status >= 500 ? checkStatus : message,
      ...(connectionUrl ? { url: connectionUrl } : {}),
    };
    return {
      code, status, statusCode: status, message, retryable: policy.retryable, nextAction,
      ...(connectionUrl ? { connectionUrl } : {}),
      ...(status === 429 && Number.isFinite(error.retryAfter) && error.retryAfter > 0 ? { retryAfterSeconds: Math.min(3600, Math.ceil(error.retryAfter)) } : {}),
    };
  }
  const rawStatus = error instanceof HttpException ? error.getStatus() : 500;
  const status = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
  const policy = policies[status] ?? (status < 500
    ? { code: 'request_rejected', status, retryable: false, label: 'Request Rejected', action: 'correct_input', advice: 'Review the request before retrying.' } satisfies Policy
    : policies[500]);
  const response = error instanceof HttpException && status < 500 ? error.getResponse() : undefined;
  const message = publicMessage(typeof response === 'string' ? response : response && 'message' in response ? response.message : undefined, policy.label);
  const url = status === 401 || status === 403 ? ownUrl(appOrigin, '/mcp') : undefined;
  return {
    code: policy.code, status, statusCode: status, message, error: policy.label, retryable: policy.retryable,
    nextAction: { type: policy.action, message: policy.advice, ...(url ? { url } : {}) },
  };
}

/** Same JSON text content as older clients consume, plus modern structured data. */
export function mcpErrorResult(error: unknown, appOrigin: string) {
  const payload = mcpErrorPayload(error, appOrigin);
  return { isError: true as const, content: [{ type: 'text' as const, text: JSON.stringify(payload) }], structuredContent: payload };
}
