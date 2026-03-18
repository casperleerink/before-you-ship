import { RateLimiter } from "@convex-dev/rate-limiter";
import type { Infer } from "convex/values";

import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import type { orgTierValidator } from "./schema";

export type OrgTier = Infer<typeof orgTierValidator>;

const DAY_MS = 24 * 60 * 60 * 1000;

const TIER_LIMITS = { free: 50, pro: 500, enterprise: 10_000 } as const;

const rateLimiter = new RateLimiter(components.rateLimiter, {
	"chat:free": { kind: "fixed window", rate: TIER_LIMITS.free, period: DAY_MS },
	"chat:pro": { kind: "fixed window", rate: TIER_LIMITS.pro, period: DAY_MS },
	"chat:enterprise": {
		kind: "fixed window",
		rate: TIER_LIMITS.enterprise,
		period: DAY_MS,
	},
});

export async function checkMessageRateLimit(
	ctx: MutationCtx,
	organizationId: Id<"organizations">,
	tier: OrgTier = "free"
) {
	const result = await rateLimiter.limit(ctx, `chat:${tier}`, {
		key: organizationId,
	});

	if (result.ok) {
		return { ok: true as const };
	}

	const retryAfter = result.retryAfter;
	const resetDate = new Date(Date.now() + retryAfter);
	const resetTimeStr = resetDate.toLocaleString("en-US", {
		hour: "numeric",
		minute: "2-digit",
		hour12: true,
		timeZoneName: "short",
	});

	return {
		ok: false as const,
		limit: TIER_LIMITS[tier],
		retryAfter,
		resetTimeStr,
		tier,
	};
}
