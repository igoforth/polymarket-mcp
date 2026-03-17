/**
 * Polymarket MCP — Tool Registration
 *
 * Export this to extend the server with additional tools.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

// Builder API for consolidated market queries
import { market } from "@igoforth/polymarket-api/builder";
import {
	getSamplingMarkets,
	getSamplingSimplifiedMarkets,
} from "@igoforth/polymarket-api/clob/ext/markets";
import {
	getCurrentRewardMarkets,
	getMarketRewards,
} from "@igoforth/polymarket-api/clob/ext/rewards";
import { getTime } from "@igoforth/polymarket-api/clob/ext/time";
// CLOB API imports
import { getBook, postBooks } from "@igoforth/polymarket-api/clob/orderbook";
import {
	getMidpoint,
	getPrice,
	getPrices,
	getPricesHistory,
	postPrices,
} from "@igoforth/polymarket-api/clob/pricing";
import { postSpreads } from "@igoforth/polymarket-api/clob/spreads";
// Data API imports
import {
	getV1BuildersLeaderboard,
	getV1BuildersVolume,
} from "@igoforth/polymarket-api/data/builders";
import {
	getActivity,
	getClosedPositions,
	getPositions,
	getTrades,
	getValue,
} from "@igoforth/polymarket-api/data/core";
import {
	getLiveVolume,
	getOther,
	getRevisions,
	getTraded,
} from "@igoforth/polymarket-api/data/misc";
// Gamma API imports
import {
	getCommentsById,
	getCommentsByUserAddress,
	listComments,
} from "@igoforth/polymarket-api/gamma/comments";
import {
	getEvent,
	getEventBySlug,
	getEventCommentsCount,
	getEventCreator,
	getEventTags,
	getEventTweetCount,
	listEventCreators,
	listEvents,
	listEventsPagination,
	listSportEventsResults,
} from "@igoforth/polymarket-api/gamma/events";
import { getMarketClarifications } from "@igoforth/polymarket-api/gamma/ext/clarifications";
import { getMarketTags, listMarkets } from "@igoforth/polymarket-api/gamma/markets";
import { getPublicProfileByUserAddress } from "@igoforth/polymarket-api/gamma/profiles";
import { publicSearch } from "@igoforth/polymarket-api/gamma/search";
import {
	getSeries,
	getSeriesCommentsCount,
	getSeriesSummaryById,
	getSeriesSummaryBySlug,
	listSeries,
} from "@igoforth/polymarket-api/gamma/series";
import {
	getSportsMarketTypes,
	getSportsMetadata,
	getTeam,
	listTeams,
} from "@igoforth/polymarket-api/gamma/sports";
import * as Tags from "@igoforth/polymarket-api/gamma/tag-constants";
import {
	getRelatedTagsById,
	getRelatedTagsBySlug,
	getTag,
	getTagBySlug,
	getTagsRelatedToATagById,
	getTagsRelatedToATagBySlug,
	listTags,
} from "@igoforth/polymarket-api/gamma/tags";
import { BuilderMarketSchema } from "@igoforth/polymarket-api/schemas/builder";
import { conditionId } from "@igoforth/polymarket-api/schemas/common";
import { TagKeySchema } from "@igoforth/polymarket-api/schemas/tags";
import * as z from "zod";

function formatResponse(data: unknown) {
	return {
		content: [
			{
				type: "text" as const,
				text: JSON.stringify(data, null, 2),
			},
		],
	};
}

/**
 * Register all Polymarket API tools on the given MCP server.
 *
 * @param server - The MCP server instance to register tools on
 * @param disabledTools - Optional set of tool names to skip registration
 */
