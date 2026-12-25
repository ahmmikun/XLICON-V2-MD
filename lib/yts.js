'use strict';

const YouTubeModule = require('youtube-sr');
const YouTube = YouTubeModule.default || YouTubeModule;

function formatVideo(video) {
    if (!video) return null;

    const thumbnail =
        typeof video.thumbnail === 'string'
            ? video.thumbnail
            : video.thumbnail?.url || '';

    return {
        id: video.id || '',
        title: video.title || 'YouTube Video',
        description: video.description || '',
        url:
            video.url ||
            (video.id ? `https://www.youtube.com/watch?v=${video.id}` : ''),
        thumbnail,
        timestamp: video.durationFormatted || '',
        duration: video.duration || 0,
        views: Number(video.views) || 0,
        ago: video.uploadedAt || '',
        author: { name: video.channel?.name || '' }
    };
}

async function yts(query, options = {}) {
    if (typeof query !== 'string' || !query.trim()) {
        return { videos: [], all: [] };
    }

    const limit = Math.min(Math.max(Number(options.limit) || 10, 1), 50);
    const results = await YouTube.search(query.trim(), {
        limit,
        type: 'video'
    });

    const videos = (Array.isArray(results) ? results : [])
        .map(formatVideo)
        .filter((video) => video && video.url);

    return { videos, all: videos };
}

module.exports = yts;
