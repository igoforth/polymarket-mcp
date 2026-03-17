#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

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

// ============================================================================
// TOOL CONFIGURATION - Add tool names here to disable them
// ============================================================================

const DISABLED_TOOLS = new Set<string>([
	// Uncomment or add tool names to disable them:
	"list_markets",
	"list_events",
	// "get_event",
	"get_event_metadata",
	"get_market_tags",
	"list_sport_events_results",
	"list_event_creators",
	"get_event_creator",
	"public_search",
	"get_public_profile",
	"list_comments",
	"get_comments_by_id",
	"get_comments_by_user",
	"list_tags",
	// "get_tag",
	"get_related_tags",
	"get_tags_related_to_tag",
	"list_series",
	"get_series",
	"get_series_metadata",
	"list_teams",
	"get_team",
	"get_sports_metadata",
	"get_sports_market_types",
	"get_market_clarifications",
	// "get_user_activity",
	"get_user_positions",
	"get_recent_trades",
	// "get_user_value",
	"get_closed_positions",
	"get_builders_leaderboard",
	"get_builders_volume",
	"get_traded",
	"get_revisions",
	// "get_live_volume",
	"get_other_size",
	// "get_orderbooks",
	"get_prices",
	"get_midpoint",
	"get_price_history",
	"get_spreads",
	"get_sampling_markets",
	"get_sampling_simplified_markets",
	"get_current_reward_markets",
	"get_market_rewards",
	"get_server_time",
	// "query_markets",
	// "search_polymarket",
]);

const server = new McpServer({
	name: "polymarket",
	version: "2.2.0",
});

// Wrapper to conditionally register tools
const registerTool: typeof server.registerTool = (name, config, handler) => {
	if (DISABLED_TOOLS.has(name)) {
		console.error(`[mcp] Tool "${name}" is disabled`);
		return undefined as any;
	}
	server.registerTool(name, config, handler);
};

// Helper to format response content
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

// ============================================================================
// CONSOLIDATED MARKET QUERY TOOL
// ============================================================================

const numericId = z.number().int().positive();

registerTool(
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
			// Field selection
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

		// Apply presets first
		if (presets?.includes("pricing")) {
			builder = builder.withPricing();
		}
		if (presets?.includes("metadata")) {
			builder = builder.withMetadata();
		}
		if (presets?.includes("trading")) {
			builder = builder.withTrading();
		}
		if (presets?.includes("holders")) {
			builder = builder.withHolders();
		}
		if (presets?.includes("status")) {
			builder = builder.withStatus();
		}

		// Apply specific fields
		if (fields?.length) {
			builder = builder.select(...fields);
		}

		// If no fields or presets specified, select all fields
		if (!fields?.length && !presets?.length) {
			builder = builder.select(...BuilderMarketSchema.keyof().options);
		}

		const result = await builder.fetch();
		return formatResponse(result);
	},
);

// ============================================================================
// GAMMA API TOOLS - Markets & Events
// ============================================================================

