const axios = require("axios")
const baseApi = "https://xlicon-sessionid.koyeb.app"

async function getSession(id) {
    const cleanId = String(id || '').trim()
    if (!cleanId) return undefined

    try {
        const { data } = await axios.get(
            `${baseApi}/api/retrieve?q=${encodeURIComponent(cleanId)}`,
            { timeout: 15000 }
        )
        const msg = data.message
        return typeof msg === "string" ? JSON.parse(msg) : msg
    } catch (err) {
        const status = err.response?.status
        if (status === 404) {
            console.log('[session] SESSION_ID not found on the session server (404) — it is most likely expired or wrong. Get a new SESSION_ID from the session site, or leave SESSION_ID empty and pair via the QR/pairing page on port 8000.')
        } else {
            console.log('[session] fetch failed:', err.message, status ? `(${status})` : '')
        }
        return undefined
    }
}

module.exports = { getSession }
