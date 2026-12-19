import net from 'node:net';

export interface UrlValidationResult {
  allowed: boolean;
  reason?: string;
  normalizedUrl?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
  '0.0.0.0',
]);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (lower.startsWith('fe80:')) return true;
  if (lower.startsWith('::ffff:')) {
    const embedded = lower.slice(7);
    if (net.isIPv4(embedded)) return isPrivateIpv4(embedded);
  }
  return false;
}

/** True for loopback, private, link-local, CGNAT, unique-local and cloud-metadata addresses (IPv4 or IPv6). */
export function isPrivateAddress(ip: string): boolean {
  const bare = ip.replace(/^\[|\]$/g, '');
  const kind = net.isIP(bare);
  if (kind === 4) return isPrivateIpv4(bare);
  if (kind === 6) return isPrivateIpv6(bare);
  return true;
}

export function validateNavigationTarget(rawUrl: string, allowLocalSandbox = true): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'URL cannot be empty.' };
  }

  if (allowLocalSandbox && trimmed.startsWith('sandbox://')) {
    return { allowed: true, normalizedUrl: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { allowed: false, reason: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { allowed: false, reason: `Protocol "${parsed.protocol}" is blocked. Only http(s) or sandbox:// allowed.` };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return { allowed: false, reason: `Hostname "${hostname}" is blocked by SSRF policy.` };
  }

  const ipType = net.isIP(hostname.replace(/^\[|\]$/g, ''));
  if (ipType === 4 && isPrivateIpv4(hostname)) {
    return { allowed: false, reason: `Private IPv4 address "${hostname}" is blocked by SSRF policy.` };
  }
  if (ipType === 6 && isPrivateIpv6(hostname)) {
    return { allowed: false, reason: `Private IPv6 address "${hostname}" is blocked by SSRF policy.` };
  }

  return { allowed: true, normalizedUrl: parsed.toString() };
}
