// whoscored.js - client for WhoScored's internal statistics API (ported from Pluto/zoromd lib/whoscored.js to CommonJS for XLICON; endpoints decoded to plain URLs below). Original header follows.
// feed behind https://www.whoscored.com/statistics), reverse-engineered and
// verified live on 2026-12-10.
//
// Endpoint: GET /statisticsfeed/1/getplayerstatistics
//   category=summary & subcategory=all|offensive|defensive|passing
//   tournamentOptions=<id>[,<id>...]  (2=EPL 3=Bundesliga 4=LaLiga 5=SerieA
//   22=Ligue1 12=Champions League 7=Championship 13=Eredivisie
//   21=Liga Portugal 17=Super Lig)
//   playerId=<id> narrows to one player, teamIds=<id> to one team row,
//   sortBy=Rating|goal|assistTotal|..., numberOfPlayersToPick=<n> page size.
// Response: { playerTableStats: [...], paging: {...}, statColumns: [...] }
//   each row: name, playerId, teamName, tournamentName, seasonName,
//   positionText, playedPositionsShort, age, height, weight, rating,
//   apps, minsPlayed, goal, assistTotal, yellowCard, redCard,
//   shotsPerGame, passSuccess, aerialWonPerGame, manOfTheMatch, ...
//   (offensive/defensive/passing rows add their own per-game fields)
//
// NOTE: whoscored.com sits behind Cloudflare. Browser-like headers are sent
// and a residential/proxy IP is usually fine, but some datacenter IPs get a
// hard 403 ("Sorry, you have been blocked"). That surfaces here as a
// WhoScoredError with code WS_BLOCKED instead of a fake-empty result.
// Browser cookies captured from a session that loads the site can be sent
// via the WHOSC_COOKIE env var (see .env.example; never commit real values -
// they are personal session/fingerprint ids). Verified 2026-12-10: site
// cookies alone do NOT lift a Cloudflare IP block (still 403 from flagged
// IPs, with or without a homepage-primed jar) - that needs a cf_clearance
// cookie earned by a real browser on the same IP, or an unflagged host IP.
// Hosts are kept scrambled on purpose (same pattern as lib/ytify.js).

const API_URL = 'https://www.whoscored.com/statisticsfeed/1/getplayerstatistics'
const PHOTO_BASE = 'https://d2zywfiolv4f83.cloudfront.net/img/players'
const PROFILE_BASE = 'https://www.whoscored.com/players'

const API_HEADERS = {
	'User-Agent':
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
	Accept: 'application/json, text/javascript, */*; q=0.01',
	'Accept-Language': 'en-US,en;q=0.9',
	Referer: 'https://www.whoscored.com/statistics',
	'X-Requested-With': 'XMLHttpRequest',
	'sec-ch-ua': '"Not:A-Brand";v="99", "Google Chrome";v="145", "Chromium";v="145"',
	'sec-ch-ua-mobile': '?0',
	'sec-ch-ua-platform': '"Windows"',
	'sec-fetch-dest': 'empty',
	'sec-fetch-mode': 'cors',
	'sec-fetch-site': 'same-origin',
}

// Cookie header from WHOSC_COOKIE: accepts either a ready-made
// "name=value; name=value" header string or the JSON array browser cookie
// exports produce ([{"name": ..., "value": ...}, ...]). Read per request
// (not at module load) so .env loaded after import still applies.
function normalizeWhoScoredCookie(raw) {
	const s = String(raw || '').trim()
	if (!s) return null
	if (s.startsWith('[')) {
		try {
			const arr = JSON.parse(s)
			if (Array.isArray(arr)) {
				const pairs = arr.filter((c) => c?.name && c?.value !== undefined).map((c) => `${c.name}=${c.value}`)
				return pairs.length ? pairs.join('; ') : null
			}
		} catch { /* fall through: treat as a plain header string */ }
	}
	return s
}

function whoScoredCookieHeader(deps = {}, env = process.env) {
	if (deps.cookie !== undefined) return normalizeWhoScoredCookie(deps.cookie)
	return normalizeWhoScoredCookie(env?.WHOSC_COOKIE)
}

class WhoScoredError extends Error {
	constructor(code, message) {
		super(message)
		this.code = code
	}
}

