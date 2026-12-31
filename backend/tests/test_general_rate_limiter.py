from unittest.mock import MagicMock
from uuid import uuid4

import pytest
import redis

from app.services.general_rate_limiter import (
    GeneralAssistantRateLimiter,
    RateLimitBackendUnavailableError,
    RateLimitExceededError,
)


class _FakeRedis:
    """Deterministic in-process Redis double mirroring the Lua script contract."""

    def __init__(self):
        self.counters: dict[str, int] = {}
        self.zsets: dict[str, dict[str, int]] = {}
        self.ttls: dict[str, int] = {}

    def eval(self, script, numkeys, *args):
        if "ZADD" in script:
            min_key, day_key, conc_key = args[0], args[1], args[2]
            now_ms = int(args[3])
            slot_expiry_ms = int(args[4])
            slot_token = str(args[5])
            per_min = int(args[6])
            daily = int(args[7])
            max_conc = int(args[8])
            min_ttl = int(args[9])
            day_ttl = int(args[10])
            retry_min = int(args[12])
            retry_day = int(args[13])

            zset = self.zsets.setdefault(conc_key, {})
            for tok in [t for t, exp in zset.items() if exp <= now_ms]:
                del zset[tok]

            if self.counters.get(min_key, 0) >= per_min:
                return [0, "minute_limit", self.ttls.get(min_key, retry_min)]
            if self.counters.get(day_key, 0) >= daily:
                return [0, "daily_quota", self.ttls.get(day_key, retry_day)]
            if len(zset) >= max_conc:
                return [0, "concurrent_limit", 5]

            self.counters[min_key] = self.counters.get(min_key, 0) + 1
            if self.counters[min_key] == 1:
                self.ttls[min_key] = min_ttl
            self.counters[day_key] = self.counters.get(day_key, 0) + 1
            if self.counters[day_key] == 1:
                self.ttls[day_key] = day_ttl
            zset[slot_token] = slot_expiry_ms
            return [1, "ok", 0]

        # Refund script
        min_key, day_key, conc_key = args[0], args[1], args[2]
        slot_token = str(args[3])
        zset = self.zsets.get(conc_key, {})
        if slot_token in zset:
            del zset[slot_token]
            if self.counters.get(min_key, 0) > 0:
                self.counters[min_key] -= 1
            if self.counters.get(day_key, 0) > 0:
                self.counters[day_key] -= 1
            return 1
        return 0

    def zrem(self, key, token):
        zset = self.zsets.get(key, {})
        return 1 if zset.pop(token, None) is not None else 0


def test_rate_limiter_enforces_per_minute_limit():
    fake = _FakeRedis()
    limiter = GeneralAssistantRateLimiter(
        redis_client=fake,
        per_minute_limit=2,
        daily_quota=10,
        max_concurrent_turns=3,
    )
    user_id = uuid4()
    p1 = limiter.acquire(user_id)
    limiter.release_slot(p1)
    p2 = limiter.acquire(user_id)
    limiter.release_slot(p2)

    with pytest.raises(RateLimitExceededError) as exc_info:
        limiter.acquire(user_id)
    assert exc_info.value.retry_after_seconds >= 1


def test_rate_limiter_enforces_daily_quota():
    fake = _FakeRedis()
    limiter = GeneralAssistantRateLimiter(
        redis_client=fake,
        per_minute_limit=10,
        daily_quota=2,
        max_concurrent_turns=3,
    )
    user_id = uuid4()
    p1 = limiter.acquire(user_id)
    limiter.release_slot(p1)
    p2 = limiter.acquire(user_id)
    limiter.release_slot(p2)

    with pytest.raises(RateLimitExceededError, match="Daily message quota"):
        limiter.acquire(user_id)


def test_rate_limiter_enforces_concurrency_cap_and_releases_slot():
    fake = _FakeRedis()
    limiter = GeneralAssistantRateLimiter(
        redis_client=fake,
        per_minute_limit=20,
        daily_quota=100,
        max_concurrent_turns=2,
    )
    user_id = uuid4()
    p1 = limiter.acquire(user_id)
    p2 = limiter.acquire(user_id)

    with pytest.raises(RateLimitExceededError, match="concurrent"):
        limiter.acquire(user_id)

    limiter.release_slot(p1)
    p3 = limiter.acquire(user_id)
    limiter.release_slot(p2)
    limiter.release_slot(p3)


def test_rate_limiter_refund_restores_quota_and_slot():
    fake = _FakeRedis()
    limiter = GeneralAssistantRateLimiter(
        redis_client=fake,
        per_minute_limit=1,
        daily_quota=1,
        max_concurrent_turns=1,
    )
    user_id = uuid4()
    permit = limiter.acquire(user_id)
    limiter.refund(permit)

    # Same user can acquire again because permit was refunded.
    second = limiter.acquire(user_id)
    assert second.slot_token != permit.slot_token


def test_rate_limiter_fails_closed_when_redis_unavailable():
    broken = MagicMock()
    broken.eval.side_effect = redis.ConnectionError("Redis unreachable")
    limiter = GeneralAssistantRateLimiter(redis_client=broken)

    with pytest.raises(RateLimitBackendUnavailableError):
        limiter.acquire(uuid4())


def test_rate_limiter_retry_after_uses_bucket_reset_not_cleanup_ttl(monkeypatch):
    from datetime import datetime, timezone
    import app.services.general_rate_limiter as grl

    fixed_now = datetime(2026, 12, 31, 10, 15, 42, tzinfo=timezone.utc)

    class _FrozenDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return fixed_now if tz is None else fixed_now.astimezone(tz)

    monkeypatch.setattr(grl, "datetime", _FrozenDatetime)

    # Confirm Lua script no longer derives rejection retry duration from key TTL.
    assert "redis.call('TTL', min_key)" not in grl._ACQUIRE_SCRIPT
    assert "redis.call('TTL', day_key)" not in grl._ACQUIRE_SCRIPT

    # Verify exact arguments passed for per-minute and daily rollover bounds.
    expected_retry_minute = 60 - 42  # 18s
    expected_retry_day = 86400 - (10 * 3600 + 15 * 60 + 42)  # 49458s

    captured_calls = []

    class _CaptureRedis:
        def eval(self, script, numkeys, *args):
            captured_calls.append(args)
            if len(captured_calls) == 1:
                return [0, "minute_limit", int(args[12])]
            return [0, "daily_quota", int(args[13])]

    limiter = GeneralAssistantRateLimiter(redis_client=_CaptureRedis())

    with pytest.raises(RateLimitExceededError) as min_exc:
        limiter.acquire(uuid4())
    assert min_exc.value.retry_after_seconds == expected_retry_minute

    with pytest.raises(RateLimitExceededError) as day_exc:
        limiter.acquire(uuid4())
    assert day_exc.value.retry_after_seconds == expected_retry_day
    assert captured_calls[0][12] == expected_retry_minute
    assert captured_calls[0][13] == expected_retry_day
    assert min_exc.value.retry_after_seconds >= 1
    assert day_exc.value.retry_after_seconds >= 1
