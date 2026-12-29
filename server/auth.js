// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = 'unplug_session';
const TTL = 90 * 24 * 3600; // seconds
const WINDOW = 10 * 60 * 1000;
const MAX_FAILURES = 10;

const sha = (v) => createHash('sha256').update(v).digest();

export function createAuth({ password, secret, now = Date.now }) {
  // The password is part of the key, so changing it signs every device out.
  const key = createHmac('sha256', secret).update(password).digest();
  const sign = (payload) => createHmac('sha256', key).update(payload).digest('base64url');
  const failures = new Map(); // address -> { count, since }

  const cookie = (value, maxAge, secure) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

  return {
    isBlocked(address) {
      const f = failures.get(address);
      if (f && now() - f.since > WINDOW) failures.delete(address);
      return (failures.get(address)?.count ?? 0) >= MAX_FAILURES;
    },
    check(address, attempt) {
      if (typeof attempt === 'string' && timingSafeEqual(sha(attempt), sha(password))) {
        failures.delete(address);
        return true;
      }
      const f = failures.get(address) ?? { count: 0, since: now() };
      f.count++;
      if (failures.size > 1000) failures.clear();
      failures.set(address, f);
      return false;
    },
    /** @param {string} [device] id of the phone that signs in; browsers have none */
    login(secure, device) {
      const payload = [Math.floor(now() / 1000) + TTL, device].filter(Boolean).join('.');
      return cookie(`${payload}.${sign(payload)}`, TTL, secure);
    },
    logout: (secure) => cookie('', 0, secure),
    /** The session in a Cookie header, or null. */
    session(header = '') {
      const value = header.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
      if (!value) return null;
      const cut = value.lastIndexOf('.');
      const payload = value.slice(0, cut);
      const signature = value.slice(cut + 1);
      const [expires, device = null] = payload.split('.');
      const expected = Buffer.from(sign(payload));
      const given = Buffer.from(signature);
      return given.length === expected.length && timingSafeEqual(given, expected) && Number(expires) * 1000 > now() ? { device } : null;
    },
  };
}