// --- Tournaments -----------------------------------------------------------
// tournamentOptions ids verified live (see header). `key` is the spaceless
// alias users type (`premierleague`, `laliga`, ...).
const LEAGUES = [
	{ key: 'epl', id: 2, label: 'Premier League', short: 'EPL', aliases: ['premierleague', 'england', 'english'] },
	{ key: 'bundesliga', id: 3, label: 'Bundesliga', short: 'GB', aliases: ['germany', 'german'] },
	{ key: 'laliga', id: 4, label: 'LaLiga', short: 'SLL', aliases: ['spain', 'spanish', 'laligaea'] },
	{ key: 'seriea', id: 5, label: 'Serie A', short: 'ISA', aliases: ['italy', 'italian'] },
	{ key: 'ligue1', id: 22, label: 'Ligue 1', short: 'L1', aliases: ['france', 'french'] },
	{ key: 'ucl', id: 12, label: 'Champions League', short: 'UCL', aliases: ['championsleague', 'europe', 'european'] },
	{ key: 'championship', id: 7, label: 'Championship', short: 'EC', aliases: ['engchampionship'] },
	{ key: 'eredivisie', id: 13, label: 'Eredivisie', short: 'NE', aliases: ['netherlands', 'dutch'] },
	{ key: 'ligaportugal', id: 21, label: 'Liga Portugal', short: 'PLN', aliases: ['primeira', 'portugal', 'portuguese'] },
	{ key: 'superlig', id: 17, label: 'Super Lig', short: 'TS', aliases: ['turkey', 'turkish', 'superleague'] },
]

const TOP5_IDS = [2, 3, 4, 5, 22]
const TOP5_TOKENS = TOP5_IDS.join(',')
const LEAGUE_LIST = [...TOP5_IDS.map((id) => LEAGUES.find((l) => l.id === id).key), 'ucl', 'championship', 'eredivisie', 'ligaportugal', 'superlig']

const leagueByKey = new Map()
for (const league of LEAGUES) {
	leagueByKey.set(league.key, league)
	for (const alias of league.aliases) leagueByKey.set(alias, league)
}

// Resolve free text ('Premier League', 'laliga', '2', '2,3,4,5,22', 'top5')
// to {id (number or token string), tokens, label, key} or null.
function resolveLeague(input) {
	const raw = String(input ?? '').trim()
	if (!/^[0-9,]+$/.test(raw) && raw) {
		const key = raw.toLowerCase().replace(/[^a-z0-9]/g, '')
		if (key === 'top5' || key === 'top5leagues') {
			return { key: 'top5', id: TOP5_TOKENS, tokens: TOP5_TOKENS, label: 'Top 5 leagues', short: 'TOP5' }
		}
		const league = leagueByKey.get(key)
		if (league) return { key: league.key, id: league.id, tokens: String(league.id), label: league.label, short: league.short }
		return null
	}
	if (/^[0-9,]+$/.test(raw)) {
		const found = LEAGUES.find((l) => String(l.id) === raw)
		return { key: found?.key || raw, id: raw, tokens: raw, label: found?.label || `Tournament ${raw}`, short: found?.short || raw }
	}
	return null
}

// --- URL -------------------------------------------------------------------
const enc = (v) => encodeURIComponent(String(v)).replace(/%2C/g, ',')

// The exact parameter set the statistics page sends (verified live). Keep
// every key present: the feed is pickier about missing keys than about
// empty ones.
function buildStatsUrl({
	category = 'summary',
	subcategory = 'all',
	tournamentOptions = '2',
	playerId = '',
	teamIds = '',
	sortBy = 'Rating',
	sortAscending = 'false',
	page = 1,
	pick = '',
	isMinApp = false,
	includeZeroValues = 'true',
} = {}) {
	const params = [
		['category', category],
		['subcategory', subcategory],
		['statsAccumulationType', '0'],
		['isCurrent', 'true'],
		['playerId', playerId],
		['teamIds', teamIds],
		['matchId', ''],
		['stageId', ''],
		['tournamentOptions', tournamentOptions],
		['sortBy', sortBy],
		['sortAscending', sortAscending],
		['age', ''],
		['ageComparisonType', ''],
		['appearances', ''],
		['appearancesComparisonType', ''],
		['field', 'Overall'],
		['nationality', ''],
		['positionOptions', ''],
		['timeOfTheGameEnd', ''],
		['timeOfTheGameStart', ''],
		['isMinApp', String(isMinApp)],
		['page', page],
		['includeZeroValues', includeZeroValues],
		['numberOfPlayersToPick', pick],
		['incPens', ''],
	]
	return `${API_URL}?${params.map(([k, v]) => `${k}=${enc(v)}`).join('&')}`
}

