import assert from "node:assert/strict";
import test from "node:test";
import { getClientIpAddress } from "../supabase/functions/_shared/client-ip.js";

test("extracts a valid visitor IP from the first forwarded address", () => {
  assert.equal(getClientIpAddress("203.0.113.8, 10.0.0.2"), "203.0.113.8");
  assert.equal(getClientIpAddress("2001:db8::1, 2001:db8::2"), "2001:db8::1");
});

test("omits missing or malformed forwarded IP values", () => {
  assert.equal(getClientIpAddress(null), null);
  assert.equal(getClientIpAddress("unknown"), null);
  assert.equal(getClientIpAddress("256.1.1.1"), null);
  assert.equal(getClientIpAddress("203.0.113.01"), null);
  assert.equal(getClientIpAddress("2001:db8::zz"), null);
});