registerTool(
	"list_markets",
	{
		title: "List Markets",
		description:
			"List prediction markets from Polymarket. Returns market questions, prices, volumes, and status.",
		inputSchema: {
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of markets to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
			closed: z
				.boolean()
				.optional()
				.describe("Filter by closed status (true = resolved markets only)"),
			volume_num_min: z
				.number()
				.optional()
				.describe("Minimum trading volume in USD"),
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

registerTool(
	"list_events",
	{
		title: "List Events",
		description:
			"List prediction events (groups of related markets) from Polymarket. Supports both offset and cursor-based pagination.",
		inputSchema: {
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of events to return"),
			offset: z
				.number()
				.min(0)
				.optional()
				.describe("Offset for pagination (mutually exclusive with cursor)"),
			cursor: z
				.string()
				.optional()
				.describe("Pagination cursor (mutually exclusive with offset)"),
			order: z
				.enum(["asc", "desc"])
				.optional()
				.describe("Sort order direction (only with cursor pagination)"),
			active: z
				.boolean()
				.optional()
				.describe("Filter by active status (only with offset pagination)"),
		},
	},
	async ({ limit, offset, cursor, order, active }) => {
		if (offset !== undefined && cursor !== undefined) {
			throw new Error(
				"Cannot use both 'offset' and 'cursor' pagination simultaneously",
			);
		}

		// Cursor-based pagination
		if (cursor !== undefined || order !== undefined) {
			const params = {
				limit,
				...(cursor && { cursor }),
				...(order && { order }),
			};
			const result = await listEventsPagination(params);
			return formatResponse(result.data);
		}

		// Offset-based pagination (default)
		const params = {
			limit,
			offset: offset ?? 0,
			...(active !== undefined && { active }),
		};
		const result = await listEvents(params);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_event",
	{
		title: "Get Event Details",
		description:
			"Get detailed information about a specific event by its numeric ID or URL slug. Provide exactly one of 'id' or 'slug'.",
		inputSchema: z.union([
			z.object({ id: z.number().describe("The numeric event ID") }),
			z.object({ slug: z.string().describe("The event URL slug") }),
		]),
	},
	async (args) => {
		const result =
			"id" in args ? await getEvent(args.id) : await getEventBySlug(args.slug);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_event_metadata",
	{
		title: "Get Event Metadata",
		description:
			"Get metadata for a specific event (tweets count, comments count, or tags). Specify the metric type.",
		inputSchema: {
			id: z.number().describe("The numeric event ID"),
			metric: z
				.enum(["tweets", "comments", "tags"])
				.describe("Type of metadata to retrieve"),
		},
	},
	async ({ id, metric }) => {
		let result:
			| Awaited<ReturnType<typeof getEventTweetCount>>
			| Awaited<ReturnType<typeof getEventCommentsCount>>
			| Awaited<ReturnType<typeof getEventTags>>;
		switch (metric) {
			case "tweets":
				result = await getEventTweetCount(id);
				break;
			case "comments":
				result = await getEventCommentsCount(id);
				break;
			case "tags":
				result = await getEventTags(id);
				break;
		}
		return formatResponse(result.data);
	},
);

registerTool(
	"get_market_tags",
	{
		title: "Get Market Tags",
		description: "Get tags assigned to a specific market by its numeric ID.",
		inputSchema: {
			id: z.number().describe("The numeric market ID"),
		},
	},
	async ({ id }) => {
		const result = await getMarketTags(id);
		return formatResponse(result.data);
	},
);

registerTool(
	"list_sport_events_results",
	{
		title: "List Sports Event Results",
		description: "List sports events results with pagination.",
		inputSchema: {
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of results to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
		},
	},
	async ({ limit, offset }) => {
		const result = await listSportEventsResults({ limit, offset });
		return formatResponse(result.data);
	},
);

registerTool(
	"list_event_creators",
	{
		title: "List Event Creators",
		description: "List event creators with pagination.",
		inputSchema: {
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of creators to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
		},
	},
	async ({ limit, offset }) => {
		const result = await listEventCreators({ limit, offset });
		return formatResponse(result.data);
	},
);

registerTool(
	"get_event_creator",
	{
		title: "Get Event Creator Details",
		description: "Get information about a specific event creator by ID.",
		inputSchema: {
			id: z.number().describe("The numeric event creator ID"),
		},
	},
	async ({ id }) => {
		const result = await getEventCreator(id);
		return formatResponse(result.data);
	},
);

// ============================================================================
// GAMMA API TOOLS - Search, Profiles, Comments, Tags, Series, Sports
// ============================================================================

registerTool(
	"public_search",
	{
		title: "Public Search",
		description:
			"Search across markets, events, and profiles using a text query.",
		inputSchema: {
			q: z.string().describe("Search query text"),
			limit_per_type: z
				.number()
				.min(1)
				.max(100)
				.optional()
				.describe("Number of results per type to return"),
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

registerTool(
	"get_public_profile",
	{
		title: "Get Public Profile",
		description: "Get public profile information for a user by wallet address.",
		inputSchema: {
			user_address: z.string().describe("Wallet address (0x...) of the user"),
		},
	},
	async ({ user_address }) => {
		const result = await getPublicProfileByUserAddress(user_address);
		return formatResponse(result.data);
	},
);

registerTool(
	"list_comments",
	{
		title: "List Comments",
		description: "List comments with optional filters for markets or events.",
		inputSchema: {
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of comments to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
			market_id: z.number().optional().describe("Filter by market ID"),
			event_id: z.number().optional().describe("Filter by event ID"),
		},
	},
	async ({ limit, offset, market_id, event_id }) => {
		const params = {
			limit,
			offset,
			...(market_id !== undefined && { market_id }),
			...(event_id !== undefined && { event_id }),
		};
		const result = await listComments(params);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_comments_by_id",
	{
		title: "Get Comments by ID",
		description: "Get comments by a specific comment ID.",
		inputSchema: {
			id: z.number().describe("The numeric comment ID"),
			get_positions: z
				.boolean()
				.optional()
				.describe("Include position information"),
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

registerTool(
	"get_comments_by_user",
	{
		title: "Get User Comments",
		description: "Get all comments made by a specific user.",
		inputSchema: {
			user_address: z.string().describe("Wallet address (0x...) of the user"),
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of comments to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
		},
	},
	async ({ user_address, limit, offset }) => {
		const result = await getCommentsByUserAddress(user_address, {
			limit,
			offset,
		});
		return formatResponse(result.data);
	},
);

registerTool(
	"list_tags",
	{
		title: "List Tags",
		description: "List all available tags with pagination.",
		inputSchema: {
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of tags to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
		},
	},
	async ({ limit, offset }) => {
		const result = await listTags({ limit, offset });
		return formatResponse(result.data);
	},
);

registerTool(
	"get_tag",
	{
		title: "Get Tag Details",
		description:
			"Get detailed information about a specific tag by ID or slug. Provide exactly one of 'id' or 'slug'.",
		inputSchema: {
			id: z.number().optional().describe("The numeric tag ID"),
			slug: z.string().optional().describe("The tag URL slug"),
		},
	},
	async ({ id, slug }) => {
		if (!id && !slug) {
			throw new Error("Must provide either 'id' or 'slug'");
		}
		if (id && slug) {
			throw new Error("Cannot provide both 'id' and 'slug'");
		}

		const result = id ? await getTag(id) : await getTagBySlug(slug!);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_related_tags",
	{
		title: "Get Related Tags",
		description:
			"Get related tag relationships for a tag by ID or slug. Provide exactly one of 'id' or 'slug'.",
		inputSchema: {
			id: z.number().optional().describe("The numeric tag ID"),
			slug: z.string().optional().describe("The tag URL slug"),
		},
	},
	async ({ id, slug }) => {
		if (!id && !slug) {
			throw new Error("Must provide either 'id' or 'slug'");
		}
		if (id && slug) {
			throw new Error("Cannot provide both 'id' and 'slug'");
		}

		const result = id
			? await getRelatedTagsById(id)
			: await getRelatedTagsBySlug(slug!);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_tags_related_to_tag",
	{
		title: "Get Tags Related to Tag",
		description:
			"Get all tags related to a specific tag by ID or slug. Provide exactly one of 'id' or 'slug'.",
		inputSchema: {
			id: z.number().optional().describe("The numeric tag ID"),
			slug: z.string().optional().describe("The tag URL slug"),
		},
	},
	async ({ id, slug }) => {
		if (!id && !slug) {
			throw new Error("Must provide either 'id' or 'slug'");
		}
		if (id && slug) {
			throw new Error("Cannot provide both 'id' and 'slug'");
		}

		const result = id
			? await getTagsRelatedToATagById(id)
			: await getTagsRelatedToATagBySlug(slug!);
		return formatResponse(result.data);
	},
);

registerTool(
	"list_series",
	{
		title: "List Series",
		description:
			"List all series (collections of related markets) with pagination.",
		inputSchema: {
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of series to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
		},
	},
	async ({ limit, offset }) => {
		const result = await listSeries({ limit, offset });
		return formatResponse(result.data);
	},
);

registerTool(
	"get_series",
	{
		title: "Get Series Details",
		description: "Get detailed information about a specific series by ID.",
		inputSchema: {
			id: z.number().describe("The numeric series ID"),
		},
	},
	async ({ id }) => {
		const result = await getSeries(id);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_series_metadata",
	{
		title: "Get Series Metadata",
		description:
			"Get metadata for a specific series (comments count or summary). Specify the metric type.",
		inputSchema: {
			id: z.number().optional().describe("The numeric series ID"),
			slug: z.string().optional().describe("The series URL slug"),
			metric: z
				.enum(["comments", "summary"])
				.describe("Type of metadata to retrieve"),
		},
	},
	async ({ id, slug, metric }) => {
		if (!id && !slug) {
			throw new Error("Must provide either 'id' or 'slug'");
		}
		if (id && slug) {
			throw new Error("Cannot provide both 'id' and 'slug'");
		}

		let result:
			| Awaited<ReturnType<typeof getSeriesCommentsCount>>
			| Awaited<ReturnType<typeof getSeriesSummaryById>>
			| Awaited<ReturnType<typeof getSeriesSummaryBySlug>>;
		if (metric === "comments") {
			if (!id) {
				throw new Error("Comments count requires 'id', not 'slug'");
			}
			result = await getSeriesCommentsCount(id);
		} else {
			// summary
			result = id
				? await getSeriesSummaryById(id)
				: await getSeriesSummaryBySlug(slug!);
		}
		return formatResponse(result.data);
	},
);

registerTool(
	"list_teams",
	{
		title: "List Sports Teams",
		description: "List sports teams with pagination.",
		inputSchema: {
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of teams to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
		},
	},
	async ({ limit, offset }) => {
		const result = await listTeams({ limit, offset });
		return formatResponse(result.data);
	},
);

registerTool(
	"get_team",
	{
		title: "Get Team Details",
		description: "Get detailed information about a specific sports team by ID.",
		inputSchema: {
			id: z.number().describe("The numeric team ID"),
		},
	},
	async ({ id }) => {
		const result = await getTeam(id);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_sports_metadata",
	{
		title: "Get Sports Metadata",
		description:
			"Get comprehensive metadata for sports including images, resolution sources, tags, and series information.",
		inputSchema: {},
	},
	async () => {
		const result = await getSportsMetadata();
		return formatResponse(result.data);
	},
);

registerTool(
	"get_sports_market_types",
	{
		title: "Get Sports Market Types",
		description:
			"Get a list of all valid sports market types available on the platform. Use these values when filtering markets by sports type.",
		inputSchema: {},
	},
	async () => {
		const result = await getSportsMarketTypes();
		return formatResponse(result.data);
	},
);

registerTool(
	"get_market_clarifications",
	{
		title: "Get Market Clarifications",
		description:
			"Get clarifications and updates about a market's resolution criteria. Important for understanding how a market will be resolved.",
		inputSchema: {
			market_id: z.number().describe("The numeric market ID"),
		},
	},
	async ({ market_id }) => {
		const result = await getMarketClarifications({ market_id });
		return formatResponse(result.data);
	},
);

// ============================================================================
// DATA API TOOLS - User Activity & Positions
// ============================================================================

registerTool(
	"get_user_activity",
	{
		title: "Get User Activity",
		description: "Get trading activity history for a specific wallet address.",
		inputSchema: {
			user: z.string().describe("Wallet address (0x...)"),
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of activities to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
		},
	},
	async ({ user, limit, offset }) => {
		const result = await getActivity({ user, limit, offset });
		return formatResponse(result.data);
	},
);

registerTool(
	"get_user_positions",
	{
		title: "Get User Positions",
		description: "Get current open positions for a specific wallet address.",
		inputSchema: {
			user: z.string().describe("Wallet address (0x...)"),
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of positions to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
		},
	},
	async ({ user, limit, offset }) => {
		const result = await getPositions({ user, limit, offset });
		return formatResponse(result.data);
	},
);

registerTool(
	"get_recent_trades",
	{
		title: "Get Recent Trades",
		description:
			"Get recent trades across Polymarket or for a specific market.",
		inputSchema: {
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of trades to return"),
			market: z
				.string()
				.optional()
				.describe(
					"Optional market condition ID (0x-prefixed hash) to filter by",
				),
			user: z
				.string()
				.optional()
				.describe("Optional wallet address to filter by"),
		},
	},
	async ({ limit, market, user }) => {
		const params = {
			limit,
			...(market && { market: [market] }),
			...(user && { user }),
		};
		const result = await getTrades(params);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_user_value",
	{
		title: "Get User Value",
		description: "Get total value of a user's positions across markets.",
		inputSchema: {
			user: z.string().describe("Wallet address (0x...)"),
			market: z
				.array(z.string())
				.optional()
				.describe("Optional market IDs to filter by"),
		},
	},
	async ({ user, market }) => {
		const params = { user, ...(market && { market }) };
		const result = await getValue(params);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_closed_positions",
	{
		title: "Get Closed Positions",
		description: "Get closed (exited) positions for a specific user.",
		inputSchema: {
			user: z.string().describe("Wallet address (0x...)"),
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of positions to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
			market: z
				.array(z.string())
				.optional()
				.describe("Filter by market condition IDs"),
		},
	},
	async ({ user, limit, offset, market }) => {
		const params = { user, limit, offset, ...(market && { market }) };
		const result = await getClosedPositions(params);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_builders_leaderboard",
	{
		title: "Get Builders Leaderboard",
		description:
			"Get aggregated builder rankings showing total volume for a time period.",
		inputSchema: {
			limit: z
				.number()
				.min(1)
				.max(100)
				.default(20)
				.describe("Number of builders to return"),
			offset: z.number().min(0).default(0).describe("Offset for pagination"),
			start_date: z.string().optional().describe("Start date (ISO 8601)"),
			end_date: z.string().optional().describe("End date (ISO 8601)"),
		},
	},
	async ({ limit, offset, start_date, end_date }) => {
		const params = {
			limit,
			offset,
			...(start_date && { start_date }),
			...(end_date && { end_date }),
		};
		const result = await getV1BuildersLeaderboard(params);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_builders_volume",
	{
		title: "Get Builders Volume",
		description:
			"Get daily time-series volume data for builders with multiple entries per builder (one per day).",
		inputSchema: {
			timePeriod: z
				.enum(["DAY", "WEEK", "MONTH", "ALL"])
				.optional()
				.describe("Time period to fetch daily records for"),
		},
	},
	async ({ timePeriod }) => {
		const result = await getV1BuildersVolume(
			timePeriod ? { timePeriod } : undefined,
		);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_traded",
	{
		title: "Get Markets Traded",
		description: "Get total number of markets a user has traded.",
		inputSchema: {
			user: z.string().describe("Wallet address (0x...)"),
		},
	},
	async ({ user }) => {
		const result = await getTraded({ user });
		return formatResponse(result.data);
	},
);

registerTool(
	"get_revisions",
	{
		title: "Get Market Revisions",
		description: "Get moderated revisions history for a market question.",
		inputSchema: {
			questionID: z
				.string()
				.describe("Question ID (0x-prefixed 64-hex string)"),
			limit: z
				.number()
				.min(0)
				.max(500)
				.optional()
				.describe("Max number of revisions to return"),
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

registerTool(
	"get_live_volume",
	{
		title: "Get Live Volume",
		description: "Get live volume data for a specific event.",
		inputSchema: {
			id: z.number().min(1).describe("Event ID"),
		},
	},
	async ({ id }) => {
		const result = await getLiveVolume({ id });
		return formatResponse(result.data);
	},
);

registerTool(
	"get_other_size",
	{
		title: "Get Other Size",
		description:
			'Get "Other" size for an augmented negative risk event and user.',
		inputSchema: {
			id: z.number().min(1).describe("Event ID"),
			user: z.string().describe("Wallet address (0x...)"),
		},
	},
	async ({ id, user }) => {
		const result = await getOther({ id, user });
		return formatResponse(result.data);
	},
);

// ============================================================================
// CLOB API TOOLS - OrderBook & Pricing
// ============================================================================

registerTool(
	"get_orderbooks",
	{
		title: "Get OrderBooks",
		description:
			"Get current orderbook(s) (bids and asks) for one or more market tokens. Pass a single token_id string or an array of token_ids.",
		inputSchema: {
			token_id: z
				.union([z.string(), z.array(z.string())])
				.describe(
					"Single CLOB token ID or array of token IDs for market outcomes",
				),
		},
	},
	async ({ token_id }) => {
		if (typeof token_id === "string") {
			const result = await getBook({ token_id });
			return formatResponse(result.data);
		}

		const bookRequests = token_id.map((id) => ({ token_id: id }));
		const result = await postBooks(bookRequests);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_prices",
	{
		title: "Get Prices",
		description:
			"Get current market prices. Can fetch: (1) all prices (no params), (2) single token price, or (3) multiple specific token prices.",
		inputSchema: {
			token_id: z.string().optional().describe("Single CLOB token ID"),
			side: z
				.enum(["BUY", "SELL"])
				.optional()
				.describe("Buy or sell side (required if token_id provided)"),
			prices: z
				.array(
					z.object({
						token_id: z.string().describe("CLOB token ID"),
						side: z.enum(["BUY", "SELL"]).describe("Buy or sell side"),
					}),
				)
				.optional()
				.describe("Array of token IDs and sides for batch fetching"),
		},
	},
	async ({ token_id, side, prices }) => {
		// All prices
		if (!token_id && !prices) {
			const result = await getPrices();
			return formatResponse(result.data);
		}

		// Single price
		if (token_id) {
			if (!side) {
				throw new Error("'side' is required when 'token_id' is provided");
			}
			const result = await getPrice({ token_id, side });
			return formatResponse(result.data);
		}

		// Multiple prices
		if (prices) {
			const result = await postPrices(prices);
			return formatResponse(result.data);
		}

		throw new Error("Invalid parameters combination");
	},
);

registerTool(
	"get_midpoint",
	{
		title: "Get Midpoint Price",
		description:
			"Get the midpoint price between best bid and ask for a market outcome.",
		inputSchema: {
			token_id: z.string().describe("The CLOB token ID for the market outcome"),
		},
	},
	async ({ token_id }) => {
		const result = await getMidpoint({ token_id });
		return formatResponse(result.data);
	},
);

registerTool(
	"get_price_history",
	{
		title: "Get Price History",
		description: "Get historical price data for a specific token over time.",
		inputSchema: {
			market: z.string().describe("CLOB token ID"),
			interval: z
				.enum(["1m", "1h", "6h", "1d", "1w", "max"])
				.optional()
				.describe("Time interval for price history"),
			fidelity: z.number().optional().describe("Number of data points"),
			startTs: z.number().optional().describe("Start timestamp (Unix seconds)"),
			endTs: z.number().optional().describe("End timestamp (Unix seconds)"),
		},
	},
	async ({ market, interval, fidelity, startTs, endTs }) => {
		const params: {
			market: string;
			interval?: "1m" | "1h" | "6h" | "1d" | "1w" | "max";
			fidelity?: number;
			startTs?: number;
			endTs?: number;
		} = {
			market,
			...(interval !== undefined && { interval }),
			...(fidelity !== undefined && { fidelity }),
			...(startTs !== undefined && { startTs }),
			...(endTs !== undefined && { endTs }),
		};
		const result = await getPricesHistory(params);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_spreads",
	{
		title: "Get Bid-Ask Spreads",
		description: "Get bid-ask spreads for multiple tokens.",
		inputSchema: {
			token_ids: z
				.array(z.string())
				.describe("Array of CLOB token IDs to get spreads for"),
		},
	},
	async ({ token_ids }) => {
		const bookRequests = token_ids.map((token_id) => ({ token_id }));
		const result = await postSpreads(bookRequests);
		return formatResponse(result.data);
	},
);

// ============================================================================
// CLOB API TOOLS - Random Sampling
// ============================================================================

registerTool(
	"get_sampling_markets",
	{
		title: "Get Sampling Markets",
		description:
			"Get a random sample of markets from the CLOB API. Useful for discovery or random selection.",
		inputSchema: {
			next_cursor: z
				.string()
				.optional()
				.describe("Pagination cursor for next page of results"),
		},
	},
	async ({ next_cursor }) => {
		const result = await getSamplingMarkets(
			next_cursor ? { next_cursor } : undefined,
		);
		return formatResponse(result.data);
	},
);

registerTool(
	"get_sampling_simplified_markets",
	{
		title: "Get Sampling Simplified Markets",
		description:
			"Get a random sample of simplified markets from the CLOB API. Lightweight random sample for discovery.",
		inputSchema: {
			next_cursor: z
				.string()
				.optional()
				.describe("Pagination cursor for next page of results"),
		},
	},
	async ({ next_cursor }) => {
		const result = await getSamplingSimplifiedMarkets(
			next_cursor ? { next_cursor } : undefined,
		);
		return formatResponse(result.data);
	},
);

// ============================================================================
// CLOB API TOOLS - Rewards
// ============================================================================

registerTool(
	"get_current_reward_markets",
	{
		title: "Get Current Reward Markets",
		description:
			"Get all markets currently offering liquidity rewards. Shows daily reward rates, eligibility requirements (max spread, min size), and reward periods.",
		inputSchema: {},
	},
	async () => {
		const result = await getCurrentRewardMarkets();
		return formatResponse(result.data);
	},
);

registerTool(
	"get_market_rewards",
	{
		title: "Get Market Rewards",
		description:
			"Get detailed reward data for market makers on a specific market. Shows reward distribution and eligibility.",
		inputSchema: {
			condition_id: z
				.string()
				.describe("Market condition ID (0x-prefixed hash)"),
			next_cursor: z
				.string()
				.optional()
				.describe("Pagination cursor for next page"),
			limit: z
				.number()
				.min(1)
				.max(100)
				.optional()
				.describe("Number of results to return"),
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

// ============================================================================
// CLOB API TOOLS - Server
// ============================================================================

registerTool(
	"get_server_time",
	{
		title: "Get Server Time",
		description:
			"Get the current CLOB server time as a Unix timestamp. Useful for timestamp verification and synchronization.",
		inputSchema: {},
	},
	async () => {
		const result = await getTime();
		return formatResponse(result.data);
	},
);

// ============================================================================
// START SERVER
// ============================================================================

async function main() {
	const transport = new StdioServerTransport();
	await server.connect(transport);
	console.error("Polymarket MCP server v1.0.0 running on stdio");
}

main().catch((error) => {
	console.error("Fatal error:", error);
	process.exit(1);
});