// --- Fetch (+ short cache for the big whole-league pulls) ------------------
const CACHE_TTL_MS = 10 * 60 * 1000
const tableCache = new Map()

function clearWhoScoredCache() {
	tableCache.clear()
}

async function fetchTableOnce(url, fetchImpl, timeoutMs, headers) {
	const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) })
	if (res.status === 403 || res.status === 429) {
		throw new WhoScoredError('WS_BLOCKED', `WhoScored blocked this network (HTTP ${res.status}, Cloudflare)`)
	}
	if (!res.ok) throw new WhoScoredError('WS_HTTP', `HTTP ${res.status}`)
	const data = await res.json().catch(() => null)
	if (!data || !Array.isArray(data.playerTableStats)) {
		throw new WhoScoredError('WS_BADJSON', 'Unexpected WhoScored response')
	}
	return { players: data.playerTableStats, paging: data.paging || {}, statColumns: Array.isArray(data.statColumns) ? data.statColumns : [] }
}

// One statistics-table request. Retries once on network errors / 5xx (never
// on a Cloudflare block). Whole-league pulls (pick >= 500) are cached for
// 10 minutes so name searches don't re-download ~1MB per command.
async function fetchPlayerStatsTable(opts = {}, deps = {}) {
	const fetchImpl = deps.fetchImpl || fetch
	const timeoutMs = deps.timeoutMs ?? 30000
	const cookie = whoScoredCookieHeader(deps)
	const headers = cookie ? { ...API_HEADERS, Cookie: cookie } : API_HEADERS
	const url = buildStatsUrl(opts)
	const cacheable = deps.cache !== false && Number(opts.pick) >= 500 && !opts.playerId
	if (cacheable) {
		const hit = tableCache.get(url)
		if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.result
	}
	let lastErr = null
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			const result = await fetchTableOnce(url, fetchImpl, timeoutMs, headers)
			if (cacheable) tableCache.set(url, { at: Date.now(), result })
			return result
		} catch (e) {
			if (e instanceof WhoScoredError && (e.code === 'WS_BLOCKED' || e.code === 'WS_BADJSON')) throw e
			if (attempt === 0) {
				// network/timeout/5xx: one retry, then surface the error below
				lastErr = e
				await new Promise((r) => setTimeout(r, 800))
				continue
			}
			lastErr = e
			break
		}
	}
	if (lastErr?.name === 'AbortError' || lastErr?.name === 'TimeoutError') {
		throw new WhoScoredError('WS_TIMEOUT', 'WhoScored took too long to respond')
	}
	if (lastErr instanceof WhoScoredError) throw lastErr
	throw new WhoScoredError('WS_NETWORK', lastErr?.message || 'Network error')
}

// --- Name matching (the feed has no name search: filter the table) ---------
const CHAR_MAP = { ß: 'ss', ø: 'o', æ: 'ae', œ: 'oe', đ: 'd', ł: 'l', þ: 'th', ð: 'd' }