export function registerTools(
	server: McpServer,
	disabledTools?: Set<string>,
): void {
	const register: typeof server.registerTool = (name, config, handler) => {
		if (disabledTools?.has(name)) {
			console.error(`[mcp] Tool "${name}" is disabled`);
			return undefined as any;
		}
		server.registerTool(name, config, handler);
	};

	const numericId = z.number().int().positive();

	register(
		"query_markets",
		{
			title: "Query Markets",
			description:
				"Get detailed market data with flexible querying. Query single markets by id/condition_id/slug, multiple markets by arrays, or filter by tag. Select specific fields or use presets (pricing, metadata, trading, holders, status) to get only the data you need.",
			inputSchema: z.intersection(
				z.union([
					z.object({ id: z.union([numericId, z.array(numericId)]) }),
					z.object({ conditionId: z.union([conditionId, z.array(conditionId)]) }),
					z.object({ slug: z.union([z.string(), z.array(z.string())]) }),
					z.object({ active: z.boolean(), limit: z.number().optional() }),
					z.object({
						tag: TagKeySchema,
						minVolume: z.number().optional(),
						limit: z.number().optional(),
						relatedTags: z.boolean().optional(),
					}),
				]),
				z.object({
					fields: z
						.array(BuilderMarketSchema.keyof())
						.optional()
						.describe("Specific fields to fetch"),
					presets: z
						.array(
							z.enum(["pricing", "metadata", "trading", "holders", "status"]),
						)
						.optional()
						.describe("Preset field groups to include"),
				}),
			),
		},
		async ({ fields, presets, ...rest }) => {
			let builder: any = market({
				...rest,
				...("tag" in rest && { tag: Tags[rest.tag] }),
			} as any);

			if (presets?.includes("pricing")) builder = builder.withPricing();
			if (presets?.includes("metadata")) builder = builder.withMetadata();
			if (presets?.includes("trading")) builder = builder.withTrading();
			if (presets?.includes("holders")) builder = builder.withHolders();
			if (presets?.includes("status")) builder = builder.withStatus();

			if (fields?.length) {
				builder = builder.select(...fields);
			}

			if (!fields?.length && !presets?.length) {
				builder = builder.select(...BuilderMarketSchema.keyof().options);
			}

			const result = await builder.fetch();
			return formatResponse(result);
		},
	);

	register(
		"list_markets",
		{
			title: "List Markets",
			description: "List prediction markets from Polymarket.",
			inputSchema: {
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
				closed: z.boolean().optional(),
				volume_num_min: z.number().optional(),
			},
		},
		async ({ limit, offset, closed, volume_num_min }) => {
			const params = {
				limit,
				offset,
				...(closed !== undefined && { closed }),
				...(volume_num_min !== undefined && { volume_num_min }),
			};
			const result = await listMarkets(params);
			return formatResponse(result.data);
		},
	);

	register(
		"list_events",
		{
			title: "List Events",
			description: "List prediction events with offset or cursor pagination.",
			inputSchema: {
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).optional(),
				cursor: z.string().optional(),
				order: z.enum(["asc", "desc"]).optional(),
				active: z.boolean().optional(),
			},
		},
		async ({ limit, offset, cursor, order, active }) => {
			if (offset !== undefined && cursor !== undefined) {
				throw new Error("Cannot use both 'offset' and 'cursor' simultaneously");
			}
			if (cursor !== undefined || order !== undefined) {
				const result = await listEventsPagination({
					limit,
					...(cursor && { cursor }),
					...(order && { order }),
				});
				return formatResponse(result.data);
			}
			const result = await listEvents({
				limit,
				offset: offset ?? 0,
				...(active !== undefined && { active }),
			});
			return formatResponse(result.data);
		},
	);

	register(
		"get_event",
		{
			title: "Get Event Details",
			description: "Get event by numeric ID or URL slug.",
			inputSchema: z.union([
				z.object({ id: z.number() }),
				z.object({ slug: z.string() }),
			]),
		},
		async (args) => {
			const result =
				"id" in args ? await getEvent(args.id) : await getEventBySlug(args.slug);
			return formatResponse(result.data);
		},
	);

	register(
		"get_event_metadata",
		{
			title: "Get Event Metadata",
			description: "Get event metadata (tweets, comments, or tags count).",
			inputSchema: {
				id: z.number(),
				metric: z.enum(["tweets", "comments", "tags"]),
			},
		},
		async ({ id, metric }) => {
			let result: any;
			switch (metric) {
				case "tweets": result = await getEventTweetCount(id); break;
				case "comments": result = await getEventCommentsCount(id); break;
				case "tags": result = await getEventTags(id); break;
			}
			return formatResponse(result.data);
		},
	);

	register(
		"get_market_tags",
		{
			title: "Get Market Tags",
			description: "Get tags for a market by numeric ID.",
			inputSchema: { id: z.number() },
		},
		async ({ id }) => {
			const result = await getMarketTags(id);
			return formatResponse(result.data);
		},
	);

	register(
		"list_sport_events_results",
		{
			title: "List Sports Event Results",
			description: "List sports events results with pagination.",
			inputSchema: {
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
			},
		},
		async ({ limit, offset }) => {
			const result = await listSportEventsResults({ limit, offset });
			return formatResponse(result.data);
		},
	);

	register(
		"list_event_creators",
		{
			title: "List Event Creators",
			description: "List event creators with pagination.",
			inputSchema: {
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
			},
		},
		async ({ limit, offset }) => {
			const result = await listEventCreators({ limit, offset });
			return formatResponse(result.data);
		},
	);

	register(
		"get_event_creator",
		{
			title: "Get Event Creator Details",
			description: "Get event creator by ID.",
			inputSchema: { id: z.number() },
		},
		async ({ id }) => {
			const result = await getEventCreator(id);
			return formatResponse(result.data);
		},
	);

	register(
		"public_search",
		{
			title: "Public Search",
			description: "Search across markets, events, and profiles.",
			inputSchema: {
				q: z.string(),
				limit_per_type: z.number().min(1).max(100).optional(),
			},
		},
		async ({ q, limit_per_type }) => {
			const result = await publicSearch({
				q,
				...(limit_per_type !== undefined && { limit_per_type }),
			});
			return formatResponse(result.data);
		},
	);

	register(
		"get_public_profile",
		{
			title: "Get Public Profile",
			description: "Get public profile by wallet address.",
			inputSchema: { user_address: z.string() },
		},
		async ({ user_address }) => {
			const result = await getPublicProfileByUserAddress(user_address);
			return formatResponse(result.data);
		},
	);

	register(
		"list_comments",
		{
			title: "List Comments",
			description: "List comments with optional market/event filter.",
			inputSchema: {
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
				market_id: z.number().optional(),
				event_id: z.number().optional(),
			},
		},
		async ({ limit, offset, market_id, event_id }) => {
			const result = await listComments({
				limit,
				offset,
				...(market_id !== undefined && { market_id }),
				...(event_id !== undefined && { event_id }),
			});
			return formatResponse(result.data);
		},
	);

	register(
		"get_comments_by_id",
		{
			title: "Get Comments by ID",
			description: "Get comments by comment ID.",
			inputSchema: {
				id: z.number(),
				get_positions: z.boolean().optional(),
			},
		},
		async ({ id, get_positions }) => {
			const result = await getCommentsById(
				id,
				get_positions !== undefined ? { get_positions } : undefined,
			);
			return formatResponse(result.data);
		},
	);

	register(
		"get_comments_by_user",
		{
			title: "Get User Comments",
			description: "Get comments by wallet address.",
			inputSchema: {
				user_address: z.string(),
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
			},
		},
		async ({ user_address, limit, offset }) => {
			const result = await getCommentsByUserAddress(user_address, { limit, offset });
			return formatResponse(result.data);
		},
	);

	register(
		"list_tags",
		{
			title: "List Tags",
			description: "List all tags with pagination.",
			inputSchema: {
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
			},
		},
		async ({ limit, offset }) => {
			const result = await listTags({ limit, offset });
			return formatResponse(result.data);
		},
	);

	register(
		"get_tag",
		{
			title: "Get Tag Details",
			description: "Get tag by ID or slug.",
			inputSchema: {
				id: z.number().optional(),
				slug: z.string().optional(),
			},
		},
		async ({ id, slug }) => {
			if (!id && !slug) throw new Error("Must provide 'id' or 'slug'");
			if (id && slug) throw new Error("Cannot provide both 'id' and 'slug'");
			const result = id ? await getTag(id) : await getTagBySlug(slug!);
			return formatResponse(result.data);
		},
	);

	register(
		"get_related_tags",
		{
			title: "Get Related Tags",
			description: "Get related tags by ID or slug.",
			inputSchema: {
				id: z.number().optional(),
				slug: z.string().optional(),
			},
		},
		async ({ id, slug }) => {
			if (!id && !slug) throw new Error("Must provide 'id' or 'slug'");
			if (id && slug) throw new Error("Cannot provide both 'id' and 'slug'");
			const result = id
				? await getRelatedTagsById(id)
				: await getRelatedTagsBySlug(slug!);
			return formatResponse(result.data);
		},
	);

	register(
		"get_tags_related_to_tag",
		{
			title: "Get Tags Related to Tag",
			description: "Get all tags related to a tag by ID or slug.",
			inputSchema: {
				id: z.number().optional(),
				slug: z.string().optional(),
			},
		},
		async ({ id, slug }) => {
			if (!id && !slug) throw new Error("Must provide 'id' or 'slug'");
			if (id && slug) throw new Error("Cannot provide both 'id' and 'slug'");
			const result = id
				? await getTagsRelatedToATagById(id)
				: await getTagsRelatedToATagBySlug(slug!);
			return formatResponse(result.data);
		},
	);

	register(
		"list_series",
		{
			title: "List Series",
			description: "List series with pagination.",
			inputSchema: {
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
			},
		},
		async ({ limit, offset }) => {
			const result = await listSeries({ limit, offset });
			return formatResponse(result.data);
		},
	);

	register(
		"get_series",
		{
			title: "Get Series Details",
			description: "Get series by ID.",
			inputSchema: { id: z.number() },
		},
		async ({ id }) => {
			const result = await getSeries(id);
			return formatResponse(result.data);
		},
	);

	register(
		"get_series_metadata",
		{
			title: "Get Series Metadata",
			description: "Get series comments count or summary.",
			inputSchema: {
				id: z.number().optional(),
				slug: z.string().optional(),
				metric: z.enum(["comments", "summary"]),
			},
		},
		async ({ id, slug, metric }) => {
			if (!id && !slug) throw new Error("Must provide 'id' or 'slug'");
			if (id && slug) throw new Error("Cannot provide both 'id' and 'slug'");
			let result: any;
			if (metric === "comments") {
				if (!id) throw new Error("Comments count requires 'id'");
				result = await getSeriesCommentsCount(id);
			} else {
				result = id
					? await getSeriesSummaryById(id)
					: await getSeriesSummaryBySlug(slug!);
			}
			return formatResponse(result.data);
		},
	);

	register(
		"list_teams",
		{
			title: "List Sports Teams",
			description: "List sports teams with pagination.",
			inputSchema: {
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
			},
		},
		async ({ limit, offset }) => {
			const result = await listTeams({ limit, offset });
			return formatResponse(result.data);
		},
	);

	register(
		"get_team",
		{
			title: "Get Team Details",
			description: "Get sports team by ID.",
			inputSchema: { id: z.number() },
		},
		async ({ id }) => {
			const result = await getTeam(id);
			return formatResponse(result.data);
		},
	);

	register("get_sports_metadata", { title: "Get Sports Metadata", description: "Get sports metadata.", inputSchema: {} }, async () => {
		const result = await getSportsMetadata();
		return formatResponse(result.data);
	});

	register("get_sports_market_types", { title: "Get Sports Market Types", description: "Get sports market types.", inputSchema: {} }, async () => {
		const result = await getSportsMarketTypes();
		return formatResponse(result.data);
	});

	register(
		"get_market_clarifications",
		{
			title: "Get Market Clarifications",
			description: "Get clarifications about a market's resolution criteria.",
			inputSchema: { market_id: z.number() },
		},
		async ({ market_id }) => {
			const result = await getMarketClarifications({ market_id });
			return formatResponse(result.data);
		},
	);

	register(
		"get_user_activity",
		{
			title: "Get User Activity",
			description: "Get trading activity for a wallet address.",
			inputSchema: {
				user: z.string(),
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
			},
		},
		async ({ user, limit, offset }) => {
			const result = await getActivity({ user, limit, offset });
			return formatResponse(result.data);
		},
	);

	register(
		"get_user_positions",
		{
			title: "Get User Positions",
			description: "Get open positions for a wallet address.",
			inputSchema: {
				user: z.string(),
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
			},
		},
		async ({ user, limit, offset }) => {
			const result = await getPositions({ user, limit, offset });
			return formatResponse(result.data);
		},
	);

	register(
		"get_recent_trades",
		{
			title: "Get Recent Trades",
			description: "Get recent trades, optionally filtered by market or user.",
			inputSchema: {
				limit: z.number().min(1).max(100).default(20),
				market: z.string().optional(),
				user: z.string().optional(),
			},
		},
		async ({ limit, market, user }) => {
			const result = await getTrades({
				limit,
				...(market && { market: [market] }),
				...(user && { user }),
			});
			return formatResponse(result.data);
		},
	);

	register(
		"get_user_value",
		{
			title: "Get User Value",
			description: "Get total value of a user's positions.",
			inputSchema: {
				user: z.string(),
				market: z.array(z.string()).optional(),
			},
		},
		async ({ user, market }) => {
			const result = await getValue({ user, ...(market && { market }) });
			return formatResponse(result.data);
		},
	);

	register(
		"get_closed_positions",
		{
			title: "Get Closed Positions",
			description: "Get closed positions for a user.",
			inputSchema: {
				user: z.string(),
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
				market: z.array(z.string()).optional(),
			},
		},
		async ({ user, limit, offset, market }) => {
			const result = await getClosedPositions({
				user, limit, offset,
				...(market && { market }),
			});
			return formatResponse(result.data);
		},
	);

	register(
		"get_builders_leaderboard",
		{
			title: "Get Builders Leaderboard",
			description: "Get builder rankings by volume.",
			inputSchema: {
				limit: z.number().min(1).max(100).default(20),
				offset: z.number().min(0).default(0),
				start_date: z.string().optional(),
				end_date: z.string().optional(),
			},
		},
		async ({ limit, offset, start_date, end_date }) => {
			const result = await getV1BuildersLeaderboard({
				limit, offset,
				...(start_date && { start_date }),
				...(end_date && { end_date }),
			});
			return formatResponse(result.data);
		},
	);

	register(
		"get_builders_volume",
		{
			title: "Get Builders Volume",
			description: "Get daily volume time-series for builders.",
			inputSchema: {
				timePeriod: z.enum(["DAY", "WEEK", "MONTH", "ALL"]).optional(),
			},
		},
		async ({ timePeriod }) => {
			const result = await getV1BuildersVolume(timePeriod ? { timePeriod } : undefined);
			return formatResponse(result.data);
		},
	);

	register(
		"get_traded",
		{
			title: "Get Markets Traded",
			description: "Get number of markets a user has traded.",
			inputSchema: { user: z.string() },
		},
		async ({ user }) => {
			const result = await getTraded({ user });
			return formatResponse(result.data);
		},
	);

	register(
		"get_revisions",
		{
			title: "Get Market Revisions",
			description: "Get revision history for a market question.",
			inputSchema: {
				questionID: z.string(),
				limit: z.number().min(0).max(500).optional(),
			},
		},
		async ({ questionID, limit }) => {
			const result = await getRevisions({
				questionID,
				...(limit !== undefined && { limit }),
			});
			return formatResponse(result.data);
		},
	);

	register(
		"get_live_volume",
		{
			title: "Get Live Volume",
			description: "Get live volume for an event.",
			inputSchema: { id: z.number().min(1) },
		},
		async ({ id }) => {
			const result = await getLiveVolume({ id });
			return formatResponse(result.data);
		},
	);

	register(
		"get_other_size",
		{
			title: "Get Other Size",
			description: "Get 'Other' size for a neg risk event and user.",
			inputSchema: {
				id: z.number().min(1),
				user: z.string(),
			},
		},
		async ({ id, user }) => {
			const result = await getOther({ id, user });
			return formatResponse(result.data);
		},
	);

	register(
		"get_orderbooks",
		{
			title: "Get OrderBooks",
			description: "Get orderbook(s) for one or more market tokens.",
			inputSchema: {
				token_id: z.union([z.string(), z.array(z.string())]),
			},
		},
		async ({ token_id }) => {
			if (typeof token_id === "string") {
				const result = await getBook({ token_id });
				return formatResponse(result.data);
			}
			const result = await postBooks(token_id.map((id) => ({ token_id: id })));
			return formatResponse(result.data);
		},
	);

	register(
		"get_prices",
		{
			title: "Get Prices",
			description: "Get market prices — all, single token, or batch.",
			inputSchema: {
				token_id: z.string().optional(),
				side: z.enum(["BUY", "SELL"]).optional(),
				prices: z
					.array(z.object({
						token_id: z.string(),
						side: z.enum(["BUY", "SELL"]),
					}))
					.optional(),
			},
		},
		async ({ token_id, side, prices }) => {
			if (!token_id && !prices) {
				const result = await getPrices();
				return formatResponse(result.data);
			}
			if (token_id) {
				if (!side) throw new Error("'side' required with 'token_id'");
				const result = await getPrice({ token_id, side });
				return formatResponse(result.data);
			}
			if (prices) {
				const result = await postPrices(prices);
				return formatResponse(result.data);
			}
			throw new Error("Invalid parameters");
		},
	);

	register(
		"get_midpoint",
		{
			title: "Get Midpoint Price",
			description: "Get midpoint between best bid and ask.",
			inputSchema: { token_id: z.string() },
		},
		async ({ token_id }) => {
			const result = await getMidpoint({ token_id });
			return formatResponse(result.data);
		},
	);

	register(
		"get_price_history",
		{
			title: "Get Price History",
			description: "Get historical price data for a token.",
			inputSchema: {
				market: z.string(),
				interval: z.enum(["1m", "1h", "6h", "1d", "1w", "max"]).optional(),
				fidelity: z.number().optional(),
				startTs: z.number().optional(),
				endTs: z.number().optional(),
			},
		},
		async ({ market: mkt, interval, fidelity, startTs, endTs }) => {
			const result = await getPricesHistory({
				market: mkt,
				...(interval !== undefined && { interval }),
				...(fidelity !== undefined && { fidelity }),
				...(startTs !== undefined && { startTs }),
				...(endTs !== undefined && { endTs }),
			});
			return formatResponse(result.data);
		},
	);

	register(
		"get_spreads",
		{
			title: "Get Bid-Ask Spreads",
			description: "Get spreads for multiple tokens.",
			inputSchema: { token_ids: z.array(z.string()) },
		},
		async ({ token_ids }) => {
			const result = await postSpreads(token_ids.map((token_id) => ({ token_id })));
			return formatResponse(result.data);
		},
	);

	register(
		"get_sampling_markets",
		{
			title: "Get Sampling Markets",
			description: "Get a random sample of markets.",
			inputSchema: { next_cursor: z.string().optional() },
		},
		async ({ next_cursor }) => {
			const result = await getSamplingMarkets(next_cursor ? { next_cursor } : undefined);
			return formatResponse(result.data);
		},
	);

	register(
		"get_sampling_simplified_markets",
		{
			title: "Get Sampling Simplified Markets",
			description: "Get a random sample of simplified markets.",
			inputSchema: { next_cursor: z.string().optional() },
		},
		async ({ next_cursor }) => {
			const result = await getSamplingSimplifiedMarkets(next_cursor ? { next_cursor } : undefined);
			return formatResponse(result.data);
		},
	);

	register("get_current_reward_markets", { title: "Get Current Reward Markets", description: "Get markets offering liquidity rewards.", inputSchema: {} }, async () => {
		const result = await getCurrentRewardMarkets();
		return formatResponse(result.data);
	});

	register(
		"get_market_rewards",
		{
			title: "Get Market Rewards",
			description: "Get reward data for market makers on a market.",
			inputSchema: {
				condition_id: z.string(),
				next_cursor: z.string().optional(),
				limit: z.number().min(1).max(100).optional(),
			},
		},
		async ({ condition_id, next_cursor, limit }) => {
			const result = await getMarketRewards({
				conditionId: condition_id,
				...(next_cursor && { next_cursor }),
				...(limit && { limit }),
			});
			return formatResponse(result.data);
		},
	);

	register("get_server_time", { title: "Get Server Time", description: "Get CLOB server timestamp.", inputSchema: {} }, async () => {
		const result = await getTime();
		return formatResponse(result.data);
	});
}
