import logging
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from uuid import UUID, uuid4

import redis

from app.core.config import settings

logger = logging.getLogger(__name__)

_ACQUIRE_SCRIPT = """
local min_key = KEYS[1]
local day_key = KEYS[2]
local conc_key = KEYS[3]

local now_ms = tonumber(ARGV[1])
local slot_expiry_ms = tonumber(ARGV[2])
local slot_token = ARGV[3]
local per_minute_limit = tonumber(ARGV[4])
local daily_limit = tonumber(ARGV[5])
local max_concurrent = tonumber(ARGV[6])
local minute_ttl = tonumber(ARGV[7])
local daily_ttl = tonumber(ARGV[8])
local conc_ttl = tonumber(ARGV[9])
local retry_minute = tonumber(ARGV[10])
local retry_day = tonumber(ARGV[11])

redis.call('ZREMRANGEBYSCORE', conc_key, '-inf', now_ms)

local current_min = tonumber(redis.call('GET', min_key) or '0')
if current_min >= per_minute_limit then
    local retry = math.max(1, retry_minute or 1)
    return {0, 'minute_limit', retry}
end

local current_day = tonumber(redis.call('GET', day_key) or '0')
if current_day >= daily_limit then
    local retry = math.max(1, retry_day or 1)
    return {0, 'daily_quota', retry}
end

local current_conc = redis.call('ZCARD', conc_key)
if current_conc >= max_concurrent then
    return {0, 'concurrent_limit', 5}
end

local new_min = redis.call('INCR', min_key)
if new_min == 1 then
    redis.call('EXPIRE', min_key, minute_ttl)
end

local new_day = redis.call('INCR', day_key)
if new_day == 1 then
    redis.call('EXPIRE', day_key, daily_ttl)
end

redis.call('ZADD', conc_key, slot_expiry_ms, slot_token)
redis.call('EXPIRE', conc_key, conc_ttl)

return {1, 'ok', 0}
"""

_REFUND_SCRIPT = """
local min_key = KEYS[1]
local day_key = KEYS[2]
local conc_key = KEYS[3]
local slot_token = ARGV[1]

local removed = redis.call('ZREM', conc_key, slot_token)
if removed == 1 then
    local m = tonumber(redis.call('GET', min_key) or '0')
    if m > 0 then
        redis.call('DECR', min_key)
    end
    local d = tonumber(redis.call('GET', day_key) or '0')
    if d > 0 then
        redis.call('DECR', day_key)
    end
end
return removed
"""


class RateLimitExceededError(Exception):
    """Raised when a user exceeds minute, daily, or concurrency limits."""

    error_code = "rate_limited"

    def __init__(self, detail: str, retry_after_seconds: int = 60) -> None:
        super().__init__(detail)
        self.retry_after_seconds = max(1, int(retry_after_seconds))


class RateLimitBackendUnavailableError(Exception):
    """Raised when Redis rate limiting is unreachable (fails closed)."""

    error_code = "rate_limit_unavailable"


@dataclass(frozen=True)
class RateLimitPermit:
    """Permit representing an acquired quota & concurrency slot."""

    user_id: UUID
    slot_token: str
    minute_key: str
    day_key: str
    conc_key: str


class GeneralAssistantRateLimiter:
    """Redis-backed distributed rate limiter and concurrency guard."""

    def __init__(
        self,
        redis_client: redis.Redis | None = None,
        per_minute_limit: int | None = None,
        daily_quota: int | None = None,
        max_concurrent_turns: int | None = None,
        slot_ttl_seconds: int | None = None,
    ) -> None:
        self._client = redis_client
        self.per_minute_limit = (
            settings.general_assistant_rate_limit_per_minute
            if per_minute_limit is None
            else per_minute_limit
        )
        self.daily_quota = (
            settings.general_assistant_daily_quota
            if daily_quota is None
            else daily_quota
        )
        self.max_concurrent_turns = (
            settings.general_assistant_max_concurrent_turns
            if max_concurrent_turns is None
            else max_concurrent_turns
        )
        self.slot_ttl_seconds = (
            settings.general_assistant_turn_lease_seconds + 30
            if slot_ttl_seconds is None
            else slot_ttl_seconds
        )

    def _get_client(self) -> redis.Redis:
        if self._client is None:
            redis_url = (
                settings.general_assistant_redis_url
                or settings.celery_broker_url
            )
            self._client = redis.Redis.from_url(
                redis_url,
                decode_responses=True,
                socket_connect_timeout=2,
                socket_timeout=2,
            )
        return self._client

    def acquire(self, user_id: UUID) -> RateLimitPermit:
        now = datetime.now(timezone.utc)
        now_ms = int(time.time() * 1000)
        minute_bucket = now.strftime("%Y%m%d%H%M")
        day_bucket = now.strftime("%Y%m%d")

        minute_key = f"ga:rl:min:{user_id}:{minute_bucket}"
        day_key = f"ga:rl:day:{user_id}:{day_bucket}"
        conc_key = f"ga:rl:conc:{user_id}"
        slot_token = uuid4().hex
        slot_expiry_ms = now_ms + self.slot_ttl_seconds * 1000

        seconds_until_next_minute = max(1, 60 - now.second)
        seconds_until_next_day = max(
            1,
            86400 - (now.hour * 3600 + now.minute * 60 + now.second),
        )

        try:
            client = self._get_client()
            result = client.eval(
                _ACQUIRE_SCRIPT,
                3,
                minute_key,
                day_key,
                conc_key,
                now_ms,
                slot_expiry_ms,
                slot_token,
                self.per_minute_limit,
                self.daily_quota,
                self.max_concurrent_turns,
                120,
                172800,
                self.slot_ttl_seconds + 60,
                seconds_until_next_minute,
                seconds_until_next_day,
            )
        except redis.RedisError as exc:
            logger.exception("Redis rate limiter unavailable during acquire")
            raise RateLimitBackendUnavailableError(
                "Assistant service is temporarily unavailable. Please try again."
            ) from exc

        allowed = int(result[0]) == 1
        if not allowed:
            reason = str(result[1])
            retry_after = int(result[2])
            if reason == "daily_quota":
                raise RateLimitExceededError(
                    "Daily message quota reached. Please try again later.",
                    retry_after_seconds=retry_after,
                )
            if reason == "concurrent_limit":
                raise RateLimitExceededError(
                    "Too many concurrent responses are in progress. "
                    "Please wait for one to finish.",
                    retry_after_seconds=retry_after,
                )
            raise RateLimitExceededError(
                "Rate limit exceeded. Please wait before sending another message.",
                retry_after_seconds=retry_after,
            )

        return RateLimitPermit(
            user_id=user_id,
            slot_token=slot_token,
            minute_key=minute_key,
            day_key=day_key,
            conc_key=conc_key,
        )

    def release_slot(self, permit: RateLimitPermit) -> None:
        """Release the concurrency slot (best-effort; TTL guarantees recovery)."""
        try:
            client = self._get_client()
            client.zrem(permit.conc_key, permit.slot_token)
        except redis.RedisError:
            logger.warning(
                "Failed to release General Assistant concurrency slot for user %s",
                permit.user_id,
            )

    def refund(self, permit: RateLimitPermit) -> None:
        """Refund quota & release slot when a turn is rejected before generation."""
        try:
            client = self._get_client()
            client.eval(
                _REFUND_SCRIPT,
                3,
                permit.minute_key,
                permit.day_key,
                permit.conc_key,
                permit.slot_token,
            )
        except redis.RedisError:
            logger.warning(
                "Failed to refund General Assistant rate-limit permit for user %s",
                permit.user_id,
            )