function normalizeName(s) {
	return String(s || '')
		.replace(/[ßøØæÆœŒđĐłŁþÞðÐ]/g, (c) => CHAR_MAP[c.toLowerCase()] || c)
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/['’`]/g, '')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
		.replace(/\s+/g, ' ')
}

function editDistance(a, b) {
	const m = a.length
	const n = b.length
	if (!m) return n
	if (!n) return m
	let prev = Array.from({ length: n + 1 }, (_, j) => j)
	for (let i = 1; i <= m; i++) {
		const cur = [i]
		for (let j = 1; j <= n; j++) {
			cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
		}
		prev = cur
	}
	return prev[n]
}

// Score one player row against a normalized query. 100 = exact full name,
// 85 = exact surname, down to fuzzy token matches. Pure: testable offline.
function scorePlayerMatch(queryNorm, player) {
	const q = String(queryNorm || '').trim()
	if (!q || !player) return 0
	const nameN = normalizeName(player.name)
	const fullN = normalizeName(`${player.firstName || ''} ${player.lastName || ''}`)
	const lastN = normalizeName(player.lastName)
	if (nameN === q || fullN === q) return 100
	if (lastN && lastN === q) return 85
	if (nameN.startsWith(q)) return 75
	if (fullN.startsWith(q)) return 72
	if (nameN.includes(q)) return 65
	const qTokens = q.split(' ').filter(Boolean)
	const nameTokens = nameN.split(' ').filter(Boolean)
	if (qTokens.length && qTokens.every((t) => nameTokens.includes(t))) return 60
	if (qTokens.length === 1) {
		const t = qTokens[0]
		if (t.length >= 3 && nameTokens.some((nt) => nt.startsWith(t))) return 55
	}
	// Fuzzy: every query token within a small edit distance of a name token
	// (catches "haland", "mbappe" typed without the accent, etc.).
	if (qTokens.length) {
		const fuzzy = qTokens.every((t) => {
			const maxDist = t.length >= 8 ? 2 : 1
			return t.length >= 4 && nameTokens.some((nt) => Math.abs(nt.length - t.length) <= maxDist && editDistance(t, nt) <= maxDist)
		})
		if (fuzzy) return 45
	}
	return 0
}

// Rank a table by score (then rating, then minutes). Pure.
function rankPlayers(players, query) {
	const q = normalizeName(query)
	if (!q) return []
	return (players || [])
		.map((player) => ({ player, score: scorePlayerMatch(q, player) }))
		.filter((r) => r.score > 0)
		.sort((a, b) => b.score - a.score || (b.player.rating || 0) - (a.player.rating || 0) || (b.player.minsPlayed || 0) - (a.player.minsPlayed || 0))
}

// Download a whole scope (default: all Top-5-league players this season,
// ~1.5k rows, cached) and rank it by name.
async function searchPlayersByName(name, { tournamentOptions = TOP5_TOKENS, fetchImpl } = {}) {
	const { players } = await fetchPlayerStatsTable(
		{ tournamentOptions, subcategory: 'all', sortBy: 'Rating', pick: 2500, page: 1, isMinApp: false },
		{ fetchImpl },
	)
	return rankPlayers(players, name)
}

// All rows for one playerId across a scope (a player can have one row per
// tournament, and per team if they transferred mid-season).
async function getPlayerRowsById(playerId, { tournamentOptions = `${TOP5_TOKENS},12`, fetchImpl } = {}) {
	const { players } = await fetchPlayerStatsTable(
		{ tournamentOptions, subcategory: 'all', playerId: String(playerId), sortBy: 'Rating', isMinApp: false, pick: '' },
		{ fetchImpl },
	)
	return players
}

// Summary + offensive + defensive + passing rows for one player in one
// tournament (optionally pinned to one team row after a transfer). The
// four fetches are independent, so they run concurrently and are collected
// by index - a failed category yields null for that section, not a crash.
async function getPlayerDetail(playerId, { tournamentId, teamId, fetchImpl } = {}) {
	const tokens = tournamentId ? String(tournamentId) : TOP5_TOKENS
	const subcategories = ['all', 'offensive', 'defensive', 'passing']
	const pickRow = (players) => {
		if (!players?.length) return null
		if (teamId) return players.find((p) => String(p.teamId) === String(teamId)) || null
		return players[0]
	}
	const settled = await Promise.allSettled(
		subcategories.map((subcategory) =>
			fetchPlayerStatsTable(
				{ subcategory, tournamentOptions: tokens, playerId: String(playerId), teamIds: teamId || '', sortBy: 'Rating', isMinApp: false, pick: '' },
				{ fetchImpl },
			),
		),
	)
	const rows = settled.map((s) => (s.status === 'fulfilled' ? pickRow(s.value.players) : null))
	if (!rows[0] && teamId) {
		// teamIds pin came back empty (feed quirk): retry summary unpinned
		// and pick the matching team row locally.
		try {
			const { players } = await fetchPlayerStatsTable(
				{ subcategory: 'all', tournamentOptions: tokens, playerId: String(playerId), sortBy: 'Rating', isMinApp: false, pick: '' },
				{ fetchImpl },
			)
			rows[0] = pickRow(players)
			for (let i = 1; i < rows.length; i++) {
				if (!rows[i]) rows[i] = pickRow(players)
			}
		} catch { /* keep nulls; the summary row from the search still renders */ }
	}
	// If every category was rejected with a block/http error, surface it
	// instead of rendering a hollow card.
	if (settled.every((s) => s.status === 'rejected')) throw settled[0].reason
	return { summary: rows[0], offensive: rows[1], defensive: rows[2], passing: rows[3] }
}

// --- Formatting (pure) -----------------------------------------------------
const STAT_LABELS = {
	apps: 'Apps',
	subOn: 'Sub on',
	minsPlayed: 'Mins',
	goal: 'Goals',
	assistTotal: 'Assists',
	yellowCard: 'Yellow',
	redCard: 'Red',
	shotsPerGame: 'Shots/g',
	passSuccess: 'Pass %',
	aerialWonPerGame: 'Aerials/g',
	manOfTheMatch: 'MOTM',
	keyPassPerGame: 'Key passes/g',
	dribbleWonPerGame: 'Dribbles/g',
	foulGivenPerGame: 'Fouled/g',
	offsideGivenPerGame: 'Offsides/g',
	dispossessedPerGame: 'Dispossessed/g',
	turnoverPerGame: 'Turnovers/g',
	tacklePerGame: 'Tackles/g',
	interceptionPerGame: 'Interceptions/g',
	foulsPerGame: 'Fouls/g',
	offsideWonPerGame: 'Offsides won/g',
	clearancePerGame: 'Clearances/g',
	wasDribbledPerGame: 'Dribbled past/g',
	outfielderBlockPerGame: 'Blocks/g',
	goalOwn: 'Own goals',
	totalPassesPerGame: 'Passes/g',
	accurateCrossesPerGame: 'Crosses/g',
	accurateLongPassPerGame: 'Long balls/g',
	accurateThroughBallPerGame: 'Through balls/g',
}

const CATEGORY_FIELDS = {
	offensive: ['goal', 'assistTotal', 'shotsPerGame', 'keyPassPerGame', 'dribbleWonPerGame', 'foulGivenPerGame', 'offsideGivenPerGame', 'dispossessedPerGame', 'turnoverPerGame'],
	defensive: ['tacklePerGame', 'interceptionPerGame', 'foulsPerGame', 'clearancePerGame', 'wasDribbledPerGame', 'outfielderBlockPerGame', 'offsideWonPerGame', 'goalOwn'],
	passing: ['assistTotal', 'keyPassPerGame', 'totalPassesPerGame', 'passSuccess', 'accurateCrossesPerGame', 'accurateLongPassPerGame', 'accurateThroughBallPerGame'],
}

const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))
const fmtRating = (v) => (isNum(v) ? Number(v).toFixed(2) : '-')
const fmtPerGame = (v) => (isNum(v) ? String(parseFloat(Number(v).toFixed(2))) : '-')
const fmtPct = (v) => (isNum(v) ? `${Math.round(Number(v))}%` : '-')
const fmtInt = (v) => (isNum(v) ? String(Math.round(Number(v))) : '-')
const fmtMeasure = (v, unit) => (isNum(v) && Number(v) !== 0 ? `${Math.round(Number(v))}${unit}` : null)

function playerPhotoUrl(playerId) {
	return `${PHOTO_BASE}/${encodeURIComponent(String(playerId))}.jpg`
}

function playerSlug(name) {
	const slug = String(name || '')
		.trim()
		.toLowerCase()
		.replace(/[.'’]/g, '')
		.replace(/[^\p{L}\p{N}-]+/gu, '-')
		.replace(/^-+|-+$/g, '')
	return slug || 'show'
}

function playerProfileUrl(player) {
	const id = typeof player === 'object' ? player.playerId : player
	const name = typeof player === 'object' ? player.name : ''
	return encodeURI(`${PROFILE_BASE}/${encodeURIComponent(String(id))}/show/${playerSlug(name)}`)
}

function statValue(key, v) {
	if (key === 'passSuccess') return fmtPct(v)
	if (key.endsWith('PerGame')) return fmtPerGame(v)
	return fmtInt(v)
}

function sectionLines(title, row, fields) {
	if (!row) return []
	const parts = fields
		.filter((f) => isNum(row[f]) && !(f === 'goalOwn' && Number(row[f]) === 0))
		.map((f) => `${STAT_LABELS[f] || f}: ${statValue(f, row[f])}`)
	if (!parts.length) return []
	const lines = [`${title}`]
	for (let i = 0; i < parts.length; i += 2) lines.push(`• ${parts.slice(i, i + 2).join('  •  ')}`)
	return lines
}

// WhatsApp card for one player row (+ optional detail rows from
// getPlayerDetail). Pure.
function formatPlayerCard(player, detail = null) {
	const p = detail?.summary || player
	if (!p) return 'Player not found.'
	const lines = []
	lines.push(`⚽ *${p.name}*  ⭐ ${fmtRating(p.rating)}`)
	const teamLine = [p.teamName, p.tournamentName, p.seasonName].filter(Boolean).join(' • ')
	if (teamLine) lines.push(`🏟️ ${teamLine}`)
	const posBits = []
	if (p.positionText) posBits.push(p.playedPositionsShort ? `${p.positionText} (${p.playedPositionsShort})` : p.positionText)
	const physBits = []
	const age = fmtMeasure(p.age, '')
	if (age) physBits.push(`🎂 ${age}`)
	const height = fmtMeasure(p.height, 'cm')
	if (height) physBits.push(`📏 ${height}`)
	const weight = fmtMeasure(p.weight, 'kg')
	if (weight) physBits.push(`⚖️ ${weight}`)
	if (posBits.length || physBits.length) lines.push([...posBits, ...physBits].join(' • '))
	const cards = []
	if (isNum(p.yellowCard)) cards.push(`🟨 ${fmtInt(p.yellowCard)}`)
	if (isNum(p.redCard)) cards.push(`🟥 ${fmtInt(p.redCard)}`)
	if (isNum(p.manOfTheMatch) && Number(p.manOfTheMatch) > 0) cards.push(`👑 MOTM ${fmtInt(p.manOfTheMatch)}`)
	if (cards.length) lines.push(cards.join('  '))
	lines.push('', '📊 *This season*')
	const appsLine = `• Apps: ${fmtInt(p.apps)}${isNum(p.subOn) && Number(p.subOn) > 0 ? ` (${fmtInt(p.subOn)} sub on)` : ''} • Mins: ${fmtInt(p.minsPlayed)}`
	lines.push(appsLine)
	const headline = []
	if (isNum(p.goal)) headline.push(`Goals: ${fmtInt(p.goal)}`)
	if (isNum(p.assistTotal)) headline.push(`Assists: ${fmtInt(p.assistTotal)}`)
	if (headline.length) lines.push(`• ${headline.join('  •  ')}`)
	const summaryBits = []
	if (isNum(p.shotsPerGame)) summaryBits.push(`Shots/g: ${fmtPerGame(p.shotsPerGame)}`)
	if (isNum(p.passSuccess)) summaryBits.push(`Pass: ${fmtPct(p.passSuccess)}`)
	if (isNum(p.aerialWonPerGame)) summaryBits.push(`Aerials/g: ${fmtPerGame(p.aerialWonPerGame)}`)
	if (summaryBits.length) lines.push(`• ${summaryBits.join('  •  ')}`)
	if (detail) {
		const off = sectionLines('🎯 *Offensive*', detail.offensive, CATEGORY_FIELDS.offensive)
		const def = sectionLines('🛡️ *Defensive*', detail.defensive, CATEGORY_FIELDS.defensive)
		const pas = sectionLines('🧩 *Passing*', detail.passing, CATEGORY_FIELDS.passing)
		for (const block of [off, def, pas]) {
			if (block.length) lines.push('', ...block)
		}
	}
	lines.push('', `🔗 ${playerProfileUrl(p)}`, `_Source: WhoScored • ID ${p.playerId}_`)
	return lines.join('\n')
}

// Numbered leaderboard. detailFn(player, index) -> trailing text per row.
function formatLeaderboard(players, { title, detailFn } = {}) {
	const lines = [title || '🏆 *WhoScored leaderboard*']
	;(players || []).forEach((p, i) => {
		const detail = detailFn ? detailFn(p, i) : `⭐ ${fmtRating(p.rating)}`
		lines.push(`${i + 1}. *${p.name}* (${p.teamName || '?'}) — ${detail}`)
	})
	lines.push('', '_Source: WhoScored • .player <name> for full stats_')
	return lines.join('\n')
}


module.exports = {
	WhoScoredError,
	LEAGUES,
	TOP5_IDS,
	TOP5_TOKENS,
	LEAGUE_LIST,
	resolveLeague,
	buildStatsUrl,
	normalizeWhoScoredCookie,
	whoScoredCookieHeader,
	fetchPlayerStatsTable,
	clearWhoScoredCache,
	normalizeName,
	scorePlayerMatch,
	rankPlayers,
	searchPlayersByName,
	getPlayerRowsById,
	getPlayerDetail,
	STAT_LABELS,
	CATEGORY_FIELDS,
	fmtRating,
	fmtPerGame,
	fmtPct,
	playerPhotoUrl,
	playerSlug,
	playerProfileUrl,
	formatPlayerCard,
	formatLeaderboard,
};
